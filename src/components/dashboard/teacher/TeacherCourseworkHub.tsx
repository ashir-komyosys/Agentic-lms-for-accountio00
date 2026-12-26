"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, HelpCircle } from "lucide-react";
import TeacherAssignments from "@/app/dashboard/teacher/assignments/TeacherAssignments";
import TeacherQuizzesWorkspace from "@/components/dashboard/teacher/TeacherQuizzesWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type CourseworkTab = "assignments" | "quizzes";

export function TeacherCourseworkHub({ initialTab = "assignments" }: { initialTab?: CourseworkTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<CourseworkTab>(initialTab);

  function switchTab(next: CourseworkTab) {
    setTab(next);
    router.replace(
      next === "assignments" ? "/dashboard/teacher/assignments" : `/dashboard/teacher/assignments?tab=${next}`,
      { scroll: false }
    );
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Coursework &amp; Evaluation
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Coursework &amp; Grading
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Create assignments, grade student submissions with rubrics, and manage quizzes.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "assignments", label: "Assignments & Grading", icon: <FileCheck2 className="h-3.5 w-3.5" /> },
            { id: "quizzes", label: "Quizzes & Question Bank", icon: <HelpCircle className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "assignments" ? <TeacherAssignments /> : <TeacherQuizzesWorkspace />}
    </div>
  );
}
