import { AdminAcademicsHub } from "@/components/dashboard/admin/AdminAcademicsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type AcademicsTab = "courses" | "batches" | "enrollments" | "assignments" | "quizzes" | "schedule" | "resources";
const validTabs = new Set<AcademicsTab>(["courses", "batches", "enrollments", "assignments", "quizzes", "schedule", "resources"]);

export default async function AdminAcademicsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const params = await searchParams;
  const tab: AcademicsTab = validTabs.has(params.tab as AcademicsTab)
    ? (params.tab as AcademicsTab)
    : "courses";

  return <AdminAcademicsHub initialTab={tab} />;
}
