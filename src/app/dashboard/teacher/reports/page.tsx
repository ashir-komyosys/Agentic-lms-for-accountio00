import {
  TeacherOutcomesHub,
  type TeacherStudentProgressRow,
} from "@/components/dashboard/teacher/TeacherOutcomesHub";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type OutcomesTab = "progress" | "reports" | "certificates" | "announcements";
const validTabs = new Set<OutcomesTab>(["progress", "reports", "certificates", "announcements"]);

export default async function TeacherReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const guard = await requireRoleWorkspace(["TEACHER"]);
  if ("unconfigured" in guard) return guard.unconfigured;
  const { context } = guard;
  const params = await searchParams;
  const tab: OutcomesTab = validTabs.has(params.tab as OutcomesTab)
    ? (params.tab as OutcomesTab)
    : "progress";

  let studentRows: TeacherStudentProgressRow[] = [];

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const myBatchIds = new Set(
      store.batches.filter((b) => b.teacherIds.includes(context.userId)).map((b) => b.id)
    );
    studentRows = store.enrollments
      .filter((e) => myBatchIds.has(e.batchId) && (e.status === "ACTIVE" || e.status === "COMPLETED"))
      .map((e) => {
        const student = store.users.find((u) => u.id === e.studentId);
        const course = store.courses.find((c) => c.id === e.courseId);
        const batch = store.batches.find((b) => b.id === e.batchId);
        const path = evaluateDemoLectureProgression(store, e.studentId, e.courseId);
        const pct = path.length
          ? Math.round((path.filter((i) => i.isCompleted).length / path.length) * 100)
          : 0;
        return {
          enrollmentId: e.id,
          studentName: student?.fullName ?? "Student",
          studentEmail: student?.email ?? "",
          courseTitle: course?.title ?? "Course",
          batchName: batch?.name ?? "Batch",
          completionPct: pct,
          status: e.status,
        };
      });
  } else {
    const db = createSupabaseAdminClient();
    const { data: ta } = await db
      .from("teacher_assignments")
      .select("batch_id, batches(name), courses(title)")
      .eq("teacher_id", context.userId)
      .eq("is_active", true);

    const batchIds = (ta ?? []).map((a) => a.batch_id);
    if (batchIds.length > 0) {
      const [{ data: enrollments }, { data: progress }] = await Promise.all([
        db
          .from("enrollments")
          .select("id, student_id, batch_id, course_id, status")
          .in("batch_id", batchIds)
          .in("status", ["ACTIVE", "COMPLETED"])
          .limit(200),
        db
          .from("course_progress")
          .select("student_id, course_id, lecture_completion_pct")
          .limit(500),
      ]);

      const studentIds = [...new Set((enrollments ?? []).map((e) => e.student_id))];
      const { data: profiles } = studentIds.length
        ? await db.from("user_profiles").select("id, full_name, email").in("id", studentIds)
        : { data: [] };

      const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
      const progressMap = new Map(
        (progress ?? []).map((p) => [`${p.student_id}:${p.course_id}`, Number(p.lecture_completion_pct ?? 0)])
      );
      const batchMeta = new Map(
        (ta ?? []).map((a) => {
          const b = Array.isArray(a.batches) ? a.batches[0] : a.batches;
          const c = Array.isArray(a.courses) ? a.courses[0] : a.courses;
          return [a.batch_id, { batchName: b?.name ?? a.batch_id, courseTitle: c?.title ?? "Course" }];
        })
      );

      studentRows = (enrollments ?? []).map((e) => {
        const prof = profileMap.get(e.student_id);
        const meta = batchMeta.get(e.batch_id);
        return {
          enrollmentId: e.id,
          studentName: prof?.full_name ?? "Student",
          studentEmail: prof?.email ?? "",
          courseTitle: meta?.courseTitle ?? "Course",
          batchName: meta?.batchName ?? e.batch_id,
          completionPct: Math.round(progressMap.get(`${e.student_id}:${e.course_id}`) ?? 0),
          status: e.status,
        };
      });
    }
  }

  return <TeacherOutcomesHub initialTab={tab} studentRows={studentRows} />;
}
