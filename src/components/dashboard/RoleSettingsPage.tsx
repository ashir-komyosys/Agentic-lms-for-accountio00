import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { UserSettingsWorkspace } from "@/components/dashboard/UserSettingsWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import type { AppRoleCode } from "@/types/domain";

type SettingsRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
const navByRole = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };
const roleName: Record<SettingsRole, string> = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization Coordinator", TEACHER: "Teacher", STUDENT: "Student" };

export async function RoleSettingsPage({ role }: { role: SettingsRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const organizationName = context.assignedRoles.find((assignedRole) => assignedRole.roleCode === role)?.organizationName ?? null;
  return (
    <AppShell
      roleLabel={`${roleName[role]} Workspace`}
      roleCode={role}
      userName={context.fullName}
      userEmail={context.email}
      organizationName={organizationName}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={navByRole[role]}
      breadcrumbs={[{ label: roleName[role] }, { label: "Profile & Settings" }]}
    >
      <UserSettingsWorkspace roleLabel={roleName[role]} />
    </AppShell>
  );
}
