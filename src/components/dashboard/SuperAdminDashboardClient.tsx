"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  FileBarChart2,
  FlaskConical,
  GraduationCap,
  Layers,
  Megaphone,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import { EnrollmentTrendChart, type TrendPoint } from "@/components/ui/charts";
import { AlertBanner, Card, StatusBadge, type BadgeTone } from "@/components/ui/primitives";

export type DateRangeOption = "7d" | "30d" | "90d" | "all";

export interface SuperAdminDashboardData {
  firstName: string;
  range: DateRangeOption;
  rangeLabel: string;
  kpis: {
    students: number | null;
    studentsDeltaLabel: string;
    organizations: number | null;
    organizationsSublabel: string;
    activeCourses: number | null;
    coursesSublabel: string;
    pendingApprovals: number | null;
    approvalsSublabel: string;
  };
  enrollmentTrend: TrendPoint[];
  academicProgress: {
    available: boolean;
    averagePct: number;
    completedPct: number;
    inProgressPct: number;
    notStartedPct: number;
    completedCount: number;
    inProgressCount: number;
    notStartedCount: number;
  };
  actionCenter: {
    studentApprovals: number | null;
    teacherRequests: number | null;
    quizResets: number | null;
    otherPending: number | null;
  };
  recentActivity: Array<{
    id: string;
    activity: string;
    details: string;
    by: string;
    time: string;
    status: "Approved" | "Pending" | "Completed" | "Denied";
    kind: "student" | "teacher" | "course" | "quiz" | "org" | "system";
  }>;
  partialError?: string | null;
}

const RANGE_OPTIONS: Array<{ value: DateRangeOption; label: string }> = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function AcademicProgressDonut({
  progress,
}: {
  progress: SuperAdminDashboardData["academicProgress"];
}) {
  if (!progress.available) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] px-4 text-center text-xs text-[var(--text-muted)]">
        Course progress analytics are currently unavailable.
      </div>
    );
  }

  const total = progress.completedCount + progress.inProgressCount + progress.notStartedCount;
  if (total === 0) {
    return (
      <div className="flex h-44 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border)] px-4 text-center text-xs text-[var(--text-muted)]">
        <span className="font-semibold text-[var(--text-secondary)]">No active course enrollments yet</span>
        <span>Progress breakdown updates automatically as students enroll and complete lectures.</span>
      </div>
    );
  }

  const size = 148;
  const stroke = 18;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: "completed", pct: progress.completedPct, color: "#16A34A", label: "Completed" },
    { key: "inProgress", pct: progress.inProgressPct, color: "#F59E0B", label: "In progress" },
    { key: "notStarted", pct: progress.notStartedPct, color: "#F87171", label: "Not started" },
  ];

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
      <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Average academic progress ${progress.averagePct}%`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-muted)"
            strokeWidth={stroke}
          />
          {segments.map((seg) => {
            if (seg.pct <= 0) return null;
            const dash = (seg.pct / 100) * circumference;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += dash;
            return (
              <circle
                key={seg.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
            {progress.averagePct}%
          </span>
          <span className="text-[11px] font-medium leading-tight text-[var(--text-muted)]">
            Average
            <br />
            progress
          </span>
        </div>
      </div>

      <ul className="w-full min-w-0 space-y-2.5 text-xs">
        {segments.map((seg) => (
          <li key={seg.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: seg.color }} aria-hidden="true" />
              <span className="truncate">{seg.label}</span>
            </span>
            <span className="font-semibold text-[var(--text-primary)] tabular-nums">({seg.pct}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityKindIcon({ kind }: { kind: SuperAdminDashboardData["recentActivity"][number]["kind"] }) {
  const map = {
    student: { icon: <UserPlus className="h-3.5 w-3.5" />, cls: "bg-[var(--success-bg)] text-[var(--success)]" },
    teacher: { icon: <GraduationCap className="h-3.5 w-3.5" />, cls: "bg-[var(--primary-subtle)] text-[var(--primary)]" },
    course: { icon: <BookOpen className="h-3.5 w-3.5" />, cls: "bg-[var(--info-bg)] text-[var(--info)]" },
    quiz: { icon: <RotateCcw className="h-3.5 w-3.5" />, cls: "bg-[var(--warning-bg)] text-[var(--warning)]" },
    org: { icon: <Building2 className="h-3.5 w-3.5" />, cls: "bg-[var(--primary-subtle)] text-[var(--primary)]" },
    system: { icon: <ShieldCheck className="h-3.5 w-3.5" />, cls: "bg-[var(--surface-muted)] text-[var(--text-secondary)]" },
  };
  const cfg = map[kind];
  return <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${cfg.cls}`}>{cfg.icon}</span>;
}

const statusTone: Record<SuperAdminDashboardData["recentActivity"][number]["status"], BadgeTone> = {
  Approved: "success",
  Completed: "success",
  Pending: "warning",
  Denied: "error",
};

export function SuperAdminDashboardClient({ data }: { data: SuperAdminDashboardData }) {
  const router = useRouter();
  const [greeting, setGreeting] = useState("Welcome");
  const [quickOpen, setQuickOpen] = useState(false);
  const quickRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setGreeting(getGreeting());
  }, []);

  useEffect(() => {
    if (!quickOpen) return;
    const onDown = (event: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(event.target as Node)) setQuickOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setQuickOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [quickOpen]);

  const quickActions = [
    { label: "Add user", href: "/dashboard/super-admin/users?action=add-user", icon: <UserPlus className="h-3.5 w-3.5" /> },
    { label: "Create organization", href: "/dashboard/super-admin/organizations", icon: <Building2 className="h-3.5 w-3.5" /> },
    { label: "Create course", href: "/dashboard/super-admin/academics?tab=courses&action=create-course", icon: <BookOpen className="h-3.5 w-3.5" /> },
    { label: "Create batch", href: "/dashboard/super-admin/academics?tab=batches&action=create-batch", icon: <Layers className="h-3.5 w-3.5" /> },
    { label: "Send announcement / alert", href: "/dashboard/super-admin/announcements", icon: <Megaphone className="h-3.5 w-3.5" /> },
    { label: "Manage certificates & letters", href: "/dashboard/super-admin/certificates", icon: <Award className="h-3.5 w-3.5" /> },
    { label: "Review applications", href: "/dashboard/super-admin/users?tab=approvals&type=STUDENT_APPLICATION", icon: <CheckSquare className="h-3.5 w-3.5" /> },
    { label: "Review quiz reset requests", href: "/dashboard/super-admin/users?tab=approvals&type=QUIZ_RESET", icon: <RotateCcw className="h-3.5 w-3.5" /> },
    { label: "Assign research task", href: "/dashboard/super-admin/research?tab=tasks&action=assign-task", icon: <FlaskConical className="h-3.5 w-3.5" /> },
    { label: "Generate report", href: "/dashboard/super-admin/reports", icon: <FileBarChart2 className="h-3.5 w-3.5" /> },
  ];

  const kpiCards = [
    {
      label: "Students",
      value: data.kpis.students ?? "Unavailable",
      sub: data.kpis.studentsDeltaLabel,
      href: "/dashboard/super-admin/users?role=STUDENT",
      icon: <Users className="h-5 w-5" />,
    },
    {
      label: "Organizations",
      value: data.kpis.organizations ?? "Unavailable",
      sub: data.kpis.organizationsSublabel,
      href: "/dashboard/super-admin/organizations",
      icon: <Building2 className="h-5 w-5" />,
    },
    {
      label: "Active courses",
      value: data.kpis.activeCourses ?? "Unavailable",
      sub: data.kpis.coursesSublabel,
      href: "/dashboard/super-admin/academics?tab=courses",
      icon: <BookOpen className="h-5 w-5" />,
    },
    {
      label: "Pending approvals",
      value: data.kpis.pendingApprovals ?? "Unavailable",
      sub: data.kpis.approvalsSublabel,
      href: "/dashboard/super-admin/users?tab=approvals",
      icon: <Clock className="h-5 w-5" />,
    },
  ];

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--primary)]">
            {greeting}, {data.firstName}
          </p>
          <h1 className="mt-0.5 text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Range Filter */}
          <label className="relative inline-flex items-center">
            <Calendar className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" />
            <select
              aria-label="Dashboard date range"
              value={data.range}
              onChange={(event) => {
                const next = event.target.value as DateRangeOption;
                router.push(next === "30d" ? "/dashboard/super-admin" : `/dashboard/super-admin?range=${next}`);
              }}
              className="h-10 appearance-none rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-9 pr-8 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-sm)] transition hover:border-[var(--border-strong)] focus:border-[var(--primary)] focus:outline-none"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
          </label>

          {/* Quick Actions Dropdown */}
          <div ref={quickRef} className="relative">
            <button
              type="button"
              onClick={() => setQuickOpen((open) => !open)}
              aria-expanded={quickOpen}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Quick actions</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {quickOpen && (
              <div className="absolute right-0 top-12 z-40 w-64 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-float)] acc-animate-scale-in">
                {quickActions.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    prefetch={true}
                    onClick={() => setQuickOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary-soft)] hover:text-[var(--primary-accessible)]"
                  >
                    <span className="text-[var(--primary)]">{item.icon}</span>
                    <span>{item.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {data.partialError && (
        <AlertBanner tone="warning">{data.partialError}</AlertBanner>
      )}

      {/* 4 Primary Clickable KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((kpi) => (
          <Link
            key={kpi.label}
            href={kpi.href}
            prefetch={true}
            className="group rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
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

      {/* 2-Column Command Grid: Action Center & Broadcast + Platform Snapshot */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Action Center + Quick Broadcast */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="rounded-2xl border border-[var(--primary)]/15 bg-[var(--primary-soft)] p-5 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
                  Action center & live queue
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  1-click access to items waiting for review
                </p>
              </div>
              <Link
                href="/dashboard/super-admin/users?tab=approvals"
                className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
              >
                View all
              </Link>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <Link
                href="/dashboard/super-admin/users?tab=approvals&type=STUDENT_APPLICATION"
                className="group flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 transition duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-sm)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <Users className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Student approvals
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">New registrations</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="rounded-full bg-[var(--primary-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--primary-accessible)] tabular-nums">
                    {data.actionCenter.studentApprovals ?? "—"}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
                </div>
              </Link>

              <Link
                href="/dashboard/super-admin/users?tab=approvals&type=TEACHER_APPLICATION"
                className="group flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 transition duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-sm)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <GraduationCap className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Teacher requests
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">Instructor onboarding</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="rounded-full bg-[var(--primary-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--primary-accessible)] tabular-nums">
                    {data.actionCenter.teacherRequests ?? "—"}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
                </div>
              </Link>

              <Link
                href="/dashboard/super-admin/users?tab=approvals&type=QUIZ_RESET"
                className="group flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 transition duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-sm)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <RotateCcw className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Quiz reset requests
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">Student retry requests</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="rounded-full bg-[var(--primary-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--primary-accessible)] tabular-nums">
                    {data.actionCenter.quizResets ?? "—"}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
                </div>
              </Link>

              <Link
                href="/dashboard/super-admin/certificates"
                className="group flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 transition duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-sm)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <Award className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Certificates & letters
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">Templates & issuance</p>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
              </Link>
            </div>
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <Megaphone className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Broadcast announcement or one-time floating alert
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Notify roles or cohorts with a dismissible login popup + notification bell entry.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/dashboard/super-admin/permissions"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--primary)]/40 hover:text-[var(--text-primary)]"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Permissions
              </Link>
              <Link
                href="/dashboard/super-admin/announcements"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
              >
                Send alert <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Card>
        </div>

        {/* Platform Snapshot */}
        <Card className="flex flex-col justify-between p-5 lg:col-span-5">
          {data.enrollmentTrend.length > 0 || data.academicProgress.available ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
                  Platform snapshot
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Enrollment trend ({data.rangeLabel}) & course completion
                </p>
              </div>
              {data.enrollmentTrend.length > 0 && (
                <EnrollmentTrendChart data={data.enrollmentTrend} valueLabel="Students" height={160} />
              )}
              {data.academicProgress.available && (
                <AcademicProgressDonut progress={data.academicProgress} />
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]">
                  Quick workspace launchpad
                </h2>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Jump directly to any core setup or monitoring workflow without digging through tabs.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {[
                  { label: "Courses & Curriculum", href: "/dashboard/super-admin/academics", icon: <BookOpen className="h-4 w-4" /> },
                  { label: "Attendance & Schedules", href: "/dashboard/super-admin/attendance", icon: <Calendar className="h-4 w-4" /> },
                  { label: "Organizations", href: "/dashboard/super-admin/organizations", icon: <Building2 className="h-4 w-4" /> },
                  { label: "Research & AI", href: "/dashboard/super-admin/research", icon: <FlaskConical className="h-4 w-4" /> },
                  { label: "Reports & Exports", href: "/dashboard/super-admin/reports", icon: <FileBarChart2 className="h-4 w-4" /> },
                  { label: "Policies & Audit", href: "/dashboard/super-admin/settings", icon: <ShieldCheck className="h-4 w-4" /> },
                ].map((shortcut) => (
                  <Link
                    key={shortcut.href}
                    href={shortcut.href}
                    className="group flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition duration-150 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:bg-[var(--primary-soft)]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-[var(--primary)]">{shortcut.icon}</span>
                      {shortcut.label}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--primary)]" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Recent Activity Table */}
      <Card id="audit" className="overflow-hidden p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-bold tracking-tight text-[var(--text-primary)]">
              Recent activity
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Latest important actions recorded across your institution network
            </p>
          </div>
          <Link
            href="/dashboard/super-admin/settings?tab=audit"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
          >
            <Activity className="h-3.5 w-3.5" /> View full audit log
          </Link>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full min-w-[680px] text-left text-[13px]">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">By</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
              {data.recentActivity.map((item) => (
                <tr key={item.id} className="transition-colors hover:bg-[var(--background)]/70">
                  <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                    <div className="flex items-center gap-2.5">
                      <ActivityKindIcon kind={item.kind} />
                      <span>{item.activity}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{item.details}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{item.by}</td>
                  <td className="px-4 py-3 text-xs text-[var(--text-muted)] tabular-nums">{item.time}</td>
                  <td className="px-4 py-3 text-right">
                    <StatusBadge tone={statusTone[item.status]}>{item.status}</StatusBadge>
                  </td>
                </tr>
              ))}
              {!data.recentActivity.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    No activity recorded for this period yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
