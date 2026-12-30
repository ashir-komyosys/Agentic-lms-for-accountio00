import { requireRoleWorkspace } from "@/lib/auth/guard";
import AttendancePresentation from "@/app/dashboard/teacher/attendance/lcd/AttendancePresentation";

export default async function AttendanceLcdSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const guard = await requireRoleWorkspace(["TEACHER", "SUPER_ADMIN", "ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { sessionId } = await params;
  if (!sessionId) {
    return <main className="p-10 text-center text-sm">Choose a class session first.</main>;
  }
  return <AttendancePresentation sessionId={sessionId} />;
}
