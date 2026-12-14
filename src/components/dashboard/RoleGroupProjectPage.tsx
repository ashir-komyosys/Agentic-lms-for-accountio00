import { GroupProjectWorkspace } from "@/components/dashboard/GroupProjectWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction, getRoleDashboardPath } from "@/lib/auth/session";
import { getDemoStore, getDemoUserOrganizationIds } from "@/lib/demo/store";
import type { AppRoleCode } from "@/types/domain";
import { redirect } from "next/navigation";

type WorkspaceRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
const navByRole = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };
const roleName: Record<WorkspaceRole, string> = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student" };

export async function RoleGroupProjectPage({ role }: { role: WorkspaceRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const demoUser = context.mode === "demo_mock" ? getDemoStore().users.find((item) => item.id === context.userId) : null;
  const organizationIds = demoUser ? getDemoUserOrganizationIds(getDemoStore(), demoUser) : context.assignedRoles.filter((item) => item.roleCode === role).map((item) => item.organizationId).filter((id): id is string => Boolean(id));
  const targets = organizationIds.length ? organizationIds : [null];
  if (!targets.some((organizationId) => authorizeAction(context, "group_projects.view", { organizationId }).allowed)) redirect(getRoleDashboardPath(context.primaryRole));
  return <AppShell roleLabel={`${roleName[role]} · Group Projects`} roleCode={role} userName={context.fullName} userEmail={context.email} organizationName={context.assignedRoles.find((item) => item.roleCode === role)?.organizationName} navGroups={navByRole[role]} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: roleName[role] }, { label: "Group Projects" }]}><GroupProjectWorkspace role={role}/></AppShell>;
}
