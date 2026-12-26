import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import {
  AdminDashboardClient,
  type AdminDashboardData,
} from "@/components/dashboard/admin/AdminDashboardClient";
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

  const num = (key: string): number | null =>
    error || typeof data?.[key] !== "number" ? null : (data[key] as number);

  type RawBatch = { id: string; name: string; code: string; start_date: string; status: string };
  type RawRequest = { id: string; title: string; request_code: string; request_type: string; status: string };

  const activeOrgs = (organizations ?? []).filter((o) => o.status === "ACTIVE");

  const dashboardData: AdminDashboardData = {
    isOwner,
    canReadOrganizations,
    organizationsCount: canReadOrganizations && organizations ? activeOrgs.length : null,
    activeBatchesCount: num("active"),
    enrolledStudentsCount: num("enrolled"),
    pendingApprovalsCount: num("pending"),
    quizResetsCount: num("resets"),
    certificatesEligibleCount: num("certificates"),
    organizations: activeOrgs.slice(0, 5).map((o) => ({
      id: o.id,
      name: o.name,
      shortCode: o.short_code ?? "",
      status: o.status,
    })),
    batches: (Array.isArray(data?.batches) ? (data.batches as RawBatch[]) : []).slice(0, 5).map((b) => ({
      id: b.id,
      name: b.name,
      code: b.code,
      status: b.status,
      startDate: b.start_date,
    })),
    requests: (Array.isArray(data?.requests) ? (data.requests as RawRequest[]) : []).slice(0, 6).map((r) => ({
      id: r.id,
      title: r.title,
      requestCode: r.request_code,
      requestType: r.request_type,
      status: r.status,
    })),
    partialError: error ? "Some operations metrics are temporarily unavailable." : null,
  };

  return <AdminDashboardClient data={dashboardData} />;
}
