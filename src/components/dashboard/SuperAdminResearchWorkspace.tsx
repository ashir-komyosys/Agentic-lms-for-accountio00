"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  FlaskConical,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { ResearchWorkspace } from "@/app/dashboard/shared/ResearchWorkspace";
import { AgentWorkspace } from "@/app/dashboard/shared/AgentWorkspace";
import { Dialog } from "@/components/ui/dialog";
import { AlertBanner, Card, ProgressBar, StatusBadge } from "@/components/ui/primitives";
import { readClientCache, writeClientCache } from "@/lib/cache/client-swr";
import { cn } from "@/lib/utils";

type ResearchTab = "projects" | "tasks" | "contributions" | "tutor" | "settings";

type ProjectItem = {
  id: string;
  slug: string;
  name: string;
  domain: string;
  description: string;
  governanceNotes: string;
};

type TaskItem = {
  id: string;
  projectId: string;
  projectName: string;
  organizationId: string;
  organizationName: string;
  title: string;
  description: string;
  dueAt: string | null;
  status: "OPEN" | "CLOSED";
  reviewerNames: string[];
  contributionCount: number;
};

type ResearchSummaryPayload = {
  projects: ProjectItem[];
  tasks: TaskItem[];
  contributions: Array<{ id: string; projectName: string; reviewStatus: string; usageAuthorized: boolean }>;
  organizations: Array<{ id: string; name: string; shortCode: string }>;
  reviewers: Array<{ id: string; fullName: string }>;
};

export function SuperAdminResearchWorkspace({
  mode,
  initialTab = "projects",
}: {
  mode: "demo_mock" | "supabase";
  initialTab?: ResearchTab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ResearchTab>(initialTab);
  const [data, setData] = useState<ResearchSummaryPayload | null>(null);
  const [demoOnly, setDemoOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [manageProject, setManageProject] = useState<ProjectItem | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const loadSummary = useCallback(async (forceRefresh = false) => {
    const cacheKey = "research:summary";
    const cached = forceRefresh ? null : readClientCache<{ demoOnly: boolean; payload: ResearchSummaryPayload | null }>(cacheKey);
    if (cached) {
      setDemoOnly(cached.data.demoOnly);
      setData(cached.data.payload);
      setLoading(false);
      if (cached.fresh) return;
    } else {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/v1/research", { cache: "no-store" });
      const payload = await res.json();
      if (res.status === 501 || payload.error === "DEMO_ONLY") {
        setDemoOnly(true);
        setData(null);
        writeClientCache(cacheKey, { demoOnly: true, payload: null });
      } else if (res.ok) {
        setDemoOnly(false);
        setData(payload);
        writeClientCache(cacheKey, { demoOnly: false, payload });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  function switchTab(next: ResearchTab) {
    setActiveTab(next);
    router.replace(next === "projects" ? "/dashboard/super-admin/research" : `/dashboard/super-admin/research?tab=${next}`, {
      scroll: false,
    });
  }

  const tabs: Array<{ id: ResearchTab; label: string }> = [
    { id: "projects", label: "Projects" },
    { id: "tasks", label: "Tasks" },
    { id: "contributions", label: "Contributions" },
    { id: "tutor", label: "Munshi Tutor" },
    { id: "settings", label: "AI settings" },
  ];

  const sortedTasks = [...(data?.tasks ?? [])].sort((a, b) =>
    sortAsc ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)
  );

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            Research &amp; AI
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Applied industry research programs (AI Munshi &amp; OfficeSight), governed dataset reviews, and Munshi Tutor operations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/super-admin/portfolio"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold hover:border-[var(--primary)]"
          >
            Student portfolios
          </Link>
          <button
            type="button"
            onClick={() => switchTab("tasks")}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
          >
            <Plus className="h-4 w-4" /> Assign task
          </button>
        </div>
      </div>

      {/* 5 Main Tabs */}
      <div role="tablist" aria-label="Research and AI tabs" className="flex flex-wrap gap-6 border-b border-[var(--border)]">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => switchTab(tab.id)}
              className={cn(
                "relative flex items-center gap-1.5 pb-3 text-[13px] font-semibold transition-colors",
                isActive
                  ? "text-[var(--primary-accessible)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab.id === "tutor" && <Sparkles className="h-3.5 w-3.5" />}
              {tab.id === "settings" && <Settings className="h-3.5 w-3.5" />}
              {tab.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--primary)]" />
              )}
            </button>
          );
        })}
      </div>

      {demoOnly && activeTab !== "tutor" && activeTab !== "settings" && (
        <AlertBanner tone="warning" title="Development Demo Integration">
          Research project tasks, dataset artifact storage, and technical usage authorizations currently run in development demo mode (API `/api/v1/research` returns `501 DEMO_ONLY` in Supabase mode). Live Supabase table bindings are ready to connect upon authorization.
        </AlertBanner>
      )}

      {/* TAB 1: PROJECTS */}
      {activeTab === "projects" && (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-2">
            {(data?.projects ?? [
              {
                id: "ai-munshi",
                slug: "ai-munshi",
                name: "AI Munshi",
                domain: "Conversational Bookkeeping · Receipt OCR · Urdu / Roman Urdu NLP",
                description:
                  "Approved educational dataset workflows for receipt annotation, financial classification, and bilingual ledger extraction.",
                governanceNotes: "Explicit technical review + separate usage authorization required per contribution.",
              },
              {
                id: "officesight",
                slug: "officesight",
                name: "OfficeSight",
                domain: "De-identified Workplace Computer Vision & Ergonomics Research",
                description:
                  "Consented, de-identified pose estimation, occupancy analytics, and dataset QA separated strictly from attendance tracking.",
                governanceNotes: "Never infers productivity/attention as proven fact; restricted to consented educational cohorts.",
              },
            ]).map((project, idx) => {
              const projTasks = (data?.tasks ?? []).filter((t) => t.projectId === project.id);
              const completed = projTasks.filter((t) => t.contributionCount > 0 || t.status === "CLOSED").length;
              const pct = projTasks.length ? Math.round((completed / projTasks.length) * 100) : 0;
              const isMunshi = project.slug.includes("munshi") || idx === 0;

              return (
                <Card key={project.id} className="overflow-hidden p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                          {project.name}
                        </h2>
                        <StatusBadge tone={isMunshi ? "brand" : "ai"}>
                          {isMunshi ? "NLP & OCR" : "Computer Vision"}
                        </StatusBadge>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {project.description}
                      </p>
                    </div>
                    <div
                      className={cn(
                        "flex h-20 w-28 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] p-2",
                        isMunshi ? "bg-[var(--primary-soft)]" : "bg-[var(--info-bg)]"
                      )}
                      aria-hidden="true"
                    >
                      {isMunshi ? (
                        <div className="text-center">
                          <Sparkles className="mx-auto h-6 w-6 text-[var(--primary)]" />
                          <span className="mt-1 block font-mono text-[10px] font-bold text-[var(--primary-accessible)]">
                            RECEIPT QA
                          </span>
                        </div>
                      ) : (
                        <div className="text-center">
                          <FlaskConical className="mx-auto h-6 w-6 text-[var(--info)]" />
                          <span className="mt-1 block font-mono text-[10px] font-bold text-[var(--info)]">
                            POSE · BBOX
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-5 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      <FlaskConical className="h-4 w-4 text-[var(--text-muted)]" />
                      {projTasks.length} task{projTasks.length === 1 ? "" : "s"} in project
                    </span>
                    <span className="flex items-center gap-1.5 font-semibold text-[var(--success)] tabular-nums">
                      <CheckCircle2 className="h-4 w-4" />
                      {completed} with submissions ({pct}%)
                    </span>
                  </div>

                  <div className="mt-4 flex items-center gap-4">
                    <div className="flex-1">
                      <ProgressBar value={pct} tone="success" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setManageProject(project)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--primary)]/35 bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-soft)]"
                    >
                      Manage project <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Project Tasks Table */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">Project Tasks</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Track assigned research deliverables, technical reviewers, and submission progress.
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchTab("tasks")}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                <Plus className="h-3.5 w-3.5" /> Assign task
              </button>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[660px] text-left text-[13px]">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSortAsc((s) => !s)}
                        className="font-semibold hover:text-[var(--primary-accessible)]"
                      >
                        Task {sortAsc ? "↑" : "↓"}
                      </button>
                    </th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Organization</th>
                    <th className="px-4 py-3">Reviewers</th>
                    <th className="px-4 py-3">Due date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                        Loading project tasks…
                      </td>
                    </tr>
                  ) : !sortedTasks.length ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        {demoOnly
                          ? "Research tasks are not active in Supabase mode yet."
                          : "No research tasks assigned yet."}
                      </td>
                    </tr>
                  ) : (
                    sortedTasks.map((task) => (
                      <tr key={task.id} className="hover:bg-[var(--background)]/75">
                        <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{task.title}</td>
                        <td className="px-4 py-3">
                          <StatusBadge tone="brand">{task.projectName}</StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{task.organizationName}</td>
                        <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                          <span className="inline-flex items-center gap-1">
                            <UserRound className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            {task.reviewerNames.join(", ") || "Unassigned"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-muted)] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            {task.dueAt ? new Date(task.dueAt).toLocaleDateString() : "Flexible"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => switchTab("contributions")}
                            className="rounded-lg border border-[var(--primary)]/35 px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2 & 3: FULL WORKFLOW (TASKS & CONTRIBUTIONS) */}
      {(activeTab === "tasks" || activeTab === "contributions") && (
        <ResearchWorkspace role="SUPER_ADMIN" />
      )}

      {/* TAB 4: MUNSHI TUTOR */}
      {activeTab === "tutor" && <AgentWorkspace role="SUPER_ADMIN" />}

      {/* TAB 5: AI SETTINGS */}
      {activeTab === "settings" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--ai-accent)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Munshi Tutor &amp; AI Governance</h2>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Munshi Tutor operates under role-scoped read permissions and never executes privilege changes or unconfirmed writes. In {mode === "supabase" ? "Supabase mode" : "Development demo mode"}, AI tool execution drafts require explicit confirmation before saving.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <StatusBadge tone="brand">Explicit write confirmation required</StatusBadge>
              <StatusBadge tone="info">Scoped to role &amp; organization</StatusBadge>
            </div>
            <div className="pt-2">
              <Link
                href="/dashboard/super-admin/settings?tab=policies"
                className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
              >
                Configure AI &amp; academic policies in Settings &amp; Governance →
              </Link>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
              <h2 className="text-sm font-bold text-[var(--text-primary)]">OfficeSight &amp; AI Munshi Ethics Boundary</h2>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Educational dataset annotations for OfficeSight and AI Munshi remain separate from attendance verification and grading outcomes. Inferred pose or occupancy signals are strictly labeled as experimental research outputs.
            </p>
          </Card>
        </div>
      )}

      {/* Manage Project Drawer/Dialog */}
      <Dialog
        open={Boolean(manageProject)}
        onClose={() => setManageProject(null)}
        title={manageProject?.name ?? "Research project"}
        description={manageProject?.domain}
      >
        {manageProject && (
          <div className="space-y-4 text-xs">
            <p className="leading-relaxed text-[var(--text-secondary)]">{manageProject.description}</p>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
              <p className="font-bold text-[var(--text-primary)]">Governance &amp; Privacy Requirements</p>
              <p className="mt-1 text-[var(--text-secondary)]">{manageProject.governanceNotes}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManageProject(null)}
                className="rounded-xl border border-[var(--border)] px-4 py-2 font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setManageProject(null);
                  switchTab("contributions");
                }}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                Open technical review queue
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
