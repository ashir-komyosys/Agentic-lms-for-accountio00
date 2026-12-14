import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, evaluateDemoLectureProgression, getDemoStore } from "@/lib/demo/store";

const activitySchema = z.object({ action: z.literal("complete_activity"), lectureId: z.string().min(1) });

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const permission = authorizeAction(context, "courses.read", { organizationId: context.subject.activeOrgMemberships[0] ?? null });
  if (context.primaryRole !== "STUDENT" || !permission.allowed) return NextResponse.json({ error: "FORBIDDEN", message: permission.reason }, { status: 403 });
  if (context.mode !== "demo_mock") return NextResponse.json({ error: "DEMO_WORKFLOW_ONLY", message: "The learning-path workspace is currently available in development demo mode." }, { status: 501 });

  const store = getDemoStore();
  const enrollments = store.enrollments.filter((item) => item.studentId === context.userId && item.status === "ACTIVE");
  const courses = enrollments.flatMap((enrollment) => {
    const course = store.courses.find((item) => item.id === enrollment.courseId);
    if (!course) return [];
    const progression = evaluateDemoLectureProgression(store, context.userId, course.id);
    return [{
      id: course.id,
      title: course.title,
      description: course.description,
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
  const permission = authorizeAction(context, "courses.read", { organizationId: context.subject.activeOrgMemberships[0] ?? null });
  if (context.primaryRole !== "STUDENT" || !permission.allowed) return NextResponse.json({ error: "FORBIDDEN", message: permission.reason }, { status: 403 });
  if (context.mode !== "demo_mock") return NextResponse.json({ error: "DEMO_WORKFLOW_ONLY", message: "Lecture activity completion is currently available in development demo mode." }, { status: 501 });

  const store = getDemoStore();
  const lecture = store.lectures.find((item) => item.id === parsed.data.lectureId);
  if (!lecture || lecture.status !== "PUBLISHED") return NextResponse.json({ error: "LECTURE_UNAVAILABLE" }, { status: 404 });
  const enrolled = store.enrollments.some((item) => item.studentId === context.userId && item.courseId === lecture.courseId && item.status === "ACTIVE");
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
