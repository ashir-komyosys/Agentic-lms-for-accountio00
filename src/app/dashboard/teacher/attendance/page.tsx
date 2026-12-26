import { TeacherScheduleAttendanceHub } from "@/components/dashboard/teacher/TeacherScheduleAttendanceHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type AttendanceTab = "attendance" | "timetable";
const validTabs = new Set<AttendanceTab>(["attendance", "timetable"]);

export default async function TeacherAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const params = await searchParams;
  const tab: AttendanceTab = validTabs.has(params.tab as AttendanceTab)
    ? (params.tab as AttendanceTab)
    : "attendance";

  return <TeacherScheduleAttendanceHub initialTab={tab} />;
}
