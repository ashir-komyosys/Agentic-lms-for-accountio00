import { AdminReportsHub } from "@/components/dashboard/admin/AdminReportsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type ReportsTab = "reports" | "certificates" | "announcements";
const validTabs = new Set<ReportsTab>(["reports", "certificates", "announcements"]);

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const params = await searchParams;
  const tab: ReportsTab = validTabs.has(params.tab as ReportsTab)
    ? (params.tab as ReportsTab)
    : "reports";

  return <AdminReportsHub initialTab={tab} />;
}
