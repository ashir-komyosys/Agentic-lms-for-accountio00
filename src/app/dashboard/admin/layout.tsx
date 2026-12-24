import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN", "ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return <>{children}</>;
  const { context } = guard;
  const role = context.primaryRole;
  const navGroups =
    role === "SUPER_ADMIN" ? SUPER_ADMIN_NAV : role === "ADMIN" ? ADMIN_NAV : ORG_NAV;
  const roleLabel =
    role === "SUPER_ADMIN"
      ? "Super Admin"
      : role === "ADMIN"
        ? "Accountio Admin"
        : "Organization Coordinator";
  const organizationName =
    role === "ORGANIZATION_COORDINATOR"
      ? context.assignedRoles.find(
          (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
        )?.organizationName ?? null
      : null;

  return (
    <AppShell
      roleLabel={roleLabel}
      roleCode={role}
      userName={context.fullName}
      userEmail={context.email}
      organizationName={organizationName}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={navGroups}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      {children}
    </AppShell>
  );
}
