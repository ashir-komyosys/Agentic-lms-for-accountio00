import { redirect } from "next/navigation";
import { AdminUsersHub } from "@/components/dashboard/admin/AdminUsersHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction, getRoleDashboardPath } from "@/lib/auth/session";
import { canReadOrganizationDirectory } from "@/lib/supabase/organizations";

type UsersTab = "users" | "orgs" | "approvals";
const validTabs = new Set<UsersTab>(["users", "orgs", "approvals"]);

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const role = context.primaryRole;
  if (role === "SUPER_ADMIN") redirect("/dashboard/super-admin/users");
  if (role !== "ADMIN") redirect(getRoleDashboardPath(role));

  const params = await searchParams;
  const tab: UsersTab = validTabs.has(params.tab as UsersTab) ? (params.tab as UsersTab) : "users";
  const canManageUsers = ["students.manage", "teachers.manage"].some(
    (p) => authorizeAction(context, p).allowed
  );
  const canListUsers = context.assignedRoles.some(
    (grant) => grant.roleCode === "ADMIN" && grant.organizationId === null && !grant.customRoleId
  );
  const canReadOrganizations = canReadOrganizationDirectory(context);

  return (
    <AdminUsersHub
      mode={context.mode}
      initialTab={tab}
      canManageUsers={canManageUsers}
      canListUsers={canListUsers}
      canReadOrganizations={canReadOrganizations}
      manageAccountsInActionCenter={context.mode === "supabase"}
    />
  );
}
