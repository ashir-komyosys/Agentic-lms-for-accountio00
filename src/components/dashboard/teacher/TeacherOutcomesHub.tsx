"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Award, BarChart3, Download, Megaphone, Search, Users } from "lucide-react";
import { ReportsWorkspace } from "@/app/dashboard/shared/ReportsWorkspace";
import { CertificatesWorkspace } from "@/app/dashboard/shared/CertificatesWorkspace";
import { ResearchWorkspace } from "@/app/dashboard/shared/ResearchWorkspace";
import { AnnouncementsWorkspace } from "@/app/dashboard/shared/AnnouncementsWorkspace";
import { TeacherTabBar } from "@/components/dashboard/teacher/TeacherTabBar";
import { Card, ProgressBar, StatusBadge } from "@/components/ui/primitives";

export interface TeacherStudentProgressRow {
  enrollmentId: string;
  studentName: string;
  studentEmail: string;
  courseTitle: string;
  batchName: string;
  completionPct: number;
  status: string;
}

type OutcomesTab = "progress" | "reports" | "certificates" | "announcements";

export function TeacherOutcomesHub({
  initialTab = "progress",
  studentRows,
}: {
  initialTab?: OutcomesTab;
  studentRows: TeacherStudentProgressRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<OutcomesTab>(initialTab);
  const [query, setQuery] = useState("");
  const [batchFilter, setBatchFilter] = useState("");

  function switchTab(next: OutcomesTab) {
    setTab(next);
    router.replace(
      next === "progress" ? "/dashboard/teacher/reports" : `/dashboard/teacher/reports?tab=${next}`,
      { scroll: false }
    );
  }

  const batches = useMemo(
    () => [...new Set(studentRows.map((r) => r.batchName))].sort(),
    [studentRows]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return studentRows.filter((row) => {
      if (batchFilter && row.batchName !== batchFilter) return false;
      if (!q) return true;
      return `${row.studentName} ${row.studentEmail} ${row.courseTitle} ${row.batchName}`
        .toLowerCase()
        .includes(q);
    });
  }, [studentRows, query, batchFilter]);

  return (
    <div className="space-y-5 acc-animate-fade-up">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--primary-accessible)]">
            Student Outcomes
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Students &amp; Outcomes
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Track batch student progress, export reports, recommend certificates, and post announcements.
          </p>
        </div>
        <TeacherTabBar
          active={tab}
          onChange={switchTab}
          tabs={[
            { id: "progress", label: "Student Progress", icon: <BarChart3 className="h-3.5 w-3.5" /> },
            { id: "reports", label: "Reports & Exports", icon: <Download className="h-3.5 w-3.5" /> },
            { id: "certificates", label: "Certificates & Research", icon: <Award className="h-3.5 w-3.5" /> },
            { id: "announcements", label: "Announcements", icon: <Megaphone className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {tab === "progress" && (
        <Card className="p-5">
          <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Assigned Batch Roster &amp; Progress
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {filtered.length} enrolled student{filtered.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search student or course..."
                  aria-label="Search student or course"
                  className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>
              {batches.length > 1 && (
                <select
                  aria-label="Filter by batch"
                  value={batchFilter}
                  onChange={(e) => setBatchFilter(e.target.value)}
                  className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                >
                  <option value="">All assigned batches</option>
                  {batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] px-4 py-10 text-center text-xs text-[var(--text-muted)]">
              No enrolled students found for your assigned batches yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course &amp; Batch</th>
                    <th className="px-4 py-3">Lecture Progress</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                  {filtered.map((row) => (
                    <tr key={row.enrollmentId} className="transition-colors hover:bg-[var(--primary-soft)]/30">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--text-primary)]">{row.studentName}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{row.studentEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[var(--text-primary)]">{row.courseTitle}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{row.batchName}</p>
                      </td>
                      <td className="px-4 py-3 min-w-[160px]">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1">
                            <ProgressBar value={row.completionPct} />
                          </div>
                          <span className="w-9 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                            {row.completionPct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={row.status === "COMPLETED" ? "success" : "brand"}>
                          {row.status}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "reports" && <ReportsWorkspace role="TEACHER" />}
      {tab === "certificates" && (
        <div className="space-y-6">
          <CertificatesWorkspace role="TEACHER" />
          <ResearchWorkspace role="TEACHER" />
        </div>
      )}
      {tab === "announcements" && <AnnouncementsWorkspace role="TEACHER" />}
    </div>
  );
}
