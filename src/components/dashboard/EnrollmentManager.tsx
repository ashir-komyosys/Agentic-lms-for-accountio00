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
};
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
    setBatches(
      (data.batches ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        label: String(item.name),
        detail: String(item.code),
      }))
    );
    setStudents(
      (data.students ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        label: String(item.fullName ?? item.full_name),
        detail: String(item.email),
      }))
    );
  }, []);

  useEffect(() => {
    load().catch((error: unknown) =>
      setMessage(error instanceof Error ? error.message : "Unable to load enrollments.")
    );
  }, [load]);

  const enroll = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId, studentId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Unable to enroll student.");
      setMessage("Student enrolled successfully.");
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
            <select required value={batchId} onChange={(e) => setBatchId(e.target.value)}>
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
            <select required value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Select a student</option>
              {students.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.detail}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy || !batches.length || !students.length}
            className="h-[42px] self-end rounded-xl bg-[var(--primary)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            Enroll student
          </button>
        </form>
      )}

      <div className="divide-y divide-[var(--border)]">
        {enrollments.slice(0, 8).map((item) => {
          const student = students.find(
            (choice) => choice.id === (item.studentId ?? item.student_id)
          );
          const batch = batches.find((choice) => choice.id === (item.batchId ?? item.batch_id));
          return (
            <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <span className="font-medium text-[var(--text-primary)]">
                {student?.label ?? item.student_id ?? item.studentId} ·{" "}
                {batch?.label ?? item.batch_id ?? item.batchId}
              </span>
              <StatusBadge tone={item.status === "ACTIVE" ? "success" : "neutral"}>
                {item.status}
              </StatusBadge>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
