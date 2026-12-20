"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock3, Flag } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { STUDENT_NAV } from "@/components/layout/RoleNav";
import { ConfirmDialog, PromptDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  PageHeader,
  ProgressBar,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

type Quiz = {
  id: string;
  title: string;
  instructions?: string;
  courseId: string;
  lectureId: string;
  timeLimitMinutes: number;
  isMandatory: boolean;
  questionIds: string[];
  effectiveAttemptLimit: number;
  availableFrom?: string | null;
  availableUntil?: string | null;
};
type Question = {
  id: string;
  prompt: string;
  questionType: string;
  marks: number;
  options: Array<{ key: string; text: string }>;
};
type Attempt = {
  id: string;
  quizId: string;
  attemptNumber: number;
  status: string;
  scorePercentage: number | null;
  passed: boolean | null;
  totalMarks: number | null;
  earnedMarks: number | null;
  passingPercentageSnapshot: number;
  submittedAt: string | null;
  teacherFeedback?: string | null;
};

export default function StudentQuizzesPage() {
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [active, setActive] = useState<Attempt | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState(0);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{
    scorePercentage: number;
    passed: boolean;
    passingPercentage: number;
    earnedMarks: number;
    totalMarks: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [flagged, setFlagged] = useState<string[]>([]);
  const [saveState, setSaveState] = useState("Saved");
  const [scope, setScope] = useState<{ courseId: string; lectureId: string }>({
    courseId: "",
    lectureId: "",
  });
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [resetQuizId, setResetQuizId] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState({
    fullName: "Student",
    email: "",
    isDemoMode: false,
  });

  useEffect(() => {
    fetch("/api/v1/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setSessionUser({
            fullName: data.user.fullName || "Student",
            email: data.user.email || "",
            isDemoMode: data.mode === "demo_mock",
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const currentScope = {
      courseId: params.get("courseId") ?? "",
      lectureId: params.get("lectureId") ?? "",
    };
    setScope(currentScope);
    const response = await fetch("/api/v1/quizzes", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.message ?? data.error ?? "Unable to load quizzes.");
    } else {
      setQuizzes(data.quizzes);
      setAttempts(data.attempts);
      const pending = data.attempts.find(
        (item: Attempt) =>
          item.status === "IN_PROGRESS" &&
          data.quizzes.some(
            (quiz: Quiz) =>
              quiz.id === item.quizId &&
              (!currentScope.courseId || quiz.courseId === currentScope.courseId) &&
              (!currentScope.lectureId || quiz.lectureId === currentScope.lectureId)
          )
      );
      if (pending && !active) {
        const resume = await fetch("/api/v1/quizzes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "resume_attempt", attemptId: pending.id }),
        });
        const resumed = await resume.json();
        if (resume.ok) {
          setActive(resumed.attempt);
          setQuestions(resumed.questions);
          setAnswers(resumed.attempt.answers ?? {});
          setRemaining(resumed.remainingSeconds);
        }
      }
    }
    setLoading(false);
  }, [active]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!active || remaining <= 0) return;
    const timer = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [active, remaining]);

  const submitAttempt = useCallback(async () => {
    if (!active) return;
    setConfirmSubmitOpen(false);
    const response = await fetch("/api/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit_attempt", attemptId: active.id, answers }),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.message ?? data.error ?? "Could not submit attempt.");
      return;
    }
    setResult(data.result);
    setMessage(
      data.timeExpired
        ? "The timer expired and the quiz was automatically submitted."
        : data.reviewRequired
        ? "Attempt submitted. A teacher must review written or coding answers."
        : data.attempt.passed
        ? "Passed. Continue with the next unlocked lecture."
        : "Quiz not passed yet. Review the topic and retry if attempts remain."
    );
    setActive(null);
    setRemaining(0);
    await load();
  }, [active, answers, load]);

  useEffect(() => {
    if (active && remaining === 0) void submitAttempt();
  }, [active, remaining, submitAttempt]);

  useEffect(() => {
    if (!active) return;
    const timeout = window.setTimeout(async () => {
      setSaveState("Saving…");
      const response = await fetch("/api/v1/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_answers", attemptId: active.id, answers }),
      });
      setSaveState(response.ok ? "All answers saved" : "Save pending");
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [active, answers]);

  const start = async (quiz: Quiz) => {
    setMessage("");
    setResult(null);
    const response = await fetch("/api/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start_attempt", quizId: quiz.id }),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.message ?? data.error ?? "Unable to start quiz.");
      await load();
      return;
    }
    setActive(data.attempt);
    setQuestions(data.questions);
    setAnswers(data.attempt.answers ?? {});
    setRemaining(data.remainingSeconds ?? quiz.timeLimitMinutes * 60);
    setQuestionIndex(0);
    setFlagged([]);
  };

  const submitResetRequest = async (reason: string) => {
    if (!resetQuizId) return;
    const response = await fetch("/api/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_reset", quizId: resetQuizId, reason }),
    });
    const data = await response.json();
    setMessage(
      response.ok
        ? "Reset request sent for authorized review."
        : data.message ?? data.error ?? "Reset request failed."
    );
    setResetQuizId(null);
    await load();
  };

  const attemptsFor = (quizId: string) => attempts.filter((item) => item.quizId === quizId);
  const visibleQuizzes = quizzes.filter(
    (quiz) =>
      (!scope.courseId || quiz.courseId === scope.courseId) &&
      (!scope.lectureId || quiz.lectureId === scope.lectureId)
  );
  const fmt = (time: number) =>
    `${Math.floor(time / 60)
      .toString()
      .padStart(2, "0")}:${(time % 60).toString().padStart(2, "0")}`;

  return (
    <AppShell
      roleLabel="Student Workspace · Quizzes"
      roleCode="STUDENT"
      userName={sessionUser.fullName}
      userEmail={sessionUser.email}
      isDemoMode={sessionUser.isDemoMode}
      navGroups={STUDENT_NAV}
      breadcrumbs={[{ label: "Student", href: "/dashboard/student" }, { label: "Quizzes" }]}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader
          eyebrow="Assessment"
          title="My Quizzes"
          description="Passing scores and attempt limits follow your effective academic policies."
          actions={
            scope.courseId || scope.lectureId ? (
              <button
                type="button"
                onClick={() => {
                  setScope({ courseId: "", lectureId: "" });
                  window.history.replaceState(null, "", window.location.pathname);
                }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-accessible)]"
              >
                Clear lecture filter
              </button>
            ) : undefined
          }
        />

        {message && <AlertBanner tone="info">{message}</AlertBanner>}

        {result && (
          <Card className="border-[var(--primary)]/30 bg-[var(--primary-soft)] p-5 acc-animate-fade-up">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <b className="text-base tabular-nums">
                  Latest result: {result.earnedMarks}/{result.totalMarks} · {result.scorePercentage}%
                </b>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {result.passed ? "Passed" : `Passing threshold: ${result.passingPercentage}%`}
                </p>
              </div>
              <StatusBadge tone={result.passed ? "success" : "warning"}>
                {result.passed ? "PASSED" : "NOT PASSED"}
              </StatusBadge>
            </div>
          </Card>
        )}

        {active ? (
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold tabular-nums">
                  Quiz attempt {active.attemptNumber}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">{saveState}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary-subtle)] px-3.5 py-1.5 font-mono text-sm font-bold text-[var(--primary-accessible)] tabular-nums">
                <Clock3 className="h-4 w-4" />
                {fmt(remaining)}
              </span>
            </div>

            <div className="mt-4">
              <ProgressBar
                value={Object.keys(answers).filter((k) => answers[k]).length}
                max={Math.max(1, questions.length)}
                label="Questions answered"
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {questions.map((question, index) => {
                const answered = Boolean(answers[question.id]);
                const isFlagged = flagged.includes(question.id);
                return (
                  <button
                    type="button"
                    key={question.id}
                    onClick={() => setQuestionIndex(index)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                      questionIndex === index
                        ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                        : answered
                        ? "border-[var(--success)]/40 bg-[var(--success-bg)] text-[var(--success)]"
                        : "border-[var(--border)] bg-[var(--background)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {index + 1}
                    {isFlagged ? " ⚑" : ""}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 space-y-4">
              {questions
                .filter((_, index) => index === questionIndex)
                .map((question) => (
                  <section
                    key={question.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                        Question {questionIndex + 1} of {questions.length} · {question.marks} marks
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setFlagged((current) =>
                            current.includes(question.id)
                              ? current.filter((id) => id !== question.id)
                              : [...current, question.id]
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary-accessible)]"
                      >
                        <Flag className="h-3.5 w-3.5" />
                        {flagged.includes(question.id) ? "Unflag question" : "Flag for review"}
                      </button>
                    </div>
                    <h3 className="mt-2.5 text-base font-bold text-[var(--text-primary)]">
                      {question.prompt}
                    </h3>

                    {question.options.length ? (
                      <div className="mt-4 space-y-2">
                        {question.options.map((option) => {
                          const checked =
                            question.questionType === "MULTIPLE_MCQ"
                              ? (answers[question.id] ?? "").split(",").includes(option.key)
                              : answers[question.id] === option.key;
                          return (
                            <label
                              key={option.key}
                              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${
                                checked
                                  ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                                  : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                              }`}
                            >
                              <input
                                type={
                                  question.questionType === "MULTIPLE_MCQ" ? "checkbox" : "radio"
                                }
                                name={question.id}
                                checked={checked}
                                onChange={(event) =>
                                  setAnswers((current) => {
                                    const keys = new Set(
                                      (current[question.id] ?? "").split(",").filter(Boolean)
                                    );
                                    if (event.target.checked) keys.add(option.key);
                                    else keys.delete(option.key);
                                    return {
                                      ...current,
                                      [question.id]:
                                        question.questionType === "MULTIPLE_MCQ"
                                          ? [...keys].join(",")
                                          : option.key,
                                    };
                                  })
                                }
                                className="h-4 w-4 accent-[var(--primary)]"
                              />
                              <span>
                                <strong className="mr-1.5">{option.key}.</strong>
                                {option.text}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <textarea
                        rows={4}
                        value={answers[question.id] ?? ""}
                        onChange={(event) =>
                          setAnswers((current) => ({
                            ...current,
                            [question.id]: event.target.value,
                          }))
                        }
                        className="mt-4 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm"
                        placeholder="Your response"
                      />
                    )}
                  </section>
                ))}
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={questionIndex === 0}
                onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                Question {questionIndex + 1} of {questions.length}
              </span>
              <button
                type="button"
                disabled={questionIndex >= questions.length - 1}
                onClick={() =>
                  setQuestionIndex((index) => Math.min(questions.length - 1, index + 1))
                }
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="mt-5 h-11 w-full rounded-xl bg-[var(--primary)] text-xs font-bold text-white transition hover:bg-[var(--primary-hover)]"
            >
              Submit quiz
            </button>
          </Card>
        ) : loading ? (
          <div className="grid gap-3 md:grid-cols-2">
            <SkeletonBlock className="h-44 w-full" />
            <SkeletonBlock className="h-44 w-full" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleQuizzes.map((quiz) => {
              const history = attemptsFor(quiz.id);
              const used = history.length;
              const limit = quiz.effectiveAttemptLimit;
              const passed = history.some((item) => item.passed);
              const pending = history.some((item) => item.status === "SUBMITTED");
              const locked = !sessionUser.isDemoMode && (passed || pending);
              return (
                <Card key={quiz.id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-bold">{quiz.title}</h2>
                      <StatusBadge tone={quiz.isMandatory ? "brand" : "neutral"}>
                        {quiz.isMandatory ? "Mandatory" : "Optional"}
                      </StatusBadge>
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--text-muted)] tabular-nums">
                      {quiz.questionIds.length} questions · {quiz.timeLimitMinutes} min
                    </p>
                    <p className="mt-2.5 text-xs text-[var(--text-secondary)] tabular-nums">
                      {quiz.availableFrom && <>Opens {new Date(quiz.availableFrom).toLocaleString()}<br /></>}
                      {quiz.availableUntil && <>Closes {new Date(quiz.availableUntil).toLocaleString()}<br /></>}
                      Attempts used: {used}/{limit}
                      {used
                        ? ` · Latest: ${
                            history[0].status === "GRADED"
                              ? `${history[0].scorePercentage}%`
                              : "Waiting for teacher review"
                          }`
                        : ""}
                    </p>
                    {history[0]?.teacherFeedback && (
                      <p className="mt-2.5 rounded-xl bg-[var(--primary-soft)] p-2.5 text-xs text-[var(--text-primary)]">
                        Teacher feedback: {history[0].teacherFeedback}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 space-y-2">
                    <button
                      disabled={
                        locked || used >= limit || history.some((item) => item.status === "IN_PROGRESS")
                      }
                      onClick={() => void start(quiz)}
                      className="h-10 w-full rounded-xl bg-[var(--primary)] text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                    >
                      {locked ? (passed ? "Passed" : "Awaiting review") : used >= limit ? "Attempts exhausted" : used ? "Try again" : "Start quiz"}
                    </button>
                    {used >= limit && !passed && !pending && (
                      <button
                        type="button"
                        className="h-9 w-full rounded-xl border border-[var(--border)] text-xs font-semibold hover:bg-[var(--surface-muted)]"
                        onClick={() => setResetQuizId(quiz.id)}
                      >
                        Request quiz reset
                      </button>
                    )}
                  </div>
                </Card>
              );
            })}
            {!visibleQuizzes.length && (
              <Card className="p-8 text-center text-xs text-[var(--text-muted)] md:col-span-2">
                {quizzes.length
                  ? "No quizzes are attached to this lecture."
                  : "No quizzes are available for your enrolled courses."}
              </Card>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        onConfirm={() => void submitAttempt()}
        title="Submit quiz attempt?"
        description="You cannot change your answers after submission."
        confirmLabel="Confirm submission"
      />

      <PromptDialog
        open={Boolean(resetQuizId)}
        onClose={() => setResetQuizId(null)}
        onSubmit={(reason) => void submitResetRequest(reason)}
        title="Request additional quiz attempts"
        label="Explain why you need additional attempts"
        minLength={5}
        confirmLabel="Submit reset request"
      />
    </AppShell>
  );
}
