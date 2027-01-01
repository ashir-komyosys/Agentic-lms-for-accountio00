"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, QrCode } from "lucide-react";
import { ScheduleWorkspace } from "@/app/dashboard/shared/ScheduleWorkspace";
import { AttendanceWorkspace } from "@/app/dashboard/shared/AttendanceWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type AttendanceTab = "timetable" | "attendance";

export function AdminAttendanceHub({ initialTab = "attendance" }: { initialTab?: AttendanceTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<AttendanceTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  function switchTab(next: AttendanceTab) {
    setTab(next);
    router.replace(
      next === "attendance" ? "/dashboard/admin/attendance" : `/dashboard/admin/attendance?tab=${next}`,
      { scroll: false }
    );
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Academic Delivery
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Timetable &amp; Attendance
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Schedule classes, assign verified instructors, and monitor QR attendance sessions and records.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "timetable", label: "Timetable & Scheduling", icon: <Calendar className="h-3.5 w-3.5" /> },
            { id: "attendance", label: "Attendance & QR Sessions", icon: <QrCode className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "timetable" ? <ScheduleWorkspace role="ADMIN" /> : <AttendanceWorkspace role="ADMIN" />}
    </div>
  );
}
