"use client";

import React, { useState } from "react";
import { Award, BarChart3, Calendar, FileCheck2, FlaskConical, FolderKanban, MessageSquareText } from "lucide-react";
import { AttendanceWorkspace } from "@/app/dashboard/shared/AttendanceWorkspace";
import { ScheduleWorkspace } from "@/app/dashboard/shared/ScheduleWorkspace";
import { ResourcesWorkspace } from "@/app/dashboard/shared/ResourcesWorkspace";
import { ResearchWorkspace } from "@/app/dashboard/shared/ResearchWorkspace";
import { GroupProjectWorkspace } from "@/components/dashboard/GroupProjectWorkspace";
import { DiscussionWorkspace } from "@/components/dashboard/DiscussionWorkspace";
import { PortfolioWorkspace } from "@/components/dashboard/PortfolioWorkspace";
import { cn } from "@/lib/utils";

type AcademicsTab = "attendance" | "timetable" | "resources" | "projects" | "discussions" | "portfolios";

interface OrgAcademicsHubProps {
  canResearch?: boolean;
  canGroupProjects?: boolean;
  canDiscussions?: boolean;
  canPortfolios?: boolean;
}

export function OrgAcademicsHub({
  canResearch = true,
  canGroupProjects = true,
  canDiscussions = true,
  canPortfolios = true,
}: OrgAcademicsHubProps) {
  const [activeTab, setActiveTab] = useState<AcademicsTab>(() => {
    if (typeof window === "undefined") return "attendance";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (
      tab === "timetable" ||
      tab === "resources" ||
      tab === "projects" ||
      tab === "discussions" ||
      tab === "portfolios"
    ) {
      return tab;
    }
    return "attendance";
  });
  const [projectSubTab, setProjectSubTab] = useState<"group" | "research">("group");

  const tabs: Array<{ id: AcademicsTab; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: "attendance", label: "Attendance & Progress", icon: <BarChart3 className="h-4 w-4" />, visible: true },
    { id: "timetable", label: "Timetable", icon: <Calendar className="h-4 w-4" />, visible: true },
    { id: "resources", label: "Resources", icon: <FileCheck2 className="h-4 w-4" />, visible: true },
    {
      id: "projects",
      label: "Projects & Research",
      icon: <FolderKanban className="h-4 w-4" />,
      visible: canGroupProjects || canResearch,
    },
    { id: "discussions", label: "Discussions", icon: <MessageSquareText className="h-4 w-4" />, visible: canDiscussions },
    { id: "portfolios", label: "Portfolios", icon: <Award className="h-4 w-4" />, visible: canPortfolios },
  ];

  const selectTab = (tab: AcademicsTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-1">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
            Academic Progress
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Monitor institutional attendance, academic calendar, learning resources, and student coursework.
          </p>
        </div>

        <div role="tablist" aria-label="Organization academic sections" className="flex flex-wrap gap-1">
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

      <div key={activeTab} className="acc-animate-fade-up">
        {activeTab === "attendance" && <AttendanceWorkspace role="ORGANIZATION_COORDINATOR" />}
        {activeTab === "timetable" && <ScheduleWorkspace role="ORGANIZATION_COORDINATOR" />}
        {activeTab === "resources" && <ResourcesWorkspace role="ORGANIZATION_COORDINATOR" />}
      </div>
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
                Research Projects
              </button>
            </div>
          )}

          {projectSubTab === "group" && canGroupProjects ? (
            <GroupProjectWorkspace role="ORGANIZATION_COORDINATOR" />
          ) : canResearch ? (
            <ResearchWorkspace role="ORGANIZATION_COORDINATOR" />
          ) : (
            <GroupProjectWorkspace role="ORGANIZATION_COORDINATOR" />
          )}
        </div>
      )}
      {activeTab === "discussions" && canDiscussions && (
        <DiscussionWorkspace role="ORGANIZATION_COORDINATOR" />
      )}
      {activeTab === "portfolios" && canPortfolios && (
        <PortfolioWorkspace role="ORGANIZATION_COORDINATOR" />
      )}
    </div>
  );
}
