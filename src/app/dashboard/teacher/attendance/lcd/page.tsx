import { requireRoleWorkspace } from "@/lib/auth/guard";
import AttendancePresentation from "@/app/dashboard/teacher/attendance/lcd/AttendancePresentation";

export default async function AttendanceLcdPage({ searchParams }: { searchParams: Promise<{ sessionId?: string }> }) {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { sessionId = "" } = await searchParams;
  if (!sessionId) return <main className="p-10 text-center">Choose a class session first.</main>;
  return <AttendancePresentation sessionId={sessionId}/>;
}
