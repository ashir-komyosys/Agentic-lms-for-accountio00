import { OrganizationsWorkspace } from "@/app/dashboard/shared/OrganizationsWorkspace";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function OrganizationsPage() {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  if (!authorizeAction(context, "organizations.manage").allowed) redirect("/dashboard/super-admin");
  return <AppShell roleLabel="Super Admin · Organizations" roleCode="SUPER_ADMIN" userName={context.fullName} userEmail={context.email} navGroups={SUPER_ADMIN_NAV} isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: "Super Admin" }, { label: "Organizations" }]}><OrganizationsWorkspace mode={context.mode}/></AppShell>;
}
