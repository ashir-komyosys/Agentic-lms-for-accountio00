"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Edit3, Layers3, Plus, Search, UserPlus } from "lucide-react";
import {
  AlertBanner,
  Card,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";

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
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [activateOnCreate, setActivateOnCreate] = useState(true);
  const [enrollBatch, setEnrollBatch] = useState<Batch | null>(null);
  const [lastCreatedBatch, setLastCreatedBatch] = useState<Batch | null>(null);
  const owner = courses.find(c => c.id === courseId)?.ownerId;

  function suggestBatchDefaults(selectedCourseId: string) {
    const courseLabel = courses.find((c) => c.id === selectedCourseId)?.label ?? "BATCH";
    const prefix = courseLabel
      .replace(/[^A-Za-z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "CRS";
    const year = new Date().getFullYear();
    const seq = batches.filter((b) => (b.courseId ?? b.course_id) === selectedCourseId).length + 1;
    const today = new Date();
    const end = new Date(today.getTime() + 168 * 86400_000);
    setCode(`${prefix}-${year}-B${seq}`);
    setName(`${courseLabel} · Batch ${seq}`);
    setStartDate(today.toISOString().slice(0, 10));
    setEndDate(end.toISOString().slice(0, 10));
  }

  const openNewBatchModal = () => {
    setError(null);
    setEditing("");
    const firstCourse = courses[0];
    const cid = firstCourse?.id ?? "";
    setCourseId(cid);
    setOrganizationIds(firstCourse?.ownerId ? [firstCourse.ownerId] : []);
    setTeacherIds([]);
    setActivateOnCreate(true);
    if (cid) {
      suggestBatchDefaults(cid);
    } else {
      setCode("");
      setName("");
      setStartDate("");
      setEndDate("");
    }
    setBatchModalOpen(true);
  };

  const edit = (batch?: Batch) => {
    setEditing(batch?.id ?? "");
    setCourseId(batch?.course_id ?? batch?.courseId ?? "");
    setOrganizationIds(batch?.organizationIds ?? []);
    setTeacherIds(batch?.teacherIds ?? []);
    setCode(batch?.code ?? "");
    setName(batch?.name ?? "");
    setStartDate(batch?.start_date ?? batch?.startDate ?? "");
    setEndDate(batch?.end_date ?? batch?.endDate ?? "");
    if (batch) setBatchModalOpen(true);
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

      let savedBatch: Batch | undefined = data.batch;
      if (!change && !editing && activateOnCreate && savedBatch?.id) {
        const activateRes = await fetch("/api/v1/batches", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "status", batchId: savedBatch.id, status: "ACTIVE" }),
        });
        if (activateRes.ok) {
          const actData = await activateRes.json();
          savedBatch = actData.batch ?? { ...savedBatch, status: "ACTIVE" };
        }
      }

      setNotice(
        change
          ? "Batch status updated."
          : editing
          ? "Batch saved."
          : `Created batch ${savedBatch?.code ?? code}${activateOnCreate ? " (Active)" : ""}.`
      );
      if (!change && !editing && savedBatch) {
        setLastCreatedBatch(savedBatch);
      }
      setBatchModalOpen(false);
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
        title="Batches & Enrollments"
        description="Create cohorts, assign teachers, and enroll approved students in one streamlined flow."
        action={
          canManage ? (
            <button
              type="button"
              onClick={openNewBatchModal}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> New Batch
            </button>
          ) : undefined
        }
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
      {notice && (
        <AlertBanner tone="success">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{notice}</span>
            {lastCreatedBatch && (
              <button
                type="button"
                onClick={() => {
                  setEnrollBatch(lastCreatedBatch);
                  setLastCreatedBatch(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                <UserPlus className="h-3.5 w-3.5" /> Enroll Students in {lastCreatedBatch.code} →
              </button>
            )}
          </div>
        </AlertBanner>
      )}

      {live && <form className="flex flex-wrap items-center gap-2.5 text-xs" onSubmit={e => {
        e.preventDefault();
        setOffset(0);
        setSearch(String(new FormData(e.currentTarget).get("search") ?? "").trim());
      }}>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input name="search" aria-label="Find batches" placeholder="Search batches by code or name..." maxLength={160} className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs" />
        </div>
        <button className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-semibold hover:border-[var(--primary)]">Search</button>
        <button type="button" disabled={!offset} onClick={() => setOffset(offset - 100)} className="h-9 rounded-xl border border-[var(--border)] px-3 disabled:opacity-45">Previous</button>
        <span className="text-[var(--text-muted)] tabular-nums">Page {1 + offset / 100}</span>
        <button type="button" disabled={batches.length < 100} onClick={() => setOffset(offset + 100)} className="h-9 rounded-xl border border-[var(--border)] px-3 disabled:opacity-45">Next</button>
      </form>}

      {!batches.length ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--background)] p-8 text-center text-xs text-[var(--text-muted)]">
          <p>No batches created yet.</p>
          {canManage && (
            <button
              type="button"
              onClick={openNewBatchModal}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Create first batch
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {batches.map((batch) => {
            const courseTitle = courses.find((c) => c.id === (batch.courseId ?? batch.course_id))?.label;
            return (
              <div key={batch.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      {batch.code} · {batch.name}
                    </p>
                    <StatusBadge dot tone={batch.status === "ACTIVE" ? "success" : "neutral"}>
                      {batch.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    {courseTitle ? `${courseTitle} · ` : ""}
                    {batch.startDate ?? batch.start_date} – {batch.endDate ?? batch.end_date} ·{" "}
                    {(batch.organizationIds ?? []).length || 1} org(s) ·{" "}
                    {(batch.teacherIds ?? []).length || 1} teacher(s)
                  </p>
                </div>
                {canManage && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {["ACTIVE", "PLANNED"].includes(batch.status) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEnrollBatch(batch)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--primary)] px-3 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                      >
                        <UserPlus className="h-3.5 w-3.5" /> Enroll Students
                      </button>
                    )}
                    {live && ["ACTIVE", "PLANNED"].includes(batch.status) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => edit(batch)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                    )}
                    {live && transitions[batch.status]?.map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={busy}
                        onClick={() => void createBatch(undefined, { batchId: batch.id, status })}
                        className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-semibold text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--text-primary)]"
                      >
                        {status === "PLANNED" ? "Restore" : status === "ACTIVE" ? "Activate" : status === "ARCHIVED" ? "Archive" : "Complete"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT BATCH MODAL */}
      <Dialog
        open={batchModalOpen}
        onClose={() => !busy && setBatchModalOpen(false)}
        title={editing ? "Edit batch" : "Create new batch"}
        description="Assign a published course, active institutions, and teachers."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={createBatch} className="grid gap-4 sm:grid-cols-2">
          {!courses.length && (
            <div className="sm:col-span-2">
              <AlertBanner tone="warning">
                No published courses available yet. Publish a course in the <strong>Courses</strong> tab first.
              </AlertBanner>
            </div>
          )}
          {!organizations.length && (
            <div className="sm:col-span-2">
              <AlertBanner tone="warning">
                No active organizations available. Activate an organization in <strong>Organizations</strong> first.
              </AlertBanner>
            </div>
          )}
          {!teachers.length && (
            <div className="sm:col-span-2">
              <AlertBanner tone="warning">
                No active teachers found. Approve or invite a teacher in <strong>Users</strong> first.
              </AlertBanner>
            </div>
          )}

          <label className="acc-form-field sm:col-span-2">
            Published course
            <select
              required
              disabled={!!editing}
              value={courseId}
              onChange={(e) => {
                const nextId = e.target.value;
                setCourseId(nextId);
                const org = courses.find((c) => c.id === nextId)?.ownerId;
                setOrganizationIds(org ? [org] : []);
                if (!editing && nextId) suggestBatchDefaults(nextId);
              }}
            >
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
              placeholder="e.g. TOA-2026-B1"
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
              placeholder="e.g. Theory of Automata · Batch 1"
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
            <div className="max-h-36 space-y-1.5 overflow-y-auto">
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
            </div>
          </fieldset>
          <fieldset className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <legend className="px-1 text-xs font-semibold tabular-nums">
              Teachers ({teacherIds.length})
            </legend>
            <div className="max-h-36 space-y-1.5 overflow-y-auto">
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
            </div>
          </fieldset>

          {!editing && (
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] sm:col-span-2">
              <input
                type="checkbox"
                checked={activateOnCreate}
                onChange={(e) => setActivateOnCreate(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--primary)]"
              />
              Activate batch immediately (ready for classes &amp; student access)
            </label>
          )}

          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setBatchModalOpen(false)}
              className="h-10 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            <button
              disabled={busy || !courses.length || !organizations.length || !teachers.length}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
            >
              <CalendarDays className="h-4 w-4" /> {editing ? "Save batch" : "Create Batch"}
            </button>
          </div>
        </form>
      </Dialog>

      {/* BATCH-LOCKED ENROLL STUDENTS MODAL */}
      <Dialog
        open={Boolean(enrollBatch)}
        onClose={() => setEnrollBatch(null)}
        title={enrollBatch ? `Enroll students: ${enrollBatch.code}` : "Enroll students"}
        description="Select approved students from this batch's participating organizations."
        maxWidth="max-w-3xl"
      >
        {enrollBatch && (
          <EnrollmentManager
            fixedBatchId={enrollBatch.id}
            fixedBatchLabel={`${enrollBatch.code} · ${enrollBatch.name}`}
            onEnrolled={() => void load()}
          />
        )}
      </Dialog>
    </Card>
  );
}
