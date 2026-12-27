"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Megaphone,
  PlayCircle,
  QrCode,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Card, ProgressBar, StatusBadge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export type StudentDashboardTask = {
  id: string;
  kind: "assignment" | "quiz" | "project";
  title: string;
  courseName: string;
  dueLabel: string;
  href: string;
};

export type StudentDashboardAnnouncement = {
  id: string;
  title: string;
  body: string;
  courseName: string;
  dateLabel: string;
};

export type StudentDashboardClass = {
  id: string;
  title: string;
  courseName: string;
  instructorName: string;
  dateLabel: string;
  timeLabel: string;
  isLiveSession: boolean;
  href: string;
};

export interface StudentDashboardViewProps {
  firstName: string;
  todayLabel: string;
  enrolledCoursesCount: number | string;
  pendingTasksCount: number | string;
  attendancePercentLabel: string;
  progressPercent: number | null;
  activeCourse: {
    id: string;
    title: string;
    completedLectures: number;
    totalLectures: number;
    currentLectureId?: string;
    currentLectureLabel?: string;
    allCompleted: boolean;
  } | null;
  nextClass: StudentDashboardClass | null;
  upcomingTasks: StudentDashboardTask[];
  announcements: StudentDashboardAnnouncement[];
  upcomingClasses: StudentDashboardClass[];
  dataError?: string | null;
}

export function StudentDashboardView({
  firstName,
  todayLabel,
  enrolledCoursesCount,
  pendingTasksCount,
  attendancePercentLabel,
  progressPercent,
  activeCourse,
  nextClass,
  upcomingTasks,
  announcements,
  upcomingClasses,
  dataError,
}: StudentDashboardViewProps) {
  const [rightTab, setRightTab] = useState<"announcements" | "classes">("announcements");
  const [selectedAnnouncement, setSelectedAnnouncement] =
    useState<StudentDashboardAnnouncement | null>(null);

  const resumeHref = activeCourse
    ? `/dashboard/student/learning-path?courseId=${encodeURIComponent(activeCourse.id)}${
        activeCourse.currentLectureId
          ? `&lectureId=${encodeURIComponent(activeCourse.currentLectureId)}`
          : ""
      }`
    : "/dashboard/student/learning-path";

  return (
    <div className="space-y-5 acc-animate-fade-up">
      {/* Greeting */}
      <div className="flex flex-col gap-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
          Student Learning Workspace
        </p>
        <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
          Welcome back, {firstName}!
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">{todayLabel}</p>
      </div>

      {dataError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-4 py-3 text-xs font-medium text-[var(--danger)]"
        >
          {dataError}
        </div>
      )}

      {/* Hero Row: Continue Learning (65%) + Next Class / QR Card (35%) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="relative overflow-hidden border-[var(--primary)]/20 bg-gradient-to-br from-[#FFF5EE] via-[#FFF9F5] to-[var(--surface)] p-5 shadow-[var(--shadow-sm)] transition-shadow duration-200 hover:shadow-[var(--shadow-md)] dark:from-[#2C180B] dark:via-[#21150D] dark:to-[var(--surface)] lg:col-span-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-xs font-semibold text-[var(--primary-accessible)]">
                Continue learning
              </p>

              {activeCourse ? (
                <>
                  <div>
                    <h2 className="truncate text-xl font-bold text-[var(--text-primary)] sm:text-[22px]">
                      {activeCourse.title}
                    </h2>
                    <p className="mt-1 truncate text-sm text-[var(--text-secondary)]">
                      {activeCourse.allCompleted
                        ? "All published lectures completed"
                        : activeCourse.currentLectureLabel ?? "Ready to start"}
                    </p>
                  </div>

                  <div className="max-w-md space-y-1.5">
                    <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                      {activeCourse.completedLectures} / {activeCourse.totalLectures} lectures completed (
                      {progressPercent ?? 0}%)
                    </p>
                    <ProgressBar
                      value={progressPercent ?? 0}
                      label="Course completion"
                      tone={activeCourse.allCompleted ? "success" : "brand"}
                    />
                  </div>

                  <div className="pt-1">
                    {activeCourse.allCompleted ? (
                      <Link
                        href="/dashboard/student/progress?tab=certificates"
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--success)] px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-95"
                      >
                        <Award className="h-4 w-4" />
                        Course complete · View progress
                      </Link>
                    ) : (
                      <Link
                        href={resumeHref}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--primary-hover)]"
                      >
                        <PlayCircle className="h-4 w-4" />
                        Resume learning
                      </Link>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-2.5 py-2">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    No active course enrollment yet
                  </h2>
                  <p className="max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                    Once your organization or Accountio approves your batch enrollment, your sequential lectures and assessments will appear here.
                  </p>
                  <Link
                    href="/dashboard/student/learning-path"
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]"
                  >
                    Open My Learning
                  </Link>
                </div>
              )}
            </div>

            <div className="hidden shrink-0 sm:block">
              <div className="relative h-40 w-52 overflow-hidden rounded-xl border border-[var(--primary)]/15 bg-[var(--surface)] shadow-sm">
                <Image
                  src="/images/hero-students.jpg"
                  alt="Accountio student learning session"
                  fill
                  sizes="208px"
                  className="object-cover"
                  priority
                />
              </div>
            </div>
          </div>
        </Card>

        {/* Current / Upcoming Class Card */}
        <Card className="flex flex-col justify-between p-5 lg:col-span-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              {nextClass?.isLiveSession ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--success)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                  Class Active
                </span>
              ) : (
                <StatusBadge tone="neutral">
                  {nextClass ? "Upcoming Class" : "No Active Session"}
                </StatusBadge>
              )}
            </div>

            {nextClass ? (
              <>
                <div>
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">Next Class</p>
                  <h3 className="mt-0.5 truncate text-base font-bold text-[var(--text-primary)]">
                    {nextClass.courseName}
                  </h3>
                  <p className="truncate text-xs text-[var(--text-secondary)]">{nextClass.title}</p>
                </div>

                <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span>{nextClass.dateLabel}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock3 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span>{nextClass.timeLabel}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <UserRound className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate">Instructor: {nextClass.instructorName}</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  No scheduled class right now
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Check your weekly timetable for upcoming sessions or attendance windows.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4">
            {nextClass?.isLiveSession ? (
              <Link
                href="/dashboard/student/schedule-attendance?tab=attendance&scan=1"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--primary)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-soft)]"
              >
                <QrCode className="h-4 w-4" />
                Scan QR
              </Link>
            ) : (
              <Link
                href="/dashboard/student/schedule-attendance?tab=timetable"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]/50 hover:bg-[var(--primary-soft)]"
              >
                <CalendarDays className="h-4 w-4 text-[var(--text-muted)]" />
                View timetable
              </Link>
            )}
          </div>
        </Card>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Link
          href="/dashboard/student/learning-path"
          prefetch={true}
          className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Courses</p>
              <p className="mt-0.5 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {enrolledCoursesCount}
              </p>
            </div>
          </div>
        </Link>

        <Link
          href="/dashboard/student/assessments?filter=pending"
          prefetch={true}
          className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-bg)] text-[var(--warning)] transition-transform duration-200 group-hover:scale-105">
              <ClipboardCheck className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Pending tasks</p>
              <p className="mt-0.5 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {pendingTasksCount}
              </p>
            </div>
          </div>
        </Link>

        <Link
          href="/dashboard/student/schedule-attendance?tab=attendance"
          prefetch={true}
          className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--success-bg)] text-[var(--success)] transition-transform duration-200 group-hover:scale-105">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Attendance</p>
              <p className="mt-0.5 text-2xl font-bold text-[var(--success)] tabular-nums">
                {attendancePercentLabel}
              </p>
            </div>
          </div>
        </Link>

        <Link
          href="/dashboard/student/progress?tab=overview"
          prefetch={true}
          className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/40 hover:shadow-[var(--shadow-md)]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
              <TrendingUp className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Progress</p>
              <p className="mt-0.5 text-2xl font-bold text-[var(--primary-accessible)] tabular-nums">
                {progressPercent !== null ? `${progressPercent}%` : "Unavailable"}
              </p>
            </div>
          </div>
        </Link>
      </div>

      {/* Bottom Row: Upcoming Tasks (7 cols) + Announcements / Upcoming Classes (5 cols) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="flex flex-col justify-between p-5 lg:col-span-7">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Upcoming tasks</h2>
            {upcomingTasks.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No pending assignments, quizzes, or project deadlines right now.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--border)]">
                {upcomingTasks.slice(0, 5).map((task) => (
                  <Link
                    key={task.id}
                    href={task.href}
                    className="flex items-center justify-between gap-3 py-3 transition hover:bg-[var(--background)]/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                        <ClipboardCheck className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {task.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          {task.courseName}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[var(--warning-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--warning)]">
                      {task.dueLabel}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 border-t border-[var(--border)] pt-3">
            <Link
              href="/dashboard/student/assessments"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              View assessments
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center gap-5 border-b border-[var(--border)]">
            <button
              type="button"
              onClick={() => setRightTab("announcements")}
              className={cn(
                "border-b-2 pb-2.5 text-xs font-semibold transition",
                rightTab === "announcements"
                  ? "border-[var(--primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              Announcements
            </button>
            <button
              type="button"
              onClick={() => setRightTab("classes")}
              className={cn(
                "border-b-2 pb-2.5 text-xs font-semibold transition",
                rightTab === "classes"
                  ? "border-[var(--primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              Upcoming classes
            </button>
          </div>

          {rightTab === "announcements" ? (
            announcements.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No announcements published yet.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-[var(--border)]">
                {announcements.slice(0, 4).map((item) => (
                  <a
                    key={item.id}
                    href="/dashboard/student/announcements"
                    onClick={(event) => {
                      event.preventDefault();
                      setSelectedAnnouncement(item);
                    }}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-[var(--background)]/70"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                        <Megaphone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          {item.courseName}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {item.dateLabel}
                    </span>
                  </a>
                ))}
              </div>
            )
          ) : upcomingClasses.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No upcoming classes scheduled.
            </p>
          ) : (
            <div className="mt-2 divide-y divide-[var(--border)]">
              {upcomingClasses.slice(0, 4).map((cls) => (
                <Link
                  key={cls.id}
                  href={cls.href}
                  className="flex items-center justify-between gap-3 py-3 transition hover:bg-[var(--background)]/70"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                      <CalendarDays className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {cls.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {cls.courseName} · {cls.timeLabel}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {cls.dateLabel}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Announcement Detail Dialog */}
      <Dialog
        open={Boolean(selectedAnnouncement)}
        onClose={() => setSelectedAnnouncement(null)}
        title={selectedAnnouncement?.title ?? "Announcement"}
        description={
          selectedAnnouncement
            ? `${selectedAnnouncement.courseName} · ${selectedAnnouncement.dateLabel}`
            : undefined
        }
      >
        <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
          {selectedAnnouncement?.body}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Link
            href="/dashboard/student/announcements"
            className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
          >
            All announcements
          </Link>
          <button
            type="button"
            onClick={() => setSelectedAnnouncement(null)}
            className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            Close
          </button>
        </div>
      </Dialog>
    </div>
  );
}
