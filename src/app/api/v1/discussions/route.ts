import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, getDemoStore, getDemoUserOrganizationIds, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { canAccessDiscussionScope, canCreateDiscussion, canModerateDiscussion, canReplyToDiscussion, canViewDiscussion } from "@/lib/discussions/access";
import { getSupabaseDiscussions, postSupabaseDiscussion } from "@/lib/discussions/supabase";
import type { DemoDiscussionTopic, DemoStore } from "@/lib/demo/types";

export const runtime = "nodejs";

const createSchema = z.object({
  action: z.literal("create"),
  courseId: z.string().min(1),
  organizationId: z.string().min(1),
  batchId: z.string().nullable().default(null),
  lectureId: z.string().nullable().default(null),
  title: z.string().trim().min(6).max(160),
  body: z.string().trim().min(20).max(4000),
});
const replySchema = z.object({ action: z.literal("reply"), topicId: z.string().min(1), body: z.string().trim().min(2).max(3000) });
const moderateSchema = z.object({ action: z.literal("moderate"), topicId: z.string().min(1), operation: z.enum(["pin", "unpin", "resolve", "reopen", "archive"]) });
const reportSchema = z.object({ action: z.literal("report"), topicId: z.string().min(1), replyId: z.string().nullable().default(null), reason: z.string().trim().min(8).max(500) });
const resolveReportSchema = z.object({ action: z.literal("resolve_report"), reportId: z.string().min(1), decision: z.enum(["dismiss", "action"]), note: z.string().trim().max(500).default("") });
const schema = z.discriminatedUnion("action", [createSchema, replySchema, moderateSchema, reportSchema, resolveReportSchema]);

async function authorizedContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
    }
    return { context, response: null };
  }
  if (!isDemoModeRuntimeActive()) return { context: null, response: NextResponse.json({ error: "DEMO_WORKFLOW_ONLY" }, { status: 501 }) };
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === context.userId);
  const organizationIds = user ? getDemoUserOrganizationIds(store, user) : [];
  const permissionTargets = organizationIds.length ? organizationIds : [null];
  if (!permissionTargets.some((organizationId) => authorizeAction(context, "discussions.view", { organizationId }).allowed)) {
    return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  return { context, response: null };
}

function publicReply(store: DemoStore, reply: DemoStore["discussionReplies"][number], includeHidden: boolean) {
  return { ...reply, authorName: store.users.find((user) => user.id === reply.authorId)?.fullName ?? "Learner", isHidden: Boolean(reply.isHidden && includeHidden) };
}

function scopeOptions(context: NonNullable<Awaited<ReturnType<typeof authorizedContext>>["context"]>, store: DemoStore) {
  const results = new Map<string, { courseId: string; courseTitle: string; organizationId: string; batchId: string | null; batchName: string }>();
  for (const batch of store.batches.filter((item) => item.status === "ACTIVE")) {
    for (const organizationId of batch.organizationIds) {
      const course = store.courses.find((item) => item.id === batch.courseId);
      if (!course) continue;
      if (canAccessDiscussionScope(context, store, course.id, null, organizationId, "discussions.create")) {
        results.set(`${course.id}:${organizationId}:course`, { courseId: course.id, courseTitle: course.title, organizationId, batchId: null, batchName: "Course-wide" });
      }
      if (canAccessDiscussionScope(context, store, course.id, batch.id, organizationId, "discussions.create")) {
        results.set(`${course.id}:${organizationId}:${batch.id}`, { courseId: course.id, courseTitle: course.title, organizationId, batchId: batch.id, batchName: batch.name });
      }
    }
  }
  return [...results.values()];
}

function canAccessLecture(store: DemoStore, topic: Pick<DemoDiscussionTopic, "courseId" | "lectureId">) {
  if (!topic.lectureId) return true;
  return store.lectures.some((lecture) => lecture.id === topic.lectureId && lecture.courseId === topic.courseId && lecture.status === "PUBLISHED");
}

function canReportDiscussionContent(
  context: NonNullable<Awaited<ReturnType<typeof authorizedContext>>["context"]>,
  store: DemoStore,
  topic: DemoDiscussionTopic,
  replyId: string | null
) {
  if (topic.status === "ARCHIVED" || !canAccessDiscussionScope(context, store, topic.courseId, topic.batchId, topic.organizationId, "discussions.report")) return false;
  if (replyId) {
    const reply = store.discussionReplies.find((item) => item.id === replyId && item.topicId === topic.id);
    if (!reply || reply.authorId === context.userId) return false;
  } else if (topic.authorId === context.userId) return false;
  return !store.discussionReports.some((report) => report.reportedBy === context.userId && report.topicId === topic.id && report.replyId === replyId && report.status === "OPEN");
}

export async function GET(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  if (context.mode === "supabase") return getSupabaseDiscussions(context, request);
  const store = getDemoStore();
  const params = new URL(request.url).searchParams;
  const search = (params.get("q") ?? "").trim().toLocaleLowerCase();
  const requestedStatus = params.get("status");
  const topics = store.discussionTopics.filter((topic) => canViewDiscussion(context, store, topic)
    && (topic.status !== "ARCHIVED" || canModerateDiscussion(context, store, topic))
    && (!requestedStatus || requestedStatus === "ALL" || topic.status === requestedStatus)
    && (!search || `${topic.title} ${topic.body}`.toLocaleLowerCase().includes(search)))
    .sort((left, right) => Number(right.isPinned) - Number(left.isPinned) || right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, 100)
    .map((topic) => {
      const moderator = canModerateDiscussion(context, store, topic);
      return {
        ...topic,
        authorName: store.users.find((user) => user.id === topic.authorId)?.fullName ?? "Learner",
        canModerate: moderator,
        canReply: topic.status === "OPEN" && canReplyToDiscussion(context, store, topic),
        canReport: canReportDiscussionContent(context, store, topic, null),
        replies: store.discussionReplies.filter((reply) => reply.topicId === topic.id && (!reply.isHidden || moderator)).map((reply) => ({
          ...publicReply(store, reply, moderator),
          canReport: canReportDiscussionContent(context, store, topic, reply.id),
        })),
        reports: moderator ? store.discussionReports.filter((report) => report.topicId === topic.id && report.status === "OPEN").map((report) => ({ ...report, reporterName: store.users.find((user) => user.id === report.reportedBy)?.fullName ?? "User" })) : [],
      };
    });
  const courseIds = new Set(topics.map((topic) => topic.courseId));
  const courses = store.courses.filter((course) => courseIds.has(course.id) || scopeOptions(context, store).some((scope) => scope.courseId === course.id)).map(({ id, title }) => ({ id, title }));
  const lectures = store.lectures.filter((lecture) => courseIds.has(lecture.courseId) && lecture.status === "PUBLISHED").map(({ id, title, courseId }) => ({ id, title, courseId }));
  return NextResponse.json({ mode: "demo_mock", topics, scopes: scopeOptions(context, store), courses, lectures });
}

export async function POST(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 422 });
  if (context.mode === "supabase") return postSupabaseDiscussion(context, parsed.data);
  const input = parsed.data;
  const store = getDemoStore();
  const actor = store.users.find((user) => user.id === context.userId);
  if (!actor) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const now = new Date().toISOString();

  if (input.action === "create") {
    const topicScope = { courseId: input.courseId, batchId: input.batchId, organizationId: input.organizationId, lectureId: input.lectureId };
    if (!canCreateDiscussion(context, store, input.courseId, input.batchId, input.organizationId) || !canAccessLecture(store, topicScope)) return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    const id = crypto.randomUUID();
    const topic: DemoDiscussionTopic = { id, ...topicScope, authorId: context.userId, title: input.title, body: input.body, status: "OPEN", isPinned: false, createdAt: now, updatedAt: now };
    store.discussionTopics.unshift(topic);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: input.organizationId, action: "DISCUSSION_TOPIC_CREATED", resourceType: "discussion_topic", resourceId: id, details: { courseId: topic.courseId, batchId: topic.batchId, lectureId: topic.lectureId } });
    return NextResponse.json({ topic: { ...topic, authorName: actor.fullName, canModerate: canModerateDiscussion(context, store, topic), canReply: true, canReport: false, replies: [], reports: [] } }, { status: 201 });
  }

  if (input.action === "resolve_report") {
    const report = store.discussionReports.find((item) => item.id === input.reportId && item.status === "OPEN");
    const topic = report && store.discussionTopics.find((item) => item.id === report.topicId);
    if (!report || !topic || !canModerateDiscussion(context, store, topic)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    report.status = input.decision === "dismiss" ? "DISMISSED" : "ACTIONED";
    report.reviewedBy = context.userId;
    report.reviewedAt = now;
    report.resolutionNote = input.note || null;
    if (input.decision === "action") {
      const reply = report.replyId && store.discussionReplies.find((item) => item.id === report.replyId);
      if (reply) reply.isHidden = true;
      else topic.status = "ARCHIVED";
      topic.updatedAt = now;
    }
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: topic.organizationId, action: input.decision === "dismiss" ? "DISCUSSION_REPORT_DISMISSED" : "DISCUSSION_REPORT_ACTIONED", resourceType: "discussion_report", resourceId: report.id, details: { topicId: topic.id, replyId: report.replyId, noteProvided: Boolean(input.note) } });
    return NextResponse.json({ report });
  }

  const topic = store.discussionTopics.find((item) => item.id === input.topicId);
  if (!topic || !canViewDiscussion(context, store, topic)) return NextResponse.json({ error: "DISCUSSION_NOT_FOUND" }, { status: 404 });

  if (input.action === "reply") {
    if (topic.status !== "OPEN") return NextResponse.json({ error: "DISCUSSION_CLOSED" }, { status: 409 });
    if (!canReplyToDiscussion(context, store, topic)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const reply = { id: crypto.randomUUID(), topicId: topic.id, authorId: context.userId, body: input.body, isInstructorResponse: context.primaryRole === "TEACHER", isHidden: false, createdAt: now };
    store.discussionReplies.push(reply);
    topic.updatedAt = now;
    const recipients = new Set([topic.authorId, ...store.discussionReplies.filter((item) => item.topicId === topic.id).map((item) => item.authorId)]);
    for (const recipientUserId of recipients) {
      if (recipientUserId === context.userId) continue;
      store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId, category: "DISCUSSION", title: "New course discussion reply", body: `${actor.fullName} replied to “${topic.title}”.`, actionUrl: `/dashboard/${context.primaryRole.toLowerCase().replaceAll("_", "-")}/discussions?topicId=${topic.id}`, isRead: false, readAt: null, createdAt: now });
    }
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: topic.organizationId, action: "DISCUSSION_REPLY_CREATED", resourceType: "discussion_reply", resourceId: reply.id, details: { topicId: topic.id } });
    return NextResponse.json({ reply: publicReply(store, reply, false) }, { status: 201 });
  }

  if (input.action === "report") {
    if (!canAccessDiscussionScope(context, store, topic.courseId, topic.batchId, topic.organizationId, "discussions.report") || topic.status === "ARCHIVED") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const targetReply = input.replyId && store.discussionReplies.find((item) => item.id === input.replyId && item.topicId === topic.id);
    if (input.replyId && (!targetReply || targetReply.authorId === context.userId)) return NextResponse.json({ error: "INVALID_REPORT_TARGET" }, { status: 422 });
    if (!input.replyId && topic.authorId === context.userId) return NextResponse.json({ error: "INVALID_REPORT_TARGET" }, { status: 422 });
    if (store.discussionReports.some((report) => report.reportedBy === context.userId && report.topicId === topic.id && report.replyId === input.replyId && report.status === "OPEN")) return NextResponse.json({ error: "DUPLICATE_REPORT" }, { status: 409 });
    const report = { id: crypto.randomUUID(), topicId: topic.id, replyId: input.replyId, reportedBy: context.userId, reason: input.reason, status: "OPEN" as const, reviewedBy: null, reviewedAt: null, resolutionNote: null, createdAt: now };
    store.discussionReports.unshift(report);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: topic.organizationId, action: "DISCUSSION_CONTENT_REPORTED", resourceType: "discussion_report", resourceId: report.id, details: { topicId: topic.id, replyId: report.replyId } });
    return NextResponse.json({ report: { id: report.id, status: report.status } }, { status: 201 });
  }

  if (!canModerateDiscussion(context, store, topic)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  switch (input.operation) {
    case "pin": topic.isPinned = true; break;
    case "unpin": topic.isPinned = false; break;
    case "resolve": topic.status = "RESOLVED"; break;
    case "reopen": topic.status = "OPEN"; break;
    case "archive": topic.status = "ARCHIVED"; break;
  }
  topic.updatedAt = now;
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: topic.organizationId, action: `DISCUSSION_${input.operation.toUpperCase()}`, resourceType: "discussion_topic", resourceId: topic.id });
  return NextResponse.json({ topic });
}
