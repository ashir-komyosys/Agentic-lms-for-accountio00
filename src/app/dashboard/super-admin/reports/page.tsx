import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  SuperAdminReportsWorkspace,
  type ReportsDashboardTelemetry,
} from "@/components/dashboard/SuperAdminReportsWorkspace";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import { evaluateCertificateEligibility } from "@/lib/certificates/eligibility";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { readOrganizations } from "@/lib/supabase/organizations";

type Tab = "reports" | "progress" | "certificates" | "distribution";
const validTabs = new Set<Tab>(["reports", "progress", "certificates", "distribution"]);

export default async function SuperAdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const params = await searchParams;
  const tab: Tab = validTabs.has(params.tab as Tab) ? (params.tab as Tab) : "reports";

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const activeEnrollments = store.enrollments.filter((e) => e.status === "ACTIVE" || e.status === "COMPLETED");
    const courseStats = new Map<string, { title: string; sum: number; count: number }>();
    let completedCount = 0;
    let totalSum = 0;

    for (const c of store.courses.filter((c) => c.status === "PUBLISHED")) {
      courseStats.set(c.id, { title: c.title, sum: 0, count: 0 });
    }

    for (const enr of activeEnrollments) {
      const path = evaluateDemoLectureProgression(store, enr.studentId, enr.courseId);
      const pct = path.length ? Math.round((path.filter((i) => i.isCompleted).length / path.length) * 100) : 0;
      totalSum += pct;
      if (pct >= 100) completedCount += 1;
      const entry = courseStats.get(enr.courseId);
      if (entry) {
        entry.sum += pct;
        entry.count += 1;
      }
    }

    const eligibleCount = activeEnrollments.filter(
      (e) => evaluateCertificateEligibility(store, e).eligible
    ).length;

    const telemetry: ReportsDashboardTelemetry = {
      mode: "demo_mock",
      enrolledStudents: activeEnrollments.length,
      courseCompletions: completedCount,
      overallCompletionRate: activeEnrollments.length ? Math.round(totalSum / activeEnrollments.length) : 0,
      courseCompletionBars: [...courseStats.entries()].slice(0, 6).map(([id, s]) => ({
        id,
        title: s.title,
        pct: s.count ? Math.round(s.sum / s.count) : 0,
      })),
      certificatesSummary: {
        supported: true,
        eligible: eligibleCount,
        issued: store.certificates.filter((c) => c.status === "ISSUED" || c.status === "ALLOCATED" || c.status === "DISTRIBUTED").length,
        distributed: store.certificates.filter((c) => c.status === "DISTRIBUTED").length,
      },
      organizations: store.organizations.filter((o) => o.status === "ACTIVE").map((o) => ({ id: o.id, name: o.name })),
    };

    return (
      <AppShell
        roleLabel="Super Admin · Reports & Certificates"
        roleCode="SUPER_ADMIN"
        userName={context.fullName}
        userEmail={context.email}
        isDemoMode
        navGroups={SUPER_ADMIN_NAV}
        breadcrumbs={[{ label: "Reports & Certificates" }]}
      >
        <SuperAdminReportsWorkspace telemetry={telemetry} initialTab={tab} />
      </AppShell>
    );
  }

  const db = createSupabaseAdminClient();
  const [enrCount, progressRows, coursesRows, orgs] = await Promise.all([
    db.from("enrollments").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    db.from("course_progress").select("course_id, lecture_completion_pct").limit(1000),
    db.from("courses").select("id, title").eq("status", "PUBLISHED").is("archived_at", null).limit(20),
    readOrganizations(context),
  ]);

  const progressList = progressRows.data ?? [];
  const completions = progressRows.error ? null : progressList.filter((r) => Number(r.lecture_completion_pct ?? 0) >= 100).length;
  const avgRate = progressRows.error
    ? null
    : progressList.length
    ? Math.round(progressList.reduce((acc, r) => acc + Number(r.lecture_completion_pct ?? 0), 0) / progressList.length)
    : 0;

  const courseCompletionBars = (coursesRows.data ?? []).slice(0, 6).map((c) => {
    const rows = progressList.filter((r) => r.course_id === c.id);
    const pct = rows.length
      ? Math.round(rows.reduce((s, r) => s + Number(r.lecture_completion_pct ?? 0), 0) / rows.length)
      : 0;
    return { id: c.id, title: c.title, pct };
  });

  const telemetry: ReportsDashboardTelemetry = {
    mode: "supabase",
    enrolledStudents: enrCount.error ? null : enrCount.count ?? 0,
    courseCompletions: completions,
    overallCompletionRate: avgRate,
    courseCompletionBars,
    certificatesSummary: {
      supported: false,
      eligible: null,
      issued: null,
      distributed: null,
    },
    organizations: (orgs ?? []).filter((o) => o.status === "ACTIVE").map((o) => ({ id: o.id, name: o.name })),
  };

  return (
    <AppShell
      roleLabel="Super Admin · Reports & Certificates"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Reports & Certificates" }]}
    >
      <SuperAdminReportsWorkspace telemetry={telemetry} initialTab={tab} />
    </AppShell>
  );
}
