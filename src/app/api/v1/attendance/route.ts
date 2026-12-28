import { academicRequest } from "@/lib/supabase/academic";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { resolveEffectivePolicy } from "@/lib/policy/engine";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start_session"), scheduledClassId: z.string().min(1), durationMinutes: z.number().int().min(1).max(120).optional() }),
  z.object({ action: z.literal("extend_session"), sessionId: z.string().min(1), durationMinutes: z.number().int().min(1).max(180) }),
  z.object({ action: z.literal("close_session"), sessionId: z.string().min(1) }),
  z.object({ action: z.literal("check_in"), sessionCode: z.string().trim().min(4).max(80) }),
  z.object({ action: z.literal("correct_record"), sessionId: z.string().min(1), studentId: z.string().min(1), status: z.enum(["PRESENT", "ABSENT", "EXCUSED", "LATE"]), reason: z.string().trim().min(5).max(500) }),
  z.object({ action: z.literal("bulk_mark"), sessionId: z.string().min(1), studentIds: z.array(z.string().min(1)).min(1).max(200), status: z.enum(["LATE", "PRESENT", "ABSENT", "EXCUSED"]).default("LATE"), reason: z.string().trim().min(5).max(500) }),
]);

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  if (context.mode === "supabase") return academicRequest(context, "academic_attendance", { action: "list" });
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === context.userId);
  const myEnrollments = store.enrollments.filter((item) => item.studentId === context.userId && item.status === "ACTIVE");
  const myBatchIds = new Set(myEnrollments.map((item) => item.batchId));
  const orgId = user?.organizationId ?? null;
  const scopedBatch = (batchId: string) => context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN"
    || (context.primaryRole === "TEACHER" && store.batches.find((batch) => batch.id === batchId)?.teacherIds.includes(context.userId))
    || (context.primaryRole === "ORGANIZATION_COORDINATOR" && Boolean(orgId && store.batches.find((batch) => batch.id === batchId)?.organizationIds.includes(orgId)))
    || (context.primaryRole === "STUDENT" && myBatchIds.has(batchId));
  const classes = store.scheduledClasses.filter((item) => scopedBatch(item.batchId)).map((item) => ({
    ...item,
    courseName: store.courses.find((course) => course.id === item.courseId)?.title ?? "Course",
    batchName: store.batches.find((batch) => batch.id === item.batchId)?.name ?? "Batch",
    lectureTitle: store.lectures.find((lecture) => lecture.id === item.lectureId)?.title ?? "Lecture",
  }));
  const sessions = store.attendanceSessions.filter((item) => scopedBatch(item.batchId)).map((item) => ({
    ...item,
    status: item.status === "ACTIVE" && new Date(item.expiresAt).getTime() <= Date.now() ? "EXPIRED" : item.status,
    courseName: store.courses.find((course) => course.id === item.courseId)?.title ?? "Course",
    batchName: store.batches.find((batch) => batch.id === item.batchId)?.name ?? "Batch",
    lectureTitle: store.lectures.find((lecture) => lecture.id === item.lectureId)?.title ?? "Lecture",
    presentCount: store.attendanceRecords.filter((record) => record.sessionId === item.id && ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(record.status)).length,
    eligibleCount: store.enrollments.filter((enrollment) => enrollment.batchId === item.batchId && enrollment.status === "ACTIVE").length,
  }));
  const visibleSessionIds = new Set(sessions.map((item) => item.id));
  const records = store.attendanceRecords.filter((item) => context.primaryRole === "STUDENT"
    ? item.studentId === context.userId
    : visibleSessionIds.has(item.sessionId) && (context.primaryRole !== "ORGANIZATION_COORDINATOR" || item.organizationId === orgId))
    .map((item) => ({ ...item, studentName: store.users.find((userRecord) => userRecord.id === item.studentId)?.fullName ?? "Student", session: sessions.find((session) => session.id === item.sessionId) ?? null }));
  const canManage = context.primaryRole === "TEACHER" || context.primaryRole === "ADMIN" || context.primaryRole === "SUPER_ADMIN";
  const canCorrect = context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "attendance.correct", { organizationId: orgId }).allowed;
  const canCustomizeDuration = context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "attendance.duration.customize", { organizationId: orgId }).allowed;
  const canExport = context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "reports.export", { organizationId: orgId }).allowed;
  const minPolicy = resolveEffectivePolicy("certification.min_attendance_percentage", store.policyVersions, store.policyExceptions, {
    organizationId: orgId ?? undefined,
    userId: context.userId,
  });
  const minimumAttendancePercent = typeof minPolicy.value === "number" ? minPolicy.value : 75;
  const roster = context.primaryRole === "STUDENT"
    ? []
    : store.enrollments
        .filter((enrollment) =>
          enrollment.status === "ACTIVE"
          && scopedBatch(enrollment.batchId)
          && (context.primaryRole !== "ORGANIZATION_COORDINATOR" || enrollment.organizationId === orgId)
        )
        .map((enrollment) => {
          const student = store.users.find((u) => u.id === enrollment.studentId);
          const batch = store.batches.find((b) => b.id === enrollment.batchId);
          const course = store.courses.find((c) => c.id === (batch?.courseId ?? enrollment.courseId));
          return {
            batchId: enrollment.batchId,
            batchName: batch?.name ?? "Batch",
            courseName: course?.title ?? "Course",
            studentId: enrollment.studentId,
            studentName: student?.fullName ?? "Student",
            studentEmail: student?.email ?? "",
          };
        });
  return NextResponse.json({
    mode: "demo_mock",
    simulated: true,
    minimumAttendancePercent,
    classes,
    sessions,
    records,
    roster,
    canManage,
    canCorrect,
    canCustomizeDuration,
    canExport,
  });
}

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  if (context.mode === "supabase") {
    if (parsed.data.action === "check_in") return NextResponse.json({ error: "SIGNED_QR_REQUIRED" }, { status: 403 });
    return academicRequest(context, "academic_attendance", parsed.data, parsed.data.action === "start_session" ? 201 : 200);
  }
  const store = getDemoStore();
  const input = parsed.data;
  const user = store.users.find((item) => item.id === context.userId);
  const isAdmin = context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN";

  if (input.action === "check_in") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const session = store.attendanceSessions.find((item) => item.sessionCode.toLowerCase() === input.sessionCode.toLowerCase());
    if (!session) return NextResponse.json({ error: "INVALID_CODE", message: "That classroom attendance code was not found." }, { status: 404 });
    if (session.status !== "ACTIVE" || new Date(session.expiresAt).getTime() <= Date.now()) return NextResponse.json({ error: "SESSION_CLOSED", message: "This attendance session has ended." }, { status: 409 });
    const enrollment = store.enrollments.find((item) => item.studentId === context.userId && item.batchId === session.batchId && item.status === "ACTIVE");
    if (!enrollment) return NextResponse.json({ error: "NOT_ENROLLED", message: "You are not actively enrolled in this class batch." }, { status: 403 });
    if (store.attendanceRecords.some((item) => item.sessionId === session.id && item.studentId === context.userId)) return NextResponse.json({ error: "DUPLICATE_CHECKIN", message: "Your attendance is already recorded for this class." }, { status: 409 });
    const status = (Date.now() - new Date(session.startedAt).getTime()) / 60000 > session.lateGraceMinutes ? "LATE" as const : "PRESENT" as const;
    const record = { id: crypto.randomUUID(), sessionId: session.id, studentId: context.userId, organizationId: enrollment.organizationId, status, checkedInAt: new Date().toISOString(), checkInMethod: "MANUAL" as const };
    store.attendanceRecords.unshift(record);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "DEMO_ATTENDANCE_CHECKIN", resourceType: "attendance_records", resourceId: record.id, details: { sessionId: session.id, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, record }, { status: 201 });
  }

  if (input.action === "start_session") {
    const scheduled = store.scheduledClasses.find((item) => item.id === input.scheduledClassId);
    if (!scheduled) return NextResponse.json({ error: "CLASS_NOT_FOUND" }, { status: 404 });
    const assigned = context.primaryRole === "TEACHER" && scheduled.teacherId === context.userId && store.batches.find((batch) => batch.id === scheduled.batchId)?.teacherIds.includes(context.userId);
    if (!(assigned && authorizeAction(context, "attendance.start", { organizationId: user?.organizationId, teacherBatchAssigned: true }).allowed) && !(isAdmin && authorizeAction(context, "attendance.correct").allowed)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (scheduled.status === "CANCELLED" || scheduled.status === "COMPLETED") return NextResponse.json({ error: "CLASS_UNAVAILABLE" }, { status: 422 });
    if (store.attendanceSessions.some((item) => item.scheduledClassId === scheduled.id && item.status === "ACTIVE" && new Date(item.expiresAt).getTime() > Date.now())) return NextResponse.json({ error: "SESSION_ALREADY_ACTIVE" }, { status: 409 });
    const scope = { organizationId: store.batches.find((batch) => batch.id === scheduled.batchId)?.organizationIds[0] ?? null, courseId: scheduled.courseId };
    let windowMinutes = Number(resolveEffectivePolicy("attendance.qr_window_minutes", store.policyVersions, store.policyExceptions, scope).value);
    if (input.durationMinutes !== undefined) {
      const canCustomize = context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "attendance.duration.customize", { organizationId: scope.organizationId, teacherBatchAssigned: true }).allowed;
      if (!canCustomize) return NextResponse.json({ error: "FORBIDDEN", message: "Customizing QR duration has been disabled by Super Admin." }, { status: 403 });
      windowMinutes = input.durationMinutes;
    }
    const rotationSeconds = Number(resolveEffectivePolicy("attendance.qr_rotation_seconds", store.policyVersions, store.policyExceptions, scope).value);
    const lateGraceMinutes = Number(resolveEffectivePolicy("attendance.late_grace_minutes", store.policyVersions, store.policyExceptions, scope).value);
    const now = new Date();
    const session = { id: crypto.randomUUID(), scheduledClassId: scheduled.id, batchId: scheduled.batchId, courseId: scheduled.courseId, lectureId: scheduled.lectureId, teacherId: context.userId, sessionCode: `ATT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`, status: "ACTIVE" as const, windowMinutes, rotationSeconds, lateGraceMinutes, startedAt: now.toISOString(), expiresAt: new Date(now.getTime() + windowMinutes * 60000).toISOString(), closedAt: null };
    store.attendanceSessions.unshift(session);
    scheduled.status = "IN_PROGRESS";
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "ATTENDANCE_SESSION_STARTED", resourceType: "attendance_sessions", resourceId: session.id, details: { scheduledClassId: scheduled.id, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, session }, { status: 201 });
  }

  const session = store.attendanceSessions.find((item) => item.id === input.sessionId);
  if (!session) return NextResponse.json({ error: "SESSION_NOT_FOUND" }, { status: 404 });
  const assigned = context.primaryRole === "TEACHER" && session.teacherId === context.userId && store.batches.find((batch) => batch.id === session.batchId)?.teacherIds.includes(context.userId);
  const canManageSession = assigned && authorizeAction(context, "attendance.start", { organizationId: user?.organizationId, teacherBatchAssigned: true }).allowed;
  const canCorrectSession = (context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "attendance.correct", { organizationId: user?.organizationId }).allowed)
    && (isAdmin || (context.primaryRole === "ORGANIZATION_COORDINATOR" && Boolean(user?.organizationId && store.batches.find((batch) => batch.id === session.batchId)?.organizationIds.includes(user.organizationId))));
  if (input.action === "close_session") {
    if (!canManageSession && !canCorrectSession) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (session.status !== "ACTIVE") return NextResponse.json({ error: "SESSION_CLOSED" }, { status: 409 });
    session.status = "CLOSED";
    session.closedAt = new Date().toISOString();
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "ATTENDANCE_SESSION_CLOSED", resourceType: "attendance_sessions", resourceId: session.id, details: { simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, session });
  }
  if (input.action === "extend_session") {
    if (!canCorrectSession) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    session.expiresAt = new Date(Date.now() + input.durationMinutes * 60000).toISOString();
    session.windowMinutes = Math.max(1, Math.round((new Date(session.expiresAt).getTime() - new Date(session.startedAt).getTime()) / 60000));
    session.status = "ACTIVE";
    session.closedAt = null;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "ATTENDANCE_SESSION_EXTENDED", resourceType: "attendance_sessions", resourceId: session.id, details: { addedMinutes: input.durationMinutes, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, session });
  }
  if (!canCorrectSession) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (input.action === "bulk_mark") {
    let markedCount = 0;
    for (const studentId of input.studentIds) {
      const enrollment = store.enrollments.find((item) => item.studentId === studentId && item.batchId === session.batchId && item.status === "ACTIVE");
      if (!enrollment) continue;
      let record = store.attendanceRecords.find((item) => item.sessionId === session.id && item.studentId === studentId);
      if (record) {
        record.status = input.status;
        record.checkInMethod = "MANUAL";
        record.correctionReason = input.reason;
        record.checkedInAt = input.status === "ABSENT" ? null : (record.checkedInAt ?? new Date().toISOString());
      } else {
        record = { id: crypto.randomUUID(), sessionId: session.id, studentId, organizationId: enrollment.organizationId, status: input.status, checkedInAt: input.status === "ABSENT" ? null : new Date().toISOString(), checkInMethod: "MANUAL", correctionReason: input.reason };
        store.attendanceRecords.unshift(record);
      }
      markedCount += 1;
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: user?.organizationId, action: "ATTENDANCE_BULK_MARKED", resourceType: "attendance_records", resourceId: record.id, details: { sessionId: session.id, studentId, status: input.status, reason: input.reason } });
    }
    return NextResponse.json({ mode: "demo_mock", simulated: true, markedCount });
  }
  const enrollment = store.enrollments.find((item) => item.studentId === input.studentId && item.batchId === session.batchId && item.status === "ACTIVE");
  if (!enrollment) return NextResponse.json({ error: "NOT_ENROLLED" }, { status: 422 });
  let record = store.attendanceRecords.find((item) => item.sessionId === session.id && item.studentId === input.studentId);
  if (record) {
    record.status = input.status;
    record.checkInMethod = "MANUAL";
    record.correctionReason = input.reason;
    record.checkedInAt ??= new Date().toISOString();
  } else {
    record = { id: crypto.randomUUID(), sessionId: session.id, studentId: input.studentId, organizationId: enrollment.organizationId, status: input.status, checkedInAt: input.status === "ABSENT" ? null : new Date().toISOString(), checkInMethod: "MANUAL", correctionReason: input.reason };
    store.attendanceRecords.unshift(record);
  }
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: user?.organizationId, action: "ATTENDANCE_RECORD_CORRECTED", resourceType: "attendance_records", resourceId: record.id, details: { sessionId: session.id, studentId: input.studentId, status: input.status, reason: input.reason } });
  return NextResponse.json({ mode: "demo_mock", simulated: true, record });
}
