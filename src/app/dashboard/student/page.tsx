import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import {
  StudentDashboardView,
  type StudentDashboardAnnouncement,
  type StudentDashboardClass,
  type StudentDashboardTask,
} from "@/components/dashboard/student/StudentDashboardView";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

function formatKarachiDate(iso: string | Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", ...options }).format(
    typeof iso === "string" ? new Date(iso) : iso
  );
}

export default async function StudentDashboardPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [roadmap, attendance, schedulesRes, announcementsRes, assignmentsRes, quizzesRes] =
    await Promise.all([
      admin.rpc("academic_roadmap", { actor: context.userId, payload: { action: "list" } }),
      admin.rpc("academic_attendance", { actor: context.userId, payload: { action: "list" } }),
      admin.rpc("academic_schedule", { actor: context.userId, payload: { action: "list" } }),
      admin.rpc("academic_announcements", { actor: context.userId, payload: { action: "list" } }),
      admin.rpc("academic_assignments", { actor: context.userId, payload: { action: "list" } }),
      admin.rpc("academic_quizzes", { actor: context.userId, payload: { action: "list" } }),
    ]);

  type Lesson = {
    id: string;
    unlocked: boolean;
    completed: boolean;
    lectureNumber: number;
    title: string;
  };
  type Path = {
    enrollmentId: string;
    id: string;
    title: string;
    nextLectureId?: string;
    modules: { lectures: Lesson[] }[];
  };

  const courses = (roadmap.data?.courses ?? []) as Path[];
  const firstCourse = courses[0] ?? null;
  const courseLectures = firstCourse?.modules.flatMap((m) => m.lectures) ?? [];
  const completedCount = courseLectures.filter((l) => l.completed).length;
  const totalCount = courseLectures.length;
  const progressPercent = roadmap.error
    ? null
    : totalCount > 0
      ? Math.round((completedCount / totalCount) * 100)
      : 0;
  const nextLecture =
    courseLectures.find((l) => l.unlocked && !l.completed) ??
    courseLectures.find((l) => l.id === firstCourse?.nextLectureId) ??
    null;

  const attendancePayload = attendance.data as {
    records?: Array<{ status: string }>;
    sessions?: Array<{
      id: string;
      status: string;
      courseName?: string;
      lectureTitle?: string;
      startsAt?: string;
      startedAt?: string;
      expiresAt?: string;
    }>;
  } | null;
  const attRecords = attendancePayload?.records ?? [];
  const attendedCount = attRecords.filter((r) =>
    ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(r.status)
  ).length;
  const attendancePercentLabel = attendance.error
    ? "Unavailable"
    : attRecords.length > 0
      ? `${Math.round((attendedCount / attRecords.length) * 100)}%`
      : "0%";

  const activeSession = (attendancePayload?.sessions ?? []).find((s) => s.status === "ACTIVE");

  const schedulePayload = schedulesRes.data as {
    classes?: Array<{
      id: string;
      title: string;
      courseName: string;
      teacherName: string;
      startsAt: string;
      endsAt: string;
      status: string;
    }>;
  } | null;
  const nowMs = Date.now();
  const upcomingClassList: StudentDashboardClass[] = (schedulePayload?.classes ?? [])
    .filter((c) => c.status !== "CANCELLED" && new Date(c.endsAt).getTime() >= nowMs)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
    .map((c) => ({
      id: c.id,
      title: c.title,
      courseName: c.courseName,
      instructorName: c.teacherName,
      dateLabel: formatKarachiDate(c.startsAt, { weekday: "short", day: "numeric", month: "short" }),
      timeLabel: `${formatKarachiDate(c.startsAt, { hour: "numeric", minute: "2-digit" })} – ${formatKarachiDate(c.endsAt, { hour: "numeric", minute: "2-digit" })}`,
      isLiveSession: Boolean(activeSession),
      href: "/dashboard/student/schedule-attendance?tab=timetable",
    }));

  const nextClass: StudentDashboardClass | null = activeSession
    ? {
        id: activeSession.id,
        title: activeSession.lectureTitle ?? "Live Attendance Session",
        courseName: activeSession.courseName ?? firstCourse?.title ?? "Active Class",
        instructorName: upcomingClassList[0]?.instructorName ?? "Course Instructor",
        dateLabel: formatKarachiDate(activeSession.startedAt ?? new Date(), {
          weekday: "short",
          day: "numeric",
          month: "short",
        }),
        timeLabel: activeSession.expiresAt
          ? `Open until ${formatKarachiDate(activeSession.expiresAt, { hour: "numeric", minute: "2-digit" })}`
          : "Active QR session",
        isLiveSession: true,
        href: "/dashboard/student/schedule-attendance?tab=attendance&scan=1",
      }
    : upcomingClassList[0] ?? null;

  const assignmentsPayload = assignmentsRes.data as {
    assignments?: Array<{ id: string; title: string; dueAt: string; courseId: string }>;
    submissions?: Array<{ assignmentId: string; status: string }>;
  } | null;
  const submittedIds = new Set(
    (assignmentsPayload?.submissions ?? [])
      .filter((s) => s.status !== "REVISION_REQUIRED")
      .map((s) => s.assignmentId)
  );
  const pendingAssignments = (assignmentsPayload?.assignments ?? []).filter(
    (a) => !submittedIds.has(a.id)
  );

  const quizzesPayload = quizzesRes.data as {
    quizzes?: Array<{ id: string; title: string; availableUntil?: string | null; courseId: string }>;
    attempts?: Array<{ quizId: string; passed: boolean | null }>;
  } | null;
  const passedQuizIds = new Set(
    (quizzesPayload?.attempts ?? []).filter((a) => a.passed).map((a) => a.quizId)
  );
  const pendingQuizzes = (quizzesPayload?.quizzes ?? []).filter((q) => !passedQuizIds.has(q.id));

  const courseNameMap = new Map(courses.map((c) => [c.id, c.title]));
  const upcomingTasks: StudentDashboardTask[] = [
    ...pendingAssignments.map((a) => ({
      id: `a-${a.id}`,
      kind: "assignment" as const,
      title: a.title,
      courseName: courseNameMap.get(a.courseId) ?? "Course Assignment",
      dueLabel: `Due ${formatKarachiDate(a.dueAt, { month: "short", day: "numeric" })}`,
      href: `/dashboard/student/assessments?tab=assignments&assignmentId=${encodeURIComponent(a.id)}`,
    })),
    ...pendingQuizzes.map((q) => ({
      id: `q-${q.id}`,
      kind: "quiz" as const,
      title: q.title,
      courseName: courseNameMap.get(q.courseId) ?? "Course Quiz",
      dueLabel: q.availableUntil
        ? `Due ${formatKarachiDate(q.availableUntil, { month: "short", day: "numeric" })}`
        : "Available",
      href: `/dashboard/student/assessments?tab=quizzes&quizId=${encodeURIComponent(q.id)}`,
    })),
  ];

  const announcementsPayload = announcementsRes.data as {
    announcements?: Array<{
      id: string;
      title: string;
      body: string;
      courseTitle?: string | null;
      publishedAt?: string;
      createdAt?: string;
    }>;
  } | null;
  const announcements: StudentDashboardAnnouncement[] = (announcementsPayload?.announcements ?? []).map(
    (ann) => ({
      id: ann.id,
      title: ann.title,
      body: ann.body,
      courseName: ann.courseTitle || "Accountio Academy",
      dateLabel: formatKarachiDate(ann.publishedAt ?? ann.createdAt ?? new Date(), {
        month: "short",
        day: "numeric",
      }),
    })
  );

  const pendingCount =
    assignmentsRes.error || quizzesRes.error ? "Unavailable" : upcomingTasks.length;

  return (
    <AppShell
      roleLabel="Student Learning Workspace"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Dashboard" }, { label: "Dashboard" }]}
    >
      <StudentDashboardView
        firstName={context.fullName.split(" ")[0] || "Student"}
        todayLabel={formatKarachiDate(new Date(), {
          weekday: "long",
          day: "numeric",
          month: "short",
        })}
        enrolledCoursesCount={roadmap.error ? "Unavailable" : courses.length}
        pendingTasksCount={pendingCount}
        attendancePercentLabel={attendancePercentLabel}
        progressPercent={progressPercent}
        activeCourse={
          firstCourse
            ? {
                id: firstCourse.id,
                title: firstCourse.title,
                completedLectures: completedCount,
                totalLectures: totalCount,
                currentLectureId: nextLecture?.id,
                currentLectureLabel: nextLecture
                  ? `Lecture ${String(nextLecture.lectureNumber).padStart(2, "0")}: ${nextLecture.title}`
                  : undefined,
                allCompleted: totalCount > 0 && completedCount === totalCount,
              }
            : null
        }
        nextClass={nextClass}
        upcomingTasks={upcomingTasks}
        announcements={announcements}
        upcomingClasses={upcomingClassList}
        dataError={
          roadmap.error ? "Some learning records could not be loaded. Please refresh." : null
        }
      />
    </AppShell>
  );
}
