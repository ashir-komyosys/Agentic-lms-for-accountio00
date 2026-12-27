import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit/logger";
import { verifySignedQrToken } from "@/lib/attendance/qr";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const DEMO_QR_SECRET = "accountio-local-demo-qr-secret-only";
export const QR_CHALLENGE_COOKIE = "acc_qr_challenge";

export function getQrSigningSecret(mode: ServerAuthContext["mode"]): string | null {
  if (mode === "demo_mock") return DEMO_QR_SECRET;
  if (!checkIntegrationReadiness().qrSigningConfigured) return null;
  return getServerEnv().QR_SIGNING_SECRET;
}

export function computeDeviceDigest(request: Request, sessionId: string): string | null {
  const ua = request.headers.get("user-agent")?.trim() ?? "";
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? request.headers.get("x-real-ip")?.trim()
    ?? "";
  if (!ua && !forwarded) return null;
  return crypto.createHash("sha256").update(`${sessionId}|${forwarded}|${ua}`).digest("hex");
}

export async function performQrCheckIn(params: {
  context: ServerAuthContext;
  sessionId: string;
  batchId: string;
  tokenHash: string;
  deviceDigest: string | null;
}) {
  const { context, sessionId, batchId, tokenHash, deviceDigest } = params;
  if (context.primaryRole !== "STUDENT") {
    return NextResponse.json({ error: "FORBIDDEN", message: "Only students can check in via QR." }, { status: 403 });
  }

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const session = store.attendanceSessions.find((item) => item.id === sessionId && item.batchId === batchId);
    if (!session || session.status !== "ACTIVE" || new Date(session.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json({ error: "SESSION_CLOSED", message: "Attendance window has closed." }, { status: 409 });
    }
    const enrollment = store.enrollments.find(
      (item) => item.batchId === batchId && item.studentId === context.userId && item.status === "ACTIVE"
    );
    if (!enrollment) {
      return NextResponse.json({ error: "FORBIDDEN", message: "You are not actively enrolled in this batch." }, { status: 403 });
    }
    if (store.attendanceRecords.some((item) => item.sessionId === sessionId && item.studentId === context.userId)) {
      return NextResponse.json({ error: "DUPLICATE_CHECKIN", message: "Your attendance is already marked for this session." }, { status: 409 });
    }
    if (
      deviceDigest &&
      store.attendanceRecords.some(
        (item) =>
          item.sessionId === sessionId &&
          item.studentId !== context.userId &&
          (item as { deviceDigest?: string }).deviceDigest === deviceDigest
      )
    ) {
      return NextResponse.json(
        { error: "PROXY_CHECKIN_BLOCKED", message: "Another student already checked in from this device for this session." },
        { status: 409 }
      );
    }

    const status = (Date.now() - new Date(session.startedAt).getTime()) / 60000 > session.lateGraceMinutes
      ? ("LATE" as const)
      : ("PRESENT" as const);
    const record = {
      id: crypto.randomUUID(),
      sessionId,
      studentId: context.userId,
      organizationId: enrollment.organizationId,
      status,
      checkedInAt: new Date().toISOString(),
      checkInMethod: "QR_SCAN" as const,
      ...(deviceDigest ? { deviceDigest } : {}),
    };
    store.attendanceRecords.unshift(record);
    appendDemoAuditLog(store, {
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      action: "DEMO_ATTENDANCE_QR_CHECKIN",
      resourceType: "attendance_records",
      resourceId: record.id,
      details: { sessionId, simulated: true },
    });
    const courseName = store.courses.find((c) => c.id === session.courseId)?.title ?? "Course";
    const batchName = store.batches.find((b) => b.id === session.batchId)?.name ?? "Batch";
    const lectureTitle = store.lectures.find((l) => l.id === session.lectureId)?.title ?? "Lecture";
    return NextResponse.json(
      { mode: "demo_mock", simulated: true, record, sessionMeta: { courseName, batchName, lectureTitle } },
      { status: 201 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: session, error: sessionError } = await admin
    .from("attendance_sessions")
    .select("id,batch_id,course_id,lecture_id,status,expires_at,started_at,late_grace_minutes")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionError) return NextResponse.json({ error: "SESSION_UNAVAILABLE" }, { status: 503 });
  if (session && session.batch_id !== batchId) return NextResponse.json({ error: "INVALID_QR_SCOPE" }, { status: 400 });
  if (!session || session.status !== "ACTIVE" || new Date(session.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "SESSION_CLOSED", message: "Attendance session is no longer active." }, { status: 409 });
  }

  const { data: enrollment, error: enrollmentError } = await admin
    .from("enrollments")
    .select("id, organization_id")
    .eq("batch_id", batchId)
    .eq("course_id", session.course_id)
    .eq("student_id", context.userId)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (enrollmentError) return NextResponse.json({ error: "ENROLLMENT_UNAVAILABLE" }, { status: 503 });
  if (!enrollment) {
    await recordAuditEvent({
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      action: "ATTENDANCE_CHECKIN_UNENROLLED_REJECTED",
      resourceType: "attendance_sessions",
      resourceId: sessionId,
      outcome: "DENIED",
    });
    return NextResponse.json(
      { error: "FORBIDDEN", message: "You are not actively enrolled in this batch." },
      { status: 403 }
    );
  }

  if (deviceDigest) {
    const { data: sameDevice } = await admin
      .from("attendance_records")
      .select("id, student_id")
      .eq("session_id", sessionId)
      .eq("device_digest", deviceDigest)
      .neq("student_id", context.userId)
      .limit(1);
    if (sameDevice && sameDevice.length > 0) {
      await recordAuditEvent({
        actorUserId: context.userId,
        actorRole: context.primaryRole,
        action: "ATTENDANCE_PROXY_DEVICE_BLOCKED",
        resourceType: "attendance_sessions",
        resourceId: sessionId,
        outcome: "DENIED",
      });
      return NextResponse.json(
        { error: "PROXY_CHECKIN_BLOCKED", message: "Another student already checked in from this device for this session." },
        { status: 409 }
      );
    }
  }

  const elapsedMinutes = (Date.now() - new Date(session.started_at).getTime()) / 60000;
  const status = elapsedMinutes > session.late_grace_minutes ? "LATE" : "PRESENT";

  const { data: record, error: insertErr } = await admin
    .from("attendance_records")
    .insert({
      session_id: sessionId,
      student_id: context.userId,
      organization_id: enrollment.organization_id,
      status,
      checked_in_at: new Date().toISOString(),
      qr_token_hash: tokenHash,
      check_in_method: "QR_SCAN",
      recorded_by: context.userId,
      ...(deviceDigest ? { device_digest: deviceDigest } : {}),
    })
    .select("id,session_id,student_id,status,checked_in_at")
    .single();

  if (insertErr) {
    if (insertErr.code === "42501") return NextResponse.json({ error: "CHECKIN_UNAVAILABLE" }, { status: 403 });
    if (insertErr.code === "23505") {
      return NextResponse.json(
        { error: "DUPLICATE_CHECKIN", message: "Attendance has already been recorded for this session." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "CHECKIN_FAILED" }, { status: 503 });
  }

  const audited = await recordAuditEvent({
    actorUserId: context.userId,
    actorRole: context.primaryRole,
    action: "ATTENDANCE_QR_CHECKIN",
    resourceType: "attendance_records",
    resourceId: record.id,
    details: { sessionId },
  });
  if (audited === false) {
    return NextResponse.json(
      {
        error: "AUDIT_UNCONFIRMED",
        message: "The record was saved but its audit could not be confirmed. Refresh before retrying.",
      },
      { status: 503 }
    );
  }

  const [{ data: course }, { data: batch }, { data: lecture }] = await Promise.all([
    admin.from("courses").select("title").eq("id", session.course_id).maybeSingle(),
    admin.from("batches").select("name").eq("id", session.batch_id).maybeSingle(),
    session.lecture_id ? admin.from("lectures").select("title").eq("id", session.lecture_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  return NextResponse.json(
    {
      record,
      sessionMeta: {
        courseName: course?.title ?? "Course",
        batchName: batch?.name ?? "Batch",
        lectureTitle: lecture?.title ?? "Lecture",
      },
    },
    { status: 201 }
  );
}

export async function verifySessionActiveForScan(mode: ServerAuthContext["mode"] | "supabase", token: string) {
  const secret = mode === "demo_mock" ? DEMO_QR_SECRET : checkIntegrationReadiness().qrSigningConfigured ? getServerEnv().QR_SIGNING_SECRET : null;
  if (!secret) return { ok: false as const, status: 503, error: "MISSING_CONFIGURATION", message: "QR signing is not configured." };

  const verification = verifySignedQrToken(token, secret);
  if (!verification.valid) {
    return { ok: false as const, status: 400, error: "INVALID_OR_EXPIRED_QR", message: verification.reason };
  }

  const { sessionId, batchId } = verification.payload;
  if (mode === "demo_mock") {
    const store = getDemoStore();
    const session = store.attendanceSessions.find((item) => item.id === sessionId && item.batchId === batchId);
    if (!session || session.status !== "ACTIVE" || new Date(session.expiresAt).getTime() <= Date.now()) {
      return { ok: false as const, status: 409, error: "SESSION_CLOSED", message: "Attendance window has closed." };
    }
    return { ok: true as const, sessionId, batchId, secret };
  }

  const admin = createSupabaseAdminClient();
  const { data: session, error } = await admin
    .from("attendance_sessions")
    .select("id, batch_id, status, expires_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return { ok: false as const, status: 503, error: "SESSION_UNAVAILABLE", message: "Session unavailable." };
  if (!session || session.batch_id !== batchId || session.status !== "ACTIVE" || new Date(session.expires_at).getTime() <= Date.now()) {
    return { ok: false as const, status: 409, error: "SESSION_CLOSED", message: "Attendance window has closed." };
  }
  return { ok: true as const, sessionId, batchId, secret };
}
