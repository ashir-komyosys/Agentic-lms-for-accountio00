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

export function EnrollmentManager() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [batches, setBatches] = useState<Choice[]>([]);
  const [students, setStudents] = useState<Choice[]>([]);
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [studentId, setStudentId] = useState("");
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

  const allocation = batches.find(b => b.id === batchId)?.organizationIds ?? [];
  const eligible = students.find(s => s.id === studentId)?.organizationIds?.filter(id => allocation.includes(id)) ?? [];
  const enroll = async (event?: FormEvent, change?: { enrollmentId: string; action: string }) => {
    event?.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/enrollments", {
        method: change ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change ?? { batchId, studentId, organizationId: organizationId || undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Unable to enroll student.");
      setMessage(change ? "Enrollment updated." : "Student enrolled successfully.");
      setOrganizationId("");
      setStudentId("");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to enroll student.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-5">
      <SectionHeader
        icon={<Users className="h-4 w-4" />}
        title="Student Enrollments"
        description="Enroll active students in batches allocated to their organization."
      />

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {canManage && (
        <form
          onSubmit={enroll}
          className="grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:grid-cols-[1fr_1fr_auto]"
        >
          <label className="acc-form-field">
            Batch
            <select required value={batchId} onChange={e => { setBatchId(e.target.value); setOrganizationId(""); setStudentId(""); }}>
              <option value="">Select a batch</option>
              {batches.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.detail} · {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="acc-form-field">
            Active student
            <select required value={studentId} onChange={e => { setStudentId(e.target.value); setOrganizationId(""); }}>
              <option value="">Select a student</option>
              {students.filter(s => !s.organizationIds?.length || s.organizationIds.some(id => allocation.includes(id))).map((item) => (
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
            disabled={busy || !batches.length || !students.length}
            className="h-[42px] self-end rounded-xl bg-[var(--primary)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            Enroll student
          </button>
        </form>
      )}

      {live && <form className="flex flex-wrap items-center gap-3 text-xs" onSubmit={e => {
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
        {(live ? enrollments : enrollments.slice(0, 8)).map((item) => {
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
