"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, QrCode } from "lucide-react";
import { AttendanceWorkspace } from "@/app/dashboard/shared/AttendanceWorkspace";
import { ScheduleWorkspace } from "@/app/dashboard/shared/ScheduleWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type AttendanceTab = "attendance" | "timetable";

export function TeacherScheduleAttendanceHub({ initialTab = "attendance" }: { initialTab?: AttendanceTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<AttendanceTab>(initialTab);

  function switchTab(next: AttendanceTab) {
    setTab(next);
    router.replace(next === "attendance" ? "/dashboard/teacher/attendance" : `/dashboard/teacher/attendance?tab=${next}`, {
      scroll: false,
    });
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Classroom Operations
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Schedule &amp; Attendance
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Launch dynamic rotating QR attendance sessions and manage your class timetable.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "attendance", label: "Live QR Attendance", icon: <QrCode className="h-3.5 w-3.5" /> },
            { id: "timetable", label: "My Timetable", icon: <Calendar className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "attendance" && <AttendanceWorkspace role="TEACHER" />}
      {tab === "timetable" && <ScheduleWorkspace role="TEACHER" />}
    </div>
  );
}
