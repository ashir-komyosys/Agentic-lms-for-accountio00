import { academicRequest } from "@/lib/supabase/academic";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";

const activitySchema = z.object({ action: z.literal("complete_activity"), lectureId: z.string().min(1), enrollmentId: z.uuid().optional() });

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") return academicRequest(context, "academic_roadmap", { action: "list" });
  if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const store = getDemoStore();
  const enrollments = store.enrollments.filter((item) => item.studentId === context.userId && item.status === "ACTIVE");
  const authorized = enrollments.filter(e => authorizeAction(context, "courses.read", { organizationId: e.organizationId, studentEnrolled: true }).allowed);
  if (enrollments.length && !authorized.length) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const courses = authorized.flatMap((enrollment) => {
    const course = store.courses.find((item) => item.id === enrollment.courseId);
    if (!course) return [];
    const progression = evaluateDemoLectureProgression(store, context.userId, course.id);
    return [{
      id: course.id,
      title: course.title,
      description: course.description,
      coverImageUrl: (course as { coverImageUrl?: string | null }).coverImageUrl ?? null,
      batchName: store.batches.find((batch) => batch.id === enrollment.batchId)?.name ?? "Enrolled course",
      modules: store.modules.filter((item) => item.courseId === course.id).sort((a, b) => a.moduleNumber - b.moduleNumber).map((module) => ({
        id: module.id,
        moduleNumber: module.moduleNumber,
        title: module.title,
        lectures: progression.filter((item) => item.lecture.moduleId === module.id).map((item) => ({
          id: item.lecture.id,
          lectureNumber: item.lecture.lectureNumber,
          title: item.lecture.title,
          summary: item.lecture.summary,
          contentMarkdown: item.unlocked ? item.lecture.contentMarkdown : "",
          videoUrl: item.unlocked ? ((item.lecture as { videoUrl?: string }).videoUrl ?? "") : "",
          resources: item.unlocked
            ? store.learningResources
                .filter((r) => r.lectureId === item.lecture.id && r.publicationStatus === "PUBLISHED" && !r.isArchived)
                .map((r) => ({
                  id: r.id,
                  title: r.description || r.category || "Lecture material",
                  resourceType: r.resourceType,
                  resourceUrl: r.resourceUrl ?? null,
                  noteContent: r.noteContent ?? null,
                }))
            : [],
          durationMinutes: item.lecture.durationMinutes,
          status: item.lecture.status,
          unlocked: item.unlocked,
          completed: item.isCompleted,
          lockReasons: item.lockReasons,
          mandatoryAssignmentCount: store.assignments.filter((assignment) => assignment.lectureId === item.lecture.id && assignment.isMandatory && assignment.status !== "DRAFT").length,
          mandatoryQuizCount: store.quizzes.filter((quiz) => quiz.lectureId === item.lecture.id && quiz.isMandatory && quiz.status !== "DRAFT").length,
        })),
      })),
    }];
  });
  return NextResponse.json({ mode: "demo_mock", courses });
}

export async function POST(request: Request) {
  const parsed = activitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.mode === "supabase") {
    if (!parsed.data.enrollmentId || !z.uuid().safeParse(parsed.data.lectureId).success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 422 });
    return academicRequest(context, "academic_roadmap", parsed.data);
  }
  const store = getDemoStore();
  const lecture = store.lectures.find((item) => item.id === parsed.data.lectureId);
  if (!lecture || lecture.status !== "PUBLISHED") return NextResponse.json({ error: "LECTURE_UNAVAILABLE" }, { status: 404 });
  const enrolled = context.primaryRole === "STUDENT" && store.enrollments.some((item) => item.studentId === context.userId && item.courseId === lecture.courseId && item.status === "ACTIVE" && authorizeAction(context, "courses.read", { organizationId: item.organizationId, studentEnrolled: true }).allowed);
  if (!enrolled) return NextResponse.json({ error: "NOT_ENROLLED" }, { status: 403 });
  const state = evaluateDemoLectureProgression(store, context.userId, lecture.courseId).find((item) => item.lecture.id === lecture.id);
  if (!state?.unlocked) return NextResponse.json({ error: "LECTURE_LOCKED", message: state?.lockReasons.join(" ") ?? "This lecture is locked." }, { status: 423 });
  const completed = new Set(store.activityCompletedLectureIds[context.userId] ?? []);
  if (!completed.has(lecture.id)) {
    completed.add(lecture.id);
    store.activityCompletedLectureIds[context.userId] = [...completed];
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "LECTURE_ACTIVITY_COMPLETED", resourceType: "lectures", resourceId: lecture.id, details: { courseId: lecture.courseId } });
  }
  const progression = evaluateDemoLectureProgression(store, context.userId, lecture.courseId);
  return NextResponse.json({ mode: "demo_mock", completedLectureId: lecture.id, lectures: progression.map((item) => ({ id: item.lecture.id, unlocked: item.unlocked, completed: item.isCompleted, lockReasons: item.lockReasons })) });
}
