import Link from "next/link";
import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import { Award, BookOpen, CheckCircle2, Lock, PlayCircle, QrCode, RotateCcw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import {
  Card,
  KpiCard,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function StudentDashboardPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [roadmap, quizAttempts, attendance] = await Promise.all([
    admin.rpc("academic_roadmap", { actor: context.userId, payload: { action: "list" } }),
    admin.rpc("academic_attendance", { actor: context.userId, payload: { action: "list" } }),
    admin.from("quiz_attempts").select("id", { count: "exact", head: true }).eq("student_id", context.userId),
  ]);
  const attendanceRecords = (attendance.data as { records?: unknown[] } | null)?.records;
  type Lesson = { id: string; unlocked: boolean; completed: boolean; lockReasons: string[]; lectureNumber: number; title: string };
  type Path = { enrollmentId: string; modules: { lectures: Lesson[] }[] };
  const enrollments = { error: roadmap.error, data: (roadmap.data?.courses ?? []) as Path[] };
  const lectureProgress = {
    error: roadmap.error,
    data: enrollments.data.flatMap(c => c.modules.flatMap(m => m.lectures.map(l => ({
      lecture_id: c.enrollmentId + l.id, is_unlocked: l.unlocked, is_completed: l.completed,
      lock_reasons: l.lockReasons, lectures: { lecture_number: l.lectureNumber, title: l.title },
    })))),
  };
  const completedLectures = { error: roadmap.error, count: lectureProgress.data.filter(l => l.is_completed).length };
  const currentUnlocked = (lectureProgress.data ?? []).find((lp) => lp.is_unlocked && !lp.is_completed);
  const currentLectureObj = currentUnlocked
    ? Array.isArray(currentUnlocked.lectures)
      ? currentUnlocked.lectures[0]
      : currentUnlocked.lectures
    : null;

  return (
    <AppShell
      roleLabel="Student Learning Workspace"
      roleCode="STUDENT"
      userName={context.fullName}
      userEmail={context.email}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Student" }, { label: "Learning Dashboard" }]}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Student Learning Workspace"
          title={`Welcome back, ${context.fullName.split(" ")[0]}`}
          description="Follow your sequential course roadmap, complete assessments, and track attendance."
        />

        {/* Action-First Learning Banner */}
        <Card className="border-[var(--primary)]/25 bg-[var(--primary-soft)] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary-accessible)]">
                Next Actionable Learning Task
              </p>
              <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">
                {currentLectureObj
                  ? `Lecture ${String(currentLectureObj.lecture_number).padStart(2, "0")}: ${currentLectureObj.title}`
                  : lectureProgress.error
                  ? "Learning status unavailable"
                  : "No unlocked lecture yet"}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Complete required lecture activities, submit mandatory assignments, and pass quizzes according to your course policy to unlock the next lecture.
              </p>
            </div>
            <Link
              href="/dashboard/student/learning-path"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              <PlayCircle className="h-4 w-4" /> Continue Learning
            </Link>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link href="/dashboard/student/learning-path" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Enrolled Courses"
              value={enrollments.error ? "Unavailable" : (enrollments.data ?? []).length}
              icon={<BookOpen className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/student/learning-path" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Completed Lectures"
              value={completedLectures.error ? "Unavailable" : completedLectures.count ?? "Unavailable"}
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/student/quizzes" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard
              label="Quiz Attempts"
              value={quizAttempts.error ? "Unavailable" : quizAttempts.count ?? "Unavailable"}
              sublabel="Across enrolled quizzes"
              icon={<RotateCcw className="h-4 w-4" />}
            />
          </Link>
          <Link href="/dashboard/student/attendance" className="rounded-xl focus-visible:outline outline-offset-2">
            <KpiCard label="Attendance records"
              value={!attendance.error && Array.isArray(attendanceRecords) ? attendanceRecords.length : "Unavailable"}
              icon={<QrCode className="h-4 w-4" />} />
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <Card id="roadmap" className="p-5 lg:col-span-7">
            <SectionHeader
              icon={<BookOpen className="h-4 w-4" />}
              title="Course Learning Roadmap"
              description="Lecture access follows your published course progression."
            />
            {lectureProgress.error ? (
              <p className="py-6 text-xs text-[var(--danger)]">
                Learning progress is temporarily unavailable.
              </p>
            ) : (lectureProgress.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)]">
                No lecture progression records yet. Once enrolled in an active batch, unlocked lectures appear here.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                {(lectureProgress.data ?? []).map((lp) => {
                  const lec = Array.isArray(lp.lectures) ? lp.lectures[0] : lp.lectures;
                  const reasons = Array.isArray(lp.lock_reasons) ? (lp.lock_reasons as string[]) : [];
                  return (
                    <div
                      key={lp.lecture_id}
                      className="flex flex-col gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                          {lp.is_completed ? (
                            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                          ) : lp.is_unlocked ? (
                            <PlayCircle className="h-4 w-4 text-[var(--primary)]" />
                          ) : (
                            <Lock className="h-4 w-4 text-[var(--text-muted)]" />
                          )}
                          Lecture {String(lec?.lecture_number ?? 0).padStart(2, "0")} ·{" "}
                          {lec?.title ?? "Lecture"}
                        </span>
                        <StatusBadge
                          tone={lp.is_completed ? "success" : lp.is_unlocked ? "brand" : "neutral"}
                        >
                          {lp.is_completed ? "Completed" : lp.is_unlocked ? "Unlocked" : "Locked"}
                        </StatusBadge>
                      </div>
                      {!lp.is_unlocked && reasons.length > 0 && (
                        <p className="pl-6 text-[11px] text-[var(--warning)]">
                          Locked: {reasons.join(" ")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <div className="space-y-5 lg:col-span-5">
            <Card id="quizzes" className="p-5">
              <SectionHeader
                icon={<RotateCcw className="h-4 w-4" />}
                title="Quiz Attempts"
                description="Attempt limits and reset eligibility are evaluated for each quiz by policy."
              />
              <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
                <span>Total attempts recorded</span>
                <span className="font-bold tabular-nums">
                  {quizAttempts.error ? "Unavailable" : quizAttempts.count ?? "Unavailable"}
                </span>
              </div>
            </Card>

            <Card id="tutor" className="p-5">
              <SectionHeader
                icon={<Sparkles className="h-4 w-4" />}
                title="AI Learning Tutor"
                description="The AI tutor becomes available after an approved provider and course-scoped controls are configured."
              />
            </Card>

            <Card id="certificates" className="p-5">
              <SectionHeader
                icon={<Award className="h-4 w-4" />}
                title="Certificate Eligibility"
                description="Digital certificates become downloadable after Accountio issuance and authorized partner release."
              />
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
