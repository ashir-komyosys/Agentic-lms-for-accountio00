"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Calendar, ClipboardCheck, FolderOpen, HelpCircle, Layers, Users } from "lucide-react";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { BatchManager } from "@/components/dashboard/BatchManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";
import TeacherAssignments from "@/app/dashboard/teacher/assignments/TeacherAssignments";
import { TeacherQuizzesWorkspace } from "@/components/dashboard/teacher/TeacherQuizzesWorkspace";
import { ScheduleWorkspace } from "@/app/dashboard/shared/ScheduleWorkspace";
import { AttendanceWorkspace } from "@/app/dashboard/shared/AttendanceWorkspace";
import { ResourcesWorkspace } from "@/app/dashboard/shared/ResourcesWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type AcademicsTab = "courses" | "batches" | "enrollments" | "assignments" | "quizzes" | "schedule" | "resources";

export function AdminAcademicsHub({ initialTab = "courses" }: { initialTab?: AcademicsTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<AcademicsTab>(initialTab);

  function switchTab(next: AcademicsTab) {
    setTab(next);
    router.replace(
      next === "courses" ? "/dashboard/admin/academics" : `/dashboard/admin/academics?tab=${next}`,
      { scroll: false }
    );
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Academic Operations
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Academic Operations
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manage courses, batches, student enrollments, timetables, attendance corrections, and resources.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "courses", label: "Courses", icon: <BookOpen className="h-3.5 w-3.5" /> },
            { id: "batches", label: "Batches", icon: <Layers className="h-3.5 w-3.5" /> },
            { id: "enrollments", label: "Enrollments", icon: <Users className="h-3.5 w-3.5" /> },
            { id: "assignments", label: "Submissions & Grading", icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
            { id: "quizzes", label: "Quizzes & Resets", icon: <HelpCircle className="h-3.5 w-3.5" /> },
            { id: "schedule", label: "Timetable & Attendance", icon: <Calendar className="h-3.5 w-3.5" /> },
            { id: "resources", label: "Resources", icon: <FolderOpen className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "courses" && <CourseManager />}
      {tab === "batches" && <BatchManager />}
      {tab === "enrollments" && <EnrollmentManager />}
      {tab === "assignments" && <TeacherAssignments />}
      {tab === "quizzes" && <TeacherQuizzesWorkspace />}
      {tab === "schedule" && (
        <div className="space-y-6">
          <ScheduleWorkspace role="ADMIN" />
          <AttendanceWorkspace role="ADMIN" />
        </div>
      )}
      {tab === "resources" && <ResourcesWorkspace role="ADMIN" />}
    </div>
  );
}
