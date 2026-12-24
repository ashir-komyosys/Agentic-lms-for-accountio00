import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return <>{children}</>;
  const { context } = guard;

  return (
    <AppShell
      roleLabel="Student"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      {children}
    </AppShell>
  );
}
