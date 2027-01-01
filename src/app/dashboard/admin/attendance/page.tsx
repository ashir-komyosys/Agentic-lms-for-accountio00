import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV } from "@/components/layout/RoleNav";
import { AdminAttendanceHub } from "@/components/dashboard/admin/AdminAttendanceHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function AdminAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const sp = await searchParams;
  const initialTab = sp.tab === "timetable" ? "timetable" : "attendance";

  return (
    <AppShell
      roleLabel="Accountio Admin · Timetable & Attendance"
      roleCode="ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={context.assignedRoles.find((item) => item.roleCode === "ADMIN")?.organizationName}
      navGroups={ADMIN_NAV}
      isDemoMode={context.mode === "demo_mock"}
      breadcrumbs={[{ label: "Accountio Admin" }, { label: "Timetable & Attendance" }]}
    >
      <AdminAttendanceHub initialTab={initialTab} />
    </AppShell>
  );
}
