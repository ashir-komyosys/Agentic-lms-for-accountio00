import { authorizeAction } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { StudentProjectsHub } from "@/components/dashboard/student/StudentProjectsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentProjectsPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;

  const canGroupProjects = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "group_projects.view", { organizationId, studentEnrolled: true }).allowed
  );
  const canResearch = context.assignedRoles.some(
    ({ organizationId }) =>
      authorizeAction(context, "research.contribute", { organizationId, studentEnrolled: true }).allowed
  );

  return (
    <AppShell
      roleLabel="Student Projects Workspace"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/student" }, { label: "My Projects" }]}
      isDemoMode={context.mode === "demo_mock"}
    >
      <StudentProjectsHub
        canGroupProjects={canGroupProjects}
        canResearch={canResearch}
      />
    </AppShell>
  );
}
