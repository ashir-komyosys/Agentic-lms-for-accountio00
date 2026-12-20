import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { generateSignedQrToken, verifySignedQrToken } from "@/lib/attendance/qr";
import { recordAuditEvent } from "@/lib/audit/logger";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";

const DEMO_QR_SECRET = "accountio-local-demo-qr-secret-only";

const issueQrSchema = z.object({
  sessionId: z.string().uuid(),
});

const checkinSchema = z.object({
  token: z.string().min(10).max(4096),
});

export async function GET(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });

  if (context.mode === "demo_mock") {
    const sessionId = new URL(request.url).searchParams.get("sessionId");
    if (!sessionId) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    const store = getDemoStore();
    const session = store.attendanceSessions.find((item) => item.id === sessionId);
    if (!session) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const assigned = context.primaryRole === "TEACHER" && session.teacherId === context.userId && store.batches.find((batch) => batch.id === session.batchId)?.teacherIds.includes(context.userId);
    const user = store.users.find((item) => item.id === context.userId);
    const allowed = assigned
      ? authorizeAction(context, "attendance.start", { organizationId: user?.organizationId, teacherBatchAssigned: true }).allowed
      : (context.primaryRole === "ADMIN" || context.primaryRole === "SUPER_ADMIN") && authorizeAction(context, "attendance.correct").allowed;
    if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (session.status !== "ACTIVE" || new Date(session.expiresAt).getTime() <= Date.now()) return NextResponse.json({ error: "SESSION_EXPIRED" }, { status: 409 });
    const { token, payload } = generateSignedQrToken({ sessionId: session.id, batchId: session.batchId, rotationSeconds: session.rotationSeconds, secret: DEMO_QR_SECRET });
    return NextResponse.json({ mode: "demo_mock", simulated: true, sessionId: session.id, token, rotationSeconds: session.rotationSeconds, expiresAtMs: payload.expiresAtMs, sessionExpiresAt: session.expiresAt });
  }

  const readiness = checkIntegrationReadiness();
  if (!readiness.qrSigningConfigured) {
    return NextResponse.json(
      { error: "MISSING_CONFIGURATION", message: "QR_SIGNING_SECRET is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = issueQrSchema.safeParse({ sessionId: searchParams.get("sessionId") });
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: session, error: sessionError } = await admin
    .from("attendance_sessions")
    .select("id,batch_id,course_id,teacher_id,status,expires_at,rotation_seconds")
    .eq("id", parsed.data.sessionId)
    .maybeSingle();

  if (sessionError) return NextResponse.json({ error: "SESSION_UNAVAILABLE" }, { status: 503 });
  if (!session) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const isAdmin = context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN";
  let teacherAssigned = false;
  if (context.primaryRole === "TEACHER" && session.teacher_id === context.userId) {
    const assignment = await admin.from("teacher_assignments").select("id")
      .eq("teacher_id", context.userId).eq("course_id", session.course_id)
      .eq("batch_id", session.batch_id).eq("is_active", true).maybeSingle();
    if (assignment.error) return NextResponse.json({ error: "ASSIGNMENT_UNAVAILABLE" }, { status: 503 });
    teacherAssigned = Boolean(assignment.data);
  }
  if (!isAdmin && !teacherAssigned) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const grant = await admin.rpc("academic_attendance", {
    actor: context.userId, payload: { action: "issue_qr", sessionId: session.id },
  });
  if (grant.error?.code === "42501") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (grant.error || grant.data?.allowed !== true) return NextResponse.json({ error: "SESSION_UNAVAILABLE" }, { status: 503 });

  if (session.status !== "ACTIVE" || new Date(session.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "SESSION_EXPIRED", message: "Attendance session is closed or expired." }, { status: 409 });
  }

  const env = getServerEnv();
  const { token, payload } = generateSignedQrToken({
    sessionId: session.id,
    batchId: session.batch_id,
    rotationSeconds: session.rotation_seconds,
    secret: env.QR_SIGNING_SECRET,
  });

  return NextResponse.json({
    sessionId: session.id,
    token,
    rotationSeconds: session.rotation_seconds,
    expiresAtMs: payload.expiresAtMs,
    sessionExpiresAt: session.expires_at,
  });
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });

  if (context.mode === "demo_mock") {
    const parsed = checkinSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const verification = verifySignedQrToken(parsed.data.token, DEMO_QR_SECRET);
    if (!verification.valid) return NextResponse.json({ error: "INVALID_OR_EXPIRED_QR", message: verification.reason }, { status: 400 });
    const store = getDemoStore();
    const { sessionId, batchId } = verification.payload;
    const session = store.attendanceSessions.find((item) => item.id === sessionId && item.batchId === batchId);
    if (!session || session.status !== "ACTIVE" || new Date(session.expiresAt).getTime() <= Date.now()) return NextResponse.json({ error: "SESSION_CLOSED" }, { status: 409 });
    const enrollment = store.enrollments.find((item) => item.batchId === batchId && item.studentId === context.userId && item.status === "ACTIVE");
    if (!enrollment) return NextResponse.json({ error: "FORBIDDEN", message: "You are not actively enrolled in this batch." }, { status: 403 });
    if (store.attendanceRecords.some((item) => item.sessionId === sessionId && item.studentId === context.userId)) return NextResponse.json({ error: "DUPLICATE_CHECKIN" }, { status: 409 });
    const status = (Date.now() - new Date(session.startedAt).getTime()) / 60000 > session.lateGraceMinutes ? "LATE" as const : "PRESENT" as const;
    const record = { id: crypto.randomUUID(), sessionId, studentId: context.userId, organizationId: enrollment.organizationId, status, checkedInAt: new Date().toISOString(), checkInMethod: "QR_SCAN" as const };
    store.attendanceRecords.unshift(record);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "DEMO_ATTENDANCE_QR_CHECKIN", resourceType: "attendance_records", resourceId: record.id, details: { sessionId, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, record }, { status: 201 });
  }

  const readiness = checkIntegrationReadiness();
  if (!readiness.qrSigningConfigured) {
    return NextResponse.json({ error: "MISSING_CONFIGURATION" }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const parsed = checkinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }
  if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const env = getServerEnv();
  const verification = verifySignedQrToken(parsed.data.token, env.QR_SIGNING_SECRET);
  if (!verification.valid) {
    return NextResponse.json({ error: "INVALID_OR_EXPIRED_QR", message: verification.reason }, { status: 400 });
  }

  const { sessionId, batchId } = verification.payload;
  const admin = createSupabaseAdminClient();

  // Verify session is still ACTIVE
  const { data: session, error: sessionError } = await admin
    .from("attendance_sessions")
    .select("id,batch_id,course_id,status,expires_at,started_at,late_grace_minutes")
    .eq("id", sessionId)
    .maybeSingle();

  if (sessionError) return NextResponse.json({ error: "SESSION_UNAVAILABLE" }, { status: 503 });
  if (session && session.batch_id !== batchId) return NextResponse.json({ error: "INVALID_QR_SCOPE" }, { status: 400 });
  if (!session || session.status !== "ACTIVE" || new Date(session.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "SESSION_CLOSED", message: "Attendance session is no longer active." }, { status: 409 });
  }

  // Verify active enrollment in this batch (prevents unauthorized batch check-ins)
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

  const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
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
    })
    .select("id,session_id,student_id,status,checked_in_at")
    .single();

  if (insertErr) {
    if (insertErr.code === "42501") return NextResponse.json({ error: "CHECKIN_UNAVAILABLE" }, { status: 403 });
    // Unique constraint (session_id, student_id) prevents duplicate check-in
    if (insertErr.code === "23505") {
      return NextResponse.json(
        { error: "DUPLICATE_CHECKIN", message: "Attendance has already been recorded for this session." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "CHECKIN_FAILED" }, { status: 503 });
  }

  const audited = await recordAuditEvent({ actorUserId: context.userId, actorRole: context.primaryRole,
    action: "ATTENDANCE_QR_CHECKIN", resourceType: "attendance_records", resourceId: record.id,
    details: { sessionId } });
  if (audited === false) return NextResponse.json({
    error: "AUDIT_UNCONFIRMED", message: "The record was saved but its audit could not be confirmed. Refresh before retrying.",
  }, { status: 503 });
  return NextResponse.json({ record }, { status: 201 });
}
