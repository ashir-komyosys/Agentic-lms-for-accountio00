import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import {
  TeacherDashboardClient,
  type TeacherDashboardData,
} from "@/components/dashboard/teacher/TeacherDashboardClient";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function TeacherDashboardPage() {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;

  const admin = createSupabaseAdminClient();
  const [assignments, scheduled, activeSessions, coursework] = await Promise.all([
    admin
      .from("teacher_assignments")
      .select("batch_id, course_id, batches(name, code), courses(title, status)")
      .eq("teacher_id", context.userId)
      .eq("is_active", true),
    admin
      .from("scheduled_classes")
      .select("id, title, batch_id, starts_at, ends_at, status, classroom_location", { count: "exact" })
      .eq("teacher_id", context.userId)
      .gte("starts_at", new Date().toISOString())
      .neq("status", "CANCELLED")
      .order("starts_at", { ascending: true })
      .limit(5),
    admin
      .from("attendance_sessions")
      .select("id, session_code, scheduled_class_id, rotation_seconds, window_minutes, status, expires_at", { count: "exact" })
      .eq("teacher_id", context.userId)
      .eq("status", "ACTIVE")
      .gt("expires_at", new Date().toISOString())
      .limit(5),
    admin.rpc("academic_assignments", { actor: context.userId, payload: { action: "list" } }),
  ]);

  const assignedBatches = (assignments.data ?? []).map((a) => {
    const batch = Array.isArray(a.batches) ? a.batches[0] : a.batches;
    const course = Array.isArray(a.courses) ? a.courses[0] : a.courses;
    return {
      batchId: a.batch_id,
      batchName: batch?.name ?? a.batch_id,
      batchCode: batch?.code ?? "",
      courseId: a.course_id,
      courseTitle: course?.title ?? "Course",
      courseStatus: course?.status ?? "PUBLISHED",
    };
  });

  const batchNameById = new Map(assignedBatches.map((b) => [b.batchId, b.batchName]));
  const rawAssignments = (!coursework.error && Array.isArray(coursework.data?.assignments)
    ? coursework.data.assignments
    : []) as Array<{ id: string; title: string; batchId: string }>;
  const assignmentById = new Map(rawAssignments.map((a) => [a.id, a]));

  const rawSubmissions = (!coursework.error && Array.isArray(coursework.data?.submissions)
    ? coursework.data.submissions
    : []) as Array<{
    id: string;
    assignmentId: string;
    status: string;
    score: number | null;
    versions?: Array<{ submittedAt: string }>;
  }>;

  const ungraded = rawSubmissions.filter((s) => s.status === "SUBMITTED" || s.score === null);

  const data: TeacherDashboardData = {
    firstName: context.fullName.trim() || "Teacher",
    assignedBatches,
    upcomingClasses: (scheduled.data ?? []).map((c) => ({
      id: c.id,
      title: c.title,
      startsAt: c.starts_at,
      endsAt: c.ends_at,
      location: c.classroom_location ?? "",
      batchId: c.batch_id,
    })),
    activeSessions: (activeSessions.data ?? []).map((s) => ({
      id: s.id,
      sessionCode: s.session_code,
      scheduledClassId: s.scheduled_class_id ?? null,
      rotationSeconds: s.rotation_seconds,
      windowMinutes: s.window_minutes,
      status: s.status,
    })),
    pendingSubmissions: ungraded.slice(0, 5).map((s) => {
      const asgn = assignmentById.get(s.assignmentId);
      return {
        id: s.id,
        assignmentId: s.assignmentId,
        assignmentTitle: asgn?.title ?? "Assignment Submission",
        batchName: (asgn?.batchId ? batchNameById.get(asgn.batchId) : null) ?? "Assigned Batch",
        submittedAt: s.versions?.[0]?.submittedAt ?? new Date().toISOString(),
        status: s.status,
      };
    }),
    counts: {
      batches: assignments.error ? null : assignedBatches.length,
      upcomingClasses: scheduled.error ? null : scheduled.count ?? 0,
      pendingGrading: coursework.error ? null : ungraded.length,
      activeQr: activeSessions.error ? null : activeSessions.count ?? 0,
    },
    partialError:
      assignments.error || scheduled.error || activeSessions.error || coursework.error
        ? "Some dashboard metrics could not be loaded cleanly. Refresh or check individual tabs."
        : null,
  };

  return <TeacherDashboardClient data={data} />;
}
