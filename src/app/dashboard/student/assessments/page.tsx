import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { StudentAssessmentsHub } from "@/components/dashboard/student/StudentAssessmentsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentAssessmentsPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;

  return (
    <AppShell
      roleLabel="Student Assessments"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/student" }, { label: "Assessments" }]}
      isDemoMode={context.mode === "demo_mock"}
    >
      <StudentAssessmentsHub />
    </AppShell>
  );
}
