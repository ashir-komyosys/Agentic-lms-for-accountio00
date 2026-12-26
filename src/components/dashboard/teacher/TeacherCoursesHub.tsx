"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, FolderOpen, MessageSquareText } from "lucide-react";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { ResourcesWorkspace } from "@/app/dashboard/shared/ResourcesWorkspace";
import { DiscussionWorkspace } from "@/components/dashboard/DiscussionWorkspace";
import { GroupProjectWorkspace } from "@/components/dashboard/GroupProjectWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type CoursesTab = "courses" | "resources" | "collaboration";

export function TeacherCoursesHub({ initialTab = "courses" }: { initialTab?: CoursesTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<CoursesTab>(initialTab);

  function switchTab(next: CoursesTab) {
    setTab(next);
    router.replace(next === "courses" ? "/dashboard/teacher/courses" : `/dashboard/teacher/courses?tab=${next}`, {
      scroll: false,
    });
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Teaching Materials
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            My Courses
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Manage assigned course curriculums, lecture materials, discussions, and group projects.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "courses", label: "Courses & Curriculum", icon: <BookOpen className="h-3.5 w-3.5" /> },
            { id: "resources", label: "Resource Library", icon: <FolderOpen className="h-3.5 w-3.5" /> },
            { id: "collaboration", label: "Discussions & Groups", icon: <MessageSquareText className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "courses" && <CourseManager />}
      {tab === "resources" && <ResourcesWorkspace role="TEACHER" />}
      {tab === "collaboration" && (
        <div className="space-y-6">
          <DiscussionWorkspace role="TEACHER" />
          <GroupProjectWorkspace role="TEACHER" />
        </div>
      )}
    </div>
  );
}
