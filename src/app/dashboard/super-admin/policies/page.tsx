import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";
import { PolicyWorkspace } from "./PolicyWorkspace";

export default async function PolicyEnginePage() {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  if (!authorizeAction(context, "policies.manage").allowed) redirect("/dashboard/super-admin");
  return (
    <AppShell roleLabel="Super Admin · Policy Engine" roleCode="SUPER_ADMIN"
      userName={context.fullName} userEmail={context.email} isDemoMode={context.mode === "demo_mock"}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Super Admin", href: "/dashboard/super-admin" }, { label: "Policy Engine" }]}>
      <PolicyWorkspace />
    </AppShell>
  );
}
