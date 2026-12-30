"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BookOpen, ImagePlus, LayoutGrid, List, Plus, Search } from "lucide-react";
import {
  AlertBanner,
  Card,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { CurriculumEditor } from "@/components/dashboard/CurriculumEditor";

import type { CourseScope } from "@/lib/supabase/academic";

interface Course extends Partial<CourseScope> {
  description: string;
  cover_image_url?: string | null;
  coverImageUrl?: string | null;
  training_hours?: number;
  is_free?: boolean;
  fee_amount_pkr?: number;
  id: string;
  slug: string;
  title: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  durationWeeks?: number;
  duration_weeks?: number;
  totalSessions?: number;
  total_sessions?: number;
}

export function CourseManager({
  isDemoMode = false,
  formOnly = false,
  initialCourse = null,
  onSaved,
}: {
  isDemoMode?: boolean;
  formOnly?: boolean;
  initialCourse?: Course | null;
  onSaved?: () => void;
}) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);
  const [durationWeeks, setDurationWeeks] = useState(24);
  const [totalSessions, setTotalSessions] = useState(48);
  const [trainingHours, setTrainingHours] = useState(144);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  const [owners, setOwners] = useState<{ id: string; name: string }[]>([]);
  const [global, setGlobal] = useState(false);
  const [owner, setOwner] = useState("");
  const [edit, setEdit] = useState<Course | null>(null);
  const [source, setSource] = useState<Course | null>(null);
  const [filter, setFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [term, setTerm] = useState("");
  useEffect(() => {
    if (isDemoMode) return;
    const timer = setTimeout(() => { setTerm(search); setOffset(0); }, 250);
    return () => clearTimeout(timer);
  }, [search, isDemoMode]);

  const loadCourses = useCallback(async (signal?: AbortSignal) => {
    setCanCreate(false);
    setCanPublish(false);
    setCourses([]);
    setExpandedCourseId(null);
    const params = new URLSearchParams({ offset: String(offset), search: term });
    if (filter) params.set("status", filter);
    const response = await fetch(isDemoMode ? "/api/v1/courses" : "/api/v1/courses?" + params, { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load courses.");
    if (signal?.aborted) return;
    setOwners(data.owners ?? []);
    setGlobal(data.canCreateGlobal === true);
    setMore(data.hasMore === true);
    setError(null);
    setCourses(data.courses ?? []);
    setCanCreate(data.canCreate === true);
    setCanPublish(data.canPublish === true);
  }, [filter, term, offset, isDemoMode]);

  useEffect(() => {
    const controller = new AbortController();
    loadCourses(controller.signal).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Unable to load courses.");
    });
    return () => controller.abort();
  }, [loadCourses]);

  const fill = useCallback((item: Course | null, copy = false) => {
    setEdit(copy ? null : item);
    setSource(copy ? item : null);
    setOwner("");
    setTitle(item?.title ?? "");
    setDescription(item?.description ?? "");
    setCoverImageUrl(item?.coverImageUrl ?? item?.cover_image_url ?? "");
    setDurationWeeks(item?.durationWeeks ?? item?.duration_weeks ?? 24);
    setTotalSessions(item?.totalSessions ?? item?.total_sessions ?? 48);
    setTrainingHours(item?.training_hours ?? 144);
    if (!formOnly) {
      document.getElementById("course-form")?.scrollIntoView({ block: "center" });
    }
  }, [formOnly]);

  useEffect(() => {
    if (formOnly) {
      fill(initialCourse ?? null);
    }
  }, [formOnly, initialCourse, fill]);

  const createCourse = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/courses", {
        method: edit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          coverImageUrl: coverImageUrl.trim() || null,
          durationWeeks,
          totalSessions,
          trainingHours,
          ...(edit ? { courseId: edit.id } : {
            ownerOrganizationId: owner || null, sourceCourseId: source?.id,
            isFree: source?.is_free ?? true, feeAmountPkr: source?.fee_amount_pkr ?? 0,
          }),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to create course.");
      setNotice(edit ? "Course details saved." : `Created ${data.course.title} as a draft.`);
      fill(null);
      if (!isDemoMode) window.dispatchEvent(new Event("courses-updated"));
      await loadCourses();
      onSaved?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create course.");
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (course: Course) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const status = course.status === "ARCHIVED" ? "RESTORE" : course.status === "PUBLISHED" ? "ARCHIVED" : "PUBLISHED";
    try {
      const response = await fetch("/api/v1/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: course.id, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to change course status.");
      setNotice(`${course.title} is now ${data.course.status.toLowerCase()}.`);
      if (!isDemoMode) window.dispatchEvent(new Event("courses-updated"));
      await loadCourses();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change course status.");
    } finally {
      setBusy(false);
    }
  };

  const filtered = !isDemoMode ? courses : courses.filter((item) =>
    `${item.title} ${item.slug} ${item.status}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Card className={formOnly ? "space-y-4 border-0 p-0 shadow-none" : "space-y-5 p-5"}>
      {!formOnly && (
      <SectionHeader
        icon={<BookOpen className="h-4 w-4" />}
        title="Course Catalog"
        description="Create draft courses, build module and lecture curriculums, and publish or archive programs."
        action={
          <div className="flex items-center gap-2">
            <label className="relative hidden sm:block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter courses…"
                aria-label="Filter courses"
                className="h-9 rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs"
              />
            </label>
            <div className="flex rounded-xl border border-[var(--border)] bg-[var(--background)] p-0.5">
              <button
                type="button"
                aria-label="List view"
                onClick={() => setViewMode("list")}
                className={`rounded-lg p-1.5 ${
                  viewMode === "list"
                    ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setViewMode("grid")}
                className={`rounded-lg p-1.5 ${
                  viewMode === "grid"
                    ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        }
      />
      )}

      {!formOnly && !canCreate && !error && courses.length > 0 && (
        <AlertBanner tone="info">
          Read-only view: Course creation and curriculum editing are managed by Super Admin. Expand any course below to inspect its published modules and lectures.
        </AlertBanner>
      )}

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

      {!formOnly && !isDemoMode && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select aria-label="Course status" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2" value={filter} onChange={e => { setOffset(0); setFilter(e.target.value); }}>
            <option value="">Current courses</option>
            {["DRAFT","PUBLISHED","SCHEDULED","ARCHIVED"].map(s => <option key={s}>{s}</option>)}
          </select>
          {offset > 0 && <button onClick={() => setOffset(offset-50)}>Previous</button>}
          {more && <button onClick={() => setOffset(offset+50)}>Next</button>}
        </div>
      )}
      {(canCreate || edit) && (
        <form id="course-form"
          onSubmit={createCourse}
          className="grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:grid-cols-2"
        >
          {!isDemoMode && !edit && (
            <label className="acc-form-field sm:col-span-2">
              {source ? "Institution receiving the curriculum copy" : "Course owner"}
              <select required={!global || !!source} value={owner} onChange={e => setOwner(e.target.value)}>
                <option value="">{global && !source ? "Accountio · Global" : "Select institution"}</option>
                {owners.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          )}
          <label className="acc-form-field">
            Course title
            <input
              required
              minLength={3}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Applied AI & Machine Learning"
            />
          </label>
          <label className="acc-form-field">
            Duration (weeks)
            <input
              required
              type="number"
              min={1}
              max={520}
              value={durationWeeks}
              onChange={(e) => setDurationWeeks(Number(e.target.value))}
            />
          </label>
          <label className="acc-form-field sm:col-span-2">
            Description
            <textarea
              required
              minLength={10}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Describe program goals, prerequisites, and practical projects."
            />
          </label>
          <div className="acc-form-field sm:col-span-2">
            <span>Course cover image (optional · PNG, JPG, WEBP up to 5 MB)</span>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]">
                <ImagePlus className="h-3.5 w-3.5 text-[var(--primary)]" />
                <span>{uploadingCover ? "Uploading…" : "Upload cover"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={uploadingCover}
                  onChange={async (e) => {
                    const file = e.currentTarget.files?.[0];
                    if (!file) return;
                    setUploadingCover(true);
                    setError(null);
                    try {
                      const fd = new FormData();
                      fd.set("file", file);
                      const res = await fetch("/api/v1/courses/cover", { method: "POST", body: fd });
                      const json = await res.json();
                      if (!res.ok) throw new Error(json.message ?? "Unable to upload cover image.");
                      setCoverImageUrl(String(json.url ?? ""));
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Unable to upload cover image.");
                    } finally {
                      setUploadingCover(false);
                    }
                  }}
                />
              </label>
              <input
                type="url"
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                placeholder="Or paste cover image URL (https://...)"
                className="h-10 min-w-[220px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
              />
              {coverImageUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={coverImageUrl}
                    alt="Course cover preview"
                    className="h-10 w-16 rounded-lg border border-[var(--border)] object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setCoverImageUrl("")}
                    className="text-[11px] font-semibold text-[var(--danger)] hover:underline"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          </div>
          <label className="acc-form-field">
            Sessions
            <input
              required
              type="number"
              min={1}
              max={2000}
              value={totalSessions}
              onChange={(e) => setTotalSessions(Number(e.target.value))}
            />
          </label>
          <label className="acc-form-field">
            Training hours
            <input
              required
              type="number"
              min={1}
              max={10000}
              value={trainingHours}
              onChange={(e) => setTrainingHours(Number(e.target.value))}
            />
          </label>
          <button
            disabled={busy}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60 sm:col-span-2"
          >
            <Plus className="h-4 w-4" /> {edit ? "Save course" : source ? "Create independent draft copy" : "Create Draft Course"}
          </button>
          {(edit || source) && <button type="button" className="text-xs" onClick={() => fill(null)}>Cancel</button>}
        </form>
      )}

      {!formOnly && (
      <div
        className={
          viewMode === "grid"
            ? "grid gap-3 sm:grid-cols-2"
            : "divide-y divide-[var(--border)]"
        }
      >
        {filtered.map((course) => (
          <div
            key={course.id}
            className={
              viewMode === "grid"
                ? "rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
                : "py-3.5"
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {(course.coverImageUrl || course.cover_image_url) ? (
                  <img
                    src={course.coverImageUrl ?? course.cover_image_url ?? ""}
                    alt={`${course.title} cover`}
                    className="h-12 w-18 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                    <BookOpen className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {course.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                  {!isDemoMode && (course.ownerName ?? "Accountio")} · {course.slug} · {course.durationWeeks ?? course.duration_weeks} weeks ·{" "}
                  {course.totalSessions ?? course.total_sessions} sessions
                </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={course.status === "PUBLISHED" ? "success" : "neutral"}
                >
                  {course.status}
                </StatusBadge>
                {course.canEdit && course.status !== "ARCHIVED" && <button type="button" className="text-xs font-semibold text-[var(--primary-accessible)]" onClick={() => fill(course)}>Edit details</button>}
                {global && owners.length > 0 && course.status === "PUBLISHED" && !course.owner_organization_id &&
                  <button type="button" className="text-xs font-semibold" onClick={() => fill(course,true)}>Copy to institution</button>}
                {course.status !== "ARCHIVED" && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCourseId(expandedCourseId === course.id ? null : course.id)
                    }
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]"
                  >
                    {expandedCourseId === course.id
                      ? "Hide curriculum"
                      : (course.canAuthor ?? canCreate) || course.canPublish
                      ? "Manage curriculum"
                      : "View curriculum"}
                  </button>
                )}
                {(course.canPublish ?? canPublish) && (!isDemoMode || course.status !== "ARCHIVED") && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => changeStatus(course)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]"
                  >
                    {course.status === "ARCHIVED" ? "Restore draft" : course.status === "PUBLISHED" ? "Archive" : "Publish"}
                  </button>
                )}
              </div>
            </div>
            {expandedCourseId === course.id && (
              <CurriculumEditor courseId={course.id} canAuthor={course.canAuthor ?? canCreate} canPublish={course.canPublish ?? canPublish} live={!isDemoMode} />
            )}
          </div>
        ))}
      </div>
      )}
    </Card>
  );
}
