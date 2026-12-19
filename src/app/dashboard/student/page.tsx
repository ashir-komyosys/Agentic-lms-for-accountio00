import { DemoRoleDashboard } from "@/components/dashboard/DemoRoleDashboard";
import { Award, BookOpen, CheckCircle2, Lock, PlayCircle, QrCode, RotateCcw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { Card, KpiCard, StatusBadge } from "@/components/ui/primitives";
import { requireRoleWorkspace } from "@/lib/auth/guard";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export default async function StudentDashboardPage() {
  const guard = await requireRoleWorkspace(["STUDENT"]);
  if ("unconfigured" in guard) return guard.unconfigured;

  const { context } = guard;
  if (context.mode === "demo_mock") return <DemoRoleDashboard context={context} />;
  const admin = createSupabaseAdminClient();

  const [enrollments, lectureProgress, completedLectures, quizAttempts] = await Promise.all([
    admin
      .from("enrollments")
      .select("batch_id, course_id, courses(title), batches(name)")
      .eq("student_id", context.userId)
      .eq("status", "ACTIVE"),
    admin
      .from("lecture_progress")
      .select("lecture_id, is_unlocked, is_completed, lock_reasons, lectures(lecture_number, title)")
      .eq("student_id", context.userId)
      .order("lectures(lecture_number)", { ascending: true })
      .limit(12),
    admin
      .from("lecture_progress")
      .select("*", { count: "exact", head: true })
      .eq("student_id", context.userId)
      .eq("is_completed", true),
    admin
      .from("quiz_attempts")
      .select("id, quiz_id, attempt_number, score_percentage, passed, quizzes(title, max_attempts)", { count: "exact" })
      .eq("student_id", context.userId)
      .order("started_at", { ascending: false })
      .limit(10),
  ]);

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
        {/* Action-First Learning Banner (no marketing fluff) */}
        <Card className="border-[#EA5003]/30 bg-[var(--acc-warm-surface)] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#EA5003]">
                Next Actionable Learning Task
              </p>
              <h1 className="mt-1 text-xl font-bold">
                {currentLectureObj
                  ? `Lecture ${String(currentLectureObj.lecture_number).padStart(2, "0")}: ${currentLectureObj.title}`
                  : lectureProgress.error ? "Learning status unavailable" : "No unlocked lecture yet"}
              </h1>
              <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">
                Complete required lecture activities, submit mandatory assignments, and pass quizzes according to your course policy to unlock the next lecture.
              </p>
            </div>
            <a
              href="#roadmap"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#EA5003] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#D94700]"
            >
              <PlayCircle className="h-4 w-4" /> Continue Learning
            </a>
          </div>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Enrolled Courses" value={enrollments.error ? "Unavailable" : (enrollments.data ?? []).length} icon={<BookOpen className="h-4 w-4" />} />
          <KpiCard
            label="Completed Lectures"
            value={completedLectures.error ? "Unavailable" : completedLectures.count ?? "Unavailable"}
            icon={<CheckCircle2 className="h-4 w-4" />}
          />
          <KpiCard
            label="Quiz Attempts"
            value={quizAttempts.error ? "Unavailable" : quizAttempts.count ?? "Unavailable"}
            sublabel="Across enrolled quizzes"
            icon={<RotateCcw className="h-4 w-4" />}
          />
          <KpiCard label="Attendance Check-In" value="Not connected" icon={<QrCode className="h-4 w-4" />} />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Sequential Learning Roadmap */}
          <Card id="roadmap" className="p-5 lg:col-span-7">
            <h2 className="text-sm font-bold mb-1">Course Learning Roadmap</h2>
            <p className="text-xs text-[var(--acc-text-secondary)] mb-4">
              Lecture access follows your published course progression.
            </p>
            {lectureProgress.error ? (
              <p className="py-6 text-xs text-red-700">Learning progress is temporarily unavailable.</p>
            ) : (lectureProgress.data ?? []).length === 0 ? (
              <p className="py-6 text-xs text-[var(--acc-text-secondary)]">
                No lecture progression records yet. Once enrolled in an active batch, unlocked lectures appear here.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {(lectureProgress.data ?? []).map((lp) => {
                  const lec = Array.isArray(lp.lectures) ? lp.lectures[0] : lp.lectures;
                  const reasons = Array.isArray(lp.lock_reasons) ? (lp.lock_reasons as string[]) : [];
                  return (
                    <div
                      key={lp.lecture_id}
                      className="flex flex-col gap-1.5 rounded-lg border border-[var(--acc-border)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-semibold">
                          {lp.is_completed ? (
                            <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                          ) : lp.is_unlocked ? (
                            <PlayCircle className="h-4 w-4 text-[#EA5003]" />
                          ) : (
                            <Lock className="h-4 w-4 text-zinc-400" />
                          )}
                          Lecture {String(lec?.lecture_number ?? 0).padStart(2, "0")} · {lec?.title ?? "Lecture"}
                        </span>
                        <StatusBadge
                          tone={lp.is_completed ? "success" : lp.is_unlocked ? "brand" : "neutral"}
                        >
                          {lp.is_completed ? "Completed" : lp.is_unlocked ? "Unlocked" : "Locked"}
                        </StatusBadge>
                      </div>
                      {!lp.is_unlocked && reasons.length > 0 && (
                        <p className="pl-6 text-[11px] text-[#D97706]">
                          Locked: {reasons.join(" ")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Quiz Attempts & AI Tutor */}
          <div className="lg:col-span-5 space-y-6">
            <Card id="quizzes" className="p-5">
              <h2 className="text-sm font-bold">Quiz Attempts</h2>
              <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">
                Attempt limits and reset eligibility are evaluated for each quiz by the applicable policy.
              </p>
              <div className="mt-4 flex items-center justify-between rounded-lg border border-[var(--acc-border)] p-3 text-xs">
                <span>Total attempts recorded</span>
                <span className="font-bold">
                  {quizAttempts.error ? "Unavailable" : quizAttempts.count ?? "Unavailable"}
                </span>
              </div>
            </Card>

            <Card id="tutor" className="p-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#EA5003]" />
                <h2 className="text-sm font-bold">AI Learning Tutor</h2>
              </div>
              <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">
                The AI tutor becomes available after an approved provider and course-scoped controls are configured.
              </p>
            </Card>

            <Card id="certificates" className="p-5">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#EA5003]" />
                <h2 className="text-sm font-bold">Certificate Eligibility</h2>
              </div>
              <p className="mt-1 text-xs text-[var(--acc-text-secondary)]">
                Digital certificates become downloadable after Accountio issuance and authorized partner release.
              </p>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
