import { PortfolioWorkspace } from "@/components/dashboard/PortfolioWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction, getRoleDashboardPath } from "@/lib/auth/session";
import { getDemoStore, getDemoUserOrganizationIds } from "@/lib/demo/store";
import { redirect } from "next/navigation";
import type { AppRoleCode } from "@/types/domain";

type PortfolioRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
const navByRole = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };
const roleName: Record<PortfolioRole, string> = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student" };

export async function RolePortfolioPage({ role }: { role: PortfolioRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const permission = role === "STUDENT" ? "portfolios.manage" : "portfolios.review";
  const demoUser = context.mode === "demo_mock" ? getDemoStore().users.find((item) => item.id === context.userId) : null;
  const organizationIds = demoUser ? getDemoUserOrganizationIds(getDemoStore(), demoUser) : context.assignedRoles.filter((item) => item.roleCode === role).map((item) => item.organizationId).filter((id): id is string => Boolean(id));
  const targets = organizationIds.length ? organizationIds : [null];
  if (!targets.some((organizationId) => authorizeAction(context, permission, { organizationId }).allowed)) redirect(getRoleDashboardPath(context.primaryRole));
  return <AppShell roleLabel={`${roleName[role]} · Portfolio`} roleCode={role} userName={context.fullName} userEmail={context.email} organizationName={context.assignedRoles.find((item) => item.roleCode === role)?.organizationName} navGroups={navByRole[role]} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: roleName[role] }, { label: role === "STUDENT" ? "My Portfolio" : "Student Portfolios" }]}><PortfolioWorkspace role={role}/></AppShell>;
}
