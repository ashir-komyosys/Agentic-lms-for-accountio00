"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Users } from "lucide-react";
import { Card, StatusBadge } from "@/components/ui/primitives";

interface Option { id: string; label: string; detail?: string; }
interface Batch { id: string; courseId?: string; course_id?: string; code: string; name: string; startDate?: string; start_date?: string; endDate?: string; end_date?: string; status: string; organizationIds?: string[]; teacherIds?: string[]; }

export function BatchManager({ isDemoMode = false }: { isDemoMode?: boolean }) {
  const [courses, setCourses] = useState<Option[]>([]);
  const [organizations, setOrganizations] = useState<Option[]>([]);
  const [teachers, setTeachers] = useState<Option[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [courseId, setCourseId] = useState("");
  const [organizationIds, setOrganizationIds] = useState<string[]>([]);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setCanManage(false);
    setBatches([]);
    setCourses([]);
    setOrganizations([]);
    setTeachers([]);
    const response = await fetch("/api/v1/batches");
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load batch setup.");
    setCanManage(data.canManage === true);
    setBatches(data.batches ?? []);
    setCourses((data.courses ?? []).map((item: Record<string, unknown>) => ({ id: String(item.id), label: String(item.title) })));
    setOrganizations((data.organizations ?? []).map((item: Record<string, unknown>) => ({ id: String(item.id), label: String(item.name), detail: String(item.shortCode ?? item.short_code ?? "") })));
    setTeachers((data.teachers ?? []).map((item: Record<string, unknown>) => ({ id: String(item.id), label: String(item.fullName ?? item.full_name), detail: String(item.email) })));
  }, []);

  useEffect(() => { load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Unable to load batch setup.")); }, [load]);

  const toggle = (values: string[], setter: (value: string[]) => void, id: string) => setter(values.includes(id) ? values.filter((value) => value !== id) : [...values, id]);
  const createBatch = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/v1/batches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseId, code, name, startDate, endDate, organizationIds, teacherIds }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to create batch.");
      setNotice(`Created batch ${data.batch?.code ?? code}.`); setCode(""); setName(""); setOrganizationIds([]); setTeacherIds([]); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create batch."); }
    finally { setBusy(false); }
  };

  return <Card className="space-y-4 p-5">
    <div className="flex items-center gap-2"><Users className="h-4 w-4 text-[#EA5003]"/><div><h2 className="text-sm font-bold">Batches & Assignments</h2><p className="text-xs text-[var(--acc-text-secondary)]">Create a cohort, allocate organizations, and assign active teachers.</p></div></div>
    {isDemoMode && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Demo changes are saved locally in this development workspace.</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{notice}</p>}
    {canManage && <form onSubmit={createBatch} className="grid gap-4 sm:grid-cols-2">
      <label className="text-xs font-semibold sm:col-span-2">Published course<select required value={courseId} onChange={(e) => setCourseId(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2"><option value="">Select a course</option>{courses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className="text-xs font-semibold">Batch code<input required minLength={3} maxLength={40} pattern="[A-Za-z0-9_-]+" value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold">Batch name<input required minLength={3} maxLength={160} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold">Start date<input required type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold">End date<input required type="date" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <fieldset className="space-y-2 rounded-lg border border-[var(--acc-border)] p-3"><legend className="px-1 text-xs font-semibold">Organizations ({organizationIds.length})</legend>{organizations.map((item) => <label key={item.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={organizationIds.includes(item.id)} onChange={() => toggle(organizationIds,setOrganizationIds,item.id)}/>{item.detail ? `${item.detail} · ` : ""}{item.label}</label>)}</fieldset>
      <fieldset className="space-y-2 rounded-lg border border-[var(--acc-border)] p-3"><legend className="px-1 text-xs font-semibold">Teachers ({teacherIds.length})</legend>{teachers.map((item) => <label key={item.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={teacherIds.includes(item.id)} onChange={() => toggle(teacherIds,setTeacherIds,item.id)}/>{item.label} · {item.detail}</label>)}</fieldset>
      <button disabled={busy || !courses.length || !organizations.length || !teachers.length} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA5003] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 sm:col-span-2"><CalendarDays className="h-4 w-4"/>Create Batch</button>
    </form>}
    <div className="divide-y divide-[var(--acc-border)]">{batches.map((batch) => <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p className="text-xs font-semibold">{batch.code} · {batch.name}</p><p className="mt-1 text-[11px] text-[var(--acc-text-secondary)]">{batch.startDate ?? batch.start_date} – {batch.endDate ?? batch.end_date} · {(batch.organizationIds ?? []).length || 1} organization(s) · {(batch.teacherIds ?? []).length || 1} teacher(s)</p></div><StatusBadge tone={batch.status === "ACTIVE" ? "success" : "neutral"}>{batch.status}</StatusBadge></div>)}</div>
  </Card>;
}
