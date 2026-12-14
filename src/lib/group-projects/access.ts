import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/auth/session";
import type { DemoGroupProject, DemoProjectGroup, DemoStore } from "@/lib/demo/types";

type Context = ServerAuthContext | null;

function userFor(context: Context, store: DemoStore) {
  return context ? store.users.find((item) => item.id === context.userId) ?? null : null;
}

export function groupForUser(store: DemoStore, projectId: string, userId: string): DemoProjectGroup | null {
  return store.projectGroups.find((group) => group.projectId === projectId && group.memberUserIds.includes(userId)) ?? null;
}

function eligibleOrganizationIds(context: Context, store: DemoStore, project: DemoGroupProject) {
  if (!context) return [];
  if (context.primaryRole === "SUPER_ADMIN") return project.organizationIds;
  const user = userFor(context, store);
  if (!user) return [];
  if (context.primaryRole === "STUDENT") {
    const enrollment = store.enrollments.find((item) => item.studentId === user.id && item.courseId === project.courseId && item.batchId === project.batchId && item.status === "ACTIVE");
    const organizationId = enrollment?.organizationId ?? user.organizationId;
    return organizationId && project.organizationIds.includes(organizationId) ? [organizationId] : [];
  }
  if (context.primaryRole === "TEACHER") {
    const batch = store.batches.find((item) => item.id === project.batchId && item.status === "ACTIVE");
    return batch?.teacherIds.includes(user.id) ? project.organizationIds : [];
  }
  const roleOrganizationIds = context.assignedRoles.filter((item) => item.roleCode === context.primaryRole).map((item) => item.organizationId);
  const organizationId = user.organizationId ?? roleOrganizationIds[0] ?? null;
  return organizationId && project.organizationIds.includes(organizationId) ? [organizationId] : [];
}

export function canViewGroupProject(context: Context, store: DemoStore, project: DemoGroupProject) {
  if (!context) return false;
  const user = userFor(context, store);
  const batch = store.batches.find((item) => item.id === project.batchId && item.courseId === project.courseId && item.status === "ACTIVE");
  if (!user || !batch || user.accountStatus !== "ACTIVE" || !user.emailVerified) return false;
  if (context.primaryRole === "STUDENT" && (project.status === "DRAFT" || !groupForUser(store, project.id, user.id))) return false;
  const enrollment = context.primaryRole === "STUDENT" ? store.enrollments.some((item) => item.studentId === user.id && item.courseId === project.courseId && item.batchId === project.batchId && item.status === "ACTIVE") : undefined;
  const assigned = context.primaryRole === "TEACHER" ? batch.teacherIds.includes(user.id) : undefined;
  return eligibleOrganizationIds(context, store, project).some((organizationId) => authorizeAction(context, "group_projects.view", { organizationId, studentEnrolled: enrollment, teacherBatchAssigned: assigned }).allowed);
}

export function canManageGroupProject(context: Context, store: DemoStore, project: DemoGroupProject) {
  if (!context || context.primaryRole === "STUDENT" || !canViewGroupProject(context, store, project)) return false;
  const batch = store.batches.find((item) => item.id === project.batchId);
  const assigned = context.primaryRole === "TEACHER" ? Boolean(batch?.teacherIds.includes(context.userId)) : undefined;
  return eligibleOrganizationIds(context, store, project).some((organizationId) => authorizeAction(context, "group_projects.manage", { organizationId, teacherBatchAssigned: assigned }).allowed);
}

export function canGradeGroupProject(context: Context, store: DemoStore, project: DemoGroupProject) {
  if (!context || context.primaryRole === "STUDENT" || !canViewGroupProject(context, store, project)) return false;
  const batch = store.batches.find((item) => item.id === project.batchId);
  const assigned = context.primaryRole === "TEACHER" ? Boolean(batch?.teacherIds.includes(context.userId)) : undefined;
  return eligibleOrganizationIds(context, store, project).some((organizationId) => authorizeAction(context, "group_projects.grade", { organizationId, teacherBatchAssigned: assigned }).allowed);
}

export function canContributeToGroupProject(context: Context, store: DemoStore, project: DemoGroupProject) {
  if (!context || context.primaryRole !== "STUDENT" || !canViewGroupProject(context, store, project)) return false;
  return eligibleOrganizationIds(context, store, project).some((organizationId) => authorizeAction(context, "group_projects.contribute", { organizationId, studentEnrolled: true }).allowed);
}
