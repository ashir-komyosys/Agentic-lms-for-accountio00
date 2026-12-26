"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileCheck2,
  MapPin,
  QrCode,
  Users,
} from "lucide-react";
import { AlertBanner, Card, StatusBadge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export interface TeacherDashboardData {
  firstName: string;
  assignedBatches: Array<{
    batchId: string;
    batchName: string;
    batchCode: string;
    courseId: string;
    courseTitle: string;
    courseStatus: string;
  }>;
  upcomingClasses: Array<{
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    location: string;
    batchId: string;
  }>;
  activeSessions: Array<{
    id: string;
    sessionCode: string;
    rotationSeconds: number;
    windowMinutes: number;
    status: string;
    scheduledClassId: string | null;
  }>;
  pendingSubmissions: Array<{
    id: string;
    assignmentId: string;
    assignmentTitle: string;
    batchName: string;
    submittedAt: string;
    status: string;
  }>;
  counts: {
    batches: number | null;
    upcomingClasses: number | null;
    pendingGrading: number | null;
    activeQr: number | null;
  };
  partialError?: string | null;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-PK", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function TeacherDashboardClient({ data }: { data: TeacherDashboardData }) {
  const router = useRouter();
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const nextClass = data.upcomingClasses[0] ?? null;
  const activeForNext = nextClass
    ? data.activeSessions.find((s) => s.scheduledClassId === nextClass.id) ?? data.activeSessions[0] ?? null
    : data.activeSessions[0] ?? null;

  async function handleLaunchQr(scheduledClassId: string) {
    if (activeForNext && activeForNext.scheduledClassId === scheduledClassId) {
      router.push(`/dashboard/teacher/attendance/lcd/${activeForNext.id}`);
      return;
    }
    setLaunchingId(scheduledClassId);
    setLaunchError(null);
    try {
      const res = await fetch("/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_session", scheduledClassId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && activeForNext) {
          router.push(`/dashboard/teacher/attendance/lcd/${activeForNext.id}`);
          return;
        }
        throw new Error(body.message ?? body.error ?? "Could not start QR attendance session.");
      }
      const sessionId = body.session?.id ?? body.id;
      if (sessionId) {
        router.push(`/dashboard/teacher/attendance/lcd/${sessionId}`);
      } else {
        router.push("/dashboard/teacher/attendance");
      }
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : "Could not start QR attendance session.");
    } finally {
      setLaunchingId(null);
    }
  }

  const kpis = [
    {
      label: "Assigned Batches",
      value: data.counts.batches ?? "Unavailable",
      sub: data.assignedBatches.length ? "Active teaching assignments" : "Awaiting batch assignment",
      href: "/dashboard/teacher/courses",
      icon: <Users className="h-5 w-5" />,
    },
    {
      label: "Upcoming Classes",
      value: data.counts.upcomingClasses ?? "Unavailable",
      sub: nextClass ? `Next: ${formatDateTime(nextClass.startsAt)}` : "No upcoming sessions",
      href: "/dashboard/teacher/attendance?tab=timetable",
      icon: <Calendar className="h-5 w-5" />,
    },
    {
      label: "Pending Grading",
      value: data.counts.pendingGrading ?? "Unavailable",
      sub: "Submissions awaiting review",
      href: "/dashboard/teacher/assignments",
      icon: <FileCheck2 className="h-5 w-5" />,
    },
    {
      label: "Active QR Sessions",
      value: data.counts.activeQr ?? "Unavailable",
      sub: data.activeSessions[0]
        ? `Live ${data.activeSessions[0].rotationSeconds}s rotation`
        : "No open QR windows",
      href: "/dashboard/teacher/attendance",
      icon: <QrCode className="h-5 w-5" />,
    },
  ];

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Teacher Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            Welcome, {data.firstName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage your assigned batches, live QR attendance, and pending grading in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/teacher/attendance"
            prefetch={true}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--primary-hover)]"
          >
            <QrCode className="h-4 w-4" />
            <span>Start QR Attendance</span>
          </Link>
        </div>
      </div>

      {data.partialError && <AlertBanner tone="warning">{data.partialError}</AlertBanner>}
      {launchError && <AlertBanner tone="error">{launchError}</AlertBanner>}

      {/* Next Scheduled Class / Quick Launch Banner */}
      <div className="rounded-2xl border border-[var(--primary)]/20 bg-gradient-to-r from-[var(--primary-soft)] via-[var(--surface)] to-[var(--surface)] p-5 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-hover)]">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--primary-accessible)]">
                <Clock3 className="h-3 w-3" />
                {nextClass ? `Next Scheduled Class · ${formatDateTime(nextClass.startsAt)}` : "Schedule & Live QR"}
              </span>
              {activeForNext && <StatusBadge tone="success">QR Live</StatusBadge>}
            </div>
            <h2 className="truncate text-lg font-bold text-[var(--text-primary)]">
              {nextClass ? nextClass.title : "No upcoming scheduled classes right now"}
            </h2>
            <p className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
              {nextClass ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    {nextClass.location || "Classroom / Online"}
                  </span>
                  <span>Launch dynamic rotating QR attendance directly on your projector screen.</span>
                </>
              ) : (
                <span>Schedule a class in your timetable or open Attendance to manage live sessions.</span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {nextClass ? (
              <button
                type="button"
                disabled={launchingId === nextClass.id}
                onClick={() => void handleLaunchQr(nextClass.id)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
              >
                <QrCode className="h-4 w-4" />
                <span>
                  {launchingId === nextClass.id
                    ? "Starting..."
                    : activeForNext?.scheduledClassId === nextClass.id
                    ? "Open LCD QR"
                    : "Launch LCD QR"}
                </span>
              </button>
            ) : activeForNext ? (
              <Link
                href={`/dashboard/teacher/attendance/lcd/${activeForNext.id}`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
              >
                <QrCode className="h-4 w-4" />
                <span>Open Active LCD QR</span>
              </Link>
            ) : null}
            <Link
              href="/dashboard/teacher/attendance?tab=timetable"
              prefetch={true}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:text-[var(--primary-accessible)]"
            >
              <Calendar className="h-4 w-4 text-[var(--text-muted)]" />
              <span>Open Timetable</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 4 Clickable KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, idx) => (
          <Link
            key={kpi.label}
            href={kpi.href}
            prefetch={true}
            style={{ animationDelay: `${idx * 45}ms` }}
            className="group rounded-2xl acc-animate-fade-up focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            <Card interactive className="h-full p-5">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
                  {kpi.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">{kpi.label}</p>
                  <p className="mt-1 text-[28px] font-bold leading-none tracking-tight text-[var(--text-primary)] tabular-nums">
                    {kpi.value}
                  </p>
                </div>
              </div>
              <p className="mt-3.5 truncate text-xs text-[var(--text-muted)]">{kpi.sub}</p>
            </Card>
          </Link>
        ))}
      </div>

      {/* 2-Column Main Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Submissions Awaiting Grading */}
        <Card className="p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <ClipboardCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Submissions Awaiting Grading
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Review and publish rubric feedback for your batches
                </p>
              </div>
            </div>
            <StatusBadge tone={data.pendingSubmissions.length > 0 ? "warning" : "success"}>
              {data.pendingSubmissions.length > 0 ? `${data.pendingSubmissions.length} Pending` : "Caught up"}
            </StatusBadge>
          </div>

          {data.pendingSubmissions.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-4 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-[var(--success)]" />
              <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                No ungraded submissions right now
              </p>
              <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
                When students submit assignments or quizzes requiring review, they will appear here for one-click grading.
              </p>
              <Link
                href="/dashboard/teacher/assignments"
                prefetch={true}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
              >
                <span>Open Coursework &amp; Grading</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              {data.pendingSubmissions.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--primary-soft)]/35"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {sub.assignmentTitle}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span>{sub.batchName}</span>
                      <span>·</span>
                      <span>{formatDateTime(sub.submittedAt)}</span>
                    </div>
                  </div>
                  <Link
                    href="/dashboard/teacher/assignments"
                    prefetch={true}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-soft)]"
                  >
                    <span>Grade now</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Right: My Assigned Courses & Batches */}
        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  My Assigned Courses &amp; Batches
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Curriculum, lectures &amp; resources
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/teacher/courses"
              prefetch={true}
              className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              View all
            </Link>
          </div>

          {data.assignedBatches.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-4 py-10 text-center">
              <BookOpen className="h-8 w-8 text-[var(--text-muted)]" />
              <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                No batches assigned yet
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">
                Accountio Admin assigns courses and batches after teacher approval.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.assignedBatches.map((item) => (
                <div
                  key={item.batchId}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 transition-colors hover:border-[var(--primary)]/40 hover:bg-[var(--surface)]"
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.courseTitle}
                      </p>
                      <StatusBadge tone="success">{item.courseStatus === "PUBLISHED" ? "Active" : item.courseStatus}</StatusBadge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {item.batchName} ({item.batchCode})
                    </p>
                  </div>
                  <Link
                    href="/dashboard/teacher/courses"
                    prefetch={true}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-soft)]"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            <span className="flex items-center gap-2">
              <Award className="h-4 w-4 shrink-0 text-[var(--primary)]" />
              <span>Recommend eligible students for certificates &amp; research</span>
            </span>
            <Link
              href="/dashboard/teacher/reports"
              prefetch={true}
              className="shrink-0 font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              Outcomes →
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
