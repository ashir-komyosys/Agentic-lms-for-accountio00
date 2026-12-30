"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileUp,
  Flag,
  HelpCircle,
  Paperclip,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import { ConfirmDialog, PromptDialog } from "@/components/ui/dialog";
import {
  AlertBanner,
  Card,
  ProgressBar,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import { exceedsCourseworkLimit, hosted, courseworkLimitMb } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

type Deliverable = {
  id: string;
  fieldKey: string;
  label: string;
  allowedExtensions: string[];
  maxFileSizeMb: number;
  isRequired: boolean;
};

type Assignment = {
  id: string;
  title: string;
  courseId: string;
  lectureId: string;
  batchId: string;
  maxMarks: number;
  dueAt: string;
  isMandatory: boolean;
  instructionsMarkdown: string;
  referenceFiles?: Array<{ name: string; sizeLabel: string; downloadUrl?: string; contentDataUrl?: string }>;
  rubricCriteria?: Array<{ id: string; criterion: string; maxScore: number }>;
  deliverables: Deliverable[];
};

type Uploaded = {
  fieldKey: string;
  fileName: string;
  sizeBytes: number;
  contentDataUrl: string;
};

type Submission = {
  id: string;
  assignmentId: string;
  status: string;
  currentVersion: number;
  score: number | null;
  maxMarks: number;
  feedback: string | null;
  rubricBreakdown?: Array<{ criterion: string; score: number; maxScore: number }>;
  versions: Array<{
    submittedAt: string;
    isDraft?: boolean;
    notes?: string;
    files: Array<{
      fieldKey: string;
      fileName: string;
      sizeBytes: number;
      downloadUrl?: string;
      contentDataUrl?: string;
    }>;
  }>;
};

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

type AssessmentTab = "assignments" | "quizzes" | "grades";
type AssignmentFilter = "all" | "pending" | "submitted" | "graded" | "revision";

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("File could not be read."));
    reader.readAsDataURL(file);
  });
}

function formatStatusLabel(status: string | undefined) {
  if (!status) return "Pending";
  if (status === "REVISION_REQUIRED") return "Revision";
  if (status === "GRADED") return "Graded";
  if (status === "SUBMITTED") return "Submitted";
  if (status === "DRAFT") return "Draft";
  return status;
}

function statusTone(status: string | undefined): "success" | "warning" | "info" | "neutral" | "brand" {
  if (status === "GRADED") return "success";
  if (status === "SUBMITTED") return "info";
  if (status === "REVISION_REQUIRED") return "warning";
  return "warning";
}

const ASSESSMENTS_CACHE_TTL_MS = 60_000;
let assessmentsCache: {
  assignments: Assignment[];
  submissions: Submission[];
  quizzes: Quiz[];
  attempts: Attempt[];
  maxUploadMb: number;
  fetchedAt: number;
} | null = null;

export function StudentAssessmentsHub() {
  const [activeTab, setActiveTab] = useState<AssessmentTab>(() => {
    if (typeof window === "undefined") return "assignments";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "quizzes" || tab === "grades") return tab;
    return "assignments";
  });

  const [filter, setFilter] = useState<AssignmentFilter>(() => {
    if (typeof window === "undefined") return "all";
    const f = new URLSearchParams(window.location.search).get("filter");
    if (f === "pending" || f === "submitted" || f === "graded" || f === "revision") return f;
    return "all";
  });

  const hasFreshAssessments = Boolean(
    assessmentsCache && Date.now() - assessmentsCache.fetchedAt < ASSESSMENTS_CACHE_TTL_MS
  );
  const [assignments, setAssignments] = useState<Assignment[]>(
    hasFreshAssessments ? assessmentsCache!.assignments : []
  );
  const [submissions, setSubmissions] = useState<Submission[]>(
    hasFreshAssessments ? assessmentsCache!.submissions : []
  );
  const [quizzes, setQuizzes] = useState<Quiz[]>(
    hasFreshAssessments ? assessmentsCache!.quizzes : []
  );
  const [attempts, setAttempts] = useState<Attempt[]>(
    hasFreshAssessments ? assessmentsCache!.attempts : []
  );
  const [selectedId, setSelectedId] = useState(() =>
    hasFreshAssessments ? assessmentsCache!.assignments[0]?.id ?? "" : ""
  );
  const [files, setFiles] = useState<Record<string, Uploaded>>({});
  const [notes, setNotes] = useState("");
  const [maxUploadMb, setMaxUploadMb] = useState(
    hasFreshAssessments ? assessmentsCache!.maxUploadMb : 10
  );
  const [loading, setLoading] = useState(!hasFreshAssessments);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // Quiz taking state
  const [pendingStartQuiz, setPendingStartQuiz] = useState<Quiz | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<Attempt | null>(null);
  const activeAttemptRef = useRef<Attempt | null>(null);
  activeAttemptRef.current = activeAttempt;
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [flagged, setFlagged] = useState<string[]>([]);
  const [proctorViolations, setProctorViolations] = useState(0);
  const [proctorWarning, setProctorWarning] = useState("");
  const [saveState, setSaveState] = useState("Saved");
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [resetQuizId, setResetQuizId] = useState<string | null>(null);
  const [quizResult, setQuizResult] = useState<{
    scorePercentage: number;
    passed: boolean;
    passingPercentage: number;
    earnedMarks: number;
    totalMarks: number;
  } | null>(null);

  const loadAll = useCallback(async (bypassCache = false) => {
    const fresh =
      !bypassCache &&
      assessmentsCache &&
      Date.now() - assessmentsCache.fetchedAt < ASSESSMENTS_CACHE_TTL_MS;
    if (!fresh) setLoading(true);
    setErrorMessage("");
    try {
      const [aRes, qRes] = await Promise.all([
        fetch("/api/v1/assignments", { cache: "no-store" }),
        fetch("/api/v1/quizzes", { cache: "no-store" }),
      ]);
      const aData = await aRes.json();
      const qData = await qRes.json();
      if (!aRes.ok) throw new Error(aData.message ?? aData.error ?? "Could not load assignments.");
      if (!qRes.ok) throw new Error(qData.message ?? qData.error ?? "Could not load quizzes.");

      const nextAssignments = (aData.assignments ?? []) as Assignment[];
      const nextSubmissions = (aData.submissions ?? []) as Submission[];
      const nextQuizzes = (qData.quizzes ?? []) as Quiz[];
      const nextAttempts = (qData.attempts ?? []) as Attempt[];
      const nextMaxUploadMb = Math.min(aData.maxUploadMb ?? 10, hosted ? courseworkLimitMb : Infinity);

      assessmentsCache = {
        assignments: nextAssignments,
        submissions: nextSubmissions,
        quizzes: nextQuizzes,
        attempts: nextAttempts,
        maxUploadMb: nextMaxUploadMb,
        fetchedAt: Date.now(),
      };

      setAssignments(nextAssignments);
      setSubmissions(nextSubmissions);
      setQuizzes(nextQuizzes);
      setAttempts(nextAttempts);
      setMaxUploadMb(nextMaxUploadMb);

      setSelectedId((current) => {
        if (current && nextAssignments.some((a) => a.id === current)) return current;
        const paramId =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("assignmentId")
            : null;
        if (paramId && nextAssignments.some((a) => a.id === paramId)) return paramId;
        return nextAssignments[0]?.id ?? "";
      });

      const inProgress = nextAttempts.find((item) => item.status === "IN_PROGRESS");
      if (inProgress && !activeAttemptRef.current) {
        const resume = await fetch("/api/v1/quizzes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "resume_attempt", attemptId: inProgress.id }),
        });
        const resumed = await resume.json();
        if (resume.ok) {
          setActiveAttempt(resumed.attempt);
          setQuestions(resumed.questions);
          setAnswers(resumed.attempt.answers ?? {});
          setRemaining(resumed.remainingSeconds);
        }
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not load assessments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Quiz countdown timer
  useEffect(() => {
    if (!activeAttempt || remaining <= 0) return;
    const timer = window.setInterval(() => setRemaining((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [activeAttempt, remaining]);

  const submittingRef = useRef(false);
  const submitAttempt = useCallback(async () => {
    if (!activeAttempt || submittingRef.current) return;
    submittingRef.current = true;
    setConfirmSubmitOpen(false);
    try {
      const response = await fetch("/api/v1/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit_attempt", attemptId: activeAttempt.id, answers }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.message ?? data.error ?? "Could not submit attempt.");
        return;
      }
      setQuizResult(data.result);
      setMessage(
        data.timeExpired
          ? "Timer expired — your quiz was automatically submitted."
          : data.reviewRequired
            ? "Attempt submitted. Written or coding answers are pending instructor review."
            : data.attempt.passed
              ? "Quiz passed. Subsequent lecture progression has been updated."
              : "Quiz not passed yet. Review the material and retry if attempts remain."
      );
      setActiveAttempt(null);
      setRemaining(0);
      setProctorViolations(0);
      setProctorWarning("");
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      await loadAll(true);
    } finally {
      submittingRef.current = false;
    }
  }, [activeAttempt, answers, loadAll]);

  // Fullscreen & Focus Proctor Lock while activeAttempt is running
  const lastViolationAtRef = useRef<number>(0);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("accountio:quiz-lock", { detail: { locked: Boolean(activeAttempt) } }));
    if (!activeAttempt) return;

    const recordViolation = (reason: string) => {
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;
      setProctorViolations((prev) => {
        const next = prev + 1;
        if (next >= 3) {
          setProctorWarning("Focus lock violated 3 times — submitting your quiz automatically.");
          void submitAttempt();
        } else {
          setProctorWarning(
            `${reason} Warning ${next}/3 — stay in fullscreen on this quiz or it will auto-submit.`
          );
        }
        return next;
      });
    };

    const onVisibility = () => {
      if (document.hidden) recordViolation("Tab or window switch detected.");
    };
    const onBlur = () => {
      recordViolation("Window focus lost.");
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        recordViolation("Exited fullscreen exam mode.");
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.dispatchEvent(new CustomEvent("accountio:quiz-lock", { detail: { locked: false } }));
    };
  }, [activeAttempt, submitAttempt]);

  useEffect(() => {
    if (activeAttempt && remaining === 0) void submitAttempt();
  }, [activeAttempt, remaining, submitAttempt]);

  useEffect(() => {
    if (!activeAttempt) return;
    const timeout = window.setTimeout(async () => {
      setSaveState("Saving…");
      const res = await fetch("/api/v1/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_answers", attemptId: activeAttempt.id, answers }),
      });
      setSaveState(res.ok ? "All answers saved" : "Save pending");
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [activeAttempt, answers]);

  const submissionByAssignment = useMemo(
    () => new Map(submissions.map((s) => [s.assignmentId, s])),
    [submissions]
  );

  // KPI calculations
  const pendingCount = useMemo(() => {
    const pendingAssign = assignments.filter((a) => {
      const sub = submissionByAssignment.get(a.id);
      return !sub || sub.status === "DRAFT" || sub.status === "REVISION_REQUIRED";
    }).length;
    const passedQuizIds = new Set(attempts.filter((a) => a.passed).map((a) => a.quizId));
    const pendingQuiz = quizzes.filter((q) => !passedQuizIds.has(q.id)).length;
    return pendingAssign + pendingQuiz;
  }, [assignments, attempts, quizzes, submissionByAssignment]);

  const completedCount = useMemo(() => {
    const doneAssign = assignments.filter((a) => {
      const sub = submissionByAssignment.get(a.id);
      return sub && (sub.status === "SUBMITTED" || sub.status === "GRADED");
    }).length;
    const passedQuizIds = new Set(attempts.filter((a) => a.passed).map((a) => a.quizId));
    return doneAssign + passedQuizIds.size;
  }, [assignments, attempts, submissionByAssignment]);

  const averageGradeLabel = useMemo(() => {
    const gradedPercentages: number[] = [];
    for (const sub of submissions) {
      if (sub.status === "GRADED" && sub.score !== null && sub.maxMarks > 0) {
        gradedPercentages.push((sub.score / sub.maxMarks) * 100);
      }
    }
    for (const att of attempts) {
      if (att.status === "GRADED" && att.scorePercentage !== null) {
        gradedPercentages.push(att.scorePercentage);
      }
    }
    if (!gradedPercentages.length) return "—";
    return `${Math.round(gradedPercentages.reduce((sum, n) => sum + n, 0) / gradedPercentages.length)}%`;
  }, [attempts, submissions]);

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      const sub = submissionByAssignment.get(a.id);
      if (filter === "pending") return !sub || sub.status === "DRAFT";
      if (filter === "submitted") return sub?.status === "SUBMITTED";
      if (filter === "graded") return sub?.status === "GRADED";
      if (filter === "revision") return sub?.status === "REVISION_REQUIRED";
      return true;
    });
  }, [assignments, filter, submissionByAssignment]);

  const currentAssignment =
    filteredAssignments.find((a) => a.id === selectedId) ??
    assignments.find((a) => a.id === selectedId) ??
    filteredAssignments[0] ??
    null;

  const currentSubmission = currentAssignment
    ? submissionByAssignment.get(currentAssignment.id)
    : undefined;

  const quickQuiz = useMemo(() => {
    const passed = new Set(attempts.filter((a) => a.passed).map((a) => a.quizId));
    return quizzes.find((q) => !passed.has(q.id)) ?? quizzes[0] ?? null;
  }, [attempts, quizzes]);

  const attachFileForDeliverable = async (deliverable: Deliverable, file: File) => {
    const others = Object.values(files).filter((item) => item.fieldKey !== deliverable.fieldKey);
    if (exceedsCourseworkLimit([...others, { sizeBytes: file.size }])) {
      setErrorMessage("Attach at most 3 MB in total. Your other files are still selected.");
      return;
    }
    const extension = file.name.includes(".") ? `.${file.name.split(".").pop()!.toLowerCase()}` : "";
    if (!deliverable.allowedExtensions.map((item) => item.toLowerCase()).includes(extension)) {
      setErrorMessage(`${file.name}: allowed types are ${deliverable.allowedExtensions.join(", ")}.`);
      return;
    }
    if (
      file.size > deliverable.maxFileSizeMb * 1024 * 1024 ||
      file.size > maxUploadMb * 1024 * 1024
    ) {
      setErrorMessage(
        `${file.name} exceeds the ${Math.min(deliverable.maxFileSizeMb, maxUploadMb)} MB upload policy.`
      );
      return;
    }
    try {
      const contentDataUrl = await readFile(file);
      setFiles((current) => ({
        ...current,
        [deliverable.fieldKey]: {
          fieldKey: deliverable.fieldKey,
          fileName: file.name,
          sizeBytes: file.size,
          contentDataUrl,
        },
      }));
      setErrorMessage("");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not read this file.");
    }
  };

  const handleFileInput = async (deliverable: Deliverable, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await attachFileForDeliverable(deliverable, file);
    event.target.value = "";
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    const deliverable = currentAssignment?.deliverables[0];
    if (file && deliverable) {
      await attachFileForDeliverable(deliverable, file);
    }
  };

  const handleSubmitAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentAssignment) return;
    setBusy(true);
    setMessage("");
    setErrorMessage("");
    try {
      const response = await fetch("/api/v1/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          assignmentId: currentAssignment.id,
          notes,
          files: Object.values(files),
        }),
      });
      if (response.status === 413) throw new Error("This submission is too large. Select smaller files.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Submission failed.");
      setMessage(
        `Submitted "${currentAssignment.title}" at ${new Date().toLocaleTimeString()}.`
      );
      setFiles({});
      setNotes("");
      await loadAll(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  };

  const startQuiz = async (quiz: Quiz) => {
    setPendingStartQuiz(null);
    setErrorMessage("");
    setMessage("");
    setQuizResult(null);
    const response = await fetch("/api/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start_attempt", quizId: quiz.id }),
    });
    const data = await response.json();
    if (!response.ok) {
      setErrorMessage(data.message ?? data.error ?? "Unable to start quiz.");
      await loadAll(true);
      return;
    }
    setActiveAttempt(data.attempt);
    setQuestions(data.questions);
    setAnswers(data.attempt.answers ?? {});
    setRemaining(data.remainingSeconds ?? quiz.timeLimitMinutes * 60);
    setQuestionIndex(0);
    setFlagged([]);
    setProctorViolations(0);
    setProctorWarning("");
    setActiveTab("quizzes");
    if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

  const submitResetRequest = async (reason: string) => {
    if (!resetQuizId) return;
    const response = await fetch("/api/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_reset", quizId: resetQuizId, reason }),
    });
    const data = await response.json();
    setResetQuizId(null);
    if (!response.ok) {
      setErrorMessage(data.message ?? data.error ?? "Could not submit reset request.");
    } else {
      setMessage("Attempt reset request submitted for Super Admin / staff review.");
    }
  };

  const activeQuestion = questions[questionIndex];

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
          Assessments
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Submit assignments, take timed quizzes, and review released grades and feedback.
        </p>
      </div>

      {/* 3 KPI Summary Cards */}
      <div className="grid gap-3.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab("assignments");
            setFilter("pending");
          }}
          className="group flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-bg)] text-[var(--warning)] transition-transform duration-200 group-hover:scale-105">
            <ClipboardCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {loading ? "—" : pendingCount}
            </p>
            <p className="text-xs font-medium text-[var(--text-secondary)]">Pending</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("assignments");
            setFilter("graded");
          }}
          className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition hover:border-[var(--primary)]/40"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--success-bg)] text-[var(--success)]">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {loading ? "—" : completedCount}
            </p>
            <p className="text-xs font-medium text-[var(--text-secondary)]">Completed</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("grades")}
          className="flex items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition hover:border-[var(--primary)]/40"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
            <TrendingUp className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {loading ? "—" : averageGradeLabel}
            </p>
            <p className="text-xs font-medium text-[var(--text-secondary)]">Average Grade</p>
          </div>
        </button>
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Assessments sections" className="flex gap-6 border-b border-[var(--border)]">
        {(
          [
            ["assignments", "Assignments"],
            ["quizzes", "Quizzes"],
            ["grades", "Grades & Feedback"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={cn(
              "border-b-2 pb-2.5 text-sm font-semibold transition",
              activeTab === id
                ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {errorMessage && <AlertBanner tone="error">{errorMessage}</AlertBanner>}

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <SkeletonBlock className="h-80 lg:col-span-7" />
          <SkeletonBlock className="h-80 lg:col-span-5" />
        </div>
      ) : activeTab === "assignments" ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Table + Quick Quiz */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["submitted", "Submitted"],
                  ["graded", "Graded"],
                  ["revision", "Revision Required"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold transition",
                    filter === id
                      ? "bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                      : "bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <Card className="overflow-hidden">
              {filteredAssignments.length === 0 ? (
                <p className="p-8 text-center text-xs text-[var(--text-muted)]">
                  No assignments match this filter.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="px-4 py-3">Assignment</th>
                        <th className="px-3 py-3">Due date</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {filteredAssignments.map((item) => {
                        const sub = submissionByAssignment.get(item.id);
                        const isSelected = currentAssignment?.id === item.id;
                        const gradePct =
                          sub?.status === "GRADED" && sub.score !== null && sub.maxMarks > 0
                            ? `${Math.round((sub.score / sub.maxMarks) * 100)}%`
                            : "—";
                        return (
                          <tr
                            key={item.id}
                            onClick={() => {
                              setSelectedId(item.id);
                              setFiles({});
                              setNotes("");
                            }}
                            className={cn(
                              "cursor-pointer transition",
                              isSelected
                                ? "bg-[var(--primary-soft)]/70"
                                : "hover:bg-[var(--background)]/70"
                            )}
                          >
                            <td className="px-4 py-3.5 font-semibold text-[var(--text-primary)]">
                              {item.title}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 text-xs text-[var(--text-secondary)]">
                              {new Date(item.dueAt).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                              })}
                            </td>
                            <td className="px-3 py-3.5">
                              <StatusBadge tone={statusTone(sub?.status)}>
                                {formatStatusLabel(sub?.status)}
                              </StatusBadge>
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                              {gradePct}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {quickQuiz && (
              <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ai-accent-bg)] text-[var(--ai-accent)]">
                    <HelpCircle className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">{quickQuiz.title}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {quickQuiz.availableUntil
                        ? `Due ${new Date(quickQuiz.availableUntil).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })} · `
                        : ""}
                      {Math.max(
                        0,
                        quickQuiz.effectiveAttemptLimit -
                          attempts.filter((a) => a.quizId === quickQuiz.id && a.status !== "IN_PROGRESS").length
                      )}{" "}
                      attempts remaining
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingStartQuiz(quickQuiz)}
                  className="rounded-xl border border-[var(--primary)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-soft)]"
                >
                  Start Quiz
                </button>
              </Card>
            )}
          </div>

          {/* Right: Assignment Detail & File Upload */}
          <Card className="p-5 lg:col-span-5">
            {currentAssignment ? (
              <form onSubmit={handleSubmitAssignment} className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    {currentAssignment.title}
                  </h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <StatusBadge tone={statusTone(currentSubmission?.status)}>
                      {currentSubmission?.status === "GRADED"
                        ? "Graded"
                        : currentSubmission?.status === "SUBMITTED"
                          ? "Submitted"
                          : currentSubmission?.status === "REVISION_REQUIRED"
                            ? "Revision Required"
                            : "Pending Submission"}
                    </StatusBadge>
                    <span className="text-xs text-[var(--text-muted)]">
                      Due {new Date(currentAssignment.dueAt).toLocaleString()} · {currentAssignment.maxMarks} pts
                    </span>
                  </div>
                </div>

                {currentAssignment.instructionsMarkdown && (
                  <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--text-secondary)]">
                    {currentAssignment.instructionsMarkdown}
                  </p>
                )}

                {currentSubmission?.feedback && (
                  <div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-3 text-xs text-[var(--text-primary)]">
                    <p className="font-semibold">Instructor Feedback</p>
                    <p className="mt-1 text-[var(--text-secondary)]">{currentSubmission.feedback}</p>
                  </div>
                )}

                {currentAssignment.rubricCriteria && currentAssignment.rubricCriteria.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-[var(--text-primary)]">Rubric</p>
                    <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] text-xs">
                      {currentAssignment.rubricCriteria.map((c) => (
                        <div key={c.id} className="flex items-center justify-between px-3 py-2">
                          <span className="text-[var(--text-secondary)]">{c.criterion}</span>
                          <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                            {c.maxScore} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Allowed files & Dropzone */}
                <div className="space-y-3">
                  {currentAssignment.deliverables.map((del) => {
                    const attached = files[del.fieldKey];
                    return (
                      <div key={del.id} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {del.label} {del.isRequired ? "*" : ""}
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {del.allowedExtensions.map((ext) => (
                              <span
                                key={ext}
                                className="rounded-md border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)]"
                              >
                                {ext.replace(".", "")}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOver(true);
                          }}
                          onDragLeave={() => setDragOver(false)}
                          onDrop={handleDrop}
                          className={cn(
                            "rounded-xl border border-dashed p-4 text-center transition",
                            dragOver
                              ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                              : "border-[var(--border-strong)] bg-[var(--background)]"
                          )}
                        >
                          <FileUp className="mx-auto h-5 w-5 text-[var(--primary)]" />
                          <p className="mt-1.5 text-xs font-semibold text-[var(--text-primary)]">
                            {attached ? attached.fileName : "Drag & drop files here"}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {attached
                              ? `${Math.max(1, Math.round(attached.sizeBytes / 1024))} KB selected`
                              : `Max ${Math.min(del.maxFileSizeMb, maxUploadMb)} MB`}
                          </p>
                          <div className="mt-2.5 flex items-center justify-center gap-3">
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:underline">
                              <Paperclip className="h-3.5 w-3.5" />
                              Attach files
                              <input
                                type="file"
                                accept={del.allowedExtensions.join(",")}
                                onChange={(e) => void handleFileInput(del, e)}
                                className="sr-only"
                              />
                            </label>
                            {attached && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFiles((curr) => {
                                    const copy = { ...curr };
                                    delete copy[del.fieldKey];
                                    return copy;
                                  })
                                }
                                className="text-xs font-semibold text-[var(--danger)] hover:underline"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                    Submission notes (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add notes for your instructor..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy || Object.keys(files).length === 0}
                    className="rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? "Submitting…" : "Submit assignment"}
                  </button>
                </div>

                {currentSubmission && currentSubmission.versions.length > 0 && (
                  <div className="border-t border-[var(--border)] pt-3">
                    <p className="mb-1.5 text-xs font-bold text-[var(--text-primary)]">
                      Previous Submissions
                    </p>
                    <div className="space-y-1.5 text-xs">
                      {currentSubmission.versions.map((v, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded-lg bg-[var(--background)] px-3 py-2"
                        >
                          <span className="text-[var(--text-secondary)]">
                            v{idx + 1} · {new Date(v.submittedAt).toLocaleString()}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {v.files.length} file(s)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </form>
            ) : (
              <p className="py-12 text-center text-xs text-[var(--text-muted)]">
                Select an assignment to inspect details and upload deliverables.
              </p>
            )}
          </Card>
        </div>
      ) : activeTab === "quizzes" ? (
        <div className="space-y-4">
          {quizResult && (
            <AlertBanner tone={quizResult.passed ? "success" : "warning"}>
              Latest result: <b>{quizResult.scorePercentage}%</b> ({quizResult.earnedMarks}/
              {quizResult.totalMarks} marks · Pass mark {quizResult.passingPercentage}%) —{" "}
              {quizResult.passed ? "Passed" : "Below pass mark"}
            </AlertBanner>
          )}

          {activeAttempt && activeQuestion ? (
            <div
              onCopy={(e) => e.preventDefault()}
              onCut={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              className="fixed inset-0 z-[90] flex select-none flex-col overflow-y-auto bg-[var(--background)] p-4 sm:p-8"
            >
              <div className="mx-auto w-full max-w-4xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-4 py-2.5 text-xs">
                  <span className="font-bold text-[var(--primary-accessible)]">
                    Locked Exam Mode · Munshi Tutor &amp; page switching disabled
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      Focus warnings: {proctorViolations}/3
                    </span>
                    <button
                      type="button"
                      onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      Fullscreen
                    </button>
                  </div>
                </div>

                {proctorWarning && (
                  <AlertBanner tone="warning">{proctorWarning}</AlertBanner>
                )}

                <Card className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--primary-accessible)]">
                    Question {questionIndex + 1} of {questions.length}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">{saveState}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--warning-bg)] px-3 py-1 text-xs font-bold tabular-nums text-[var(--warning)]">
                    <Clock3 className="h-3.5 w-3.5" />
                    {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFlagged((curr) =>
                        curr.includes(activeQuestion.id)
                          ? curr.filter((id) => id !== activeQuestion.id)
                          : [...curr, activeQuestion.id]
                      )
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold",
                      flagged.includes(activeQuestion.id)
                        ? "border-[var(--warning)] bg-[var(--warning-bg)] text-[var(--warning)]"
                        : "border-[var(--border)] text-[var(--text-secondary)]"
                    )}
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Flag
                  </button>
                </div>
              </div>

              <ProgressBar
                value={Math.round(((questionIndex + 1) / Math.max(1, questions.length)) * 100)}
                label="Quiz progress"
              />

              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {activeQuestion.prompt}
              </p>

              <div className="space-y-2">
                {activeQuestion.options.map((opt) => (
                  <label
                    key={opt.key}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-xs transition",
                      answers[activeQuestion.id] === opt.key
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--background)]"
                    )}
                  >
                    <input
                      type="radio"
                      name={`q-${activeQuestion.id}`}
                      checked={answers[activeQuestion.id] === opt.key}
                      onChange={() =>
                        setAnswers((curr) => ({ ...curr, [activeQuestion.id]: opt.key }))
                      }
                    />
                    <span>{opt.text}</span>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={questionIndex === 0}
                    onClick={() => setQuestionIndex((i) => Math.max(0, i - 1))}
                    className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={questionIndex >= questions.length - 1}
                    onClick={() => setQuestionIndex((i) => Math.min(questions.length - 1, i + 1))}
                    className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(true)}
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                >
                  Submit Quiz
                </button>
              </div>
                </Card>
              </div>
            </div>
          ) : quizzes.length === 0 ? (
            <Card className="p-8 text-center text-xs text-[var(--text-muted)]">
              No quizzes available yet.
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {quizzes.map((quiz) => {
                const quizAttempts = attempts.filter((a) => a.quizId === quiz.id);
                const finishedAttempts = quizAttempts.filter((a) => a.status !== "IN_PROGRESS");
                const remainingAttempts = Math.max(
                  0,
                  quiz.effectiveAttemptLimit - finishedAttempts.length
                );
                const latest = finishedAttempts[0];
                return (
                  <Card key={quiz.id} className="flex flex-col justify-between gap-4 p-5">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-[var(--text-primary)]">
                          {quiz.title}
                        </h3>
                        {latest && (
                          <StatusBadge
                            tone={
                              latest.status === "PENDING_REVIEW"
                                ? "warning"
                                : latest.passed
                                  ? "success"
                                  : "error"
                            }
                          >
                            {latest.status === "PENDING_REVIEW"
                              ? "Pending Review"
                              : latest.passed
                                ? `Passed (${latest.scorePercentage}%)`
                                : `Failed (${latest.scorePercentage ?? 0}%)`}
                          </StatusBadge>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {quiz.questionIds.length} questions · {quiz.timeLimitMinutes} min ·{" "}
                        {remainingAttempts} of {quiz.effectiveAttemptLimit} attempts left
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {remainingAttempts > 0 ? (
                        <button
                          type="button"
                          onClick={() => setPendingStartQuiz(quiz)}
                          className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                        >
                          {latest ? "Retry Quiz" : "Start Quiz"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setResetQuizId(quiz.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request Reset
                        </button>
                      )}
                      <Link
                        href={`/dashboard/student/quizzes?courseId=${encodeURIComponent(quiz.courseId)}&lectureId=${encodeURIComponent(quiz.lectureId)}`}
                        className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                      >
                        Full quiz view →
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Grades & Feedback Tab */
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Assignment Results</h2>
            {submissions.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No assignment submissions yet.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--border)]">
                {submissions.map((sub) => {
                  const assign = assignments.find((a) => a.id === sub.assignmentId);
                  return (
                    <div key={sub.id} className="space-y-1 py-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {assign?.title ?? "Assignment"}
                        </span>
                        <StatusBadge tone={statusTone(sub.status)}>
                          {sub.status === "GRADED" && sub.score !== null
                            ? `${sub.score} / ${sub.maxMarks}`
                            : formatStatusLabel(sub.status)}
                        </StatusBadge>
                      </div>
                      {sub.feedback && (
                        <p className="text-[var(--text-secondary)]">Feedback: {sub.feedback}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Quiz Results</h2>
            {attempts.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No quiz attempts recorded yet.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--border)]">
                {attempts.map((att) => {
                  const quiz = quizzes.find((q) => q.id === att.quizId);
                  return (
                    <div key={att.id} className="space-y-1 py-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {quiz?.title ?? "Quiz"} · Attempt #{att.attemptNumber}
                        </span>
                        <StatusBadge
                          tone={
                            att.status === "PENDING_REVIEW"
                              ? "warning"
                              : att.passed
                                ? "success"
                                : "error"
                          }
                        >
                          {att.status === "PENDING_REVIEW"
                            ? "Pending Review"
                            : att.scorePercentage !== null
                              ? `${att.scorePercentage}%`
                              : att.status}
                        </StatusBadge>
                      </div>
                      {att.teacherFeedback && (
                        <p className="text-[var(--text-secondary)]">Feedback: {att.teacherFeedback}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingStartQuiz)}
        onClose={() => setPendingStartQuiz(null)}
        onConfirm={() => pendingStartQuiz && void startQuiz(pendingStartQuiz)}
        title={`Start ${pendingStartQuiz?.title ?? "Quiz"}?`}
        description={`This quiz has a ${pendingStartQuiz?.timeLimitMinutes ?? 0}-minute timer. Once started, your attempt will be counted.`}
        confirmLabel="Begin Attempt"
      />

      <ConfirmDialog
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        onConfirm={() => void submitAttempt()}
        title="Submit Quiz?"
        description="Make sure you have reviewed all flagged and unanswered questions before finalizing."
        confirmLabel="Submit Final Answers"
      />

      <PromptDialog
        open={Boolean(resetQuizId)}
        onClose={() => setResetQuizId(null)}
        onSubmit={(val) => void submitResetRequest(val)}
        title="Request Additional Quiz Attempts"
        description="Provide a short reason for your instructor or Super Admin."
        label="Reason"
        placeholder="Explain why you need an attempt reset..."
        confirmLabel="Submit Request"
      />
    </div>
  );
}
