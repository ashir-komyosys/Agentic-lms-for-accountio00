import { redirect } from "next/navigation";
import { authorizeAction } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { LearningPathWorkspace } from "@/app/dashboard/student/learning-path/LearningPathWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentLearningPathPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  if (context.primaryRole === "STUDENT" && !context.assignedRoles.some(({ organizationId }) =>
    authorizeAction(context, "courses.read", { organizationId, studentEnrolled: true }).allowed
  )) redirect("/dashboard/student");

  return <AppShell
    roleLabel="Student Learning Workspace"
    roleCode="STUDENT"
    userName={context.fullName}
    userEmail={context.email}
    navGroups={STUDENT_NAV}
    breadcrumbs={[{ label: "Student" }, { label: "Learning Roadmap" }]}
    isDemoMode={context.mode === "demo_mock"}
  >
    <LearningPathWorkspace />
  </AppShell>;
}
