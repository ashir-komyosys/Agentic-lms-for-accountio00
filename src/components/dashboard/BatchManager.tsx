"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Layers3 } from "lucide-react";
import {
  AlertBanner,
  Card,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

interface Option {
  id: string;
  label: string;
  ownerId?: string;
  detail?: string;
}
interface Batch {
  id: string;
  courseId?: string;
  course_id?: string;
  code: string;
  name: string;
  startDate?: string;
  start_date?: string;
  endDate?: string;
  end_date?: string;
  status: string;
  organizationIds?: string[];
  teacherIds?: string[];
}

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
  const [live, setLive] = useState(false);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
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
    const query = new URLSearchParams({ offset: String(offset), search });
    const response = await fetch("/api/v1/batches" + (offset || search ? "?" + query : ""));
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load batch setup.");
    setLive(data.mode === "supabase");
    setCanManage(data.canManage === true);
    setBatches(data.batches ?? []);
    setCourses(
      (data.courses ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        label: String(item.title),
        ownerId: item.ownerId ? String(item.ownerId) : undefined,
      }))
    );
    setOrganizations(
      (data.organizations ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        label: String(item.name),
        detail: String(item.shortCode ?? item.short_code ?? ""),
      }))
    );
    setTeachers(
      (data.teachers ?? []).map((item: Record<string, unknown>) => ({
        id: String(item.id),
        label: String(item.fullName ?? item.full_name),
        detail: String(item.email ?? ""),
      }))
    );
  }, [offset, search]);

  useEffect(() => {
    const refresh = () => load().catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Unable to load batch setup.")
    );
    void refresh();
    window.addEventListener("courses-updated", refresh);
    return () => window.removeEventListener("courses-updated", refresh);
  }, [load]);

  const toggle = (values: string[], setter: (value: string[]) => void, id: string) =>
    setter(values.includes(id) ? values.filter((value) => value !== id) : [...values, id]);

  const [editing, setEditing] = useState("");
  const owner = courses.find(c => c.id === courseId)?.ownerId;
  const edit = (batch?: Batch) => {
    setEditing(batch?.id ?? "");
    setCourseId(batch?.course_id ?? "");
    setOrganizationIds(batch?.organizationIds ?? []);
    setTeacherIds(batch?.teacherIds ?? []);
    setCode(batch?.code ?? "");
    setName(batch?.name ?? "");
    setStartDate(batch?.start_date ?? "");
    setEndDate(batch?.end_date ?? "");
  };
  const transitions: Record<string, string[]> = {
    PLANNED: ["ACTIVE", "ARCHIVED"], ACTIVE: ["COMPLETED", "ARCHIVED"], COMPLETED: ["ARCHIVED"], ARCHIVED: ["PLANNED"],
  };

  const createBatch = async (event?: FormEvent, change?: { batchId: string; status: string }) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/batches", {
        method: change || editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change ? { action: "status", ...change } : {
          ...(editing ? { action: "edit", batchId: editing } : {}),
          courseId,
          code,
          name,
          startDate,
          endDate,
          organizationIds,
          teacherIds,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to save batch.");
      setNotice(change ? "Batch status updated." : editing ? "Batch saved." : `Created batch ${data.batch?.code ?? code}.`);
      edit();
      if (live) window.dispatchEvent(new Event("batches-updated"));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save batch.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-5 p-5">
      <SectionHeader
        icon={<Layers3 className="h-4 w-4" />}
        title="Batches & Assignments"
        description="Create a cohort, allocate participating organizations, and assign active teachers."
      />

      {isDemoMode && (
        <AlertBanner tone="warning">
          Demo changes are saved locally in this development workspace.
        </AlertBanner>
      )}
      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

      {canManage && (
        <form
          onSubmit={createBatch}
          className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:grid-cols-2"
        >
          <label className="acc-form-field sm:col-span-2">
            Published course
            <select required disabled={!!editing} value={courseId} onChange={e => {
              setCourseId(e.target.value);
              const org = courses.find(c => c.id === e.target.value)?.ownerId;
              setOrganizationIds(org ? [org] : []);
            }}>
              <option value="">Select a course</option>
              {courses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="acc-form-field">
            Batch code
            <input
              required
              minLength={3}
              maxLength={40}
              pattern="[A-Za-z0-9_-]+"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <label className="acc-form-field">
            Batch name
            <input
              required
              minLength={3}
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="acc-form-field">
            Start date
            <input
              required
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label className="acc-form-field">
            End date
            <input
              required
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
          <fieldset className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <legend className="px-1 text-xs font-semibold tabular-nums">
              Organizations ({organizationIds.length})
            </legend>
            {organizations.filter(o => !owner || o.id === owner).map((item) => (
              <label key={item.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  disabled={!!owner}
                  checked={organizationIds.includes(item.id)}
                  onChange={() => toggle(organizationIds, setOrganizationIds, item.id)}
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                />
                {item.detail ? `${item.detail} · ` : ""}
                {item.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <legend className="px-1 text-xs font-semibold tabular-nums">
              Teachers ({teacherIds.length})
            </legend>
            {teachers.map((item) => (
              <label key={item.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={teacherIds.includes(item.id)}
                  onChange={() => toggle(teacherIds, setTeacherIds, item.id)}
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                />
                {item.label}{item.detail && " · " + item.detail}
              </label>
            ))}
          </fieldset>
          <button
            disabled={busy || !courses.length || !organizations.length || !teachers.length}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60 sm:col-span-2"
          >
            <CalendarDays className="h-4 w-4" /> {editing ? "Save batch" : "Create Batch"}
          </button>
          {editing && <button type="button" onClick={() => edit()}>Cancel edit</button>}
        </form>
      )}

      {live && <form className="flex flex-wrap items-center gap-3 text-xs" onSubmit={e => {
        e.preventDefault();
        setOffset(0);
        setSearch(String(new FormData(e.currentTarget).get("search") ?? "").trim());
      }}>
        <input name="search" aria-label="Find batches" placeholder="Find batches" maxLength={160} className="rounded-lg border p-2" />
        <button>Search</button>
        <button type="button" disabled={!offset} onClick={() => setOffset(offset - 100)}>Previous</button>
        <span>Page {1 + offset / 100}</span>
        <button type="button" disabled={batches.length < 100} onClick={() => setOffset(offset + 100)}>Next</button>
      </form>}
      <div className="divide-y divide-[var(--border)]">
        {batches.map((batch) => (
          <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p className="text-xs font-bold text-[var(--text-primary)]">
                {batch.code} · {batch.name}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                {batch.startDate ?? batch.start_date} – {batch.endDate ?? batch.end_date} ·{" "}
                {(batch.organizationIds ?? []).length || 1} organization(s) ·{" "}
                {(batch.teacherIds ?? []).length || 1} teacher(s)
              </p>
            </div>
            <StatusBadge tone={batch.status === "ACTIVE" ? "success" : "neutral"}>
              {batch.status}
            </StatusBadge>
            {live && canManage && <div className="flex gap-3 text-xs">
              {["ACTIVE", "PLANNED"].includes(batch.status) && <button disabled={busy} onClick={() => edit(batch)}>Edit batch</button>}
              {transitions[batch.status]?.map(status => <button key={status} disabled={busy || !!editing}
                onClick={() => void createBatch(undefined, { batchId: batch.id, status })}>
                {status === "PLANNED" ? "Restore to planned" : status === "ACTIVE" ? "Activate" : status === "ARCHIVED" ? "Archive" : "Complete"}
              </button>)}
            </div>}
          </div>
        ))}
      </div>
    </Card>
  );
}
