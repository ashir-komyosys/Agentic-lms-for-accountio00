import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import Link from "next/link";
import { Award, CheckSquare, GraduationCap, Shield, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ORG_NAV } from "@/components/layout/RoleNav";
import {
  AlertBanner,
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { authorizeAction } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function OrganizationDashboardPage() {
  const guard = await requireRoleWorkspace(["ORGANIZATION_COORDINATOR"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const orgId =
    context.assignedRoles.find(
      (r) => r.roleCode === "ORGANIZATION_COORDINATOR" && !r.customRoleId
    )?.organizationId ?? null;
  const admin = createSupabaseAdminClient();

  const [orgRes, studentsRes, pendingAppsRes, certsRes] = orgId
    ? await Promise.all([
        admin.from("organizations").select("*").eq("id", orgId).single(),
        admin
          .from("organization_memberships")
          .select(
            "id, user_id, roll_or_registration_number, degree_or_department, status, user_profiles!organization_memberships_user_id_fkey(full_name)",
            { count: "exact" }
          )
          .eq("organization_id", orgId)
          .eq("membership_role", "STUDENT")
          .eq("status", "ACTIVE")
          .limit(10),
        admin
          .from("student_applications")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .eq("status", "PENDING"),
        admin.from("certificates").select("*", { count: "exact", head: true }).eq("organization_id", orgId),
      ])
    : [
        { data: null, error: new Error("Organization assignment missing") },
        { data: [], count: null, error: new Error("Organization assignment missing") },
        { count: null, error: new Error("Organization assignment missing") },
        { count: null, error: new Error("Organization assignment missing") },
      ];

  const canApproveStudents = authorizeAction(context, "students.approve", {
    organizationId: orgId,
  }).allowed;
  const canResetQuizzes = authorizeAction(context, "quizzes.reset.approve", {
    organizationId: orgId,
  }).allowed;
  const canDistributeCerts = authorizeAction(context, "certificates.distribute", {
    organizationId: orgId,
  }).allowed;

  return (
    <AppShell
      roleLabel="Organization Coordinator"
      roleCode="ORGANIZATION_COORDINATOR"
      userName={context.fullName}
      userEmail={context.email}
      organizationName={orgRes.data?.name ?? "Organization Workspace"}
      navGroups={ORG_NAV}
      breadcrumbs={[
        { label: orgRes.data?.short_code ?? "Organization" },
        { label: "Institution Overview" },
      ]}
    >
      <div className="space-y-6">
        {(!orgId || orgRes.error) && (
          <AlertBanner tone="error" role="alert">
            Your organization workspace is unavailable. Contact Accountio support to verify your active institution assignment.
          </AlertBanner>
        )}

        <PageHeader
          eyebrow={orgRes.data?.short_code ? `${orgRes.data.short_code} · Institution Workspace` : "Institution Workspace"}
          title={`${orgRes.data?.name ?? "Organization"} · Coordinator Workspace`}
          description="Strictly scoped to your institution's approved students, progress reports, and allocated certificates."
          actions={
            canApproveStudents ? (
              <Link
                href="/dashboard/organization/students?tab=approvals"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
              >
                <CheckSquare className="h-4 w-4" /> Review Applications{pendingAppsRes.count ? ` (${pendingAppsRes.count})` : ""}
              </Link>
            ) : undefined
          }
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link href="/dashboard/organization/students?tab=students" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Organization Students"
              value={studentsRes.error ? "Unavailable" : studentsRes.count ?? "Unavailable"}
              icon={<GraduationCap className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/organization/students?tab=approvals" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Pending Applications"
              value={pendingAppsRes.error ? "Unavailable" : pendingAppsRes.count ?? "Unavailable"}
              icon={<CheckSquare className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/organization/reports?tab=certificates" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Allocated Certificates"
              value={certsRes.error ? "Unavailable" : certsRes.count ?? "Unavailable"}
              sublabel="Issued by Accountio"
              icon={<Award className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/organization/students?tab=authorities" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Workspace Scope"
              value="Assigned org"
              sublabel="Strict tenant isolation"
              icon={<Shield className="h-4 w-4" />}
            />
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <Card id="students" className="p-5 lg:col-span-7">
            <SectionHeader
              icon={<Users className="h-4 w-4" />}
              title="Our Organization Students"
              action={
                <Link
                  href="/dashboard/organization/students?tab=students"
                  className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                >
                  View all →
                </Link>
              }
            />
            {studentsRes.error ? (
              <p className="py-6 text-xs text-[var(--danger)]">
                The student directory is temporarily unavailable.
              </p>
            ) : (studentsRes.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)]">
                No students affiliated with this organization yet.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border)] text-xs">
                {(studentsRes.data ?? []).map((s) => {
                  const prof = Array.isArray(s.user_profiles) ? s.user_profiles[0] : s.user_profiles;
                  return (
                    <div key={s.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          {prof?.full_name ?? s.user_id}
                        </p>
                        <p className="text-[var(--text-muted)]">
                          {s.roll_or_registration_number ?? "—"} · {s.degree_or_department ?? "—"}
                        </p>
                      </div>
                      <StatusBadge tone={s.status === "ACTIVE" ? "success" : "warning"}>
                        {s.status}
                      </StatusBadge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card id="permissions" className="p-5 lg:col-span-5">
            <SectionHeader
              icon={<Shield className="h-4 w-4" />}
              title="Assigned Institutional Authorities"
              description="Configured by Accountio Super Admin. Organizations cannot issue official certificates."
            />
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <span>Approve Own Students</span>
                <StatusBadge tone={canApproveStudents ? "success" : "neutral"}>
                  {canApproveStudents ? "Granted" : "Not Granted"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <span>Approve Quiz Resets</span>
                <StatusBadge tone={canResetQuizzes ? "success" : "neutral"}>
                  {canResetQuizzes ? "Granted" : "Restricted to Accountio"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <span>Distribute Allocated Certificates</span>
                <StatusBadge tone={canDistributeCerts ? "success" : "neutral"}>
                  {canDistributeCerts ? "Granted" : "Not Granted"}
                </StatusBadge>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <span>Issue Official Certificates</span>
                <StatusBadge tone="error">Accountio Only</StatusBadge>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
