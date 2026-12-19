import { BatchManager } from "@/components/dashboard/BatchManager";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";
import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import Link from "next/link";
import { Award, BookOpen, CheckSquare, Download, RotateCcw, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV } from "@/components/layout/RoleNav";
import { Card, KpiCard, StatusBadge } from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function AdminDashboardPage() {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [activeBatches, enrolledStudents, pendingResets, pendingApprovals, certReady, batches, latestRequests] = await Promise.all([
    admin.from("batches").select("*", { count: "exact", head: true }).eq("status", "ACTIVE"),
    admin.from("enrollments").select("*", { count: "exact", head: true }).eq("status", "ACTIVE"),
    admin.from("quiz_reset_requests").select("*", { count: "exact", head: true }).eq("status", "PENDING"),
    admin.from("approval_requests").select("*", { count: "exact", head: true }).eq("status", "PENDING"),
    admin.from("certificate_eligibility").select("*", { count: "exact", head: true }).eq("meets_policy", true),
    admin.from("batches").select("id, code, name, status, start_date, end_date").order("created_at", { ascending: false }).limit(5),
    admin.from("approval_requests").select("*").order("created_at", { ascending: false }).limit(6),
  ]);
  const countValue = (result: { count: number | null; error: unknown }) => result.error ? "Unavailable" : result.count ?? "Unavailable";

  return (
    <AppShell
      roleLabel="Accountio Admin · Operations"
      roleCode="ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={ADMIN_NAV}
      breadcrumbs={[{ label: "Accountio LMS" }, { label: "Admin Dashboard" }]}
    >
      <div className="space-y-6">
        <CourseManager />
        <BatchManager />
        <EnrollmentManager />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Admin Operations Dashboard</h1>
            <p className="text-xs text-[var(--acc-text-secondary)]">
              Manage batches, registrations, quiz resets, exports, and certificate preparation within assigned scope.
            </p>
          </div>
          <Link
            href="/dashboard/admin/action-center"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#EA5003] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D94700]"
          >
            <CheckSquare className="h-4 w-4" /> Open Action Center
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard label="Active Batches" value={countValue(activeBatches)} icon={<BookOpen className="h-4 w-4" />} />
          <KpiCard label="Active Enrollments" value={countValue(enrolledStudents)} icon={<Users className="h-4 w-4" />} />
          <KpiCard label="Pending Approvals" value={countValue(pendingApprovals)} icon={<CheckSquare className="h-4 w-4" />} />
          <KpiCard label="Quiz Reset Queue" value={countValue(pendingResets)} icon={<RotateCcw className="h-4 w-4" />} />
          <KpiCard label="Certificates Eligible" value={countValue(certReady)} icon={<Award className="h-4 w-4" />} />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card id="courses" className="p-5 lg:col-span-5">
            <h2 className="text-sm font-bold mb-3">Active & Planned Batches</h2>
            {batches.error ? (
              <p className="py-6 text-xs text-red-700">Batches are temporarily unavailable.</p>
            ) : (batches.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--acc-text-secondary)]">No batches created yet.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {(batches.data ?? []).map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3">
                    <div>
                      <p className="font-semibold">{b.name}</p>
                      <p className="text-[var(--acc-text-secondary)]">
                        {b.code} · {b.start_date} to {b.end_date}
                      </p>
                    </div>
                    <StatusBadge tone="success">{b.status}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card id="exports" className="p-5 lg:col-span-7">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold">Latest Action Center Requests</h2>
              <Link href="/dashboard/admin/action-center" className="text-xs font-semibold text-[#EA5003] hover:underline">
                View All →
              </Link>
            </div>
            {latestRequests.error ? (
              <p className="py-6 text-xs text-red-700">Requests are temporarily unavailable.</p>
            ) : (latestRequests.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--acc-text-secondary)]">No requests found.</p>
            ) : (
              <div className="divide-y divide-[var(--acc-border)] text-xs">
                {(latestRequests.data ?? []).map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{r.title}</p>
                      <p className="text-[var(--acc-text-secondary)]">{r.request_code} · {r.request_type}</p>
                    </div>
                    <StatusBadge tone={r.status === "APPROVED" ? "success" : r.status === "REJECTED" ? "error" : "warning"}>
                      {r.status}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center justify-between rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] p-3 text-xs">
              <span className="flex items-center gap-2 font-medium">
                <Download className="h-4 w-4 text-[#EA5003]" /> Structured ZIP Exports (`Accountio_Export/`)
              </span>
              <span className="text-[var(--acc-text-secondary)]">Open the export center for available formats</span>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
