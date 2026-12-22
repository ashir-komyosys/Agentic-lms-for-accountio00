import { redirect } from "next/navigation";
import { authorizeAction } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { StudentLearningHub } from "@/components/dashboard/student/StudentLearningHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentLearningPathPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;

  if (
    context.primaryRole === "STUDENT" &&
    !context.assignedRoles.some(
      ({ organizationId }) =>
        authorizeAction(context, "courses.read", { organizationId, studentEnrolled: true }).allowed
    )
  ) {
    redirect("/dashboard/student");
  }

  const canGroupProjects = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "group_projects.view", { organizationId, studentEnrolled: true }).allowed
  );
  const canResearch = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "research.contribute", { organizationId, studentEnrolled: true }).allowed
  );
  const canDiscussions = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "discussions.view", { organizationId, studentEnrolled: true }).allowed
  );

  return (
    <AppShell
      roleLabel="Student Learning Workspace"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/student" }, { label: "My Learning" }]}
      isDemoMode={context.mode === "demo_mock"}
    >
      <StudentLearningHub
        canGroupProjects={canGroupProjects}
        canResearch={canResearch}
        canDiscussions={canDiscussions}
      />
    </AppShell>
  );
}
