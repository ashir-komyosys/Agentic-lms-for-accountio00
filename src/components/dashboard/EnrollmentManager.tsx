"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Users } from "lucide-react";
import {
  AlertBanner,
  Card,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type Enrollment = {
  id: string;
  batchId?: string;
  batch_id?: string;
  studentId?: string;
  student_id?: string;
  status: string;
  studentName?: string;
  batchName?: string;
};
type Choice = { id: string; label: string; detail?: string; organizationIds?: string[] };

export function EnrollmentManager({
  fixedBatchId,
  fixedBatchLabel,
  onEnrolled,
}: {
  fixedBatchId?: string;
  fixedBatchLabel?: string;
  onEnrolled?: () => void;
} = {}) {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [batches, setBatches] = useState<Choice[]>([]);
  const [students, setStudents] = useState<Choice[]>([]);
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [batchId, setBatchId] = useState(fixedBatchId ?? "");
  const [studentId, setStudentId] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentFilter, setStudentFilter] = useState("");
  const [live, setLive] = useState(false);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [canManage, setCanManage] = useState(false);

  const load = useCallback(async () => {
    setCanManage(false);
    setEnrollments([]);
    setBatches([]);
    setStudents([]);
    const query = new URLSearchParams({ offset: String(offset), search });
    const response = await fetch("/api/v1/enrollments" + (offset || search ? "?" + query : ""));
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load enrollments.");
    setLive(data.mode === "supabase");
    setCanManage(data.canManage === true);
    setOrganizations(data.organizations ?? []);
    setEnrollments(data.enrollments ?? []);
    setBatches(
      (data.batches ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        organizationIds: item.organizationIds as string[] | undefined,
        label: String(item.name),
        detail: String(item.code),
      }))
    );
    setStudents(
      (data.students ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        organizationIds: item.organizationIds as string[] | undefined,
        label: String(item.fullName ?? item.full_name),
        detail: String(item.email ?? ""),
      }))
    );
  }, [offset, search]);

  useEffect(() => {
    const refresh = () => load().catch((error: unknown) =>
      setMessage(error instanceof Error ? error.message : "Unable to load enrollments.")
    );
    void refresh();
    window.addEventListener("batches-updated", refresh);
    return () => window.removeEventListener("batches-updated", refresh);
  }, [load]);

  useEffect(() => {
    if (fixedBatchId) {
      setBatchId(fixedBatchId);
      setOrganizationId("");
      setStudentId("");
      setSelectedStudentIds([]);
    }
  }, [fixedBatchId]);
  const activeBatchId = fixedBatchId ?? batchId;
  const allocation = batches.find(b => b.id === activeBatchId)?.organizationIds ?? [];
  const eligible = students.find(s => s.id === studentId)?.organizationIds?.filter(id => allocation.includes(id)) ?? [];
  const eligibleStudents = students.filter(
    (s) =>
      (!s.organizationIds?.length || s.organizationIds.some((id) => allocation.includes(id))) &&
      (!studentFilter.trim() ||
        `${s.label} ${s.detail ?? ""}`.toLowerCase().includes(studentFilter.trim().toLowerCase()))
  );
  const enroll = async (event?: FormEvent, change?: { enrollmentId: string; action: string }) => {
    event?.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (change) {
        const response = await fetch("/api/v1/enrollments", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? data.error ?? "Unable to enroll student.");
        setMessage("Enrollment updated.");
      } else {
        const targets = selectedStudentIds.length > 0 ? selectedStudentIds : studentId ? [studentId] : [];
        if (!targets.length) throw new Error("Select at least one student to enroll.");
        let enrolledCount = 0;
        let skippedCount = 0;
        for (const sid of targets) {
          const response = await fetch("/api/v1/enrollments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ batchId: activeBatchId, studentId: sid, organizationId: organizationId || undefined }),
          });
          if (response.status === 409) {
            skippedCount += 1;
            continue;
          }
          const data = await response.json();
          if (!response.ok) throw new Error(data.message ?? data.error ?? "Unable to enroll student.");
          enrolledCount += 1;
        }
        setMessage(
          `Enrolled ${enrolledCount} student${enrolledCount === 1 ? "" : "s"}${
            skippedCount ? ` (${skippedCount} already enrolled)` : ""
          }.`
        );
        setSelectedStudentIds([]);
      }
      setOrganizationId("");
      setStudentId("");
      await load();
      onEnrolled?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to enroll student.");
    } finally {
      setBusy(false);
    }
  };

  const visibleEnrollments = fixedBatchId
    ? enrollments.filter((e) => (e.batchId ?? e.batch_id) === fixedBatchId)
    : live
    ? enrollments
    : enrollments.slice(0, 8);

  return (
    <Card className={fixedBatchId ? "space-y-4 border-0 p-0 shadow-none" : "space-y-4 p-5"}>
      {!fixedBatchId && (
        <SectionHeader
          icon={<Users className="h-4 w-4" />}
          title="Student Enrollments"
          description="Enroll active students in batches allocated to their organization."
        />
      )}

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {canManage && (
        <form
          onSubmit={enroll}
          className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
        >
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            {!fixedBatchId ? (
              <label className="acc-form-field">
                Batch
                <select required value={batchId} onChange={e => { setBatchId(e.target.value); setOrganizationId(""); setStudentId(""); setSelectedStudentIds([]); }}>
                  <option value="">Select a batch</option>
                  {batches.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.detail} · {item.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="acc-form-field">
                <span>Selected batch</span>
                <div className="flex h-[42px] items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)]">
                  {fixedBatchLabel ?? batches.find((b) => b.id === fixedBatchId)?.label ?? "Batch"}
                </div>
              </div>
            )}
            <label className="acc-form-field">
              Single student (or multi-select below)
              <select value={studentId} onChange={e => { setStudentId(e.target.value); setOrganizationId(""); }}>
                <option value="">Select a student</option>
                {eligibleStudents.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label} · {item.detail}
                  </option>
                ))}
              </select>
            </label>
            {eligible.length > 1 && <label className="acc-form-field">
              Organization
              <select required value={organizationId} onChange={e => setOrganizationId(e.target.value)}>
                <option value="">Select an institution</option>
                {organizations.filter(o => eligible.includes(o.id)).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>}
            <button
              disabled={busy || !batches.length || !eligibleStudents.length || (!studentId && selectedStudentIds.length === 0)}
              className="h-[42px] self-end rounded-xl bg-[var(--primary)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
            >
              {selectedStudentIds.length > 0 ? `Enroll ${selectedStudentIds.length} selected` : "Enroll student"}
            </button>
          </div>

          {activeBatchId && eligibleStudents.length === 0 && (
            <AlertBanner tone="warning">
              No active students found for this batch&apos;s allocated organization(s). Check{" "}
              <strong>Users &amp; Approvals</strong> to ensure students are active and belong to the batch&apos;s organization.
            </AlertBanner>
          )}

          {activeBatchId && eligibleStudents.length > 0 && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Multi-select eligible students ({selectedStudentIds.length} selected)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={studentFilter}
                    onChange={(e) => setStudentFilter(e.target.value)}
                    placeholder="Filter students..."
                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedStudentIds(
                        selectedStudentIds.length === eligibleStudents.length
                          ? []
                          : eligibleStudents.map((s) => s.id)
                      )
                    }
                    className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--primary)]"
                  >
                    {selectedStudentIds.length === eligibleStudents.length ? "Clear all" : "Select all"}
                  </button>
                </div>
              </div>
              <div className="grid max-h-40 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {eligibleStudents.map((s) => {
                  const checked = selectedStudentIds.includes(s.id);
                  return (
                    <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-[var(--background)]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedStudentIds((prev) =>
                            e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                          )
                        }
                        className="h-3.5 w-3.5 rounded accent-[var(--primary)]"
                      />
                      <span className="truncate font-medium text-[var(--text-primary)]">{s.label}</span>
                      <span className="truncate text-[11px] text-[var(--text-muted)]">{s.detail}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      )}

      {live && !fixedBatchId && <form className="flex flex-wrap items-center gap-3 text-xs" onSubmit={e => {
        e.preventDefault();
        setOffset(0);
        setSearch(String(new FormData(e.currentTarget).get("search") ?? "").trim());
      }}>
        <input name="search" aria-label="Find enrollments" placeholder="Find enrollments" maxLength={160} className="rounded-lg border p-2" />
        <button>Search</button>
        <button type="button" disabled={!offset} onClick={() => setOffset(offset - 100)}>Previous</button>
        <span>Page {1 + offset / 100}</span>
        <button type="button" disabled={enrollments.length < 100} onClick={() => setOffset(offset + 100)}>Next</button>
      </form>}
      <div className="divide-y divide-[var(--border)]">
        {visibleEnrollments.map((item) => {
          const student = students.find(
            (choice) => choice.id === (item.studentId ?? item.student_id)
          );
          const batch = batches.find((choice) => choice.id === (item.batchId ?? item.batch_id));
          return (
            <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <span className="font-medium text-[var(--text-primary)]">
                {item.studentName ?? student?.label ?? item.student_id ?? item.studentId} ·{" "}
                {item.batchName ?? batch?.label ?? item.batch_id ?? item.batchId}
              </span>
              <StatusBadge tone={item.status === "ACTIVE" ? "success" : "neutral"}>
                {item.status}
              </StatusBadge>
              {live && canManage && ["ACTIVE", "DROPPED"].includes(item.status) && (
                <button disabled={busy} onClick={() => void enroll(undefined, {
                  enrollmentId: item.id, action: item.status === "ACTIVE" ? "withdraw" : "restore",
                })}>{item.status === "ACTIVE" ? "Withdraw" : "Restore"}</button>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
