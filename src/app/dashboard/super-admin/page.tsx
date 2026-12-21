import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import Link from "next/link";
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  CheckSquare,
  FlaskConical,
  GraduationCap,
  Shield,
  Sliders,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function SuperAdminDashboardPage() {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [orgs, activeOrgs, administrators, coordinators, students, teachers, courses, activeBatches, pendingApprovals, pendingRequests, recentAudits] =
    await Promise.all([
      admin.from("organizations").select("id", { count: "exact", head: true }).is("archived_at", null),
      admin.from("organizations").select("id", { count: "exact", head: true }).eq("status", "ACTIVE").is("archived_at", null),
      admin.from("user_profiles").select("id", { count: "exact", head: true }).eq("primary_role_code", "ADMIN").is("archived_at", null),
      admin.from("user_profiles").select("id", { count: "exact", head: true }).eq("primary_role_code", "ORGANIZATION_COORDINATOR").is("archived_at", null),
      admin.from("user_profiles").select("id", { count: "exact", head: true }).eq("primary_role_code", "STUDENT").is("archived_at", null),
      admin.from("user_profiles").select("id", { count: "exact", head: true }).eq("primary_role_code", "TEACHER").is("archived_at", null),
      admin.from("courses").select("*", { count: "exact", head: true }).is("archived_at", null),
      admin.from("batches").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
      admin.from("approval_requests").select("*", { count: "exact", head: true }).eq("status", "PENDING"),
      admin
        .from("approval_requests")
        .select("*")
        .eq("status", "PENDING")
        .order("created_at", { ascending: false })
        .limit(8),
      admin.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(6),
    ]);

  const countValue = (result: { count: number | null; error: unknown }) =>
    result.error ? "Unavailable" : result.count ?? "Unavailable";

  return (
    <AppShell
      roleLabel="Super Admin · Platform Owner"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Super Admin" }, { label: "Platform Overview" }]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Super Admin · Platform Command Center"
          title="Platform overview"
          description="Platform-wide governance, partner organizations, dynamic permissions, Central Policy Engine, and institutional approvals."
          actions={
            <>
              <Link
                href="/dashboard/super-admin/organizations"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
              >
                <Building2 className="h-3.5 w-3.5" /> Organizations
              </Link>
              <Link
                href="/dashboard/super-admin/policies"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold hover:border-[var(--primary)]"
              >
                <Sliders className="h-3.5 w-3.5" /> Policy Engine
              </Link>
              <Link
                href="/dashboard/super-admin/permissions"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold hover:border-[var(--primary)]"
              >
                <Shield className="h-3.5 w-3.5" /> Permissions
              </Link>
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Link href="/dashboard/super-admin/organizations" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Organizations" value={countValue(orgs)}
              sublabel={activeOrgs.error ? "Active count unavailable" : `${countValue(activeOrgs)} active`}
              icon={<Building2 className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center?role=ADMIN#accounts" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Administrators" value={countValue(administrators)} icon={<Shield className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center?role=ORGANIZATION_COORDINATOR#accounts" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Coordinators" value={countValue(coordinators)} icon={<Users className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center?role=STUDENT#accounts" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Total Students" value={countValue(students)} icon={<GraduationCap className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center?role=TEACHER#accounts" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Teachers" value={countValue(teachers)} icon={<Users className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin#courses" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Master Courses" value={countValue(courses)} icon={<BookOpen className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin#batches" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Active Batches" value={countValue(activeBatches)} icon={<BookOpen className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Pending Approvals"
              value={countValue(pendingApprovals)}
              sublabel="Action Center queue"
              icon={<CheckSquare className="h-4 w-4" />}
            />
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-7">
            <SectionHeader
              icon={<CheckSquare className="h-4 w-4" />}
              title="Pending Action Center Requests"
              description="Applications, quiz resets, and operational requests awaiting decision."
              action={
                <Link
                  href="/dashboard/admin/action-center"
                  className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                >
                  Open Action Center →
                </Link>
              }
            />

            {pendingRequests.error ? (
              <p className="py-8 text-center text-xs text-[var(--danger)]">
                The request queue is temporarily unavailable.
              </p>
            ) : (pendingRequests.data ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No pending requests in the queue.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border)]">
                {(pendingRequests.data ?? []).map((req) => (
                  <div key={req.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text-primary)]">{req.title}</p>
                      <p className="text-[var(--text-muted)]">
                        {req.request_code} · {req.request_type}
                      </p>
                    </div>
                    <StatusBadge tone="warning">{req.status}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 lg:col-span-5 space-y-4">
            <SectionHeader
              icon={<Shield className="h-4 w-4" />}
              title="Governance Quick Links"
              action={<StatusBadge tone="brand">Policy-Driven</StatusBadge>}
            />
            <div className="grid gap-2.5 text-xs">
              <Link
                href="/dashboard/super-admin/policies"
                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 transition hover:border-[var(--primary)]"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <Sliders className="h-4 w-4 text-[var(--primary)]" /> Central Policy Engine
                </span>
                <span className="text-[var(--text-muted)]">View effective policies</span>
              </Link>
              <Link
                href="/dashboard/super-admin/permissions"
                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 transition hover:border-[var(--primary)]"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <Shield className="h-4 w-4 text-[var(--primary)]" /> Permission Simulator
                </span>
                <span className="text-[var(--text-muted)]">Preview effective access</span>
              </Link>
              <Link
                href="/dashboard/super-admin/research"
                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 transition hover:border-[var(--primary)]"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <FlaskConical className="h-4 w-4 text-[var(--primary)]" /> Research Workspace
                </span>
                <span className="text-[var(--text-muted)]">AI Munshi · OfficeSight</span>
              </Link>
              <Link
                href="/dashboard/super-admin/certificates"
                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 transition hover:border-[var(--primary)]"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <Award className="h-4 w-4 text-[var(--primary)]" /> Certificate Issuance
                </span>
                <span className="text-[var(--text-muted)]">Accountio Authority</span>
              </Link>
            </div>
          </Card>
        </div>

        <Card id="audit" className="p-5">
          <SectionHeader
            icon={<Activity className="h-4 w-4" />}
            title="Recent Security & Governance Audit Logs"
          />
          {recentAudits.error ? (
            <p className="mt-4 text-xs text-[var(--danger)]">
              Audit history is temporarily unavailable.
            </p>
          ) : (recentAudits.data ?? []).length === 0 ? (
            <p className="mt-4 text-xs text-[var(--text-muted)]">No audit events recorded yet.</p>
          ) : (
            <div className="mt-4 space-y-2 text-xs">
              {(recentAudits.data ?? []).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5"
                >
                  <span className="font-mono font-semibold text-[var(--text-primary)]">{log.action}</span>
                  <span className="text-[var(--text-muted)]">{log.resource_type}</span>
                  <StatusBadge tone={log.outcome === "DENIED" ? "error" : "success"}>
                    {log.outcome}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
