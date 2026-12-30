"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit3,
  Eye,
  FileText,
  Link as LinkIcon,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { AlertBanner, Card, StatusBadge } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { MarkdownReader } from "@/components/ui/MarkdownReader";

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

interface LectureMaterial {
  id: string;
  lectureId: string | null;
  resourceType: "FILE" | "URL" | "NOTE";
  resourceUrl: string | null;
  noteContent: string | null;
  category: string;
  description: string;
  publicationStatus: "DRAFT" | "PUBLISHED";
  allowDownload?: boolean;
  isArchived?: boolean;
  versions?: Array<{ fileName: string }>;
}

export function CurriculumEditor({
  courseId,
  courseTitle,
  courseStatus,
  canAuthor,
  canPublish,
  live,
  onCourseStatusChanged,
}: {
  courseId: string;
  courseTitle?: string;
  courseStatus?: string;
  canAuthor: boolean;
  canPublish: boolean;
  live: boolean;
  onCourseStatusChanged?: () => void;
}) {
  const [modules, setModules] = useState<Module[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [materials, setMaterials] = useState<LectureMaterial[]>([]);
  const [openModules, setOpenModules] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Module modal state
  const [moduleModalOpen, setModuleModalOpen] = useState(false);
  const [editingModule, setEditingModule] = useState("");
  const [moduleNumber, setModuleNumber] = useState(1);
  const [moduleTitle, setModuleTitle] = useState("");
  const [weekStart, setWeekStart] = useState(1);
  const [weekEnd, setWeekEnd] = useState(1);

  // Lecture modal state
  const [lectureModalOpen, setLectureModalOpen] = useState(false);
  const [editingLecture, setEditingLecture] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [lectureNumber, setLectureNumber] = useState(1);
  const [weekNumber, setWeekNumber] = useState(1);
  const [lectureTitle, setLectureTitle] = useState("");
  const [lectureVideoUrl, setLectureVideoUrl] = useState("");
  const [lectureContent, setLectureContent] = useState("");
  const [prior, setPrior] = useState("");
  const [lectureInitialFile, setLectureInitialFile] = useState<File | null>(null);
  const [lectureInitialAllowDownload, setLectureInitialAllowDownload] = useState(true);
  const [lecturePreviewMode, setLecturePreviewMode] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: "module"; id: string; label: string }
    | { kind: "lecture"; id: string; label: string }
    | { kind: "material"; id: string; label: string }
    | null
  >(null);

  // Material modal state (PPTX, PDF, MP4, Link, Note per lecture)
  const [materialLecture, setMaterialLecture] = useState<Lecture | null>(null);
  const [matType, setMatType] = useState<"FILE" | "URL" | "NOTE">("FILE");
  const [matCategory, setMatCategory] = useState("Lecture Slides (PPTX / PDF)");
  const [matDescription, setMatDescription] = useState("");
  const [matFile, setMatFile] = useState<File | null>(null);
  const [matUrl, setMatUrl] = useState("");
  const [matNote, setMatNote] = useState("");
  const [matAllowDownload, setMatAllowDownload] = useState(true);
  const [matPublishNow, setMatPublishNow] = useState(true);

  const load = useCallback(async () => {
    const [curRes, resRes] = await Promise.all([
      fetch(`/api/v1/curriculum?courseId=${encodeURIComponent(courseId)}`, { cache: "no-store" }),
      fetch(`/api/v1/resources?courseId=${encodeURIComponent(courseId)}`, { cache: "no-store" }).catch(() => null),
    ]);
    const data = await curRes.json();
    if (!curRes.ok) throw new Error(data.message ?? "Unable to load curriculum.");
    const nextModules: Module[] = (data.modules ?? []).map((item: Record<string, unknown>) => ({
      id: String(item.id),
      archived: !!item.archived_at,
      start: Number(item.week_start ?? 1),
      end: Number(item.week_end ?? item.week_start ?? 1),
      moduleNumber: Number(item.moduleNumber ?? item.module_number),
      title: String(item.title),
    }));
    const nextLectures: Lecture[] = (data.lectures ?? []).map((item: Record<string, unknown>) => ({
      id: String(item.id),
      moduleId: String(item.moduleId ?? item.module_id),
      content: String(item.content_markdown ?? item.contentMarkdown ?? ""),
      videoUrl: String(item.videoUrl ?? item.video_url ?? ""),
      prerequisite: String(item.prerequisite_lecture_id ?? ""),
      lectureNumber: Number(item.lectureNumber ?? item.lecture_number),
      weekNumber: Number(item.weekNumber ?? item.week_number),
      title: String(item.title),
      status: String(item.status),
    }));
    setModules(nextModules);
    setLectures(nextLectures);
    setOpenModules((prev) => {
      const next = { ...prev };
      for (const m of nextModules) {
        if (next[m.id] === undefined) next[m.id] = !m.archived;
      }
      return next;
    });
    if (resRes?.ok) {
      const resJson = await resRes.json().catch(() => null);
      if (Array.isArray(resJson?.resources)) {
        setMaterials(resJson.resources as LectureMaterial[]);
      }
    }
  }, [courseId]);

  useEffect(() => {
    load().catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Unable to load curriculum.")
    );
  }, [load]);

  const submitCurriculum = async (
    event: FormEvent | null,
    action: string,
    payload: Record<string, unknown>
  ) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/curriculum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, courseId, ...payload }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "Curriculum update failed.");
      await load();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Curriculum update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  function openNewModuleModal() {
    setError(null);
    setEditingModule("");
    setModuleNumber(Math.max(1, ...modules.map((m) => m.moduleNumber + 1)));
    setModuleTitle("");
    setWeekStart(1);
    setWeekEnd(1);
    setModuleModalOpen(true);
  }

  function openEditModuleModal(mod: Module) {
    setError(null);
    setEditingModule(mod.id);
    setModuleNumber(mod.moduleNumber);
    setModuleTitle(mod.title);
    setWeekStart(mod.start);
    setWeekEnd(mod.end);
    setModuleModalOpen(true);
  }

  function openNewLectureModal(targetModuleId?: string) {
    setError(null);
    setEditingLecture("");
    const activeMod = modules.find((m) => m.id === targetModuleId && !m.archived) ?? modules.find((m) => !m.archived);
    setModuleId(activeMod?.id ?? "");
    setLectureNumber(Math.max(1, ...lectures.map((l) => l.lectureNumber + 1)));
    setWeekNumber(activeMod?.start ?? 1);
    setLectureTitle("");
    setLectureVideoUrl("");
    setLectureContent("");
    setPrior("");
    setLectureInitialFile(null);
    setLectureInitialAllowDownload(true);
    setLectureModalOpen(true);
  }

  function detectCategoryForFile(fileName: string) {
    const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
    if (ext === "mp4" || ext === "webm" || ext === "mp3" || ext === "wav") return "Lecture Video (MP4 / WebM)";
    if (ext === "ipynb" || ext === "py" || ext === "json") return "Code & Notebook (.ipynb / .py)";
    if (ext === "csv" || ext === "xlsx" || ext === "zip") return "Dataset / Archive (.csv / .zip)";
    if (ext === "md" || ext === "txt" || ext === "docx") return "Reading & Notes";
    return "Lecture Slides (PPTX / PDF)";
  }

  function openEditLectureModal(lec: Lecture) {
    setError(null);
    setEditingLecture(lec.id);
    setModuleId(lec.moduleId);
    setLectureNumber(lec.lectureNumber);
    setWeekNumber(lec.weekNumber);
    setLectureTitle(lec.title);
    setLectureVideoUrl(lec.videoUrl);
    setLectureContent(lec.content);
    setPrior(lec.prerequisite);
    setLectureModalOpen(true);
  }

  async function submitMaterial(event: FormEvent) {
    event.preventDefault();
    if (!materialLecture) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let res: Response;
      if (matType === "FILE") {
        if (!matFile) throw new Error("Choose a file (.pptx, .pdf, .mp4, .ipynb, etc.).");
        const fd = new FormData();
        fd.set("action", "upload");
        fd.set("courseId", courseId);
        fd.set("entityType", "LECTURE");
        fd.set("entityId", materialLecture.id);
        fd.set("category", matCategory);
        fd.set("description", matDescription.trim() || matFile.name);
        fd.set("publicationStatus", matPublishNow ? "PUBLISHED" : "DRAFT");
        fd.set("allowDownload", String(matAllowDownload));
        fd.set("file", matFile);
        res = await fetch("/api/v1/resources", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/v1/resources", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: matType === "URL" ? "create_link" : "create_note",
            courseId,
            entityType: "LECTURE",
            entityId: materialLecture.id,
            category: matCategory,
            description: matDescription.trim() || (matType === "URL" ? "External link" : "Lecture note"),
            publicationStatus: matPublishNow ? "PUBLISHED" : "DRAFT",
            ...(matType === "URL" ? { url: matUrl.trim() } : { content: matNote.trim() }),
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? "Unable to attach material.");
      setMatFile(null);
      setMatDescription("");
      setMatUrl("");
      setMatNote("");
      setNotice("Material attached to lecture.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to attach material.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleDownloadable(mat: LectureMaterial) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/resources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_downloadable",
          resourceId: mat.id,
          allowDownload: mat.allowDownload === false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Unable to update download setting.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update download setting.");
    } finally {
      setBusy(false);
    }
  }

  async function publishCourseFromEditor() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, status: "PUBLISHED" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Unable to publish course.");
      setNotice("Course is now published and ready for batches.");
      if (live) window.dispatchEvent(new Event("courses-updated"));
      onCourseStatusChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to publish course.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteTarget() {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (deleteTarget.kind === "material") {
        const res = await fetch("/api/v1/resources", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", resourceId: deleteTarget.id }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? "Unable to delete material.");
        setNotice(`Deleted "${deleteTarget.label}".`);
        setDeleteTarget(null);
        await load();
      } else {
        const action = deleteTarget.kind === "module" ? "delete_module" : "delete_lecture";
        const payload = deleteTarget.kind === "module" ? { moduleId: deleteTarget.id } : { lectureId: deleteTarget.id };
        const res = await fetch("/api/v1/curriculum", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, courseId, ...payload }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? "Unable to delete item.");
        setNotice(`Deleted "${deleteTarget.label}".`);
        setDeleteTarget(null);
        await load();
        if (live) window.dispatchEvent(new Event("courses-updated"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  }

  const activeModules = modules.filter((m) => !m.archived);
  const publishedLecturesCount = lectures.filter((l) => {
    const mod = modules.find((m) => m.id === l.moduleId);
    return l.status === "PUBLISHED" && mod && !mod.archived;
  }).length;

  return (
    <Card className="space-y-4 bg-[var(--background)] p-4 sm:p-5">
      {courseStatus && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <StatusBadge dot tone={courseStatus === "PUBLISHED" ? "success" : "warning"}>
              {courseStatus === "PUBLISHED" ? "Published Course" : "Draft Course"}
            </StatusBadge>
            <span className="font-semibold text-[var(--text-primary)]">
              {courseTitle ?? "Selected course"}
            </span>
            <span className="text-[var(--text-muted)] tabular-nums">
              · {activeModules.length} active module{activeModules.length === 1 ? "" : "s"} · {publishedLecturesCount}/{lectures.length} lecture{lectures.length === 1 ? "" : "s"} published
            </span>
          </div>
          {courseStatus === "DRAFT" && canPublish && (
            publishedLecturesCount > 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void publishCourseFromEditor()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--success)] px-3.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Publish Course
              </button>
            ) : (
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Publish at least 1 lecture below to publish this course
              </span>
            )
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
            Curriculum · {modules.length} module{modules.length === 1 ? "" : "s"} · {lectures.length} lecture{lectures.length === 1 ? "" : "s"}
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Organize modules, sequential lectures, videos, slides (PPTX/PDF), and download permissions in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!canAuthor && !canPublish && <StatusBadge tone="neutral">Read-only</StatusBadge>}
          {canAuthor && (
            <>
              <button
                type="button"
                onClick={openNewModuleModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)]"
              >
                <Plus className="h-3.5 w-3.5 text-[var(--primary)]" /> Add Module
              </button>
              <button
                type="button"
                disabled={!activeModules.length}
                onClick={() => openNewLectureModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" /> Add Lecture
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

      {!modules.length ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--text-muted)]">
          <p>No modules in this course yet.</p>
          {canAuthor && (
            <button
              type="button"
              onClick={openNewModuleModal}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Create first module
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {modules.map((mod) => {
            const modLectures = lectures
              .filter((l) => l.moduleId === mod.id)
              .sort((a, b) => a.lectureNumber - b.lectureNumber);
            const isOpen = Boolean(openModules[mod.id]);

            return (
              <div
                key={mod.id}
                className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-muted)]/60 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setOpenModules((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))}
                    className="flex min-w-0 items-center gap-2.5 text-left"
                  >
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                        isOpen ? "" : "-rotate-90"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[var(--primary-accessible)]">
                          Module {String(mod.moduleNumber).padStart(2, "0")}
                        </span>
                        <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                          {mod.title}
                        </span>
                        {mod.archived && <StatusBadge tone="neutral">Archived</StatusBadge>}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        Weeks {mod.start}–{mod.end} · {modLectures.length} lecture{modLectures.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </button>

                  {canAuthor && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {live && !mod.archived && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            title="Move module up"
                            aria-label={`Move ${mod.title} up`}
                            onClick={() => void submitCurriculum(null, "reorder_module", { moduleId: mod.id, direction: "UP" })}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-45"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title="Move module down"
                            aria-label={`Move ${mod.title} down`}
                            onClick={() => void submitCurriculum(null, "reorder_module", { moduleId: mod.id, direction: "DOWN" })}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-45"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {!mod.archived && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openNewLectureModal(mod.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-2.5 text-[11px] font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-subtle)]"
                          >
                            <Plus className="h-3 w-3" /> Lecture
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditModuleModal(mod)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </button>
                        </>
                      )}
                      {live && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void submitCurriculum(
                                null,
                                mod.archived ? "restore_module" : "archive_module",
                                { moduleId: mod.id }
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            {mod.archived ? (
                              <><RotateCcw className="h-3 w-3" /> Restore</>
                            ) : (
                              <><Archive className="h-3 w-3" /> Archive</>
                            )}
                          </button>
                          {!modLectures.some((l) => l.status === "PUBLISHED") && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "module",
                                  id: mod.id,
                                  label: `Module ${mod.moduleNumber}: ${mod.title}`,
                                })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--danger)]/25 bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {isOpen && (
                  <div className="divide-y divide-[var(--border)]">
                    {modLectures.length === 0 ? (
                      <p className="px-4 py-4 text-xs text-[var(--text-muted)]">
                        No lectures in this module yet.
                      </p>
                    ) : (
                      modLectures.map((lecture) => {
                        const lecMats = materials.filter(
                          (m) => m.lectureId === lecture.id && !m.isArchived
                        );
                        return (
                          <div
                            key={lecture.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--background)]/60"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                                <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
                                  Lecture {lecture.lectureNumber}: {lecture.title}
                                </span>
                                {lecture.videoUrl && (
                                  <StatusBadge tone="brand">
                                    <Video className="mr-1 inline h-3 w-3" /> Video
                                  </StatusBadge>
                                )}
                                {lecMats.length > 0 && (
                                  <StatusBadge tone="neutral">
                                    {lecMats.length} material{lecMats.length === 1 ? "" : "s"}
                                  </StatusBadge>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                                Week {lecture.weekNumber}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge tone={lecture.status === "PUBLISHED" ? "success" : "neutral"}>
                                {lecture.status}
                              </StatusBadge>
                              {canAuthor && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setMaterialLecture(lecture)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                                >
                                  <Paperclip className="h-3 w-3 text-[var(--primary)]" /> Materials
                                </button>
                              )}
                              {live && canAuthor && (lecture.status !== "PUBLISHED" || canPublish) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => openEditLectureModal(lecture)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  <Edit3 className="h-3 w-3" /> Edit
                                </button>
                              )}
                              {canPublish && lecture.status === "DRAFT" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void submitCurriculum(null, "update_lecture_status", {
                                      lectureId: lecture.id,
                                      status: "PUBLISHED",
                                    })
                                  }
                                  className="inline-flex h-8 items-center rounded-lg bg-[var(--primary)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                                >
                                  Publish
                                </button>
                              )}
                              {live && canPublish && lecture.status === "PUBLISHED" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void submitCurriculum(null, "update_lecture_status", {
                                      lectureId: lecture.id,
                                      status: "DRAFT",
                                    })
                                  }
                                  className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  Unpublish
                                </button>
                              )}
                              {live && canAuthor && lecture.status === "DRAFT" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: "lecture",
                                      id: lecture.id,
                                      label: `Lecture ${lecture.lectureNumber}: ${lecture.title}`,
                                    })
                                  }
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--danger)]/25 bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ADD / EDIT MODULE MODAL */}
      <Dialog
        open={moduleModalOpen}
        onClose={() => !busy && setModuleModalOpen(false)}
        title={editingModule ? "Edit module" : "Add module"}
        description="Group sequential lectures into a course module."
      >
        <form
          onSubmit={async (e) => {
            const ok = await submitCurriculum(
              e,
              editingModule ? "edit_module" : "create_module",
              {
                moduleId: editingModule || undefined,
                moduleNumber,
                title: moduleTitle,
                weekStart,
                weekEnd,
              }
            );
            if (ok) setModuleModalOpen(false);
          }}
          className="space-y-3.5 text-xs"
        >
          <label className="acc-form-field">
            Module title
            <input
              required
              minLength={3}
              value={moduleTitle}
              onChange={(e) => setModuleTitle(e.target.value)}
              placeholder="e.g. Python Fundamentals"
            />
          </label>
          <div className="grid grid-cols-3 gap-3">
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
            <label className="acc-form-field">
              Week from
              <input
                type="number"
                min={1}
                required
                value={weekStart}
                onChange={(e) => setWeekStart(Number(e.target.value))}
              />
            </label>
            <label className="acc-form-field">
              Week to
              <input
                type="number"
                min={weekStart}
                required
                value={weekEnd}
                onChange={(e) => setWeekEnd(Number(e.target.value))}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setModuleModalOpen(false)}
              className="h-9 rounded-xl border border-[var(--border)] px-3.5 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-xl bg-[var(--primary)] px-4 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {busy ? "Saving…" : editingModule ? "Save module" : "Add Module"}
            </button>
          </div>
        </form>
      </Dialog>

      {/* ADD / EDIT LECTURE MODAL */}
      <Dialog
        open={lectureModalOpen}
        onClose={() => !busy && setLectureModalOpen(false)}
        maxWidth="max-w-2xl"
        title={editingLecture ? "Edit lecture" : "Add lecture"}
        description="Add lecture notes, video URL (YouTube, Vimeo, MP4), optional initial PPTX/PDF/MP4 file, and prerequisite ordering."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            setNotice(null);
            try {
              const res = await fetch("/api/v1/curriculum", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: editingLecture ? "edit_lecture" : "create_lecture",
                  courseId,
                  lectureId: editingLecture || undefined,
                  prerequisiteLectureId: prior || null,
                  moduleId,
                  lectureNumber,
                  weekNumber,
                  title: lectureTitle,
                  contentMarkdown: lectureContent,
                  videoUrl: lectureVideoUrl.trim() || null,
                  durationMinutes: editingLecture ? undefined : 180,
                }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.message ?? "Curriculum update failed.");

              const targetLectureId = editingLecture || data.lecture?.id;
              if (!editingLecture && lectureInitialFile && targetLectureId) {
                const fd = new FormData();
                fd.set("action", "upload");
                fd.set("courseId", courseId);
                fd.set("entityType", "LECTURE");
                fd.set("entityId", String(targetLectureId));
                fd.set("category", detectCategoryForFile(lectureInitialFile.name));
                fd.set("description", lectureInitialFile.name);
                fd.set("publicationStatus", "PUBLISHED");
                fd.set("allowDownload", String(lectureInitialAllowDownload));
                fd.set("file", lectureInitialFile);
                const upRes = await fetch("/api/v1/resources", { method: "POST", body: fd });
                if (!upRes.ok) {
                  const upErr = await upRes.json().catch(() => ({}));
                  setNotice(`Lecture created, but file upload failed: ${upErr.message ?? upErr.error ?? "Upload error"}`);
                }
              }
              await load();
              setLectureModalOpen(false);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Curriculum update failed.");
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-3.5 text-xs"
        >
          <label className="acc-form-field">
            Lecture title
            <input
              required
              minLength={3}
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              placeholder="e.g. Functions and Loops"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="acc-form-field sm:col-span-1">
              Module
              <select required value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
                {activeModules.map((item) => (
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
                required
                value={lectureNumber}
                onChange={(e) => setLectureNumber(Number(e.target.value))}
              />
            </label>
            <label className="acc-form-field">
              Week
              <input
                type="number"
                min={1}
                required
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
              />
            </label>
          </div>
          <label className="acc-form-field">
            Lecture video URL (optional · YouTube, Vimeo, or MP4)
            <input
              type="url"
              value={lectureVideoUrl}
              onChange={(e) => setLectureVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://.../lecture.mp4"
            />
          </label>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Lecture content (Markdown · min 20 characters to publish)
              </span>
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setLecturePreviewMode(false)}
                  className={`rounded-md px-2.5 py-1 ${!lecturePreviewMode ? "bg-[var(--surface)] text-[var(--primary-accessible)] shadow-xs" : "text-[var(--text-muted)]"}`}
                >
                  Write
                </button>
                <button
                  type="button"
                  onClick={() => setLecturePreviewMode(true)}
                  className={`rounded-md px-2.5 py-1 ${lecturePreviewMode ? "bg-[var(--surface)] text-[var(--primary-accessible)] shadow-xs" : "text-[var(--text-muted)]"}`}
                >
                  Preview as Student
                </button>
              </div>
            </div>

            {!lecturePreviewMode && (
              <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--background)] p-1.5 text-[11px] font-semibold">
                {[
                  { label: "H2", snippet: "\n## Section Heading\n" },
                  { label: "Bold", snippet: "**bold text**" },
                  { label: "List", snippet: "\n- Key point 1\n- Key point 2\n" },
                  { label: "Code", snippet: "\n```python\ndef example():\n    return True\n```\n" },
                  { label: "Table", snippet: "\n| Concept | Description |\n| --- | --- |\n| Item | Details |\n" },
                  { label: "Math", snippet: " $$\\Sigma = \\{0, 1\\}$$ " },
                  { label: "Image", snippet: "\n![Diagram](https://example.com/diagram.png)\n" },
                ].map((tool) => (
                  <button
                    key={tool.label}
                    type="button"
                    onClick={() => setLectureContent((prev) => `${prev}${tool.snippet}`)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  >
                    + {tool.label}
                  </button>
                ))}
              </div>
            )}

            {lecturePreviewMode ? (
              <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                {lectureContent.trim() ? (
                  <MarkdownReader content={lectureContent} />
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">Add Markdown content to preview how students will read it.</p>
                )}
              </div>
            ) : (
              <textarea
                required
                minLength={20}
                maxLength={50000}
                value={lectureContent}
                onChange={(e) => setLectureContent(e.target.value)}
                rows={6}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs"
              />
            )}
          </div>
          {!editingLecture && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  Attach initial slides or video (optional · PPTX, PDF, MP4)
                </span>
                <label className="flex items-center gap-1.5 text-[11px] font-medium">
                  <input
                    type="checkbox"
                    checked={lectureInitialAllowDownload}
                    onChange={(e) => setLectureInitialAllowDownload(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--primary)]"
                  />
                  Allow student download
                </label>
              </div>
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-3 py-2 hover:border-[var(--primary)]">
                <span className="truncate text-[var(--text-secondary)]">
                  {lectureInitialFile
                    ? `${lectureInitialFile.name} (${Math.max(1, Math.round(lectureInitialFile.size / 1024))} KB)`
                    : "Choose a .pptx, .pdf, .mp4, .ipynb, or .zip file (or add more later via Materials)"}
                </span>
                <span className="shrink-0 rounded-lg bg-[var(--primary-soft)] px-2.5 py-1 font-semibold text-[var(--primary-accessible)]">
                  Browse
                </span>
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.wav,.csv,.xlsx,.json,.zip,.py,.ipynb,.txt,.md"
                  onChange={(e) => setLectureInitialFile(e.currentTarget.files?.[0] ?? null)}
                />
              </label>
            </div>
          )}
          {live && (
            <label className="acc-form-field">
              Prerequisite lecture
              <select value={prior} onChange={(e) => setPrior(e.target.value)}>
                <option value="">Use course policy</option>
                {lectures
                  .filter((l) => l.id !== editingLecture && l.lectureNumber < lectureNumber)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setLectureModalOpen(false)}
              className="h-9 rounded-xl border border-[var(--border)] px-3.5 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !activeModules.length}
              className="h-9 rounded-xl bg-[var(--primary)] px-4 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              {busy ? "Saving…" : editingLecture ? "Save lecture" : "Add Lecture"}
            </button>
          </div>
        </form>
      </Dialog>

      {/* LECTURE MATERIALS MODAL (PPTX / PDF / MP4 / LINKS / NOTES + DOWNLOADABLE TOGGLE) */}
      <Dialog
        open={Boolean(materialLecture)}
        onClose={() => !busy && setMaterialLecture(null)}
        maxWidth="max-w-2xl"
        title={materialLecture ? `Materials: ${materialLecture.title}` : "Lecture materials"}
        description="Attach slides (PPTX, PDF), videos (MP4), external links, or notes and control whether students can download files."
      >
        {materialLecture && (
          <div className="space-y-4 text-xs">
            <form onSubmit={submitMaterial} className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "FILE", label: "Upload File (PPTX / PDF / MP4)", icon: <Upload className="h-3.5 w-3.5" /> },
                    { id: "URL", label: "Web / YouTube Link", icon: <LinkIcon className="h-3.5 w-3.5" /> },
                    { id: "NOTE", label: "Text Note", icon: <FileText className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMatType(opt.id);
                      if (opt.id === "URL") setMatCategory("External Reference");
                      else if (opt.id === "NOTE") setMatCategory("Reading & Notes");
                      else setMatCategory("Lecture Slides (PPTX / PDF)");
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold ${
                      matType === opt.id
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-accessible)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="acc-form-field">
                  Category
                  <select value={matCategory} onChange={(e) => setMatCategory(e.target.value)}>
                    <option value="Lecture Slides (PPTX / PDF)">Lecture Slides (PPTX / PDF)</option>
                    <option value="Lecture Video (MP4 / WebM)">Lecture Video (MP4 / WebM)</option>
                    <option value="Reading & Notes">Reading &amp; Notes</option>
                    <option value="Code & Notebook (.ipynb / .py)">Code &amp; Notebook (.ipynb / .py)</option>
                    <option value="Dataset / Archive (.csv / .zip)">Dataset / Archive (.csv / .zip)</option>
                    <option value="External Reference">External Reference</option>
                  </select>
                </label>
                <label className="acc-form-field">
                  Title / Description
                  <input
                    maxLength={200}
                    value={matDescription}
                    onChange={(e) => setMatDescription(e.target.value)}
                    placeholder="e.g. Week 1 Slides"
                  />
                </label>
              </div>

              {matType === "FILE" && (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 hover:border-[var(--primary)]">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--text-primary)]">
                      {matFile ? matFile.name : "Choose a file (.pptx, .pdf, .mp4, .webm, .docx, .ipynb, .zip)"}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {matFile
                        ? `${Math.max(1, Math.round(matFile.size / 1024))} KB selected`
                        : "Click to browse from your computer"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[var(--primary-soft)] px-3 py-1.5 font-semibold text-[var(--primary-accessible)]">
                    Browse file
                  </span>
                  <input
                    type="file"
                    required={!matFile}
                    className="hidden"
                    accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.wav,.csv,.xlsx,.json,.zip,.py,.ipynb,.txt,.md"
                    onChange={(e) => {
                      const picked = e.currentTarget.files?.[0] ?? null;
                      setMatFile(picked);
                      if (picked) {
                        setMatCategory(detectCategoryForFile(picked.name));
                        if (!matDescription.trim()) {
                          setMatDescription(picked.name.replace(/\.[^.]+$/, ""));
                        }
                      }
                    }}
                  />
                </label>
              )}

              {matType === "URL" && (
                <label className="acc-form-field">
                  External URL
                  <input
                    type="url"
                    required
                    value={matUrl}
                    onChange={(e) => setMatUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </label>
              )}

              {matType === "NOTE" && (
                <label className="acc-form-field">
                  Note content
                  <textarea
                    required
                    rows={3}
                    value={matNote}
                    onChange={(e) => setMatNote(e.target.value)}
                    placeholder="Write reading instructions or summary notes..."
                  />
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={matPublishNow}
                      onChange={(e) => setMatPublishNow(e.target.checked)}
                      className="h-4 w-4 accent-[var(--primary)]"
                    />
                    Publish immediately
                  </label>
                  {matType === "FILE" && (
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={matAllowDownload}
                        onChange={(e) => setMatAllowDownload(e.target.checked)}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      Allow student download
                    </label>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-xl bg-[var(--primary)] px-4 font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                >
                  {busy ? "Uploading…" : "Attach material"}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              <p className="font-bold text-[var(--text-primary)]">
                Attached to this lecture
              </p>
              <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                {materials
                  .filter((m) => m.lectureId === materialLecture.id && !m.isArchived)
                  .map((mat) => (
                    <div key={mat.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--text-primary)]">
                          {mat.description || mat.category}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {mat.resourceType} · {mat.publicationStatus}
                          {mat.resourceType === "FILE" &&
                            (mat.allowDownload === false ? " · View-only (no download)" : " · Downloadable")}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {mat.resourceType === "FILE" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleDownloadable(mat)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold hover:border-[var(--primary)]"
                          >
                            {mat.allowDownload === false ? (
                              <><Eye className="h-3 w-3" /> View-only</>
                            ) : (
                              <><Download className="h-3 w-3 text-[var(--primary)]" /> Downloadable</>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setDeleteTarget({
                              kind: "material",
                              id: mat.id,
                              label: mat.description || mat.category,
                            })
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--danger)]/25 bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </div>
                  ))}
                {materials.filter((m) => m.lectureId === materialLecture.id && !m.isArchived).length === 0 && (
                  <p className="p-4 text-center text-[var(--text-muted)]">
                    No files, links, or notes attached yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {/* PERMANENT DELETE CONFIRMATION */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !busy && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.kind ?? "item"} permanently?`}
        description="This action cannot be undone."
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[var(--text-secondary)]">
              You are about to permanently delete{" "}
              <span className="font-bold text-[var(--text-primary)]">{deleteTarget.label}</span>.
              {deleteTarget.kind === "module" && " Any draft lectures and attached materials inside this module will also be removed."}
              {deleteTarget.kind === "lecture" && " Any attached materials on this lecture will also be removed."}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-xl border border-[var(--border)] px-3.5 font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmDeleteTarget()}
                className="h-9 rounded-xl bg-[var(--danger)] px-4 font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Deleting…" : "Delete permanently"}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </Card>
  );
}
