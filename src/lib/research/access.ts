import type { ServerAuthContext } from "@/lib/auth/session";
import type { DemoResearchContribution, DemoResearchTask, DemoStore } from "@/lib/demo/types";
import { authorizeAction } from "@/lib/auth/session";

function organizationScopes(context: ServerAuthContext, store: DemoStore) {
  const scopes = new Set<string>();
  const user = store.users.find((item) => item.id === context.userId);
  if (user?.organizationId) scopes.add(user.organizationId);
  for (const role of context.assignedRoles) {
    if (role.organizationId) scopes.add(role.organizationId);
  }
  return scopes;
}

function hasOrganizationScope(context: ServerAuthContext, store: DemoStore, organizationId: string | null) {
  if (context.primaryRole === "SUPER_ADMIN") return true;
  const scopes = organizationScopes(context, store);
  if (context.primaryRole === "ADMIN" && scopes.size === 0) return true;
  return Boolean(organizationId && scopes.has(organizationId));
}

export function canManageResearchOrganization(
  context: ServerAuthContext,
  store: DemoStore,
  organizationId: string | null,
) {
  if (!["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole)) return false;
  if (!authorizeAction(context, "research.manage", { organizationId }).allowed) return false;
  if (context.primaryRole === "SUPER_ADMIN") return true;
  const scopes = organizationScopes(context, store);
  if (context.primaryRole === "ADMIN" && scopes.size === 0) return true;
  return Boolean(organizationId && scopes.has(organizationId));
}

export function canReviewResearchTask(
  context: ServerAuthContext,
  store: DemoStore,
  task: DemoResearchTask,
) {
  if (!authorizeAction(context, "research.review", { organizationId: task.organizationId }).allowed) return false;
  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (context.primaryRole === "TEACHER") return task.reviewerIds.includes(context.userId);
  return ["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole) && hasOrganizationScope(context, store, task.organizationId);
}

export function canViewResearchTask(
  context: ServerAuthContext,
  store: DemoStore,
  task: DemoResearchTask,
) {
  if (canManageResearchOrganization(context, store, task.organizationId)) return true;
  if (canReviewResearchTask(context, store, task)) return true;
  if (context.primaryRole !== "STUDENT" || task.status !== "OPEN") return false;
  const user = store.users.find((item) => item.id === context.userId);
  return Boolean(user?.organizationId && user.organizationId === task.organizationId &&
    authorizeAction(context, "research.contribute", { organizationId: task.organizationId }).allowed);
}

export function canViewResearchContribution(
  context: ServerAuthContext,
  store: DemoStore,
  contribution: DemoResearchContribution,
) {
  if (context.primaryRole === "STUDENT") return contribution.contributorId === context.userId && authorizeAction(context, "research.contribute", { organizationId: contribution.organizationId }).allowed;
  if (context.primaryRole === "SUPER_ADMIN") return authorizeAction(context, "research.manage", { organizationId: contribution.organizationId }).allowed || authorizeAction(context, "research.review", { organizationId: contribution.organizationId }).allowed;
  if (context.primaryRole === "TEACHER") {
    const task = store.researchTasks.find((item) => item.id === contribution.taskId);
    return Boolean(task && task.reviewerIds.includes(context.userId) && canReviewResearchTask(context, store, task));
  }
  if (!["ADMIN", "ORGANIZATION_COORDINATOR"].includes(context.primaryRole)) return false;
  return Boolean(contribution.organizationId && hasOrganizationScope(context, store, contribution.organizationId) && (
    authorizeAction(context, "research.manage", { organizationId: contribution.organizationId }).allowed ||
    authorizeAction(context, "research.review", { organizationId: contribution.organizationId }).allowed
  ));
}

export function canAuthorizeResearchUsage(
  context: ServerAuthContext,
  store: DemoStore,
  organizationId: string | null,
) {
  if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole)) return false;
  if (!authorizeAction(context, "research.usage.authorize", { organizationId }).allowed) return false;
  if (context.primaryRole === "SUPER_ADMIN") return true;
  const scopes = organizationScopes(context, store);
  return scopes.size === 0 || Boolean(organizationId && scopes.has(organizationId));
}
