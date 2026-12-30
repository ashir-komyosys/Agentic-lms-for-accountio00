"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BookOpen, FileCheck2, FolderKanban, MessageSquareText } from "lucide-react";
import { LearningPathWorkspace } from "@/app/dashboard/student/learning-path/LearningPathWorkspace";
import { ResourcesWorkspace } from "@/app/dashboard/shared/ResourcesWorkspace";
import { DiscussionWorkspace } from "@/components/dashboard/DiscussionWorkspace";
import { Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type LearningTab = "lectures" | "resources" | "discussions" | "projects";

interface StudentLearningHubProps {
  canGroupProjects?: boolean;
  canResearch?: boolean;
  canDiscussions?: boolean;
}

export function StudentLearningHub({
  canDiscussions = true,
}: StudentLearningHubProps) {
  const [activeTab, setActiveTab] = useState<LearningTab>(() => {
    if (typeof window === "undefined") return "lectures";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "resources" || tab === "discussions" || tab === "projects") return tab;
    return "lectures";
  });

  const tabs: Array<{ id: LearningTab; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: "lectures", label: "Lectures", icon: <BookOpen className="h-4 w-4" />, visible: true },
    { id: "resources", label: "Resources", icon: <FileCheck2 className="h-4 w-4" />, visible: true },
    {
      id: "discussions",
      label: "Discussions",
      icon: <MessageSquareText className="h-4 w-4" />,
      visible: canDiscussions,
    },
  ];

  const selectTab = (tab: LearningTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
            My Learning
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Sequential lectures, course materials, applied projects, and discussions.
          </p>
        </div>

        <div role="tablist" aria-label="My Learning sections" className="flex flex-wrap gap-1">
          {tabs
            .filter((t) => t.visible)
            .map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
                    active
                      ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                      : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
        </div>
      </div>

      {activeTab === "lectures" && <LearningPathWorkspace />}
      {activeTab === "resources" && <ResourcesWorkspace role="STUDENT" />}
      {activeTab === "projects" && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <FolderKanban className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Projects have moved to My Projects</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Access AI Munshi, OfficeSight, and team projects directly from the main navigation.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/student/projects"
            className="inline-flex h-10 items-center rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            Open My Projects →
          </Link>
        </Card>
      )}
      {activeTab === "discussions" && canDiscussions && <DiscussionWorkspace role="STUDENT" />}
    </div>
  );
}
