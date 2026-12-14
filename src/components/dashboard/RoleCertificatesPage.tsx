import { CertificatesWorkspace } from "@/app/dashboard/shared/CertificatesWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, STUDENT_NAV, SUPER_ADMIN_NAV, TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type CertificatesRole = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
const navByRole: Record<CertificatesRole, typeof TEACHER_NAV> = { SUPER_ADMIN: SUPER_ADMIN_NAV, ADMIN: ADMIN_NAV, ORGANIZATION_COORDINATOR: ORG_NAV, TEACHER: TEACHER_NAV, STUDENT: STUDENT_NAV };

export async function RoleCertificatesPage({ role }: { role: CertificatesRole }) {
  const guard = await requireRoleWorkspace([role]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const roleName = role === "SUPER_ADMIN" ? "Super Admin" : role === "ADMIN" ? "Admin" : role === "ORGANIZATION_COORDINATOR" ? "Organization Coordinator" : role === "TEACHER" ? "Teacher" : "Student";
  return <AppShell roleLabel={`${roleName} Certificates`} roleCode={role} userName={context.fullName} userEmail={context.email} organizationName={context.assignedRoles.find((item) => item.roleCode === role)?.organizationName} navGroups={navByRole[role]} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: roleName }, { label: "Certificates" }]}><CertificatesWorkspace role={role}/></AppShell>;
}
