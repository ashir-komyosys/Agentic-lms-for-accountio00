"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Send,
} from "lucide-react";
import { ReportsWorkspace } from "@/app/dashboard/shared/ReportsWorkspace";
import { CertificatesWorkspace } from "@/app/dashboard/shared/CertificatesWorkspace";
import { AlertBanner, Card, StatusBadge } from "@/components/ui/primitives";
import { invalidateClientCache, readClientCache, writeClientCache } from "@/lib/cache/client-swr";
import { cn } from "@/lib/utils";

type Tab = "reports" | "progress" | "certificates" | "distribution";
type Format = "PDF" | "XLSX" | "CSV" | "ZIP";
type DateRange = "30d" | "90d" | "ytd" | "all";

export interface ReportsDashboardTelemetry {
  mode: "demo_mock" | "supabase";
  enrolledStudents: number | null;
  courseCompletions: number | null;
  overallCompletionRate: number | null;
  courseCompletionBars: Array<{ id: string; title: string; pct: number }>;
  certificatesSummary: {
    supported: boolean;
    eligible: number | null;
    issued: number | null;
    distributed: number | null;
  };
  organizations: Array<{ id: string; name: string }>;
}

type ExportHistoryItem = {
  id: string;
  exportType: string;
  format: string;
  status: string;
  fileName: string;
  createdAt: string;
};

function dateRangeBounds(range: DateRange): { dateFrom?: string; dateTo?: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (range === "30d") {
    return { dateFrom: new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10), dateTo: today };
  }
  if (range === "90d") {
    return { dateFrom: new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10), dateTo: today };
  }
  if (range === "ytd") {
    return { dateFrom: `${new Date().getFullYear()}-01-01`, dateTo: today };
  }
  return {};
}

export function SuperAdminReportsWorkspace({
  telemetry,
  initialTab = "reports",
}: {
  telemetry: ReportsDashboardTelemetry;
  initialTab?: Tab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [dateRange, setDateRange] = useState<DateRange>("90d");
  const [orgFilter, setOrgFilter] = useState("");
  const [format, setFormat] = useState<Format>(telemetry.mode === "demo_mock" ? "PDF" : "CSV");
  const [reportType, setReportType] = useState<"progress" | "attendance" | "assignments" | "students" | "certificates">("progress");
  const [history, setHistory] = useState<ExportHistoryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (forceRefresh = false) => {
    const cacheKey = `reports:history:${reportType}:${format}`;
    const cached = forceRefresh ? null : readClientCache<ExportHistoryItem[]>(cacheKey);
    if (cached) {
      setHistory(cached.data);
      if (cached.fresh) return;
    }
    try {
      const res = await fetch(`/api/v1/reports?reportType=${reportType}&format=${format}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const next = Array.isArray(data.exportHistory) ? (data.exportHistory as ExportHistoryItem[]) : [];
      setHistory(next);
      writeClientCache(cacheKey, next);
    } catch {
      // Ignore silent history prefetch issues
    }
  }, [reportType, format]);

  useEffect(() => {
    if (activeTab === "reports") void loadHistory();
  }, [activeTab, loadHistory]);

  function switchTab(next: Tab) {
    setActiveTab(next);
    router.replace(next === "reports" ? "/dashboard/super-admin/reports" : `/dashboard/super-admin/reports?tab=${next}`, {
      scroll: false,
    });
  }

  async function generateReport(overrideFormat?: Format, overrideType?: typeof reportType) {
    const fmt = overrideFormat ?? format;
    const type = overrideType ?? reportType;
    if (telemetry.mode === "supabase" && (fmt === "PDF" || fmt === "ZIP")) {
      setError("Live Supabase exports currently support CSV and Excel (XLSX). Switch format to CSV or Excel.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const bounds = dateRangeBounds(dateRange);
      const res = await fetch("/api/v1/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportType: type,
          format: fmt,
          ...bounds,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message ?? d.error ?? "Report generation failed.");
      }
      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") ?? "";
      const fileName = disp.match(/filename="([^"]+)"/)?.[1] ?? `Accountio_${type}.${fmt.toLowerCase()}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(`Generated ${fileName} (${res.headers.get("X-Accountio-Record-Count") ?? "0"} records).`);
      invalidateClientCache("reports:");
      await loadHistory(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate report.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "reports", label: "Reports" },
    { id: "progress", label: "Student progress" },
    { id: "certificates", label: "Certificates" },
    { id: "distribution", label: "Distribution" },
  ];

  const formats: Array<{ id: Format; label: string; icon: React.ReactNode; disabled?: boolean }> = [
    { id: "PDF", label: "PDF", icon: <FileText className="h-3.5 w-3.5 text-[var(--danger)]" />, disabled: telemetry.mode === "supabase" },
    { id: "XLSX", label: "Excel", icon: <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--success)]" /> },
    { id: "CSV", label: "CSV", icon: <BarChart3 className="h-3.5 w-3.5 text-[var(--info)]" /> },
    { id: "ZIP", label: "ZIP", icon: <FileArchive className="h-3.5 w-3.5 text-[var(--warning)]" />, disabled: telemetry.mode === "supabase" },
  ];

  return (
    <div className="space-y-6 acc-animate-fade-up">
      {/* Header */}
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px]">
          Reports &amp; Certificates
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Generate institutional reports, inspect student course completion, issue credentials, and track university distribution.
        </p>
      </div>

      {/* 4 Main Tabs */}
      <div role="tablist" aria-label="Reports and Certificates tabs" className="flex flex-wrap gap-6 border-b border-[var(--border)]">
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
                "relative pb-3 text-[13px] font-semibold transition-colors",
                isActive
                  ? "text-[var(--primary-accessible)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[var(--primary)]" />
              )}
            </button>
          );
        })}
      </div>

      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {error && <AlertBanner tone="error" role="alert">{error}</AlertBanner>}

      {/* TAB 1: REPORTS OVERVIEW */}
      {activeTab === "reports" && (
        <div className="space-y-5">
          {/* Top Export Controls Bar */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Date range
                  <div className="relative mt-1">
                    <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <select
                      aria-label="Report date range"
                      value={dateRange}
                      onChange={(e) => setDateRange(e.target.value as DateRange)}
                      className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <option value="30d">Last 30 days</option>
                      <option value="90d">Last 90 days</option>
                      <option value="ytd">Year to date</option>
                      <option value="all">All time</option>
                    </select>
                  </div>
                </label>

                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Organization
                  <div className="relative mt-1">
                    <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <select
                      aria-label="Organization filter"
                      value={orgFilter}
                      onChange={(e) => setOrgFilter(e.target.value)}
                      className="h-10 max-w-[220px] rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <option value="">All institutions</option>
                      {telemetry.organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Report scope
                  <select
                    aria-label="Report dataset type"
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value as typeof reportType)}
                    className="mt-1 block h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <option value="progress">Student Progress</option>
                    <option value="attendance">Attendance Records</option>
                    <option value="assignments">Assignments &amp; Grades</option>
                    <option value="students">Student Directory</option>
                    <option value="certificates">Certificates</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {formats.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.disabled}
                    title={item.disabled ? "Supported in development demo mode; use CSV/Excel in Supabase mode" : item.label}
                    onClick={() => setFormat(item.id)}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition",
                      format === item.id
                        ? "border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary-accessible)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]",
                      item.disabled && "cursor-not-allowed opacity-45"
                    )}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void generateReport()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>{busy ? "Generating…" : "Generate report"}</span>
                </button>
              </div>
            </div>
          </Card>

          {/* 3-Column Metrics + Bar Chart + Certificates Card */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Progress summary */}
            <Card className="p-5 lg:col-span-3 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">Progress summary</h2>
                <p className="text-xs text-[var(--text-muted)]">Across active cohorts</p>
              </div>

              <div className="divide-y divide-[var(--border)]">
                <div className="flex items-center gap-3 pb-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--success-bg)] text-[var(--success)]">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xl font-bold tabular-nums">{telemetry.enrolledStudents ?? "Unavailable"}</p>
                    <p className="text-xs text-[var(--text-muted)]">Enrolled students</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 py-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <GraduationCap className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xl font-bold tabular-nums">{telemetry.courseCompletions ?? "Unavailable"}</p>
                    <p className="text-xs text-[var(--text-muted)]">Course completions</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-bg)] text-[var(--warning)]">
                    <Award className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xl font-bold tabular-nums">
                      {telemetry.overallCompletionRate !== null ? `${telemetry.overallCompletionRate}%` : "Unavailable"}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">Overall completion rate</p>
                  </div>
                </div>
              </div>
            </Card>

            {/* Horizontal Course Completion Bars */}
            <Card className="p-5 lg:col-span-6">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">Course completion by course</h2>
                <p className="text-xs text-[var(--text-muted)]">Average completion rate across enrolled students</p>
              </div>

              {telemetry.courseCompletionBars.length === 0 ? (
                <div className="mt-6 flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]">
                  No course completion progress records yet.
                </div>
              ) : (
                <div className="mt-5 space-y-3.5">
                  {telemetry.courseCompletionBars.map((bar) => (
                    <div key={bar.id} className="grid grid-cols-[140px_1fr_42px] items-center gap-3 text-xs sm:grid-cols-[175px_1fr_44px]">
                      <span className="truncate font-medium text-[var(--text-primary)]" title={bar.title}>
                        {bar.title}
                      </span>
                      <div className="h-5 w-full overflow-hidden rounded-md bg-[var(--surface-muted)]">
                        <div
                          className="h-full rounded-md bg-[var(--primary)] transition-all duration-500"
                          style={{ width: `${Math.max(2, Math.min(100, bar.pct))}%` }}
                        />
                      </div>
                      <span className="text-right font-bold text-[var(--text-primary)] tabular-nums">{bar.pct}%</span>
                    </div>
                  ))}
                  <div className="grid grid-cols-[140px_1fr_42px] gap-3 pt-1 text-[10px] text-[var(--text-muted)] sm:grid-cols-[175px_1fr_44px]">
                    <span />
                    <div className="flex justify-between">
                      <span>0%</span>
                      <span>25%</span>
                      <span>50%</span>
                      <span>75%</span>
                      <span>100%</span>
                    </div>
                    <span />
                  </div>
                </div>
              )}
            </Card>

            {/* Certificates Summary */}
            <Card className="flex flex-col justify-between p-5 lg:col-span-3">
              <div>
                <div className="flex items-start gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <Award className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-[var(--text-primary)]">Certificates</h2>
                    <p className="text-[11px] text-[var(--text-muted)]">Completion credentials</p>
                  </div>
                </div>

                {telemetry.certificatesSummary.supported ? (
                  <div className="mt-4 divide-y divide-[var(--border)] text-xs">
                    <div className="flex items-center justify-between py-2.5">
                      <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                        <CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> Eligible
                      </span>
                      <span className="text-base font-bold tabular-nums">{telemetry.certificatesSummary.eligible}</span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                        <GraduationCap className="h-4 w-4 text-[var(--warning)]" /> Issued
                      </span>
                      <span className="text-base font-bold tabular-nums">{telemetry.certificatesSummary.issued}</span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                        <Send className="h-4 w-4 text-[var(--success)]" /> Distributed
                      </span>
                      <span className="text-base font-bold tabular-nums">{telemetry.certificatesSummary.distributed}</span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl bg-[var(--background)] p-3 text-xs text-[var(--text-muted)]">
                    Prepare, approve, and distribute verifiable certificates and internship letters from the Certificate Center.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => switchTab("certificates")}
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
              >
                <span>Review eligibility</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </Card>
          </div>

          {/* Recent Reports Table */}
          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">Recent Reports</h2>
                <p className="text-xs text-[var(--text-muted)]">Recently generated institutional exports</p>
              </div>
              <button
                type="button"
                onClick={() => switchTab("progress")}
                className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
              >
                Open detailed preview →
              </button>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[600px] text-left text-[13px]">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Report file</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Format</th>
                    <th className="px-4 py-3">Generated</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Download</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        Click &ldquo;Generate report&rdquo; above to export and log your first institutional report.
                      </td>
                    </tr>
                  ) : (
                    history.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--background)]/75">
                        <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{item.fileName}</td>
                        <td className="px-4 py-3 text-xs capitalize text-[var(--text-secondary)]">
                          {item.exportType.replaceAll("-", " ")}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={item.format === "PDF" ? "error" : item.format === "XLSX" ? "success" : "info"}>
                            {item.format}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-muted)] tabular-nums">
                          {new Date(item.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone="success">Ready</StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void generateReport(
                                (item.format as Format) || "CSV",
                                (item.exportType as typeof reportType) || "progress"
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary)]/35 px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-soft)]"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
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

      {/* TAB 2: STUDENT PROGRESS & FILTERED REPORTS */}
      {activeTab === "progress" && (
        <ReportsWorkspace role="SUPER_ADMIN" demo={telemetry.mode === "demo_mock"} />
      )}

      {/* TAB 3 & 4: CERTIFICATES & DISTRIBUTION */}
      {(activeTab === "certificates" || activeTab === "distribution") && (
        <CertificatesWorkspace role="SUPER_ADMIN" />
      )}
    </div>
  );
}
