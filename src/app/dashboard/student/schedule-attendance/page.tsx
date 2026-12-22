import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { StudentScheduleAttendanceHub } from "@/components/dashboard/student/StudentScheduleAttendanceHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentScheduleAttendancePage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;

  return (
    <AppShell
      roleLabel="Student Schedule & Attendance"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard/student" },
        { label: "Schedule & Attendance" },
      ]}
      isDemoMode={context.mode === "demo_mock"}
    >
      <StudentScheduleAttendanceHub />
    </AppShell>
  );
}
