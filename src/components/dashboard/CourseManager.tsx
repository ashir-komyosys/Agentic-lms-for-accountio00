"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BookOpen, Plus } from "lucide-react";
import { Card, StatusBadge } from "@/components/ui/primitives";
import { CurriculumEditor } from "@/components/dashboard/CurriculumEditor";

interface Course {
  id: string; slug: string; title: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  durationWeeks?: number; duration_weeks?: number;
  totalSessions?: number; total_sessions?: number;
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
    loadCourses().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Unable to load courses."));
  }, [loadCourses]);

  const createCourse = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/v1/courses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, description, durationWeeks, totalSessions, trainingHours, isFree: true, feeAmountPkr: 0 }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to create course.");
      setNotice(`Created ${data.course.title} as a draft.`); setTitle(""); setDescription(""); await loadCourses();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create course."); }
    finally { setBusy(false); }
  };

  const changeStatus = async (course: Course) => {
    setBusy(true); setError(null); setNotice(null);
    const status = course.status === "PUBLISHED" ? "ARCHIVED" : "PUBLISHED";
    try {
      const response = await fetch("/api/v1/courses", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseId: course.id, status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Unable to change course status.");
      setNotice(`${course.title} is now ${status.toLowerCase()}.`); await loadCourses();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to change course status."); }
    finally { setBusy(false); }
  };

  return <Card className="space-y-4 p-5">
    <div className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-[#EA5003]"/><div><h2 className="text-sm font-bold">Course Catalog</h2><p className="text-xs text-[var(--acc-text-secondary)]">Create drafts and publish or archive courses.</p></div></div>
    {isDemoMode && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Demo changes are saved locally in this development workspace.</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{notice}</p>}
    {canCreate && <form onSubmit={createCourse} className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold">Course title<input required minLength={3} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold">Duration (weeks)<input required type="number" min={1} max={520} value={durationWeeks} onChange={(e) => setDurationWeeks(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold sm:col-span-2">Description<textarea required minLength={10} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold">Sessions<input required type="number" min={1} max={2000} value={totalSessions} onChange={(e) => setTotalSessions(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <label className="text-xs font-semibold">Training hours<input required type="number" min={1} max={10000} value={trainingHours} onChange={(e) => setTrainingHours(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[var(--acc-border)] bg-[var(--acc-bg)] px-3 py-2 font-normal"/></label>
      <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#EA5003] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 sm:col-span-2"><Plus className="h-4 w-4"/>Create Draft Course</button>
    </form>}
    <div className="divide-y divide-[var(--acc-border)]">{courses.map((course) => <div key={course.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-xs font-semibold">{course.title}</p><p className="mt-1 text-[11px] text-[var(--acc-text-secondary)]">{course.slug} · {course.durationWeeks ?? course.duration_weeks} weeks · {course.totalSessions ?? course.total_sessions} sessions</p></div><div className="flex items-center gap-2"><StatusBadge tone={course.status === "PUBLISHED" ? "success" : "neutral"}>{course.status}</StatusBadge>{canCreate && <button type="button" onClick={() => setExpandedCourseId(expandedCourseId === course.id ? null : course.id)} className="rounded-lg border border-[var(--acc-border)] px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#EA5003]">{expandedCourseId === course.id ? "Hide curriculum" : "Manage curriculum"}</button>}{canPublish && course.status !== "ARCHIVED" && <button type="button" disabled={busy} onClick={() => changeStatus(course)} className="rounded-lg border border-[var(--acc-border)] px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#EA5003]">{course.status === "PUBLISHED" ? "Archive" : "Publish"}</button>}</div></div>{canCreate && expandedCourseId === course.id && <CurriculumEditor courseId={course.id} />}</div>)}</div>
  </Card>;
}
