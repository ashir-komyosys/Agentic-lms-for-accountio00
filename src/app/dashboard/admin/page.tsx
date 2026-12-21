import { BatchManager } from "@/components/dashboard/BatchManager";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";
import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import Link from "next/link";
import { Award, BookOpen, Building2, CheckSquare, RotateCcw, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ADMIN_NAV, SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { canReadOrganizationDirectory, readOrganizations } from "@/lib/supabase/organizations";

export default async function AdminDashboardPage() {
  const guard = await requireRoleWorkspace(["ADMIN", "SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();
  const isOwner = context.primaryRole === "SUPER_ADMIN";

  const canReadOrganizations = canReadOrganizationDirectory(context);
  const [{ data, error }, organizations] = await Promise.all([
    admin.rpc("academic_dashboard", { actor: context.userId }),
    canReadOrganizations ? readOrganizations(context) : null,
  ]);
  const countValue = (key: string) => error || typeof data?.[key] !== "number" ? "Unavailable" : data[key];
  type Batch = { id: string; name: string; code: string; start_date: string; end_date: string; status: string };
  type Review = { id: string; title: string; request_code: string; request_type: string; status: string };
  const batches = { data: data?.batches as Batch[] | null, error: error || data?.active == null };
  const latestRequests = { data: data?.requests as Review[] | null, error: error || data?.pending == null };

  return (
    <AppShell
      roleLabel={isOwner ? "Super Admin · Academic operations" : "Accountio Admin · Operations"}
      roleCode={context.primaryRole}
      userName={context.fullName}
      userEmail={context.email}
      navGroups={isOwner ? SUPER_ADMIN_NAV : ADMIN_NAV}
      breadcrumbs={[{ label: isOwner ? "Super Admin" : "Accountio Admin" }, { label: "Operations" }]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow={isOwner ? "Super Admin" : "Accountio Admin"}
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

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {canReadOrganizations && (
            <Link href={isOwner ? "/dashboard/super-admin/organizations" : "/dashboard/admin/organizations"} className="rounded-xl focus-visible:outline outline-offset-2">
              <KpiCard label="Active Organizations" value={organizations?.filter(row => row.status === "ACTIVE").length ?? "Unavailable"}
                icon={<Building2 className="h-4 w-4" />} />
            </Link>
          )}
          <Link href="#batches" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Active Batches" value={countValue("active")} icon={<BookOpen className="h-4 w-4" />} />
          </Link>
          <Link href="#enrollments" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Active Enrollments" value={countValue("enrolled")} icon={<Users className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Pending Approvals" value={countValue("pending")} icon={<CheckSquare className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/action-center" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Quiz Reset Queue" value={countValue("resets")} icon={<RotateCcw className="h-4 w-4" />} />
          </Link>
          <Link href="/dashboard/admin/certificates" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Certificates Eligible" value={countValue("certificates")} icon={<Award className="h-4 w-4" />} />
          </Link>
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
            <Link href="/dashboard/admin/reports" className="mt-4 inline-flex text-xs font-semibold text-[var(--primary-accessible)] hover:underline">
              Open CSV and XLSX reports →
            </Link>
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
