import { academicRequest } from "@/lib/supabase/academic";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import type { DemoScheduledClass } from "@/lib/demo/types";

const createSchema = z.object({ action: z.literal("create"), title: z.string().trim().min(3).max(140), batchId: z.string().min(1), lectureId: z.string().min(1), teacherId: z.string().min(1).optional(), startsAt: z.string().datetime(), endsAt: z.string().datetime(), deliveryMode: z.enum(["IN_PERSON", "HYBRID", "ONLINE"]), classroomLocation: z.string().trim().max(160).default(""), recurrenceWeeks: z.number().int().min(1).max(12).default(1) }).refine((item) => new Date(item.endsAt).getTime() > new Date(item.startsAt).getTime(), { path: ["endsAt"], message: "Class end must be after its start." });
const editSchema = z.object({ action: z.literal("update"), classId: z.string().min(1), title: z.string().trim().min(3).max(140).optional(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), deliveryMode: z.enum(["IN_PERSON", "HYBRID", "ONLINE"]).optional(), classroomLocation: z.string().trim().max(160).optional() }).refine((item) => item.startsAt || item.endsAt || item.title || item.deliveryMode || item.classroomLocation !== undefined, { message: "Provide at least one field to update." });
const schema = z.union([createSchema, editSchema, z.object({ action: z.literal("cancel"), classId: z.string().min(1), reason: z.string().trim().min(5).max(500) }), z.object({ action: z.literal("complete"), classId: z.string().min(1) }), z.object({ action: z.literal("request_reschedule"), classId: z.string().min(1), startsAt: z.string().datetime(), endsAt: z.string().datetime(), reason: z.string().trim().min(8).max(500) }).refine((item) => new Date(item.endsAt).getTime() > new Date(item.startsAt).getTime(), { path: ["endsAt"], message: "Class end must be after its start." }), z.object({ action: z.literal("review_reschedule"), classId: z.string().min(1), requestId: z.string().min(1), decision: z.enum(["APPROVED", "REJECTED"]), reason: z.string().trim().min(8).max(500) })]);

function visibleTo(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, classItem: DemoScheduledClass, userOrganizationId: string | null, store: ReturnType<typeof getDemoStore>) {
  const batch = store.batches.find((item) => item.id === classItem.batchId);
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "ADMIN") return !userOrganizationId || Boolean(batch?.organizationIds.includes(userOrganizationId));
  if (context.primaryRole === "TEACHER") return classItem.teacherId === context.userId && Boolean(batch?.teacherIds.includes(context.userId));
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") return Boolean(userOrganizationId && batch?.organizationIds.includes(userOrganizationId));
  return context.primaryRole === "STUDENT" && store.enrollments.some((item) => item.studentId === context.userId && item.batchId === classItem.batchId && item.status === "ACTIVE");
}

function conflicts(store: ReturnType<typeof getDemoStore>, candidate: Pick<DemoScheduledClass, "batchId" | "teacherId" | "startsAt" | "endsAt" | "classroomLocation">, skipId?: string) {
  const start = new Date(candidate.startsAt).getTime(); const end = new Date(candidate.endsAt).getTime();
  return store.scheduledClasses.find((item) => item.id !== skipId && item.status !== "CANCELLED" && new Date(item.startsAt).getTime() < end && start < new Date(item.endsAt).getTime() && (item.teacherId === candidate.teacherId || item.batchId === candidate.batchId || Boolean(candidate.classroomLocation.trim() && item.classroomLocation.trim() && item.classroomLocation.trim().toLocaleLowerCase() === candidate.classroomLocation.trim().toLocaleLowerCase() && store.batches.find((batch) => batch.id === item.batchId)?.organizationIds.some((org) => store.batches.find((batch) => batch.id === candidate.batchId)?.organizationIds.includes(org)))));
}

async function authorizedContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  if (!["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"].includes(context.primaryRole)) return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  return { context, response: null };
}

export async function GET() {
  const { context, response } = await authorizedContext(); if (!context) return response!;
  if (context.mode === "supabase") return academicRequest(context, "academic_schedules", { action: "list" });
  const store = getDemoStore(); const user = store.users.find((item) => item.id === context.userId); const organizationId = user?.organizationId ?? null;
  const classes = store.scheduledClasses.filter((item) => visibleTo(context, item, organizationId, store)).map((item) => {
    const batch = store.batches.find((candidate) => candidate.id === item.batchId);
    const teacherBatchAssigned = Boolean(batch?.teacherIds.includes(context.userId) && item.teacherId === context.userId);
    const canStartAttendance = context.primaryRole === "TEACHER" && teacherBatchAssigned && authorizeAction(context, "attendance.start", { organizationId, teacherBatchAssigned }).allowed;
    return {
      ...item,
      courseName: store.courses.find((course) => course.id === item.courseId)?.title ?? "Course",
      batchName: batch?.name ?? "Batch",
      lectureTitle: store.lectures.find((lecture) => lecture.id === item.lectureId)?.title ?? "Lecture",
      teacherName: store.users.find((teacher) => teacher.id === item.teacherId)?.fullName ?? "Teacher",
      canStartAttendance,
    };
  }).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const editable = ["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(context.primaryRole) && authorizeAction(context, "schedules.manage", { organizationId, teacherBatchAssigned: true }).allowed;
  const batches = store.batches.filter((batch) => batch.status === "ACTIVE" && (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN" && (!organizationId || batch.organizationIds.includes(organizationId)) || context.primaryRole === "TEACHER" && batch.teacherIds.includes(context.userId))).map((batch) => ({ ...batch, courseName: store.courses.find((course) => course.id === batch.courseId)?.title ?? "Course", lectures: store.lectures.filter((lecture) => lecture.courseId === batch.courseId && lecture.status === "PUBLISHED").map(({ id, title, lectureNumber }) => ({ id, title, lectureNumber })), teachers: batch.teacherIds.map((id) => store.users.find((teacher) => teacher.id === id)).filter((teacher): teacher is NonNullable<typeof teacher> => Boolean(teacher && teacher.accountStatus === "ACTIVE" && teacher.emailVerified)).map((teacher) => ({ id: teacher.id, name: teacher.fullName })) }));
  const scheduleChangeRequests = store.scheduleChangeRequests.filter((item) => item.requestedBy === context.userId || (() => { const scheduled = store.scheduledClasses.find((entry) => entry.id === item.classId); return Boolean(scheduled && visibleTo(context, scheduled, organizationId, store)); })()).map((item) => ({ ...item, classTitle: store.scheduledClasses.find((scheduled) => scheduled.id === item.classId)?.title ?? "Class", requesterName: store.users.find((requester) => requester.id === item.requestedBy)?.fullName ?? "Teacher" }));
  const canReviewRequests = ["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) && authorizeAction(context, "schedules.manage", { organizationId }).allowed;
  return NextResponse.json({ mode: "demo_mock", simulated: true, timezone: "Asia/Karachi", classes, batches, scheduleChangeRequests, canManage: editable, canReviewRequests });
}

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { context, response } = await authorizedContext(); if (!context) return response!;
  if (context.mode === "supabase") return academicRequest(context, "academic_schedules", parsed.data, parsed.data.action === "create" ? 201 : 200);
  const store = getDemoStore(); const input = parsed.data; const user = store.users.find((item) => item.id === context.userId); const organizationId = user?.organizationId ?? null;
  if (!["SUPER_ADMIN", "ADMIN", "TEACHER"].includes(context.primaryRole) || !authorizeAction(context, "schedules.manage", { organizationId, teacherBatchAssigned: true }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (input.action === "create") {
    const batch = store.batches.find((item) => item.id === input.batchId && item.status === "ACTIVE" && (context.primaryRole !== "ADMIN" || !organizationId || item.organizationIds.includes(organizationId))); const teacherId = context.primaryRole === "TEACHER" ? context.userId : input.teacherId;
    const teacher = store.users.find((item) => item.id === teacherId && item.primaryRole === "TEACHER" && item.accountStatus === "ACTIVE" && item.emailVerified);
    const lecture = store.lectures.find((item) => item.id === input.lectureId && item.status === "PUBLISHED" && item.courseId === batch?.courseId);
    if (!batch || !teacher || !batch.teacherIds.includes(teacher.id) || !lecture) return NextResponse.json({ error: "INVALID_SCHEDULE_ASSIGNMENT", message: "Choose an active batch, one of its assigned teachers, and a published lecture from its course." }, { status: 422 });
    if (context.primaryRole === "TEACHER" && !batch.teacherIds.includes(context.userId)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const generated: DemoScheduledClass[] = [];
    for (let week = 0; week < input.recurrenceWeeks; week++) {
      const startsAt = new Date(new Date(input.startsAt).getTime() + week * 7 * 86400000).toISOString(); const endsAt = new Date(new Date(input.endsAt).getTime() + week * 7 * 86400000).toISOString();
      const candidate = { batchId: batch.id, courseId: batch.courseId, lectureId: lecture.id, teacherId: teacher.id, title: input.title, sessionDate: startsAt.slice(0, 10), startsAt, endsAt, deliveryMode: input.deliveryMode, classroomLocation: input.classroomLocation, status: "SCHEDULED" as const };
      const conflict = conflicts(store, candidate) ?? generated.find((item) => new Date(item.startsAt).getTime() < new Date(endsAt).getTime() && new Date(startsAt).getTime() < new Date(item.endsAt).getTime() && (item.teacherId === teacher.id || item.batchId === batch.id || Boolean(candidate.classroomLocation && candidate.classroomLocation.toLowerCase() === item.classroomLocation.toLowerCase())));
      if (conflict) return NextResponse.json({ error: "SCHEDULE_CONFLICT", message: `This time conflicts with ${conflict.title}. No recurring classes were created.`, conflict: { id: conflict.id, title: conflict.title, startsAt: conflict.startsAt } }, { status: 409 });
      generated.push({ id: crypto.randomUUID(), ...candidate });
    }
    store.scheduledClasses.unshift(...generated);
    generated.forEach((classItem) => {
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: "SCHEDULED_CLASS_CREATED", resourceType: "scheduled_classes", resourceId: classItem.id, details: { batchId: batch.id, teacherId: teacher.id, startsAt: classItem.startsAt, recurrenceWeeks: input.recurrenceWeeks, timezone: "Asia/Karachi", simulated: true } });
      store.enrollments.filter((item) => item.batchId === batch.id && item.status === "ACTIVE").forEach((enrollment) => store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: enrollment.studentId, category: "ACADEMIC", title: "Class scheduled", body: `${classItem.title} is scheduled for ${new Date(classItem.startsAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })} (${classItem.deliveryMode.toLowerCase().replace("_", " ")}${classItem.classroomLocation ? ` · ${classItem.classroomLocation}` : ""}).`, isRead: false, createdAt: new Date().toISOString() }));
    });
    return NextResponse.json({ mode: "demo_mock", simulated: true, classes: generated }, { status: 201 });
  }

  const classItem = store.scheduledClasses.find((item) => item.id === input.classId);
  if (!classItem) return NextResponse.json({ error: "CLASS_NOT_FOUND" }, { status: 404 });
  if (!visibleTo(context, classItem, organizationId, store)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if ((input.action === "update" || input.action === "cancel") && context.primaryRole === "TEACHER") return NextResponse.json({ error: "FORBIDDEN", message: "Teachers must request schedule changes; only Admins can edit or cancel a class." }, { status: 403 });
  if (classItem.status === "COMPLETED" || classItem.status === "CANCELLED") return NextResponse.json({ error: "CLASS_UNAVAILABLE", message: "Completed or cancelled classes cannot be changed." }, { status: 409 });
  if (input.action === "request_reschedule") {
    if (context.primaryRole !== "TEACHER" || classItem.teacherId !== context.userId || store.scheduleChangeRequests.some((item) => item.classId === classItem.id && item.status === "PENDING")) return NextResponse.json({ error: "FORBIDDEN_OR_PENDING_REQUEST", message: "Only the assigned teacher may request a change, and only one request may be pending per class." }, { status: 409 });
    const changeRequest = { id: crypto.randomUUID(), classId: classItem.id, requestedBy: context.userId, requestedStartsAt: input.startsAt, requestedEndsAt: input.endsAt, reason: input.reason, status: "PENDING" as const, requestedAt: new Date().toISOString(), reviewedBy: null, reviewedAt: null, decisionReason: null };
    store.scheduleChangeRequests.unshift(changeRequest);
    store.users.filter((recipient) => recipient.primaryRole === "SUPER_ADMIN" || recipient.primaryRole === "ADMIN" || recipient.primaryRole === "ORGANIZATION_COORDINATOR" && store.batches.find((batch) => batch.id === classItem.batchId)?.organizationIds.includes(recipient.organizationId ?? "")).forEach((recipient) => store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: recipient.id, category: "ACADEMIC", title: "Class reschedule requested", body: `${user?.fullName ?? "A teacher"} requested a schedule change for ${classItem.title}.`, isRead: false, createdAt: new Date().toISOString() }));
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: "CLASS_RESCHEDULE_REQUESTED", resourceType: "schedule_change_requests", resourceId: changeRequest.id, details: { classId: classItem.id, startsAt: input.startsAt, endsAt: input.endsAt, reason: input.reason, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, request: changeRequest }, { status: 201 });
  }
  if (input.action === "review_reschedule") {
    if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "schedules.manage", { organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const changeRequest = store.scheduleChangeRequests.find((item) => item.id === input.requestId && item.classId === classItem.id && item.status === "PENDING");
    if (!changeRequest) return NextResponse.json({ error: "REQUEST_NOT_FOUND_OR_DECIDED" }, { status: 404 });
    if (input.decision === "APPROVED") {
      const candidate = { ...classItem, startsAt: changeRequest.requestedStartsAt, endsAt: changeRequest.requestedEndsAt, classroomLocation: classItem.classroomLocation };
      const conflict = conflicts(store, candidate, classItem.id);
      if (conflict) return NextResponse.json({ error: "SCHEDULE_CONFLICT", message: `Requested time conflicts with ${conflict.title}.`, conflict: { id: conflict.id, title: conflict.title, startsAt: conflict.startsAt } }, { status: 409 });
      classItem.startsAt = candidate.startsAt; classItem.endsAt = candidate.endsAt; classItem.sessionDate = candidate.startsAt.slice(0, 10);
      store.enrollments.filter((item) => item.batchId === classItem.batchId && item.status === "ACTIVE").forEach((enrollment) => store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: enrollment.studentId, category: "ACADEMIC", title: "Class time updated", body: `${classItem.title} was rescheduled to ${new Date(classItem.startsAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}.`, isRead: false, createdAt: new Date().toISOString() }));
    }
    changeRequest.status = input.decision; changeRequest.reviewedBy = context.userId; changeRequest.reviewedAt = new Date().toISOString(); changeRequest.decisionReason = input.reason;
    store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: changeRequest.requestedBy, category: "ACADEMIC", title: `Reschedule request ${input.decision.toLowerCase()}`, body: input.decision === "APPROVED" ? `Your request for ${classItem.title} was approved.` : `Your request for ${classItem.title} was declined: ${input.reason}`, isRead: false, createdAt: new Date().toISOString() });
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: `CLASS_RESCHEDULE_${input.decision}`, resourceType: "schedule_change_requests", resourceId: changeRequest.id, details: { classId: classItem.id, reason: input.reason, simulated: true } });
    return NextResponse.json({ mode: "demo_mock", simulated: true, request: changeRequest, class: classItem });
  }
  if (input.action === "update") {
    const updated = { ...classItem, ...input, startsAt: input.startsAt ?? classItem.startsAt, endsAt: input.endsAt ?? classItem.endsAt };
    if (new Date(updated.endsAt).getTime() <= new Date(updated.startsAt).getTime()) return NextResponse.json({ error: "INVALID_CLASS_TIME" }, { status: 422 });
    const conflict = conflicts(store, updated, classItem.id);
    if (conflict) return NextResponse.json({ error: "SCHEDULE_CONFLICT", message: `This time conflicts with ${conflict.title}.`, conflict: { id: conflict.id, title: conflict.title, startsAt: conflict.startsAt } }, { status: 409 });
    Object.assign(classItem, { title: updated.title, startsAt: updated.startsAt, endsAt: updated.endsAt, sessionDate: updated.startsAt.slice(0, 10), deliveryMode: updated.deliveryMode, classroomLocation: updated.classroomLocation });
  } else if (input.action === "cancel") {
    classItem.status = "CANCELLED";
    store.enrollments.filter((item) => item.batchId === classItem.batchId && item.status === "ACTIVE").forEach((enrollment) => store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: enrollment.studentId, category: "ACADEMIC", title: "Class cancelled", body: `${classItem.title} was cancelled. Reason: ${input.reason}`, isRead: false, createdAt: new Date().toISOString() }));
  } else {
    classItem.status = "COMPLETED";
    const activeSession = store.attendanceSessions.find((item) => item.scheduledClassId === classItem.id && item.status === "ACTIVE");
    if (activeSession) { activeSession.status = "CLOSED"; activeSession.closedAt = new Date().toISOString(); }
  }
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: `SCHEDULED_CLASS_${input.action.toUpperCase()}`, resourceType: "scheduled_classes", resourceId: classItem.id, details: { status: classItem.status, ...(input.action === "cancel" ? { reason: input.reason } : {}), simulated: true } });
  return NextResponse.json({ mode: "demo_mock", simulated: true, class: classItem });
}
