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
import { Card, KpiCard, StatusBadge } from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function SuperAdminDashboardPage() {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [orgs, students, teachers, courses, pendingApprovals, pendingRequests, recentAudits] = await Promise.all([
    admin.from("organizations").select("*", { count: "exact", head: true }).is("archived_at", null),
    admin.from("user_profiles").select("*", { count: "exact", head: true }).eq("primary_role_code", "STUDENT"),
    admin.from("user_profiles").select("*", { count: "exact", head: true }).eq("primary_role_code", "TEACHER"),
    admin.from("courses").select("*", { count: "exact", head: true }).is("archived_at", null),
    admin.from("approval_requests").select("*", { count: "exact", head: true }).eq("status", "PENDING"),
    admin.from("approval_requests").select("*").eq("status", "PENDING").order("created_at", { ascending: false }).limit(8),
    admin.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(6),
  ]);
  const countValue = (result: { count: number | null; error: unknown }) => result.error ? "Unavailable" : result.count ?? "Unavailable";

  return (
    <AppShell
      roleLabel="Super Admin · Platform Owner"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Accountio LMS" }, { label: "Super Admin Dashboard" }]}
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Super Admin Command Center</h1>
            <p className="text-xs text-[var(--acc-text-secondary)]">
              Platform-wide governance, dynamic permissions, Central Policy Engine, and institutional approvals.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/dashboard/super-admin/policies"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#EA5003] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#D94700]"
            >
              <Sliders className="h-3.5 w-3.5" /> Policy Engine
            </Link>
            <Link
              href="/dashboard/super-admin/permissions"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--acc-border)] bg-[var(--acc-surface)] px-3.5 py-2 text-xs font-semibold hover:border-[#EA5003]"
            >
              <Shield className="h-3.5 w-3.5" /> Permission Simulator
            </Link>
          </div>
        </div>

        {/* Live Platform KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard label="Organizations" value={countValue(orgs)} icon={<Building2 className="h-4 w-4" />} />
          <KpiCard label="Total Students" value={countValue(students)} icon={<GraduationCap className="h-4 w-4" />} />
          <KpiCard label="Teachers" value={countValue(teachers)} icon={<Users className="h-4 w-4" />} />
          <KpiCard label="Master Courses" value={countValue(courses)} icon={<BookOpen className="h-4 w-4" />} />
          <KpiCard
            label="Pending Approvals"
            value={countValue(pendingApprovals)}
            sublabel="Action Center queue"
            icon={<CheckSquare className="h-4 w-4" />}
          />
        </div>

        {/* Actionable Approvals + Policy Summary */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-7">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold">Pending Action Center Requests</h2>
                <p className="text-xs text-[var(--acc-text-secondary)]">
                  Applications, quiz resets, and operational requests awaiting decision.
                </p>
              </div>
              <Link href="/dashboard/admin/action-center" className="text-xs font-semibold text-[#EA5003] hover:underline">
                Open Action Center →
              </Link>
            </div>

            {pendingRequests.error ? (
              <p className="py-8 text-center text-xs text-red-700">The request queue is temporarily unavailable.</p>
            ) : (pendingRequests.data ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--acc-text-secondary)]">
                No pending requests in the queue.
              </p>
            ) : (
              <div className="divide-y divide-[var(--acc-border)]">
                {(pendingRequests.data ?? []).map((req) => (
                  <div key={req.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{req.title}</p>
                      <p className="text-[var(--acc-text-secondary)]">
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
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Governance Quick Links</h2>
              <StatusBadge tone="brand">Policy-Driven</StatusBadge>
            </div>
            <div className="grid gap-2.5 text-xs">
              <Link
                href="/dashboard/super-admin/policies"
                className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3 hover:border-[#EA5003]"
              >
                <span className="flex items-center gap-2 font-medium">
                  <Sliders className="h-4 w-4 text-[#EA5003]" /> Central Policy Engine
                </span>
                  <span className="text-[var(--acc-text-secondary)]">View effective policies</span>
              </Link>
              <Link
                href="/dashboard/super-admin/permissions"
                className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3 hover:border-[#EA5003]"
              >
                <span className="flex items-center gap-2 font-medium">
                  <Shield className="h-4 w-4 text-[#EA5003]" /> Permission Simulator
                </span>
                <span className="text-[var(--acc-text-secondary)]">Preview effective access</span>
              </Link>
              <div className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3">
                <span className="flex items-center gap-2 font-medium">
                  <FlaskConical className="h-4 w-4 text-[#EA5003]" /> Research Workspace
                </span>
                <span className="text-[var(--acc-text-secondary)]">AI Munshi · OfficeSight</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3">
                <span className="flex items-center gap-2 font-medium">
                  <Award className="h-4 w-4 text-[#EA5003]" /> Certificate Issuance
                </span>
                <span className="text-[var(--acc-text-secondary)]">Accountio Authority</span>
              </div>
            </div>
          </Card>
        </div>

        {/* Audit Stream */}
        <Card id="audit" className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="h-4 w-4 text-[#EA5003]" />
            <h2 className="text-sm font-bold">Recent Security & Governance Audit Logs</h2>
          </div>
          {recentAudits.error ? (
            <p className="text-xs text-red-700">Audit history is temporarily unavailable.</p>
          ) : (recentAudits.data ?? []).length === 0 ? (
            <p className="text-xs text-[var(--acc-text-secondary)]">No audit events recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {(recentAudits.data ?? []).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--acc-border)] px-3 py-2"
                >
                  <span className="font-mono font-semibold">{log.action}</span>
                  <span className="text-[var(--acc-text-secondary)]">{log.resource_type}</span>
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
