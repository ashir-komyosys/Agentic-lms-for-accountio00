"use client";

import React, { useState } from "react";
import { BookOpen, FileCheck2, FlaskConical, FolderKanban, MessageSquareText } from "lucide-react";
import { LearningPathWorkspace } from "@/app/dashboard/student/learning-path/LearningPathWorkspace";
import { ResourcesWorkspace } from "@/app/dashboard/shared/ResourcesWorkspace";
import { ResearchWorkspace } from "@/app/dashboard/shared/ResearchWorkspace";
import { GroupProjectWorkspace } from "@/components/dashboard/GroupProjectWorkspace";
import { DiscussionWorkspace } from "@/components/dashboard/DiscussionWorkspace";
import { cn } from "@/lib/utils";

type LearningTab = "lectures" | "resources" | "projects" | "discussions";

interface StudentLearningHubProps {
  canGroupProjects?: boolean;
  canResearch?: boolean;
  canDiscussions?: boolean;
}

export function StudentLearningHub({
  canGroupProjects = true,
  canResearch = true,
  canDiscussions = true,
}: StudentLearningHubProps) {
  const [activeTab, setActiveTab] = useState<LearningTab>(() => {
    if (typeof window === "undefined") return "lectures";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "resources" || tab === "projects" || tab === "discussions") return tab;
    return "lectures";
  });

  const [projectSubTab, setProjectSubTab] = useState<"group" | "research">(() => {
    if (typeof window === "undefined") return "group";
    return new URLSearchParams(window.location.search).get("projectTab") === "research"
      ? "research"
      : "group";
  });

  const tabs: Array<{ id: LearningTab; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: "lectures", label: "Lectures", icon: <BookOpen className="h-4 w-4" />, visible: true },
    { id: "resources", label: "Resources", icon: <FileCheck2 className="h-4 w-4" />, visible: true },
    {
      id: "projects",
      label: "Projects",
      icon: <FolderKanban className="h-4 w-4" />,
      visible: canGroupProjects || canResearch,
    },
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
        <div className="space-y-4">
          {canGroupProjects && canResearch && (
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setProjectSubTab("group")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  projectSubTab === "group"
                    ? "bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <FolderKanban className="h-3.5 w-3.5" />
                Group Projects
              </button>
              <button
                type="button"
                onClick={() => setProjectSubTab("research")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  projectSubTab === "research"
                    ? "bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Research Tasks
              </button>
            </div>
          )}

          {projectSubTab === "group" && canGroupProjects ? (
            <GroupProjectWorkspace role="STUDENT" />
          ) : canResearch ? (
            <ResearchWorkspace role="STUDENT" />
          ) : (
            <GroupProjectWorkspace role="STUDENT" />
          )}
        </div>
      )}
      {activeTab === "discussions" && canDiscussions && <DiscussionWorkspace role="STUDENT" />}
    </div>
  );
}
