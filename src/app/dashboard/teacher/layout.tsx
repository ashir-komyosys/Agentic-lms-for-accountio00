import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { TEACHER_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return <>{children}</>;
  const { context } = guard;

  return (
    <AppShell
      roleLabel="Teacher"
      roleCode="TEACHER"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={TEACHER_NAV}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      {children}
    </AppShell>
  );
}
