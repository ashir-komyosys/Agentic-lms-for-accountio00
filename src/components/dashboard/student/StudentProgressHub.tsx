"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Circle,
  Download,
  LockKeyhole,
} from "lucide-react";
import { CertificatesWorkspace } from "@/app/dashboard/shared/CertificatesWorkspace";
import { ReportsWorkspace } from "@/app/dashboard/shared/ReportsWorkspace";
import { PortfolioWorkspace } from "@/components/dashboard/PortfolioWorkspace";
import {
  AlertBanner,
  Card,
  ProgressBar,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type ProgressTab = "overview" | "results" | "certificates" | "portfolio";

type ModuleMilestone = {
  id: string;
  moduleNumber: number;
  title: string;
  rangeLabel: string;
  status: "complete" | "in_progress" | "locked";
};

type OverviewMetrics = {
  courseId: string;
  courseTitle: string;
  batchName: string;
  completedLectures: number;
  totalLectures: number;
  completionPct: number;
  attendancePct: number | null;
  assignmentsAvgPct: number | null;
  quizzesAvgPct: number | null;
  overallGradePct: number | null;
  pendingAssessments: number;
  milestones: ModuleMilestone[];
  certificateStatus: string;
};

interface StudentProgressHubProps {
  isDemoMode?: boolean;
  canReports?: boolean;
  canPortfolio?: boolean;
}

const PROGRESS_CACHE_TTL_MS = 60_000;
let progressOverviewCache: { metrics: OverviewMetrics; fetchedAt: number } | null = null;

export function StudentProgressHub({
  isDemoMode = false,
  canReports = true,
  canPortfolio = true,
}: StudentProgressHubProps) {
  const [activeTab, setActiveTab] = useState<ProgressTab>(() => {
    if (typeof window === "undefined") return "overview";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "results" || tab === "certificates" || tab === "portfolio") return tab;
    return "overview";
  });

  const hasFreshProgress = Boolean(
    progressOverviewCache && Date.now() - progressOverviewCache.fetchedAt < PROGRESS_CACHE_TTL_MS
  );
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(
    hasFreshProgress ? progressOverviewCache!.metrics : null
  );
  const [loading, setLoading] = useState(!hasFreshProgress);
  const [errorMessage, setErrorMessage] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const [pathRes, attRes, assignRes, quizRes] = await Promise.all([
        fetch("/api/v1/learning-path", { cache: "no-store" }),
        fetch("/api/v1/attendance", { cache: "no-store" }),
        fetch("/api/v1/assignments", { cache: "no-store" }),
        fetch("/api/v1/quizzes", { cache: "no-store" }),
      ]);

      const pathData = pathRes.ok ? await pathRes.json() : null;
      const attData = attRes.ok ? await attRes.json() : null;
      const assignData = assignRes.ok ? await assignRes.json() : null;
      const quizData = quizRes.ok ? await quizRes.json() : null;

      const course = (pathData?.courses ?? [])[0] as
        | {
            id: string;
            title: string;
            batchName?: string;
            modules: Array<{
              id: string;
              moduleNumber: number;
              title: string;
              lectures: Array<{
                lectureNumber: number;
                unlocked: boolean;
                completed: boolean;
              }>;
            }>;
          }
        | undefined;

      const allLectures = course?.modules.flatMap((m) => m.lectures) ?? [];
      const completedLectures = allLectures.filter((l) => l.completed).length;
      const totalLectures = allLectures.length;
      const completionPct =
        totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

      const milestones: ModuleMilestone[] = (course?.modules ?? []).map((mod) => {
        const nums = mod.lectures.map((l) => l.lectureNumber);
        const minN = nums.length ? Math.min(...nums) : 0;
        const maxN = nums.length ? Math.max(...nums) : 0;
        const allDone = mod.lectures.length > 0 && mod.lectures.every((l) => l.completed);
        const anyUnlocked = mod.lectures.some((l) => l.unlocked || l.completed);
        return {
          id: mod.id,
          moduleNumber: mod.moduleNumber,
          title: mod.title,
          rangeLabel: nums.length ? `Lectures ${minN} – ${maxN}` : "No lectures",
          status: allDone ? "complete" : anyUnlocked ? "in_progress" : "locked",
        };
      });

      const records = (attData?.records ?? []) as Array<{ status: string }>;
      const presentCount = records.filter((r) =>
        ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(r.status)
      ).length;
      const attendancePct =
        records.length > 0 ? Math.round((presentCount / records.length) * 100) : null;

      const submissions = (assignData?.submissions ?? []) as Array<{
        assignmentId: string;
        status: string;
        score: number | null;
        maxMarks: number;
      }>;
      const assignments = (assignData?.assignments ?? []) as Array<{ id: string }>;
      const submittedIds = new Set(
        submissions.filter((s) => s.status !== "REVISION_REQUIRED").map((s) => s.assignmentId)
      );
      const pendingAssignments = assignments.filter((a) => !submittedIds.has(a.id)).length;

      const gradedSubs = submissions.filter(
        (s) => s.status === "GRADED" && s.score !== null && s.maxMarks > 0
      );
      const assignmentsAvgPct = gradedSubs.length
        ? Math.round(
            gradedSubs.reduce((sum, s) => sum + ((s.score ?? 0) / s.maxMarks) * 100, 0) /
              gradedSubs.length
          )
        : null;

      const attempts = (quizData?.attempts ?? []) as Array<{
        quizId: string;
        status: string;
        scorePercentage: number | null;
        passed: boolean | null;
      }>;
      const quizzes = (quizData?.quizzes ?? []) as Array<{ id: string }>;
      const passedQuizIds = new Set(attempts.filter((a) => a.passed).map((a) => a.quizId));
      const pendingQuizzes = quizzes.filter((q) => !passedQuizIds.has(q.id)).length;

      const gradedAttempts = attempts.filter(
        (a) => a.status === "GRADED" && a.scorePercentage !== null
      );
      const quizzesAvgPct = gradedAttempts.length
        ? Math.round(
            gradedAttempts.reduce((sum, a) => sum + (a.scorePercentage ?? 0), 0) /
              gradedAttempts.length
          )
        : null;

      const gradeSamples = [assignmentsAvgPct, quizzesAvgPct].filter(
        (v): v is number => v !== null
      );
      const overallGradePct = gradeSamples.length
        ? Math.round(gradeSamples.reduce((a, b) => a + b, 0) / gradeSamples.length)
        : null;

      const nextMetrics: OverviewMetrics = {
        courseId: course?.id ?? "",
        courseTitle: course?.title ?? "No active course enrollment",
        batchName: course?.batchName ?? "Enrolled cohort",
        completedLectures,
        totalLectures,
        completionPct,
        attendancePct,
        assignmentsAvgPct,
        quizzesAvgPct,
        overallGradePct,
        pendingAssessments: pendingAssignments + pendingQuizzes,
        milestones,
        certificateStatus:
          completionPct === 100 && pendingAssignments + pendingQuizzes === 0
            ? "Eligible"
            : "In progress",
      };
      progressOverviewCache = { metrics: nextMetrics, fetchedAt: Date.now() };
      setMetrics(nextMetrics);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not load academic progress."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "overview" && !metrics) {
      void loadOverview();
    }
  }, [activeTab, loadOverview, metrics]);

  const selectTab = (tab: ProgressTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const tabs: Array<{ id: ProgressTab; label: string; visible: boolean }> = [
    { id: "overview", label: "Overview", visible: true },
    { id: "results", label: "Academic Results", visible: canReports },
    { id: "certificates", label: "Certificates", visible: true },
    { id: "portfolio", label: "Portfolio", visible: canPortfolio },
  ];

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
          My Progress
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Track module milestones, grades, certificate eligibility, and your student portfolio.
        </p>
      </div>

      {/* Pill Tabs */}
      <div role="tablist" aria-label="My Progress sections" className="flex flex-wrap gap-2">
        {tabs
          .filter((t) => t.visible)
          .map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => selectTab(tab.id)}
              className={cn(
                "rounded-xl px-4 py-2 text-xs font-semibold transition",
                activeTab === tab.id
                  ? "bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab.label}
            </button>
          ))}
      </div>

      {errorMessage && <AlertBanner tone="error">{errorMessage}</AlertBanner>}

      {activeTab === "overview" ? (
        loading || !metrics ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonBlock className="h-36" />
            <SkeletonBlock className="h-36" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Top 3 Metric Cards */}
            <div className="grid gap-4 lg:grid-cols-12">
              <Card className="p-5 lg:col-span-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[var(--text-primary)]">
                      {metrics.courseTitle}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">{metrics.batchName}</p>
                  </div>
                  <span className="text-2xl font-bold tabular-nums text-[var(--primary-accessible)]">
                    {metrics.completionPct}%
                  </span>
                </div>
                <p className="mt-3 text-xs text-[var(--text-secondary)] tabular-nums">
                  {metrics.completedLectures} of {metrics.totalLectures} lectures completed
                </p>
                <div className="mt-2">
                  <ProgressBar value={metrics.completionPct} label="Course completion" />
                </div>
              </Card>

              <Card className="flex flex-col justify-between p-5 lg:col-span-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Attendance
                  </span>
                  <CalendarDays className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
                <p className="mt-3 text-3xl font-bold tabular-nums text-[var(--success)]">
                  {metrics.attendancePct !== null ? `${metrics.attendancePct}%` : "—"}
                </p>
              </Card>

              <Card className="flex flex-col justify-between p-5 lg:col-span-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Average Grade
                  </span>
                  <BarChart3 className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
                <p className="mt-3 text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                  {metrics.overallGradePct !== null ? `${metrics.overallGradePct}%` : "—"}
                </p>
              </Card>
            </div>

            {/* Middle Row: Learning Milestones + Academic Performance */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card className="p-5">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Learning Milestones
                </h2>
                {metrics.milestones.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                    No course modules published yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {metrics.milestones.map((mod) => (
                      <Link
                        key={mod.id}
                        href={
                          metrics.courseId
                            ? `/dashboard/student/learning-path?courseId=${encodeURIComponent(metrics.courseId)}`
                            : "/dashboard/student/learning-path"
                        }
                        className="flex items-center justify-between gap-3 rounded-xl border border-transparent p-2 transition hover:border-[var(--border)] hover:bg-[var(--background)]"
                      >
                        <div className="flex items-center gap-3">
                          {mod.status === "complete" ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--success)]" />
                          ) : mod.status === "in_progress" ? (
                            <Circle className="h-5 w-5 shrink-0 text-[var(--primary)]" />
                          ) : (
                            <LockKeyhole className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                          )}
                          <div>
                            <p className="text-xs font-bold text-[var(--text-primary)]">
                              {mod.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">{mod.rangeLabel}</p>
                          </div>
                        </div>

                        <StatusBadge
                          tone={
                            mod.status === "complete"
                              ? "success"
                              : mod.status === "in_progress"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {mod.status === "complete"
                            ? "Complete"
                            : mod.status === "in_progress"
                              ? "In progress"
                              : "Locked"}
                        </StatusBadge>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Academic Performance
                </h2>
                <div className="mt-5 space-y-5">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">Assignments</span>
                      <span className="font-bold tabular-nums text-[var(--text-primary)]">
                        {metrics.assignmentsAvgPct !== null ? `${metrics.assignmentsAvgPct}%` : "—"}
                      </span>
                    </div>
                    <ProgressBar
                      value={metrics.assignmentsAvgPct ?? 0}
                      label="Assignments average"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">Quizzes</span>
                      <span className="font-bold tabular-nums text-[var(--text-primary)]">
                        {metrics.quizzesAvgPct !== null ? `${metrics.quizzesAvgPct}%` : "—"}
                      </span>
                    </div>
                    <ProgressBar value={metrics.quizzesAvgPct ?? 0} label="Quizzes average" />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">Attendance</span>
                      <span className="font-bold tabular-nums text-[var(--text-primary)]">
                        {metrics.attendancePct !== null ? `${metrics.attendancePct}%` : "—"}
                      </span>
                    </div>
                    <ProgressBar value={metrics.attendancePct ?? 0} label="Attendance rate" />
                  </div>
                </div>
              </Card>
            </div>

            {/* Bottom: Certificate Eligibility */}
            <Card className="p-5">
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-6">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Certificate Eligibility
                  </h2>
                  <div className="flex items-start gap-4">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
                      <Award className="h-7 w-7" />
                    </span>
                    <div className="space-y-1.5">
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {metrics.courseTitle} Certificate
                      </p>
                      <StatusBadge
                        tone={metrics.certificateStatus === "Eligible" ? "success" : "warning"}
                      >
                        {metrics.certificateStatus}
                      </StatusBadge>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {metrics.certificateStatus === "Eligible"
                          ? "All requirements met. View your certificate status and distribution details."
                          : "Complete the requirements below to become eligible for Accountio issuance."}
                      </p>
                    </div>
                  </div>

                  {canReports && (
                    <button
                      type="button"
                      onClick={() => selectTab("results")}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]/40 hover:bg-[var(--primary-soft)]"
                    >
                      <Download className="h-4 w-4 text-[var(--text-muted)]" />
                      Download Learning Report
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 lg:col-span-6">
                  <p className="text-xs font-bold text-[var(--text-primary)]">Requirements</p>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      {metrics.completionPct === 100 ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <span className="text-[var(--text-secondary)]">
                        Course completion ({metrics.completionPct}% / 100%) —{" "}
                        <b className="text-[var(--warning)]">
                          {metrics.completionPct === 100 ? "Complete" : "Pending"}
                        </b>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {metrics.pendingAssessments === 0 ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <span className="text-[var(--text-secondary)]">
                        Assessments ({metrics.pendingAssessments} pending) —{" "}
                        <b className="text-[var(--warning)]">
                          {metrics.pendingAssessments === 0 ? "Complete" : "Pending"}
                        </b>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />
                      <span className="text-[var(--text-secondary)]">
                        Attendance ({metrics.attendancePct ?? 0}%) —{" "}
                        <b className="text-[var(--success)]">Tracked by policy</b>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )
      ) : activeTab === "results" ? (
        <ReportsWorkspace role="STUDENT" demo={isDemoMode} />
      ) : activeTab === "certificates" ? (
        <CertificatesWorkspace role="STUDENT" />
      ) : (
        <PortfolioWorkspace role="STUDENT" />
      )}
    </div>
  );
}
