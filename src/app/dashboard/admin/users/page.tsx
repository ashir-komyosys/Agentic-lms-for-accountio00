import { redirect } from "next/navigation";
import { AdminUsersHub } from "@/components/dashboard/admin/AdminUsersHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction, getRoleDashboardPath } from "@/lib/auth/session";
import { getDemoStore } from "@/lib/demo/store";
import { canReadOrganizationDirectory, readOrganizations } from "@/lib/supabase/organizations";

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
  const canFullManageUsers = authorizeAction(context, "users.manage").allowed;
  const canDeleteUsers = authorizeAction(context, "users.delete").allowed;
  const canManageUsers =
    canFullManageUsers ||
    canDeleteUsers ||
    ["students.manage", "teachers.manage"].some((p) => authorizeAction(context, p).allowed);
  const canListUsers = context.assignedRoles.some(
    (grant) => grant.roleCode === "ADMIN" && grant.organizationId === null && !grant.customRoleId
  );
  const canReadOrganizations = canReadOrganizationDirectory(context);

  let organizations: Array<{ id: string; name: string; shortCode: string }> = [];
  if (canReadOrganizations) {
    if (context.mode === "demo_mock") {
      organizations = getDemoStore()
        .organizations.filter((o) => o.status !== "ARCHIVED")
        .map((o) => ({ id: o.id, name: o.name, shortCode: o.shortCode }));
    } else {
      const rows = (await readOrganizations(context, false)) ?? [];
      organizations = rows.map((o) => ({ id: o.id, name: o.name, shortCode: o.short_code ?? "" }));
    }
  }

  return (
    <AdminUsersHub
      mode={context.mode}
      userName={context.fullName}
      userEmail={context.email}
      organizations={organizations}
      initialTab={tab}
      canManageUsers={canManageUsers}
      canFullManageUsers={canFullManageUsers}
      canDeleteUsers={canDeleteUsers}
      canListUsers={canListUsers}
      canReadOrganizations={canReadOrganizations}
      manageAccountsInActionCenter={context.mode === "supabase"}
    />
  );
}
