import { AnnouncementsWorkspace } from "@/app/dashboard/shared/AnnouncementsWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type WorkspaceRole = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
const navByRole = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };
const roleName = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student" };

export async function RoleAnnouncementsPage({ role }: { role: WorkspaceRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  return <AppShell roleLabel={`${roleName[role]} · Announcements`} roleCode={role} userName={context.fullName} userEmail={context.email} organizationName={context.assignedRoles.find((item) => item.roleCode === role)?.organizationName} navGroups={navByRole[role]} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: roleName[role] }, { label: "Announcements" }]}><AnnouncementsWorkspace role={role}/></AppShell>;
}
