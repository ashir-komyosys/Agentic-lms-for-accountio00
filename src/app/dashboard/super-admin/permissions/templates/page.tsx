import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { PermissionTemplatesPanel } from "@/components/dashboard/PermissionTemplatesPanel";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function PermissionTemplatesPage() {
  const access = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in access) return access.unconfigured;
  const { context } = access;
  return (
    <AppShell
      roleLabel="Super Admin · Permission Templates"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[
        { label: "Super Admin", href: "/dashboard/super-admin" },
        { label: "Users & Access", href: "/dashboard/super-admin/users?tab=roles" },
        { label: "Templates" },
      ]}
    >
      <PermissionTemplatesPanel />
    </AppShell>
  );
}
