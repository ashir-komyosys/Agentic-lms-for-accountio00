"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { WeeklyBarChart } from "@/components/ui/charts";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type ReportType =
  | "students"
  | "attendance"
  | "assignments"
  | "quiz-attempts"
  | "progress"
  | "certificates";
type Format = "CSV" | "XLSX" | "PDF" | "ZIP";
type Option = { id: string; title?: string; name?: string; fullName?: string };
type History = {
  id: string;
  exportType: string;
  format: string;
  status: string;
  fileName: string;
  createdAt: string;
  expiresAt: string;
};

const labels: Record<ReportType, string> = {
  students: "Student List",
  attendance: "Attendance Report",
  assignments: "Assignment Completion & Marks",
  "quiz-attempts": "Quiz Attempt History",
  progress: "Individual Student Progress",
  certificates: "Certificate Distribution",
};

export function ReportsWorkspace({
  role, demo = false,
}: {
  demo?: boolean;
  role: "TEACHER" | "STUDENT" | "ORGANIZATION_COORDINATOR" | "ADMIN" | "SUPER_ADMIN";
}) {
  const allowedTypes: ReportType[] =
    role === "STUDENT"
      ? ["progress", "attendance", "assignments", "quiz-attempts", "certificates"]
      : (Object.keys(labels) as ReportType[]);
  const [reportType, setReportType] = useState<ReportType>(
    role === "STUDENT" ? "progress" : "attendance"
  );
  const [format, setFormat] = useState<Format>(demo ? "PDF" : "CSV");
  const [courseId, setCourseId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [rows, setRows] = useState<Array<Record<string, string | number | null>>>([]);
  const [total, setTotal] = useState(0);
  const [options, setOptions] = useState<{
    courses: Option[];
    batches: Option[];
    students: Option[];
  }>({ courses: [], batches: [], students: [] });
  const [history, setHistory] = useState<History[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const query = () => {
    const params = new URLSearchParams({ reportType, format });
    if (courseId) params.set("courseId", courseId);
    if (batchId) params.set("batchId", batchId);
    if (studentId) params.set("studentId", studentId);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    return params;
  };

  const preview = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ reportType, format });
      if (courseId) params.set("courseId", courseId);
      if (batchId) params.set("batchId", batchId);
      if (studentId) params.set("studentId", studentId);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const response = await fetch(`/api/v1/reports?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Could not preview this report.");
      setRows(data.rows);
      setTotal(data.total);
      setOptions(data.options);
      setHistory(data.exportHistory);
      setMessage("");
    } catch (cause) {
      setRows([]);
      setTotal(0);
      setOptions({ courses: [], batches: [], students: [] });
      setHistory([]);
      setMessage(cause instanceof Error ? cause.message : "Could not preview this report.");
    } finally {
      setLoading(false);
    }
  }, [reportType, format, courseId, batchId, studentId, dateFrom, dateTo]);

  useEffect(() => {
    void preview();
  }, [preview]);

  async function exportReport() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(query())),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message ?? data.error ?? "Report export failed.");
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const filename =
        disposition.match(/filename="([^"]+)"/)?.[1] ??
        `accountio-report.${format.toLowerCase()}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      await preview();
      setMessage(
        `Created ${filename} with ${
          response.headers.get("X-Accountio-Record-Count") ?? "0"
        } ${demo ? "demo " : ""}records.`
      );
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Report export failed.");
    } finally {
      setBusy(false);
    }
  }

  const statusSummary = Object.entries(
    rows.reduce<Record<string, number>>((acc, row) => {
      const statusKey = String(row.status ?? row.Status ?? "Records");
      acc[statusKey] = (acc[statusKey] ?? 0) + 1;
      return acc;
    }, {})
  )
    .slice(0, 6)
    .map(([label, value]) => ({ label: label.slice(0, 12), value }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={demo ? "Reports & Exports · Simulated" : "Reports & Exports"}
        title="Report Center"
        description={demo ? "Preview demonstration records and export PDF, XLSX, CSV, or ZIP packages." : "Preview active enrollments and export up to 5,000 rows as CSV or XLSX. Progress dates filter by enrollment."}
        badge={demo ? <StatusBadge tone="warning">DEMO RECORDS</StatusBadge> : undefined}
      />

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card className="p-5">
          <SectionHeader title="Report filters & export format" />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="acc-form-field">
              Report
              <select
                value={reportType}
                onChange={(event) => setReportType(event.target.value as ReportType)}
              >
                {allowedTypes.map((type) => (
                  <option key={type} value={type}>
                    {labels[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Format
              <select value={format} onChange={(event) => setFormat(event.target.value as Format)}>
                {(demo ? ["PDF", "XLSX", "CSV", "ZIP"] : ["CSV", "XLSX"]).map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Course
              <select value={courseId} onChange={(event) => setCourseId(event.target.value)}>
                <option value="">All in my scope</option>
                {options.courses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Batch
              <select value={batchId} onChange={(event) => setBatchId(event.target.value)}>
                <option value="">All in my scope</option>
                {options.batches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            {role !== "STUDENT" && (
              <label className="acc-form-field">
                Student
                <select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
                  <option value="">All in my scope</option>
                  {options.students.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="acc-form-field">
                From
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                />
              </label>
              <label className="acc-form-field">
                To
                <input
                  type="date"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              Preview shows up to 100 rows · {total} total matching records.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void preview()}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Preview
              </button>
              <button
                type="button"
                onClick={() => void exportReport()}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> {busy ? "Generating…" : `Generate ${format}`}
              </button>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <SectionHeader
            title="Preview breakdown"
            description="Distribution across currently loaded preview rows"
          />
          <div className="mt-4">
            <WeeklyBarChart data={statusSummary} valueLabel="Records" height={200} />
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] p-4 sm:p-5">
          <h2 className="text-sm font-bold">Report preview</h2>
          <span className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] tabular-nums">
            <FileSpreadsheet className="h-4 w-4" />
            {loading ? "Refreshing…" : `${rows.length} rows shown`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                {Object.keys(rows[0] ?? {}).map((key) => (
                  <th key={key} className="px-4 py-3">
                    {key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row, index) => (
                <tr key={index}>
                  {Object.keys(rows[0] ?? row).map((key) => (
                    <td key={key} className="max-w-72 px-4 py-2.5 text-[var(--text-primary)]">
                      {String(row[key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td className="py-10 text-center text-[var(--text-muted)]">
                    No records match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <SectionHeader icon={<FileText className="h-4 w-4" />} title={demo ? "My export history" : "My authorized exports"} />
        <div className="mt-4 divide-y divide-[var(--border)]">
          {history.map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
            >
              <span>
                <b className="text-[var(--text-primary)]">{job.fileName}</b>
                <small className="ml-2 text-[var(--text-muted)] tabular-nums">
                  {new Date(job.createdAt).toLocaleString()}{job.expiresAt && " · expires " + new Date(job.expiresAt).toLocaleTimeString()}
                </small>
              </span>
              <StatusBadge tone="success">{job.status}</StatusBadge>
            </div>
          ))}
          {!history.length && (
            <p className="py-4 text-xs text-[var(--text-muted)]">
              Generated reports will appear here.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
