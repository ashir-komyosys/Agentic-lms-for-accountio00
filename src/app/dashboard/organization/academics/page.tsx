import { AppShell } from "@/components/layout/AppShell";
import { ORG_NAV } from "@/components/layout/RoleNav";
import { OrgAcademicsHub } from "@/components/dashboard/organization/OrgAcademicsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";

export default async function OrganizationAcademicsPage() {
  const guard = await requireRoleWorkspace(["ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  const orgRole = context.assignedRoles.find(
    (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
  );
  const orgId = orgRole?.organizationId ?? null;

  const canResearch = authorizeAction(context, "research.manage", { organizationId: orgId }).allowed;
  const canGroupProjects = authorizeAction(context, "group_projects.view", { organizationId: orgId }).allowed;
  const canDiscussions = authorizeAction(context, "discussions.view", { organizationId: orgId }).allowed;
  const canPortfolios = authorizeAction(context, "portfolios.review", { organizationId: orgId }).allowed;

  return (
    <AppShell
      roleLabel="Organization Coordinator"
      roleCode="ORGANIZATION_COORDINATOR"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={orgRole?.organizationName ?? null}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={ORG_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/organization" }, { label: "Academic Progress" }]}
    >
      <OrgAcademicsHub
        canResearch={canResearch}
        canGroupProjects={canGroupProjects}
        canDiscussions={canDiscussions}
        canPortfolios={canPortfolios}
      />
    </AppShell>
  );
}
