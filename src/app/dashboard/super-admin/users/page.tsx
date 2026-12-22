import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import { UsersAccessWorkspace } from "@/components/dashboard/UsersAccessWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { getDemoStore } from "@/lib/demo/store";
import { readOrganizations } from "@/lib/supabase/organizations";

export default async function SuperAdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    role?: string;
    q?: string;
    action?: string;
    type?: string;
  }>;
}) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  const params = await searchParams;

  const tab =
    params.tab === "orgs" || params.tab === "roles" || params.tab === "approvals"
      ? params.tab
      : "users";

  const organizations =
    context.mode === "demo_mock"
      ? getDemoStore()
          .organizations.filter((o) => o.status === "ACTIVE")
          .map((o) => ({ id: o.id, name: o.name, shortCode: o.shortCode }))
      : ((await readOrganizations(context)) ?? [])
          .filter((o) => o.status === "ACTIVE")
          .map((o) => ({ id: o.id, name: o.name, shortCode: o.short_code ?? "" }));

  return (
    <AppShell
      roleLabel="Super Admin · Users & Access"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Users & Access" }]}
    >
      <UsersAccessWorkspace
        mode={context.mode}
        userName={context.fullName}
        userEmail={context.email}
        initialTab={tab}
        initialRole={params.role ?? ""}
        initialQuery={params.q ?? ""}
        initialAction={params.action ?? ""}
        initialApprovalType={params.type ?? ""}
        organizations={organizations}
      />
    </AppShell>
  );
}
