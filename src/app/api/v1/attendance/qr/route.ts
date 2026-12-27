import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { computeDeviceDigest, getQrSigningSecret, performQrCheckIn } from "@/lib/attendance/checkin";
import { generateSignedQrToken, verifySignedQrToken } from "@/lib/attendance/qr";
import { getDemoStore } from "@/lib/demo/store";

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

  const secret = getQrSigningSecret(context.mode);
  if (!secret) {
    return NextResponse.json({ error: "MISSING_CONFIGURATION" }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const parsed = checkinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }

  const verification = verifySignedQrToken(parsed.data.token, secret);
  if (!verification.valid) {
    return NextResponse.json({ error: "INVALID_OR_EXPIRED_QR", message: verification.reason }, { status: 400 });
  }

  const { sessionId, batchId } = verification.payload;
  const tokenHash = crypto.createHash("sha256").update(parsed.data.token).digest("hex");
  return performQrCheckIn({
    context,
    sessionId,
    batchId,
    tokenHash,
    deviceDigest: computeDeviceDigest(request, sessionId),
  });
}
