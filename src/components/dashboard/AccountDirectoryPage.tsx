import Link from "next/link";
import { redirect } from "next/navigation";
import AccountAccess from "@/app/dashboard/admin/action-center/AccountAccess";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { AlertBanner, PageHeader } from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction, getRoleDashboardPath } from "@/lib/auth/session";

export async function AccountDirectoryPage() {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const role = context.primaryRole;
  if (role !== "ADMIN" && role !== "SUPER_ADMIN") redirect(getRoleDashboardPath(role));
  const owner = role === "SUPER_ADMIN";
  const canManage = ["students.manage", "teachers.manage", ...(owner ? ["users.manage"] : [])]
    .some(permission => authorizeAction(context, permission).allowed);
  if (!canManage) redirect(getRoleDashboardPath(role));
  const canList = owner || context.assignedRoles.some(grant =>
    grant.roleCode === "ADMIN" && grant.organizationId === null && !grant.customRoleId
  );
  return (
    <AppShell roleLabel={owner ? "Super Admin" : "Accountio Admin"} roleCode={role}
      userName={context.fullName} userEmail={context.email} navGroups={owner ? SUPER_ADMIN_NAV : ADMIN_NAV}
      isDemoMode={context.mode === "demo_mock"} breadcrumbs={[{ label: "Users & Access" }]}>
      <div className="space-y-5">
        <PageHeader title="Users & Access" description="Find accounts and manage access within your assigned authority."
          actions={owner && <Link className="text-sm font-semibold text-[var(--primary-accessible)] hover:underline"
            href="/dashboard/super-admin/organizations">Invite from Organizations</Link>} />
        {context.mode === "supabase" ? <AccountAccess showDirectory={canList} directoryPage /> :
          <AlertBanner tone="info">The account directory requires Supabase mode.</AlertBanner>}
      </div>
    </AppShell>
  );
}
