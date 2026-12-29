"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Card, StatusBadge } from "@/components/ui/primitives";

interface Module {
  id: string;
  moduleNumber: number;
  archived: boolean;
  start: number;
  end: number;
  title: string;
}
interface Lecture {
  id: string;
  moduleId: string;
  lectureNumber: number;
  weekNumber: number;
  content: string;
  videoUrl: string;
  prerequisite: string;
  title: string;
  status: string;
}

export function CurriculumEditor({ courseId, canAuthor, canPublish, live }: { courseId: string; canAuthor: boolean; canPublish: boolean; live: boolean }) {
  const [modules, setModules] = useState<Module[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [moduleNumber, setModuleNumber] = useState(1);
  const [moduleTitle, setModuleTitle] = useState("");
  const [weekStart, setWeekStart] = useState(1);
  const [weekEnd, setWeekEnd] = useState(1);
  const [lectureNumber, setLectureNumber] = useState(1);
  const [lectureTitle, setLectureTitle] = useState("");
  const [lectureContent, setLectureContent] = useState("");
  const [lectureVideoUrl, setLectureVideoUrl] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [weekNumber, setWeekNumber] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [editingModule, setEditingModule] = useState("");
  const [editingLecture, setEditingLecture] = useState("");
  const [prior, setPrior] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/curriculum?courseId=${encodeURIComponent(courseId)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? "Unable to load curriculum.");
    const nextModules = (data.modules ?? []).map((item: Record<string, unknown>) => ({
      id: String(item.id),
      archived: !!item.archived_at,
      start: Number(item.week_start ?? 1), end: Number(item.week_end ?? item.week_start ?? 1),
      moduleNumber: Number(item.moduleNumber ?? item.module_number),
      title: String(item.title),
    }));
    const nextLectures = (data.lectures ?? []).map((item: Record<string, unknown>) => ({
      id: String(item.id),
      moduleId: String(item.moduleId ?? item.module_id),
      content: String(item.content_markdown ?? ""),
      videoUrl: String(item.videoUrl ?? item.video_url ?? ""),
      prerequisite: String(item.prerequisite_lecture_id ?? ""),
      lectureNumber: Number(item.lectureNumber ?? item.lecture_number),
      weekNumber: Number(item.weekNumber ?? item.week_number),
      title: String(item.title),
      status: String(item.status),
    }));
    setModules(nextModules);
    setLectures(nextLectures);
    setModuleNumber(Math.max(1, ...nextModules.map((item: Module) => item.moduleNumber + 1)));
    setLectureNumber(Math.max(1, ...nextLectures.map((item: Lecture) => item.lectureNumber + 1)));
    setModuleId(nextModules.find((m: Module) => !m.archived)?.id ?? "");
    setEditingModule(""); setEditingLecture(""); setPrior("");
    setModuleTitle(""); setLectureTitle(""); setLectureContent(""); setLectureVideoUrl("");
  }, [courseId]);

  useEffect(() => {
    load().catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Unable to load curriculum.")
    );
  }, [load]);

  const submit = async (event: FormEvent | null, action: string, payload: Record<string, unknown>) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, courseId, ...payload }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Curriculum update failed.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Curriculum update failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mt-3 space-y-4 bg-[var(--background)] p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
          Curriculum · {modules.length} modules · {lectures.length} lectures
        </h3>
        {!canAuthor && !canPublish && (
          <StatusBadge tone="neutral">Read-only</StatusBadge>
        )}
      </div>

      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}

      {canAuthor && <>
      {live && modules.map(m => <div className="flex flex-wrap items-center gap-3 text-xs" key={m.id}>
        <strong>{m.moduleNumber}. {m.title}</strong>
        {!m.archived && <button disabled={busy} onClick={() => {
          setEditingModule(m.id); setModuleTitle(m.title); setModuleNumber(m.moduleNumber); setWeekStart(m.start); setWeekEnd(m.end);
        }}>Edit module</button>}
        <button disabled={busy} onClick={() => submit(null, m.archived ? "restore_module" : "archive_module", {moduleId:m.id})}>
          {m.archived ? "Restore module" : "Archive module"}
        </button>
      </div>)}
      <form
        onSubmit={(event) =>
          submit(event, editingModule ? "edit_module" : "create_module", { moduleId: editingModule || undefined, moduleNumber, title: moduleTitle, weekStart, weekEnd })
        }
        className="grid gap-2.5 sm:grid-cols-4"
      >
        <label className="acc-form-field">
          Module #
          <input
            type="number"
            min={1}
            required
            value={moduleNumber}
            onChange={(e) => setModuleNumber(Number(e.target.value))}
          />
        </label>
        <label className="acc-form-field sm:col-span-2">
          Module title
          <input
            required
            minLength={3}
            value={moduleTitle}
            onChange={(e) => setModuleTitle(e.target.value)}
            placeholder="e.g. Python Fundamentals"
          />
        </label>
        <div className="flex items-end">
          <button
            disabled={busy}
            className="h-[42px] w-full rounded-xl bg-[var(--primary)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            {editingModule ? "Save module" : "Add Module"}
          </button>
        </div>
        <label className="acc-form-field">
          Week from
          <input
            type="number"
            min={1}
            value={weekStart}
            onChange={(e) => setWeekStart(Number(e.target.value))}
          />
        </label>
        <label className="acc-form-field">
          Week to
          <input
            type="number"
            min={weekStart}
            value={weekEnd}
            onChange={(e) => setWeekEnd(Number(e.target.value))}
          />
        </label>
      </form>

      <form
        onSubmit={(event) =>
          submit(event, editingLecture ? "edit_lecture" : "create_lecture", {
            lectureId: editingLecture || undefined,
            prerequisiteLectureId: prior || null,
            moduleId,
            lectureNumber,
            weekNumber,
            title: lectureTitle,
            contentMarkdown: lectureContent,
            videoUrl: lectureVideoUrl.trim() || null,
            durationMinutes: editingLecture ? undefined : 180,
          })
        }
        className="grid gap-2.5 border-t border-[var(--border)] pt-4 sm:grid-cols-5"
      >
        <label className="acc-form-field sm:col-span-2">
          Module
          <select required value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
            {modules.filter(m => !m.archived).map((item) => (
              <option key={item.id} value={item.id}>
                {item.moduleNumber}. {item.title}
              </option>
            ))}
          </select>
        </label>
        <label className="acc-form-field">
          Lecture #
          <input
            type="number"
            min={1}
            value={lectureNumber}
            onChange={(e) => setLectureNumber(Number(e.target.value))}
          />
        </label>
        <label className="acc-form-field">
          Week
          <input
            type="number"
            min={1}
            value={weekNumber}
            onChange={(e) => setWeekNumber(Number(e.target.value))}
          />
        </label>
        <div className="flex items-end">
          <button
            disabled={busy || !modules.length}
            className="h-[42px] w-full rounded-xl bg-[var(--primary)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            {editingLecture ? "Save lecture" : "Add Lecture"}
          </button>
        </div>
        <label className="acc-form-field sm:col-span-2">
          Lecture title
          <input
            required
            minLength={3}
            value={lectureTitle}
            onChange={(e) => setLectureTitle(e.target.value)}
            placeholder="e.g. Functions and Loops"
          />
        </label>
        <label className="acc-form-field sm:col-span-5">
          Lecture video URL (optional · YouTube, Vimeo, or MP4)
          <input
            type="url"
            value={lectureVideoUrl}
            onChange={(e) => setLectureVideoUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... or https://.../lecture.mp4"
          />
        </label>
        <label className="acc-form-field sm:col-span-5">
          Lecture content (Markdown; at least 20 characters to publish)
          <textarea
            required
            minLength={20}
            maxLength={50000}
            value={lectureContent}
            onChange={(e) => setLectureContent(e.target.value)}
            rows={4}
          />
        </label>
        {live && <p className="text-[11px] text-[var(--text-muted)] sm:col-span-5">
          Need to attach PPTX slides, PDFs, or downloadable files to a lecture? Upload them under{" "}
          <a href="/dashboard/super-admin/resources" className="font-semibold text-[var(--primary-accessible)] underline">
            Academics → Resources
          </a>{" "}
          and target this lecture — they will appear automatically inside the student&apos;s lecture view.
        </p>}
        {live && <label className="acc-form-field sm:col-span-3">Prerequisite
          <select value={prior} onChange={e=>setPrior(e.target.value)}>
            <option value="">Use course policy</option>
            {lectures.filter(l=>l.id!==editingLecture && l.lectureNumber<lectureNumber).map(l=>
              <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </label>}
      </form>
      {(editingModule || editingLecture) && <button disabled={busy} className="text-xs" onClick={() => load().catch(()=>setError("Unable to reload."))}>Cancel editing</button>}
      </>}

      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-2">
        {lectures.map((lecture) => (
          <div key={lecture.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <p className="text-xs font-medium text-[var(--text-primary)] tabular-nums">
              Lecture {lecture.lectureNumber} · {lecture.title}
            </p>
            <div className="flex items-center gap-2.5">
              {lecture.videoUrl && <StatusBadge tone="brand">Video</StatusBadge>}
              <StatusBadge tone={lecture.status === "PUBLISHED" ? "success" : "neutral"}>
                {lecture.status}
              </StatusBadge>
              {live && canAuthor && (lecture.status !== "PUBLISHED" || canPublish) && <button className="text-xs" disabled={busy}
                onClick={() => {setEditingLecture(lecture.id);setModuleId(lecture.moduleId);setLectureNumber(lecture.lectureNumber);
                  setLectureTitle(lecture.title);setLectureContent(lecture.content);setLectureVideoUrl(lecture.videoUrl);setWeekNumber(lecture.weekNumber);setPrior(lecture.prerequisite);}}>Edit lecture</button>}
              {canPublish && (live || lecture.status !== "PUBLISHED") && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submit(null, "update_lecture_status", {lectureId: lecture.id, status: lecture.status === "PUBLISHED" ? "ARCHIVED" : "PUBLISHED"})}
                  className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                >
                  {lecture.status === "PUBLISHED" ? "Archive" : "Publish"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
