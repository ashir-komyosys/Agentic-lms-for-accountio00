import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ORG_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function OrganizationLayout({ children }: { children: React.ReactNode }) {
  const guard = await requireRoleWorkspace(["ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return <>{children}</>;
  const { context } = guard;
  const organizationName =
    context.assignedRoles.find(
      (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
    )?.organizationName ?? null;

  return (
    <AppShell
      roleLabel="Organization Coordinator"
      roleCode="ORGANIZATION_COORDINATOR"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={organizationName}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={ORG_NAV}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      {children}
    </AppShell>
  );
}
