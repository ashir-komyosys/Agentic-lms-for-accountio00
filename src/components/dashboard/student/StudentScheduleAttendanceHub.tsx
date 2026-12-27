"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { QrCode } from "lucide-react";
import { AttendanceWorkspace } from "@/app/dashboard/shared/AttendanceWorkspace";
import { ScheduleWorkspace } from "@/app/dashboard/shared/ScheduleWorkspace";
import { Card, ProgressRing, StatusBadge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type ScheduleAttendanceTab = "timetable" | "attendance";

type AttendanceSummaryData = {
  activeSession: {
    id: string;
    courseName: string;
    lectureTitle: string;
  } | null;
  presentCount: number;
  absentCount: number;
  percentage: number;
  recent: Array<{
    id: string;
    status: string;
    dateLabel: string;
    title: string;
  }>;
  nextClass: {
    title: string;
    teacherName: string;
  } | null;
};

const SCHEDULE_SUMMARY_CACHE_TTL_MS = 60_000;
let scheduleSummaryCache: { summary: AttendanceSummaryData; fetchedAt: number } | null = null;

export function StudentScheduleAttendanceHub() {
  const [activeTab, setActiveTab] = useState<ScheduleAttendanceTab>(() => {
    if (typeof window === "undefined") return "timetable";
    return new URLSearchParams(window.location.search).get("tab") === "attendance"
      ? "attendance"
      : "timetable";
  });

  const hasFreshSummary = Boolean(
    scheduleSummaryCache && Date.now() - scheduleSummaryCache.fetchedAt < SCHEDULE_SUMMARY_CACHE_TTL_MS
  );
  const [summary, setSummary] = useState<AttendanceSummaryData>(
    hasFreshSummary
      ? scheduleSummaryCache!.summary
      : {
          activeSession: null,
          presentCount: 0,
          absentCount: 0,
          percentage: 0,
          recent: [],
          nextClass: null,
        }
  );

  const loadSummary = useCallback(async () => {
    try {
      const [attRes, schRes] = await Promise.all([
        fetch("/api/v1/attendance", { cache: "no-store" }),
        fetch("/api/v1/schedules", { cache: "no-store" }),
      ]);
      const attData = attRes.ok ? await attRes.json() : null;
      const schData = schRes.ok ? await schRes.json() : null;

      const records = (attData?.records ?? []) as Array<{
        id: string;
        status: string;
        checkedInAt?: string | null;
        session?: { courseName?: string; lectureTitle?: string; startedAt?: string } | null;
      }>;
      const sessions = (attData?.sessions ?? []) as Array<{
        id: string;
        status: string;
        courseName: string;
        lectureTitle: string;
      }>;
      const classes = (schData?.classes ?? []) as Array<{
        title: string;
        teacherName: string;
        status: string;
        endsAt: string;
      }>;

      const presentCount = records.filter((r) =>
        ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(r.status)
      ).length;
      const absentCount = records.filter((r) => r.status === "ABSENT").length;
      const total = records.length;
      const percentage = total > 0 ? Math.round((presentCount / total) * 100) : 0;

      const activeSession = sessions.find((s) => s.status === "ACTIVE") ?? null;
      const nextClass =
        classes.find((c) => c.status !== "CANCELLED" && new Date(c.endsAt).getTime() >= Date.now()) ??
        classes[0] ??
        null;

      const nextSummary: AttendanceSummaryData = {
        activeSession,
        presentCount,
        absentCount,
        percentage,
        recent: records.slice(0, 4).map((r) => ({
          id: r.id,
          status: r.status,
          dateLabel: new Date(r.checkedInAt ?? r.session?.startedAt ?? Date.now()).toLocaleDateString(
            "en-US",
            { weekday: "short", month: "short", day: "numeric" }
          ),
          title: r.session?.lectureTitle ?? r.session?.courseName ?? "Class session",
        })),
        nextClass: nextClass
          ? { title: nextClass.title, teacherName: nextClass.teacherName }
          : null,
      };
      scheduleSummaryCache = { summary: nextSummary, fetchedAt: Date.now() };
      setSummary(nextSummary);
    } catch {
      // Keep default empty summary cleanly
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const selectTab = (tab: ScheduleAttendanceTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const bannerTitle = useMemo(() => {
    if (summary.activeSession) return summary.activeSession.lectureTitle || summary.activeSession.courseName;
    if (summary.nextClass) return summary.nextClass.title;
    return "No scheduled class active";
  }, [summary.activeSession, summary.nextClass]);

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
          Schedule &amp; Attendance
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          View your class timetable, scan classroom QR codes, and review attendance records.
        </p>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Schedule and Attendance sections"
        className="flex gap-6 border-b border-[var(--border)]"
      >
        {(
          [
            ["timetable", "Timetable"],
            ["attendance", "Attendance"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => selectTab(id)}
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

      {/* Current Class / Scan QR Banner */}
      <Card className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
            <QrCode className="h-6 w-6" />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-[var(--text-muted)]">
              {summary.activeSession ? "Active QR Session" : "Current class"}
            </p>
            <h2 className="text-base font-bold text-[var(--text-primary)] sm:text-lg">
              {bannerTitle}
            </h2>
            {summary.nextClass?.teacherName && (
              <p className="text-xs text-[var(--text-secondary)]">
                Instructor: {summary.nextClass.teacherName}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col items-stretch gap-1 sm:items-end">
          <button
            type="button"
            onClick={() => selectTab("attendance")}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
          >
            <QrCode className="h-4 w-4" />
            Scan QR
          </button>
          <span className="text-[11px] text-[var(--text-muted)]">
            {summary.activeSession
              ? "Live attendance window is open."
              : "An active session is required to check in."}
          </span>
        </div>
      </Card>

      {activeTab === "timetable" ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <ScheduleWorkspace role="STUDENT" />
          </div>

          <div className="space-y-4 lg:col-span-4">
            <Card className="p-5">
              <h3 className="text-base font-bold text-[var(--text-primary)]">Attendance Summary</h3>
              <div className="mt-4 flex items-center gap-6">
                <ProgressRing value={summary.percentage} label="Attendance" />
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
                    <span className="text-[var(--text-secondary)]">Present</span>
                    <span className="ml-auto font-bold tabular-nums text-[var(--text-primary)]">
                      {summary.presentCount}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[var(--danger)]" />
                    <span className="text-[var(--text-secondary)]">Absent</span>
                    <span className="ml-auto font-bold tabular-nums text-[var(--text-primary)]">
                      {summary.absentCount}
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-base font-bold text-[var(--text-primary)]">Recent Attendance</h3>
              {summary.recent.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  No attendance check-ins recorded yet.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[var(--border)]">
                  {summary.recent.map((rec) => {
                    const isPresent = ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(rec.status);
                    return (
                      <div key={rec.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--text-primary)]">
                            {rec.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">{rec.dateLabel}</p>
                        </div>
                        <StatusBadge tone={isPresent ? "success" : "error"}>
                          {isPresent ? "Present" : "Absent"}
                        </StatusBadge>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <AttendanceWorkspace role="STUDENT" />
      )}
    </div>
  );
}
