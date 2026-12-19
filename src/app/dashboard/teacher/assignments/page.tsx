import { requireRoleWorkspace } from "@/lib/auth/guard";
import { AppShell } from "@/components/layout/AppShell";
import { TEACHER_NAV } from "@/components/layout/RoleNav";
import TeacherAssignments from "./TeacherAssignments";

export default async function Page() {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const demo = context.mode === "demo_mock";
  return <AppShell roleLabel="Teacher Workspace · Assignments" roleCode="TEACHER" userName={context.fullName} userEmail={context.email} isDemoMode={demo} navGroups={TEACHER_NAV} breadcrumbs={[{ label: "Teacher", href: "/dashboard/teacher" }, { label: "Assignments" }]}>
    {demo ? <TeacherAssignments key={context.userId} /> : <p>Assignment uploads and grading are unavailable until private storage and submission processing are connected.</p>}
  </AppShell>;
}
