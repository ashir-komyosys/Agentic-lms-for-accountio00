import { workspaceRequest } from "@/lib/supabase/workspace";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, getRoleDashboardPath, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import type { DemoAnnouncement, DemoStore } from "@/lib/demo/types";

const scopes = ["PLATFORM", "ORGANIZATION", "COURSE", "BATCH"] as const;
const createSchema = z.object({ action: z.literal("create"), title: z.string().trim().min(4).max(160), body: z.string().trim().min(10).max(8000), category: z.enum(["ANNOUNCEMENT", "ALERT"]).optional().default("ANNOUNCEMENT"), targetScope: z.enum(scopes), organizationId: z.string().uuid().nullable().default(null), courseId: z.string().uuid().nullable().default(null), batchId: z.string().uuid().nullable().default(null), mode: z.enum(["PUBLISH_NOW", "SAVE_DRAFT", "SCHEDULE"]), scheduledAt: z.string().datetime().nullable().default(null) });
const transitionSchema = z.union([z.object({ action: z.literal("publish"), announcementId: z.string().min(1) }), z.object({ action: z.literal("archive"), announcementId: z.string().min(1) })]);
const schema = z.union([createSchema, transitionSchema]);

async function authorizedContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  if (!["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"].includes(context.primaryRole)) return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  return { context, response: null };
}

type Context = NonNullable<Awaited<ReturnType<typeof authorizedContext>>["context"]>;

function canManage(context: Context, organizationId: string | null) {
  if (context.primaryRole === "ORGANIZATION_COORDINATOR" && (!organizationId || !context.subject.activeOrgMemberships.includes(organizationId))) return false;
  return authorizeAction(context, "announcements.manage", { organizationId }).allowed;
}

function canTeacherPublish(context: Context, store: DemoStore, announcement: Pick<DemoAnnouncement, "targetScope" | "batchId" | "organizationId">) {
  if (context.primaryRole !== "TEACHER" || announcement.targetScope !== "BATCH" || !announcement.batchId || !announcement.organizationId) return false;
  const batch = store.batches.find((item) => item.id === announcement.batchId && item.status === "ACTIVE");
  return Boolean(batch?.teacherIds.includes(context.userId) && batch.organizationIds.includes(announcement.organizationId) && authorizeAction(context, "announcements.publish", { organizationId: announcement.organizationId, teacherBatchAssigned: true }).allowed);
}

function canEdit(context: Context, store: DemoStore, announcement: DemoAnnouncement) {
  return canManage(context, announcement.organizationId) || announcement.authorId === context.userId && canTeacherPublish(context, store, announcement);
}

function userIsAudience(store: DemoStore, userId: string, organizationId: string | null, courseId: string | null, batchId: string | null) {
  if (batchId) {
    const batch = store.batches.find((item) => item.id === batchId);
    const orgMatch = !organizationId || batch?.organizationIds.includes(organizationId);
    return Boolean(batch && orgMatch && (store.enrollments.some((item) => item.studentId === userId && item.batchId === batchId && item.status === "ACTIVE" && (!organizationId || item.organizationId === organizationId)) || batch.teacherIds.includes(userId) || store.users.some((user) => user.id === userId && user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === organizationId)));
  }
  if (courseId) {
    return store.enrollments.some((item) => item.studentId === userId && item.status === "ACTIVE" && item.courseId === courseId && (!organizationId || item.organizationId === organizationId))
      || store.batches.some((batch) => batch.courseId === courseId && (!organizationId || batch.organizationIds.includes(organizationId)) && batch.teacherIds.includes(userId));
  }
  return Boolean(organizationId && store.users.some((user) => user.id === userId && (user.organizationId === organizationId || user.primaryRole === "SUPER_ADMIN" || user.primaryRole === "ADMIN")));
}

function announcementAudience(store: DemoStore, announcement: Pick<DemoAnnouncement, "targetScope" | "organizationId" | "courseId" | "batchId">) {
  return store.users.filter((user) => {
    if (user.accountStatus !== "ACTIVE" || !user.emailVerified) return false;
    if (announcement.targetScope === "PLATFORM") return true;
    if (user.primaryRole === "SUPER_ADMIN" || user.primaryRole === "ADMIN") return true;
    if (user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === announcement.organizationId) return true;
    return userIsAudience(store, user.id, announcement.organizationId, announcement.courseId, announcement.batchId);
  });
}

function deliverAnnouncement(store: DemoStore, announcement: DemoAnnouncement, category: "ANNOUNCEMENT" | "ALERT" = "ANNOUNCEMENT") {
  for (const recipient of announcementAudience(store, announcement)) {
    if (recipient.id === announcement.authorId) continue;
    const actionUrl = recipient.primaryRole === "STUDENT" && announcement.courseId
      ? `/dashboard/student/learning-path?courseId=${encodeURIComponent(announcement.courseId)}`
      : `${getRoleDashboardPath(recipient.primaryRole)}/announcements#announcement-${announcement.id}`;
    store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: recipient.id, category, title: announcement.title, body: announcement.body, actionUrl, isRead: false, readAt: null, createdAt: new Date().toISOString() });
  }
}

function canSee(context: Context, store: DemoStore, announcement: DemoAnnouncement) {
  if (canEdit(context, store, announcement)) return true;
  if (announcement.status !== "PUBLISHED" || !announcement.publishedAt || new Date(announcement.publishedAt).getTime() > Date.now()) return false;
  if (announcement.targetScope === "PLATFORM") return true;
  if (!announcement.organizationId) return false;
  if (announcement.targetScope === "ORGANIZATION" && context.subject.activeOrgMemberships.includes(announcement.organizationId)) return true;
  if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN") return true;
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") return false;
  return userIsAudience(store, context.userId, announcement.organizationId, announcement.courseId, announcement.batchId);
}

function allowedTargets(context: Context, store: DemoStore) {
  const globalManager = canManage(context, null);
  const organizationIds = globalManager
    ? store.organizations.filter((item) => item.status === "ACTIVE").map((item) => item.id)
    : context.primaryRole === "TEACHER"
      ? [...new Set(store.batches.filter((batch) => batch.status === "ACTIVE" && batch.teacherIds.includes(context.userId)).flatMap((batch) => batch.organizationIds))]
      : context.subject.activeOrgMemberships;
  const organizations = store.organizations.filter((item) => item.status === "ACTIVE" && (globalManager || organizationIds.includes(item.id))).map(({ id, name }) => ({ id, name }));
  const batches = store.batches.filter((batch) => batch.status === "ACTIVE" && (
    globalManager || context.primaryRole === "TEACHER" && batch.teacherIds.includes(context.userId) || batch.organizationIds.some((id) => organizationIds.includes(id))
  )).map((batch) => ({ id: batch.id, name: batch.name, courseId: batch.courseId, courseName: store.courses.find((course) => course.id === batch.courseId)?.title ?? "Course", organizationIds: batch.organizationIds.filter((id) => globalManager || organizationIds.includes(id)) }));
  const courseIds = new Set(batches.map((batch) => batch.courseId));
  const courses = store.courses.filter((course) => courseIds.has(course.id)).map(({ id, title }) => ({ id, title }));
  const canCreate = globalManager || organizations.some((org) => canManage(context, org.id)) || batches.some((batch) => canTeacherPublish(context, store, { targetScope: "BATCH", batchId: batch.id, organizationId: batch.organizationIds[0] ?? null }));
  return { canCreate, organizations, courses, batches };
}

export async function GET() {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  if (context.mode === "supabase") return workspaceRequest("announcement_workspace", context.userId);
  const store = getDemoStore();
  const now = new Date();
  for (const announcement of store.announcements) {
    if (announcement.status === "SCHEDULED" && announcement.scheduledAt && new Date(announcement.scheduledAt).getTime() <= now.getTime()) {
      announcement.status = "PUBLISHED";
      announcement.publishedAt = announcement.scheduledAt;
      announcement.updatedAt = now.toISOString();
      deliverAnnouncement(store, announcement);
      appendDemoAuditLog(store, { actorUserId: announcement.authorId, actorRole: store.users.find((user) => user.id === announcement.authorId)?.primaryRole ?? null, organizationId: announcement.organizationId, action: "ANNOUNCEMENT_SCHEDULED_PUBLISHED", resourceType: "announcements", resourceId: announcement.id, details: { targetScope: announcement.targetScope } });
    }
  }
  const announcements = store.announcements.filter((item) => canSee(context, store, item)).sort((a, b) => (b.publishedAt ?? b.scheduledAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.scheduledAt ?? a.createdAt)).map((item) => ({ ...item, authorName: store.users.find((user) => user.id === item.authorId)?.fullName ?? "Accountio", organizationName: store.organizations.find((org) => org.id === item.organizationId)?.name ?? null, courseName: store.courses.find((course) => course.id === item.courseId)?.title ?? null, batchName: store.batches.find((batch) => batch.id === item.batchId)?.name ?? null, canEdit: canEdit(context, store, item) }));
  return NextResponse.json({ announcements, targets: allowedTargets(context, store) });
}

export async function POST(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  const payload = await request.json().catch(() => null);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (context.mode === "supabase") return workspaceRequest("announcement_workspace", context.userId, input);
  const store = getDemoStore();
  const now = new Date();
  if (input.action === "create") {
    if (input.targetScope === "PLATFORM" && (input.organizationId || input.courseId || input.batchId)) return NextResponse.json({ error: "INVALID_ANNOUNCEMENT_SCOPE" }, { status: 400 });
    if (input.targetScope === "ORGANIZATION" && (!input.organizationId || input.courseId || input.batchId)) return NextResponse.json({ error: "INVALID_ANNOUNCEMENT_SCOPE" }, { status: 400 });
    if (input.targetScope === "COURSE" && (!input.organizationId || !input.courseId || input.batchId)) return NextResponse.json({ error: "INVALID_ANNOUNCEMENT_SCOPE" }, { status: 400 });
    const batch = input.targetScope === "BATCH" ? store.batches.find((item) => item.id === input.batchId && item.status === "ACTIVE") : null;
    if (input.targetScope === "BATCH" && (!batch || !input.organizationId || !batch.organizationIds.includes(input.organizationId) || input.courseId && input.courseId !== batch.courseId)) return NextResponse.json({ error: "INVALID_ANNOUNCEMENT_SCOPE" }, { status: 400 });
    if (input.targetScope === "COURSE" && !store.batches.some((item) => item.courseId === input.courseId && item.organizationIds.includes(input.organizationId!))) return NextResponse.json({ error: "INVALID_ANNOUNCEMENT_SCOPE" }, { status: 400 });
    if (input.targetScope !== "PLATFORM" && !store.organizations.some((item) => item.id === input.organizationId && item.status === "ACTIVE")) return NextResponse.json({ error: "ORGANIZATION_NOT_ACTIVE" }, { status: 422 });
    const target = { targetScope: input.targetScope, batchId: input.targetScope === "BATCH" ? input.batchId : null, organizationId: input.organizationId };
    if (!canManage(context, input.organizationId) && !canTeacherPublish(context, store, target)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (input.mode === "SCHEDULE" && (!input.scheduledAt || new Date(input.scheduledAt).getTime() <= now.getTime())) return NextResponse.json({ error: "SCHEDULE_TIME_MUST_BE_FUTURE" }, { status: 400 });
    const announcement: DemoAnnouncement = {
      id: crypto.randomUUID(), authorId: context.userId, organizationId: input.organizationId,
      courseId: input.targetScope === "BATCH" ? batch!.courseId : input.courseId,
      batchId: input.targetScope === "BATCH" ? batch!.id : null, title: input.title, body: input.body,
      targetScope: input.targetScope,
      status: input.mode === "SAVE_DRAFT" ? "DRAFT" : input.mode === "SCHEDULE" ? "SCHEDULED" : "PUBLISHED",
      scheduledAt: input.mode === "SCHEDULE" ? input.scheduledAt : null,
      publishedAt: input.mode === "PUBLISH_NOW" ? now.toISOString() : null,
      createdAt: now.toISOString(), updatedAt: now.toISOString(),
    };
    store.announcements.unshift(announcement);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: announcement.organizationId, action: `ANNOUNCEMENT_${announcement.status}`, resourceType: "announcements", resourceId: announcement.id, details: { targetScope: announcement.targetScope, courseId: announcement.courseId, batchId: announcement.batchId } });
    if (announcement.status === "PUBLISHED") deliverAnnouncement(store, announcement, input.category);
    return NextResponse.json({ announcement }, { status: 201 });
  }

  const announcement = store.announcements.find((item) => item.id === input.announcementId);
  if (!announcement || !canEdit(context, store, announcement)) return NextResponse.json({ error: "ANNOUNCEMENT_NOT_FOUND" }, { status: 404 });
  if (input.action === "archive") {
    announcement.status = "ARCHIVED";
    announcement.updatedAt = now.toISOString();
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: announcement.organizationId, action: "ANNOUNCEMENT_ARCHIVED", resourceType: "announcements", resourceId: announcement.id, details: { title: announcement.title } });
    return NextResponse.json({ announcement });
  }
  if (announcement.status === "ARCHIVED") return NextResponse.json({ error: "ANNOUNCEMENT_ARCHIVED" }, { status: 409 });
  if (announcement.status === "PUBLISHED") return NextResponse.json({ error: "ANNOUNCEMENT_ALREADY_PUBLISHED" }, { status: 409 });
  announcement.status = "PUBLISHED";
  announcement.scheduledAt = null;
  announcement.publishedAt = now.toISOString();
  announcement.updatedAt = now.toISOString();
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: announcement.organizationId, action: "ANNOUNCEMENT_PUBLISHED", resourceType: "announcements", resourceId: announcement.id, details: { targetScope: announcement.targetScope } });
  deliverAnnouncement(store, announcement);
  return NextResponse.json({ announcement });
}
