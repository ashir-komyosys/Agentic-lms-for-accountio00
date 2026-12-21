import { requireRoleWorkspace } from "@/lib/auth/guard";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, ORG_NAV, SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import ActionCenter from "./ActionCenter";

export default async function Page() {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN","ADMIN","ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const role = context.primaryRole;
  const nav = role === "SUPER_ADMIN" ? SUPER_ADMIN_NAV : role === "ADMIN" ? ADMIN_NAV : ORG_NAV;
  return <AppShell roleLabel="Centralized Action Center" roleCode={role} userName={context.fullName}
    userEmail={context.email} isDemoMode={context.mode === "demo_mock"} navGroups={nav} breadcrumbs={[{ label: "Action Center" }]}>
    <ActionCenter key={context.userId + role} manageAccounts={context.mode === "supabase" && (role === "SUPER_ADMIN" || role === "ADMIN")}
      showAccountDirectory={context.mode === "supabase" && (role === "SUPER_ADMIN" || context.assignedRoles.some(grant => grant.roleCode === "ADMIN" && grant.organizationId === null && !grant.customRoleId))} />
  </AppShell>;
}
