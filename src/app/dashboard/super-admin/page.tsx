import { AppShell } from "@/components/layout/AppShell";
import { SUPER_ADMIN_NAV } from "@/components/layout/RoleNav";
import {
  SuperAdminDashboardClient,
  type DateRangeOption,
  type SuperAdminDashboardData,
} from "@/components/dashboard/SuperAdminDashboardClient";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

function parseRange(raw?: string): { range: DateRangeOption; since: Date | null; label: string } {
  if (raw === "7d") {
    return { range: "7d", since: new Date(Date.now() - 7 * 86400_000), label: "Last 7 days" };
  }
  if (raw === "90d") {
    return { range: "90d", since: new Date(Date.now() - 90 * 86400_000), label: "Last 90 days" };
  }
  if (raw === "all") {
    return { range: "all", since: null, label: "All time" };
  }
  return { range: "30d", since: new Date(Date.now() - 30 * 86400_000), label: "Last 30 days" };
}

function firstName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  const honorifics = new Set(["Dr.", "Prof.", "Engr.", "Mr.", "Ms.", "Mrs."]);
  if (honorifics.has(parts[0] ?? "") && parts[1]) return parts[1];
  return parts[0] || "Admin";
}

function formatTimeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-PK", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function classifyAuditKind(action: string, resourceType: string): SuperAdminDashboardData["recentActivity"][number]["kind"] {
  const upper = `${action} ${resourceType}`.toUpperCase();
  if (upper.includes("ORGANIZATION")) return "org";
  if (upper.includes("QUIZ") || upper.includes("RESET")) return "quiz";
  if (upper.includes("COURSE") || upper.includes("BATCH") || upper.includes("LECTURE")) return "course";
  if (upper.includes("TEACHER")) return "teacher";
  if (upper.includes("STUDENT") || upper.includes("ENROLL") || upper.includes("USER")) return "student";
  return "system";
}

function formatActionTitle(action: string): string {
  return action
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function bucketEnrollmentSeries(timestamps: string[], range: DateRangeOption) {
  if (!timestamps.length) return [];
  const counts = new Map<string, number>();
  const sorted = [...timestamps].sort();
  if (range === "7d") {
    for (const ts of sorted) {
      const label = new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  } else {
    for (const ts of sorted) {
      const label = new Date(ts).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  let running = 0;
  return [...counts.entries()].slice(-8).map(([label, delta]) => {
    running += delta;
    return { label, value: running };
  });
}

export default async function SuperAdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const guard = await requireRoleWorkspace(["SUPER_ADMIN"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  const { range: rawRange } = await searchParams;
  const { range, since, label: rangeLabel } = parseRange(rawRange);

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const activeStudents = store.users.filter((u) => u.primaryRole === "STUDENT" && u.accountStatus !== "ARCHIVED");
    const activeOrgs = store.organizations.filter((o) => o.status === "ACTIVE");
    const publishedCourses = store.courses.filter((c) => c.status === "PUBLISHED");
    const activeBatches = store.batches.filter((b) => b.status === "ACTIVE");
    const pendingRequests = store.approvalRequests.filter((a) => a.status === "PENDING");
    const studentPending = pendingRequests.filter((a) => a.requestType === "STUDENT_APPLICATION").length;
    const teacherPending = pendingRequests.filter((a) => a.requestType === "TEACHER_APPLICATION").length;
    const resetPending = pendingRequests.filter((a) => a.requestType === "QUIZ_RESET").length + store.quizResetRequests.filter((r) => r.status === "PENDING").length;

    const activeEnrollments = store.enrollments.filter((e) => e.status === "ACTIVE" || e.status === "COMPLETED");
    let completedCount = 0;
    let inProgressCount = 0;
    let notStartedCount = 0;
    let sumPct = 0;

    for (const enr of activeEnrollments) {
      const path = evaluateDemoLectureProgression(store, enr.studentId, enr.courseId);
      const completedLectures = path.filter((item) => item.isCompleted).length;
      const pct = path.length ? Math.round((completedLectures / path.length) * 100) : 0;
      sumPct += pct;
      if (pct >= 100) completedCount += 1;
      else if (pct > 0) inProgressCount += 1;
      else notStartedCount += 1;
    }

    const totalEnr = activeEnrollments.length;
    const averagePct = totalEnr ? Math.round(sumPct / totalEnr) : 0;
    const completedPct = totalEnr ? Math.round((completedCount / totalEnr) * 100) : 0;
    const inProgressPct = totalEnr ? Math.round((inProgressCount / totalEnr) * 100) : 0;
    const notStartedPct = totalEnr ? Math.max(0, 100 - completedPct - inProgressPct) : 0;

    const enrollmentTrend = bucketEnrollmentSeries(
      store.auditLogs
        .filter((log) => log.action.includes("ENROLL") || log.action.includes("USER"))
        .map((log) => log.createdAt),
      range
    );

    const userLookup = new Map(store.users.map((u) => [u.id, u.fullName]));
    const sinceIso = since?.toISOString() ?? null;
    const filteredAudits = store.auditLogs.filter((log) => !sinceIso || log.createdAt >= sinceIso).slice(0, 8);

    const data: SuperAdminDashboardData = {
      firstName: firstName(context.fullName),
      range,
      rangeLabel,
      kpis: {
        students: activeStudents.length,
        studentsDeltaLabel: `${activeEnrollments.length} active course enrollments`,
        organizations: activeOrgs.length,
        organizationsSublabel: `${store.organizations.length} total partner institutions`,
        activeCourses: publishedCourses.length,
        coursesSublabel: `${activeBatches.length} active cohort batches`,
        pendingApprovals: pendingRequests.length,
        approvalsSublabel: "Students, teachers & reset requests",
      },
      enrollmentTrend: enrollmentTrend.length
        ? enrollmentTrend
        : store.organizations.map((org) => ({
            label: org.shortCode || org.name.slice(0, 6),
            value: store.users.filter((u) => u.organizationId === org.id && u.primaryRole === "STUDENT").length,
          })),
      academicProgress: {
        available: true,
        averagePct,
        completedPct,
        inProgressPct,
        notStartedPct,
        completedCount,
        inProgressCount,
        notStartedCount,
      },
      actionCenter: {
        studentApprovals: studentPending,
        teacherRequests: teacherPending,
        quizResets: resetPending,
        otherPending: Math.max(0, pendingRequests.length - studentPending - teacherPending),
      },
      recentActivity: filteredAudits.map((log) => ({
        id: log.id,
        activity: formatActionTitle(log.action),
        details: typeof log.details?.reason === "string"
          ? log.details.reason
          : `${log.resourceType.replaceAll("_", " ")} (${log.outcome.toLowerCase()})`,
        by: (log.actorUserId ? userLookup.get(log.actorUserId) : null) ?? "System",
        time: formatTimeLabel(log.createdAt),
        status: log.outcome === "DENIED" ? "Denied" : log.action.includes("APPROVED") ? "Approved" : "Completed",
        kind: classifyAuditKind(log.action, log.resourceType),
      })),
    };

    return (
      <AppShell
        roleLabel="Super Admin · Platform Owner"
        roleCode="SUPER_ADMIN"
        userName={context.fullName}
        userEmail={context.email}
        isDemoMode
        navGroups={SUPER_ADMIN_NAV}
        breadcrumbs={[{ label: "Dashboard" }]}
      >
        <SuperAdminDashboardClient data={data} />
      </AppShell>
    );
  }

  // Live Supabase Dashboard Queries
  const admin = createSupabaseAdminClient();
  const sinceIso = since?.toISOString() ?? null;

  let studentsPeriodQuery = admin
    .from("user_profiles")
    .select("id", { count: "exact", head: true })
    .eq("primary_role_code", "STUDENT")
    .is("archived_at", null);
  if (sinceIso) studentsPeriodQuery = studentsPeriodQuery.gte("created_at", sinceIso);

  let enrollmentSeriesQuery = admin
    .from("enrollments")
    .select("enrolled_at")
    .in("status", ["ACTIVE", "COMPLETED"])
    .order("enrolled_at", { ascending: true })
    .limit(1000);
  if (sinceIso) enrollmentSeriesQuery = enrollmentSeriesQuery.gte("enrolled_at", sinceIso);

  const [
    studentsTotal,
    studentsInPeriod,
    orgsTotal,
    activeOrgs,
    publishedCourses,
    activeBatches,
    pendingApprovals,
    pendingBreakdown,
    enrollmentSeries,
    progressRows,
    recentAudits,
  ] = await Promise.all([
    admin.from("user_profiles").select("id", { count: "exact", head: true }).eq("primary_role_code", "STUDENT").is("archived_at", null),
    studentsPeriodQuery,
    admin.from("organizations").select("id", { count: "exact", head: true }).is("archived_at", null),
    admin.from("organizations").select("id", { count: "exact", head: true }).eq("status", "ACTIVE").is("archived_at", null),
    admin.from("courses").select("id", { count: "exact", head: true }).eq("status", "PUBLISHED").is("archived_at", null),
    admin.from("batches").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    admin.from("approval_requests").select("id", { count: "exact", head: true }).eq("status", "PENDING"),
    admin.from("approval_requests").select("request_type").eq("status", "PENDING").limit(200),
    enrollmentSeriesQuery,
    admin.from("course_progress").select("lecture_completion_pct").limit(1000),
    admin.from("audit_logs").select("id, action, resource_type, outcome, details, actor_user_id, created_at").order("created_at", { ascending: false }).limit(8),
  ]);

  const auditRows = recentAudits.data ?? [];
  const actorIds = [...new Set(auditRows.map((a) => a.actor_user_id).filter(Boolean) as string[])];
  const actorRes = actorIds.length
    ? await admin.from("user_profiles").select("id, full_name").in("id", actorIds)
    : { data: [], error: null };
  const actorMap = new Map((actorRes.data ?? []).map((u) => [u.id, u.full_name]));

  const hasErrors = [
    studentsTotal.error,
    orgsTotal.error,
    activeOrgs.error,
    publishedCourses.error,
    pendingApprovals.error,
    recentAudits.error,
  ].some(Boolean);

  const pendingList = pendingBreakdown.data ?? [];
  const studentPending = pendingBreakdown.error ? null : pendingList.filter((r) => r.request_type === "STUDENT_APPLICATION").length;
  const teacherPending = pendingBreakdown.error ? null : pendingList.filter((r) => r.request_type === "TEACHER_APPLICATION").length;
  const resetPending = pendingBreakdown.error ? null : pendingList.filter((r) => r.request_type === "QUIZ_RESET").length;

  const progressList = progressRows.data ?? [];
  let completedCount = 0;
  let inProgressCount = 0;
  let notStartedCount = 0;
  let sumPct = 0;
  for (const row of progressList) {
    const pct = Number(row.lecture_completion_pct ?? 0);
    sumPct += pct;
    if (pct >= 100) completedCount += 1;
    else if (pct > 0) inProgressCount += 1;
    else notStartedCount += 1;
  }
  const pTotal = progressList.length;
  const averagePct = pTotal ? Math.round(sumPct / pTotal) : 0;
  const completedPct = pTotal ? Math.round((completedCount / pTotal) * 100) : 0;
  const inProgressPct = pTotal ? Math.round((inProgressCount / pTotal) * 100) : 0;
  const notStartedPct = pTotal ? Math.max(0, 100 - completedPct - inProgressPct) : 0;

  const data: SuperAdminDashboardData = {
    firstName: firstName(context.fullName),
    range,
    rangeLabel,
    partialError: hasErrors
      ? "Some live Supabase telemetry could not be loaded. Available metrics are shown below."
      : null,
    kpis: {
      students: studentsTotal.error ? null : studentsTotal.count ?? 0,
      studentsDeltaLabel: studentsInPeriod.error
        ? "Period delta unavailable"
        : `+${studentsInPeriod.count ?? 0} joined (${rangeLabel})`,
      organizations: activeOrgs.error ? null : activeOrgs.count ?? 0,
      organizationsSublabel: orgsTotal.error
        ? "Total count unavailable"
        : `${orgsTotal.count ?? 0} universities & partner institutes`,
      activeCourses: publishedCourses.error ? null : publishedCourses.count ?? 0,
      coursesSublabel: activeBatches.error
        ? "Active batch count unavailable"
        : `${activeBatches.count ?? 0} active cohort batches`,
      pendingApprovals: pendingApprovals.error ? null : pendingApprovals.count ?? 0,
      approvalsSublabel: "Students, teachers & reset requests",
    },
    enrollmentTrend: bucketEnrollmentSeries(
      (enrollmentSeries.data ?? []).map((e) => String(e.enrolled_at)),
      range
    ),
    academicProgress: {
      available: !progressRows.error,
      averagePct,
      completedPct,
      inProgressPct,
      notStartedPct,
      completedCount,
      inProgressCount,
      notStartedCount,
    },
    actionCenter: {
      studentApprovals: studentPending,
      teacherRequests: teacherPending,
      quizResets: resetPending,
      otherPending: pendingBreakdown.error
        ? null
        : Math.max(0, pendingList.length - (studentPending ?? 0) - (teacherPending ?? 0) - (resetPending ?? 0)),
    },
    recentActivity: auditRows.map((log) => {
      const detailsObj = (log.details && typeof log.details === "object" ? log.details : {}) as Record<string, unknown>;
      return {
        id: log.id,
        activity: formatActionTitle(log.action),
        details: typeof detailsObj.reason === "string"
          ? detailsObj.reason
          : `${String(log.resource_type).replaceAll("_", " ")} (${String(log.outcome).toLowerCase()})`,
        by: (log.actor_user_id ? actorMap.get(log.actor_user_id) : null) ?? "System",
        time: formatTimeLabel(log.created_at),
        status: log.outcome === "DENIED" ? "Denied" : log.action.includes("APPROVED") ? "Approved" : "Completed",
        kind: classifyAuditKind(log.action, log.resource_type),
      };
    }),
  };

  return (
    <AppShell
      roleLabel="Super Admin · Platform Owner"
      roleCode="SUPER_ADMIN"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={SUPER_ADMIN_NAV}
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      <SuperAdminDashboardClient data={data} />
    </AppShell>
  );
}
