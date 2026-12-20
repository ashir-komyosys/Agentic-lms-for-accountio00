import { BatchManager } from "@/components/dashboard/BatchManager";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";
import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import Link from "next/link";
import { Award, BookOpen, CheckSquare, Download, RotateCcw, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function AdminDashboardPage() {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [
    activeBatches,
    enrolledStudents,
    pendingResets,
    pendingApprovals,
    certReady,
    batches,
    latestRequests,
  ] = await Promise.all([
    admin.from("batches").select("*", { count: "exact", head: true }).eq("status", "ACTIVE"),
    admin.from("enrollments").select("*", { count: "exact", head: true }).eq("status", "ACTIVE"),
    admin.from("quiz_reset_requests").select("*", { count: "exact", head: true }).eq("status", "PENDING"),
    admin.from("approval_requests").select("*", { count: "exact", head: true }).eq("status", "PENDING"),
    admin.from("certificate_eligibility").select("*", { count: "exact", head: true }).eq("meets_policy", true),
    admin
      .from("batches")
      .select("id, code, name, status, start_date, end_date")
      .order("created_at", { ascending: false })
      .limit(5),
    admin.from("approval_requests").select("*").order("created_at", { ascending: false }).limit(6),
  ]);
  const countValue = (result: { count: number | null; error: unknown }) =>
    result.error ? "Unavailable" : result.count ?? "Unavailable";

  return (
    <AppShell
      roleLabel="Accountio Admin · Operations"
      roleCode="ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={ADMIN_NAV}
      breadcrumbs={[{ label: "Accountio Admin" }, { label: "Operations" }]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Accountio Admin · Operations"
          title="Academic operations"
          description="Manage courses, batches, enrollments, operational approvals, quiz resets, and certificate preparation within assigned scope."
          actions={
            <Link
              href="/dashboard/admin/action-center"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              <CheckSquare className="h-4 w-4" /> Open Action Center
            </Link>
          }
        />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <KpiCard label="Active Batches" value={countValue(activeBatches)} icon={<BookOpen className="h-4 w-4" />} />
          <KpiCard label="Active Enrollments" value={countValue(enrolledStudents)} icon={<Users className="h-4 w-4" />} />
          <KpiCard label="Pending Approvals" value={countValue(pendingApprovals)} icon={<CheckSquare className="h-4 w-4" />} />
          <KpiCard label="Quiz Reset Queue" value={countValue(pendingResets)} icon={<RotateCcw className="h-4 w-4" />} />
          <KpiCard label="Certificates Eligible" value={countValue(certReady)} icon={<Award className="h-4 w-4" />} />
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <Card id="batches" className="p-5 lg:col-span-5">
            <SectionHeader icon={<BookOpen className="h-4 w-4" />} title="Active & Planned Batches" />
            {batches.error ? (
              <p className="py-6 text-xs text-[var(--danger)]">Batches are temporarily unavailable.</p>
            ) : (batches.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)]">No batches created yet.</p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {(batches.data ?? []).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{b.name}</p>
                      <p className="text-[var(--text-muted)] tabular-nums">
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
            <SectionHeader
              icon={<CheckSquare className="h-4 w-4" />}
              title="Latest Action Center Requests"
              action={
                <Link
                  href="/dashboard/admin/action-center"
                  className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                >
                  View All →
                </Link>
              }
            />
            {latestRequests.error ? (
              <p className="py-6 text-xs text-[var(--danger)]">Requests are temporarily unavailable.</p>
            ) : (latestRequests.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)]">No requests found.</p>
            ) : (
              <div className="mt-4 divide-y divide-[var(--border)] text-xs">
                {(latestRequests.data ?? []).map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text-primary)]">{r.title}</p>
                      <p className="text-[var(--text-muted)]">
                        {r.request_code} · {r.request_type}
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        r.status === "APPROVED"
                          ? "success"
                          : r.status === "REJECTED"
                          ? "error"
                          : "warning"
                      }
                    >
                      {r.status}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
              <span className="flex items-center gap-2 font-medium">
                <Download className="h-4 w-4 text-[var(--primary)]" /> Structured ZIP Exports (`Accountio_Export/`)
              </span>
              <span className="text-[var(--text-muted)]">Open the export center for available formats</span>
            </div>
          </Card>
        </div>

        <div id="courses">
          <CourseManager />
        </div>
        <BatchManager />
        <div id="enrollments">
          <EnrollmentManager />
        </div>
      </div>
    </AppShell>
  );
}
