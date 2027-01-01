import { redirect } from "next/navigation";
import { OrganizationsWorkspace } from "@/app/dashboard/shared/OrganizationsWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";
import { canReadOrganizationDirectory } from "@/lib/supabase/organizations";

export default async function OrganizationsPage() {
  const guard = await requireRoleWorkspace(["ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  if (context.primaryRole === "SUPER_ADMIN") redirect("/dashboard/super-admin/organizations");
  if (context.primaryRole !== "ADMIN" || !canReadOrganizationDirectory(context)) redirect("/dashboard/admin");

  const canManageOrgs =
    authorizeAction(context, "organizations.manage").allowed ||
    authorizeAction(context, "organizations.create").allowed;
  const canDeleteOrgs = authorizeAction(context, "organizations.delete").allowed;

  return (
    <AppShell
      roleLabel="Accountio Admin · Organizations"
      roleCode="ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={ADMIN_NAV}
      isDemoMode={context.mode === "demo_mock"}
      breadcrumbs={[{ label: "Accountio Admin" }, { label: "Organizations" }]}
    >
      <OrganizationsWorkspace mode={context.mode} readOnly={!canManageOrgs} canDelete={canDeleteOrgs} />
    </AppShell>
  );
}
