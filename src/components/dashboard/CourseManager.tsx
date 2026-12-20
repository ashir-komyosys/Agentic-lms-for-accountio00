"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BookOpen, LayoutGrid, List, Plus, Search } from "lucide-react";
import {
  AlertBanner,
  Card,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import { CurriculumEditor } from "@/components/dashboard/CurriculumEditor";

interface Course {
  id: string;
  slug: string;
  title: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  durationWeeks?: number;
  duration_weeks?: number;
  totalSessions?: number;
  total_sessions?: number;
}

export function CourseManager({ isDemoMode = false }: { isDemoMode?: boolean }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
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

  const loadCourses = useCallback(async () => {
    setCanCreate(false);
    setCanPublish(false);
    setCourses([]);
    setExpandedCourseId(null);
    const response = await fetch("/api/v1/courses");
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load courses.");
    setCourses(data.courses ?? []);
    setCanCreate(data.canCreate === true);
    setCanPublish(data.canPublish === true);
  }, []);

  useEffect(() => {
    loadCourses().catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Unable to load courses.")
    );
  }, [loadCourses]);

  const createCourse = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          durationWeeks,
          totalSessions,
          trainingHours,
          isFree: true,
          feeAmountPkr: 0,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to create course.");
      setNotice(`Created ${data.course.title} as a draft.`);
      setTitle("");
      setDescription("");
      await loadCourses();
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
    const status = course.status === "PUBLISHED" ? "ARCHIVED" : "PUBLISHED";
    try {
      const response = await fetch("/api/v1/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: course.id, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to change course status.");
      setNotice(`${course.title} is now ${status.toLowerCase()}.`);
      await loadCourses();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to change course status.");
    } finally {
      setBusy(false);
    }
  };

  const filtered = courses.filter((item) =>
    `${item.title} ${item.slug} ${item.status}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Card className="space-y-5 p-5">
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

      {canCreate && (
        <form
          onSubmit={createCourse}
          className="grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 sm:grid-cols-2"
        >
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
            <Plus className="h-4 w-4" /> Create Draft Course
          </button>
        </form>
      )}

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
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {course.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                  {course.slug} · {course.durationWeeks ?? course.duration_weeks} weeks ·{" "}
                  {course.totalSessions ?? course.total_sessions} sessions
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={course.status === "PUBLISHED" ? "success" : "neutral"}
                >
                  {course.status}
                </StatusBadge>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCourseId(expandedCourseId === course.id ? null : course.id)
                    }
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]"
                  >
                    {expandedCourseId === course.id ? "Hide curriculum" : "Manage curriculum"}
                  </button>
                )}
                {canPublish && course.status !== "ARCHIVED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => changeStatus(course)}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--primary)]"
                  >
                    {course.status === "PUBLISHED" ? "Archive" : "Publish"}
                  </button>
                )}
              </div>
            </div>
            {canCreate && expandedCourseId === course.id && (
              <CurriculumEditor courseId={course.id} />
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
