import { AppShell } from "@/components/layout/AppShell";
import { ORG_NAV } from "@/components/layout/RoleNav";
import { OrgSettingsHub } from "@/components/dashboard/organization/OrgSettingsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function OrganizationSettingsPage() {
  const guard = await requireRoleWorkspace(["ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  const orgRole = context.assignedRoles.find(
    (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
  );

  return (
    <AppShell
      roleLabel="Organization Coordinator"
      roleCode="ORGANIZATION_COORDINATOR"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={orgRole?.organizationName ?? null}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={ORG_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/organization" }, { label: "Settings & Support" }]}
    >
      <OrgSettingsHub />
    </AppShell>
  );
}
