"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, StatusBadge } from "@/components/ui/primitives";

type Enrollment = { id: string; batchId?: string; batch_id?: string; studentId?: string; student_id?: string; status: string };
type Choice = { id: string; label: string; detail?: string };

export function EnrollmentManager() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [batches, setBatches] = useState<Choice[]>([]);
  const [students, setStudents] = useState<Choice[]>([]);
  const [batchId, setBatchId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [canManage, setCanManage] = useState(false);

  const load = useCallback(async () => {
    setCanManage(false);
    setEnrollments([]);
    setBatches([]);
    setStudents([]);
    const response = await fetch("/api/v1/enrollments");
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load enrollments.");
    setCanManage(data.canManage === true);
    setEnrollments(data.enrollments ?? []);
    setBatches((data.batches ?? []).map((item: Record<string, unknown>) => ({ id: String(item.id), label: String(item.name), detail: String(item.code) })));
    setStudents((data.students ?? []).map((item: Record<string, unknown>) => ({ id: String(item.id), label: String(item.fullName ?? item.full_name), detail: String(item.email) })));
  }, []);

  useEffect(() => { load().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Unable to load enrollments.")); }, [load]);

  const enroll = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/v1/enrollments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batchId, studentId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Unable to enroll student.");
      setMessage("Student enrolled successfully."); setStudentId(""); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to enroll student."); }
    finally { setBusy(false); }
  };

  return <Card className="space-y-4 p-5">
    <div><h2 className="text-sm font-bold">Student Enrollments</h2><p className="text-xs text-[var(--acc-text-secondary)]">Enroll active students in batches allocated to their organization.</p></div>
    {message && <p role="status" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{message}</p>}
    {canManage && <form onSubmit={enroll} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <label className="text-xs font-semibold">Batch<select required value={batchId} onChange={(e) => setBatchId(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2"><option value="">Select a batch</option>{batches.map((item) => <option key={item.id} value={item.id}>{item.detail} · {item.label}</option>)}</select></label>
      <label className="text-xs font-semibold">Active student<select required value={studentId} onChange={(e) => setStudentId(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2"><option value="">Select a student</option>{students.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.detail}</option>)}</select></label>
      <button disabled={busy || !batches.length || !students.length} className="self-end rounded-lg bg-[#EA5003] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">Enroll student</button>
    </form>}
    <div className="divide-y divide-[var(--acc-border)]">{enrollments.slice(0, 8).map((item) => { const student = students.find((choice) => choice.id === (item.studentId ?? item.student_id)); const batch = batches.find((choice) => choice.id === (item.batchId ?? item.batch_id)); return <div key={item.id} className="flex items-center justify-between gap-3 py-2 text-xs"><span>{student?.label ?? item.student_id ?? item.studentId} · {batch?.label ?? item.batch_id ?? item.batchId}</span><StatusBadge tone={item.status === "ACTIVE" ? "success" : "neutral"}>{item.status}</StatusBadge></div>; })}</div>
  </Card>;
}
