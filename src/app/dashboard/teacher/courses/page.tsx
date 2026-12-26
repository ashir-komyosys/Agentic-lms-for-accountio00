import { TeacherCoursesHub } from "@/components/dashboard/teacher/TeacherCoursesHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type CoursesTab = "courses" | "resources" | "collaboration";
const validTabs = new Set<CoursesTab>(["courses", "resources", "collaboration"]);

export default async function TeacherCoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const params = await searchParams;
  const tab: CoursesTab = validTabs.has(params.tab as CoursesTab)
    ? (params.tab as CoursesTab)
    : "courses";

  return <TeacherCoursesHub initialTab={tab} />;
}
