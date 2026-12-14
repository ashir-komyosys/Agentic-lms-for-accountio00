import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeDemoUser } from "@/lib/demo/store";
import type { DemoDiscussionTopic, DemoStore } from "@/lib/demo/types";

type DiscussionContext = ServerAuthContext | null;

function userFor(context: DiscussionContext, store: DemoStore) {
  return context ? store.users.find((user) => user.id === context.userId) ?? null : null;
}

export function discussionScope(store: DemoStore, userId: string, courseId: string, batchId: string | null, organizationId: string | null) {
  const batch = batchId ? store.batches.find((item) => item.id === batchId && item.courseId === courseId && item.status === "ACTIVE") : null;
  if (batchId && !batch) return null;
  const organization = organizationId ?? batch?.organizationIds[0] ?? null;
  if (!organization || batch && !batch.organizationIds.includes(organization)) return null;
  if (!batch && !store.batches.some((item) => item.status === "ACTIVE" && item.courseId === courseId && item.organizationIds.includes(organization))) return null;
  return { batch, organizationId: organization };
}

export function canAccessDiscussionScope(context: DiscussionContext, store: DemoStore, courseId: string, batchId: string | null, organizationId: string | null, permission = "discussions.view") {
  const user = userFor(context, store);
  const scope = discussionScope(store, user?.id ?? "", courseId, batchId, organizationId);
  if (!context || !user || user.accountStatus !== "ACTIVE" || !user.emailVerified || !scope) return false;
  const course = store.courses.find((item) => item.id === courseId);
  if (!course) return false;

  let studentEnrolled = false;
  let teacherBatchAssigned = false;
  if (context.primaryRole === "STUDENT") {
    studentEnrolled = store.enrollments.some((item) => item.studentId === user.id && item.courseId === courseId
      && ["ACTIVE", "COMPLETED"].includes(item.status) && item.organizationId === scope.organizationId
      && (!batchId || item.batchId === batchId));
    if (!studentEnrolled) return false;
  } else if (context.primaryRole === "TEACHER") {
    teacherBatchAssigned = store.batches.some((item) => item.status === "ACTIVE" && item.courseId === courseId
      && item.organizationIds.includes(scope.organizationId) && item.teacherIds.includes(user.id)
      && (!batchId || item.id === batchId));
    if (!teacherBatchAssigned) return false;
  } else if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
    if (user.organizationId !== scope.organizationId || !store.organizations.some((item) => item.id === scope.organizationId && item.status === "ACTIVE")) return false;
  } else if (context.primaryRole === "ADMIN") {
    if (user.organizationId && user.organizationId !== scope.organizationId) return false;
  } else if (context.primaryRole !== "SUPER_ADMIN") return false;

  return authorizeDemoUser(store, user, permission, scope.organizationId, { studentEnrolled, teacherBatchAssigned }).allowed;
}

export function canViewDiscussion(context: DiscussionContext, store: DemoStore, topic: DemoDiscussionTopic) {
  return canAccessDiscussionScope(context, store, topic.courseId, topic.batchId, topic.organizationId, "discussions.view");
}

export function canModerateDiscussion(context: DiscussionContext, store: DemoStore, topic: DemoDiscussionTopic) {
  return canAccessDiscussionScope(context, store, topic.courseId, topic.batchId, topic.organizationId, "discussions.moderate");
}

export function canCreateDiscussion(context: DiscussionContext, store: DemoStore, courseId: string, batchId: string | null, organizationId: string | null) {
  return canAccessDiscussionScope(context, store, courseId, batchId, organizationId, "discussions.create");
}

export function canReplyToDiscussion(context: DiscussionContext, store: DemoStore, topic: DemoDiscussionTopic) {
  return canAccessDiscussionScope(context, store, topic.courseId, topic.batchId, topic.organizationId, "discussions.reply");
}
