import { AdminResearchHub } from "@/components/dashboard/admin/AdminResearchHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type ResearchTab = "research" | "collaboration" | "portfolios";
const validTabs = new Set<ResearchTab>(["research", "collaboration", "portfolios"]);

export default async function AdminResearchPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const params = await searchParams;
  const tab: ResearchTab = validTabs.has(params.tab as ResearchTab)
    ? (params.tab as ResearchTab)
    : "research";

  return <AdminResearchHub initialTab={tab} />;
}
