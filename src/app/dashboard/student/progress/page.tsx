import { authorizeAction } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { StudentProgressHub } from "@/components/dashboard/student/StudentProgressHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentProgressPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;

  const canReports = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "reports.export", { organizationId, studentEnrolled: true }).allowed
  );
  const canPortfolio = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "portfolios.manage", { organizationId, studentEnrolled: true }).allowed
  );

  return (
    <AppShell
      roleLabel="Student Progress"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/student" }, { label: "My Progress" }]}
      isDemoMode={context.mode === "demo_mock"}
    >
      <StudentProgressHub
        isDemoMode={context.mode === "demo_mock"}
        canReports={canReports}
        canPortfolio={canPortfolio}
      />
    </AppShell>
  );
}
