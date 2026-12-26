import { AppShell } from "@/components/layout/AppShell";
import { ORG_NAV } from "@/components/layout/RoleNav";
import { OrgReportsHub } from "@/components/dashboard/organization/OrgReportsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";

export default async function OrganizationReportsPage() {
  const guard = await requireRoleWorkspace(["ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  const orgRole = context.assignedRoles.find(
    (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
  );
  const orgId = orgRole?.organizationId ?? null;

  const canExportReports = authorizeAction(context, "reports.export", { organizationId: orgId }).allowed;
  const canDistributeCerts = authorizeAction(context, "certificates.distribute", { organizationId: orgId }).allowed;

  return (
    <AppShell
      roleLabel="Organization Coordinator"
      roleCode="ORGANIZATION_COORDINATOR"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={orgRole?.organizationName ?? null}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={ORG_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/organization" }, { label: "Reports & Certificates" }]}
    >
      <OrgReportsHub
        isDemoMode={context.mode === "demo_mock"}
        canExportReports={canExportReports}
        canDistributeCerts={canDistributeCerts}
      />
    </AppShell>
  );
}
