import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return <>{children}</>;
  const { context } = guard;

  return (
    <AppShell
      roleLabel="Super Admin"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      {children}
    </AppShell>
  );
}
