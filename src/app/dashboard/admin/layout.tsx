import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return <>{children}</>;
  const { context } = guard;
  const isOwner = context.primaryRole === "SUPER_ADMIN";

  return (
    <AppShell
      roleLabel={isOwner ? "Super Admin" : "Accountio Admin"}
      roleCode={context.primaryRole}
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={isOwner ? SUPER_ADMIN_NAV : ADMIN_NAV}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      {children}
    </AppShell>
  );
}
