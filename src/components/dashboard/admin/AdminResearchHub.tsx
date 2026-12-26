"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Award, FlaskConical, MessageSquareText } from "lucide-react";
import { ResearchWorkspace } from "@/app/dashboard/shared/ResearchWorkspace";
import { DiscussionWorkspace } from "@/components/dashboard/DiscussionWorkspace";
import { GroupProjectWorkspace } from "@/components/dashboard/GroupProjectWorkspace";
import { PortfolioWorkspace } from "@/components/dashboard/PortfolioWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";

type ResearchTab = "research" | "collaboration" | "portfolios";

export function AdminResearchHub({ initialTab = "research" }: { initialTab?: ResearchTab }) {
  const router = useRouter();
  const [tab, setTab] = useState<ResearchTab>(initialTab);

  function switchTab(next: ResearchTab) {
    setTab(next);
    router.replace(
      next === "research" ? "/dashboard/admin/research" : `/dashboard/admin/research?tab=${next}`,
      { scroll: false }
    );
  }

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Research &amp; Collaboration
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Research &amp; Collaboration
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Oversee research tasks, course discussions, group projects, and student portfolios.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "research", label: "Research Workspace", icon: <FlaskConical className="h-3.5 w-3.5" /> },
            { id: "collaboration", label: "Discussions & Groups", icon: <MessageSquareText className="h-3.5 w-3.5" /> },
            { id: "portfolios", label: "Student Portfolios", icon: <Award className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "research" && <ResearchWorkspace role="ADMIN" />}
      {tab === "collaboration" && (
        <div className="space-y-6">
          <DiscussionWorkspace role="ADMIN" />
          <GroupProjectWorkspace role="ADMIN" />
        </div>
      )}
      {tab === "portfolios" && <PortfolioWorkspace role="ADMIN" />}
    </div>
  );
}
