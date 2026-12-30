"use client";

import React, { useState } from "react";
import { FlaskConical, FolderKanban, ShieldCheck } from "lucide-react";
import { ResearchWorkspace } from "@/app/dashboard/shared/ResearchWorkspace";
import { GroupProjectWorkspace } from "@/components/dashboard/GroupProjectWorkspace";
import { AlertBanner } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type ProjectsTab = "tasks" | "teams";

export function StudentProjectsHub({
  canGroupProjects = true,
  canResearch = true,
}: {
  canGroupProjects?: boolean;
  canResearch?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<ProjectsTab>(() => {
    if (typeof window === "undefined") return canResearch ? "tasks" : "teams";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "teams" && canGroupProjects) return "teams";
    if (tab === "tasks" && canResearch) return "tasks";
    return canResearch ? "tasks" : "teams";
  });

  const selectTab = (tab: ProjectsTab) => {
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
            My Projects
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Course learning projects, team deliverables, and supervised Accountio industry contributions.
          </p>
        </div>

        <div role="tablist" aria-label="My Projects sections" className="flex flex-wrap gap-1">
          {canResearch && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "tasks"}
              onClick={() => selectTab("tasks")}
              className={cn(
                "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
                activeTab === "tasks"
                  ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <FlaskConical className="h-4 w-4" />
              Industry &amp; Project Tasks
            </button>
          )}
          {canGroupProjects && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "teams"}
              onClick={() => selectTab("teams")}
              className={cn(
                "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition",
                activeTab === "teams"
                  ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <FolderKanban className="h-4 w-4" />
              Team Projects
            </button>
          )}
        </div>
      </div>

      <AlertBanner tone="info">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--primary)]" />
          <span>
            Technical review and company usage authorization are tracked separately — submitting practical work does not automatically grant production usage rights.
          </span>
        </div>
      </AlertBanner>

      {!canResearch && !canGroupProjects ? (
        <AlertBanner tone="warning">
          Project tasks and team workspaces will unlock once you are enrolled in an active cohort with project permissions.
        </AlertBanner>
      ) : activeTab === "tasks" && canResearch ? (
        <ResearchWorkspace role="STUDENT" />
      ) : (
        <GroupProjectWorkspace role="STUDENT" />
      )}
    </div>
  );
}
