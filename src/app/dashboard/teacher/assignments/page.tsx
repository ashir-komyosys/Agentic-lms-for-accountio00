import { TeacherCourseworkHub } from "@/components/dashboard/teacher/TeacherCourseworkHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type CourseworkTab = "assignments" | "quizzes";
const validTabs = new Set<CourseworkTab>(["assignments", "quizzes"]);

export default async function TeacherAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const params = await searchParams;
  const tab: CourseworkTab = validTabs.has(params.tab as CourseworkTab)
    ? (params.tab as CourseworkTab)
    : "assignments";

  return <TeacherCourseworkHub initialTab={tab} />;
}
