import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { SuperAdminResearchWorkspace } from "@/components/dashboard/SuperAdminResearchWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";

type Tab = "projects" | "tasks" | "contributions" | "tutor" | "settings";
const validTabs = new Set<Tab>(["projects", "tasks", "contributions", "tutor", "settings"]);

export default async function SuperAdminResearchPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const params = await searchParams;
  const tab: Tab = validTabs.has(params.tab as Tab) ? (params.tab as Tab) : "projects";

  return (
    <AppShell
      roleLabel="Super Admin · Research & AI"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Research & AI" }]}
    >
      <SuperAdminResearchWorkspace mode={context.mode} initialTab={tab} />
    </AppShell>
  );
}
