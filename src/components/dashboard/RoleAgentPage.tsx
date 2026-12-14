import { AgentWorkspace } from "@/app/dashboard/shared/AgentWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import type { AppRoleCode } from "@/types/domain";

type AgentRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
const navByRole = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };
const roleName: Record<AgentRole, string> = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student" };

export async function RoleAgentPage({ role }: { role: AgentRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  return <AppShell roleLabel={`${roleName[role]} Assistant`} roleCode={role} userName={context.fullName} userEmail={context.email} organizationName={context.assignedRoles.find((item) => item.roleCode === role)?.organizationName} navGroups={navByRole[role]} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: roleName[role] }, { label: "AI Assistant" }]}><AgentWorkspace role={role}/></AppShell>;
}
