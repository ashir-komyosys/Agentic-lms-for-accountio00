import { AppShell } from "@/components/layout/AppShell";
import { ORG_NAV } from "@/components/layout/RoleNav";
import { OrgStudentsHub, type OrgStudentRow } from "@/components/dashboard/organization/OrgStudentsHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";
import { getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function OrganizationStudentsPage() {
  const guard = await requireRoleWorkspace(["ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  const orgRole = context.assignedRoles.find(
    (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
  );
  const orgId = orgRole?.organizationId ?? null;
  let orgName = orgRole?.organizationName ?? "Your Institution";
  let students: OrgStudentRow[] = [];

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const org = store.organizations.find((o) => o.id === orgId);
    if (org) orgName = org.name;
    students = store.users
      .filter((u) => u.primaryRole === "STUDENT" && u.organizationId === orgId)
      .map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        rollOrReg: u.rollNumber ?? "—",
        department: u.department ?? "—",
        status: u.accountStatus,
      }));
  } else if (orgId) {
    const admin = createSupabaseAdminClient();
    const [orgRes, studentsRes] = await Promise.all([
      admin.from("organizations").select("name").eq("id", orgId).maybeSingle(),
      admin
        .from("organization_memberships")
        .select(
          "id, user_id, roll_or_registration_number, degree_or_department, status, user_profiles!organization_memberships_user_id_fkey(full_name, email)"
        )
        .eq("organization_id", orgId)
        .eq("membership_role", "STUDENT")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (orgRes.data?.name) orgName = orgRes.data.name;
    students = (studentsRes.data ?? []).map((row) => {
      const prof = Array.isArray(row.user_profiles) ? row.user_profiles[0] : row.user_profiles;
      return {
        id: row.id as string,
        fullName: prof?.full_name ?? String(row.user_id),
        email: prof?.email ?? "",
        rollOrReg: row.roll_or_registration_number ?? "—",
        department: row.degree_or_department ?? "—",
        status: String(row.status),
      };
    });
  }

  const canApproveStudents = authorizeAction(context, "students.approve", {
    organizationId: orgId,
  }).allowed;
  const canResetQuizzes = authorizeAction(context, "quizzes.reset.approve", {
    organizationId: orgId,
  }).allowed;
  const canDistributeCerts = authorizeAction(context, "certificates.distribute", {
    organizationId: orgId,
  }).allowed;
  const canExportReports = authorizeAction(context, "reports.export", {
    organizationId: orgId,
  }).allowed;

  return (
    <AppShell
      roleLabel="Organization Coordinator"
      roleCode="ORGANIZATION_COORDINATOR"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={orgName}
      isDemoMode={context.mode === "demo_mock"}
      navGroups={ORG_NAV}
      breadcrumbs={[{ label: "Dashboard", href: "/dashboard/organization" }, { label: "Students & Approvals" }]}
    >
      <OrgStudentsHub
        organizationName={orgName}
        students={students}
        canApproveStudents={canApproveStudents}
        canResetQuizzes={canResetQuizzes}
        canDistributeCerts={canDistributeCerts}
        canExportReports={canExportReports}
      />
    </AppShell>
  );
}
