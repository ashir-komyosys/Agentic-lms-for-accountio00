"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  LockKeyhole,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PlayCircle,
  RotateCw,
  StickyNote,
} from "lucide-react";
import {
  AlertBanner,
  Card,
  ProgressBar,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { MarkdownReader } from "@/components/ui/MarkdownReader";
import { cn } from "@/lib/utils";

type LectureResource = {
  id: string;
  title: string;
  resourceType: "FILE" | "URL" | "NOTE";
  resourceUrl?: string | null;
  noteContent?: string | null;
  allowDownload?: boolean;
  fileName?: string | null;
  mimeType?: string | null;
};

type Lecture = {
  id: string;
  lectureNumber: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  videoUrl?: string;
  resources?: LectureResource[];
  durationMinutes: number;
  status: string;
  unlocked: boolean;
  completed: boolean;
  activityCompleted?: boolean;
  requirements?: string[];
  lockReasons: string[];
  mandatoryAssignmentCount: number;
  mandatoryQuizCount: number;
};

type Course = {
  enrollmentId?: string;
  nextLectureId?: string;
  id: string;
  title: string;
  description: string;
  coverImageUrl?: string | null;
  batchName: string;
  modules: Array<{ id: string; moduleNumber: number; title: string; lectures: Lecture[] }>;
};

function resolveVideoEmbed(raw?: string): { kind: "iframe" | "video" | "link"; src: string } | null {
  const url = (raw ?? "").trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = parsed.searchParams.get("v");
      if (id) return { kind: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(id)}` };
      if (parsed.pathname.startsWith("/embed/")) return { kind: "iframe", src: url };
    }
    if (host === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      if (id) return { kind: "iframe", src: `https://www.youtube.com/embed/${encodeURIComponent(id)}` };
    }
    if (host === "vimeo.com") {
      const id = parsed.pathname.slice(1).split("/")[0];
      if (id && /^\d+$/.test(id)) return { kind: "iframe", src: `https://player.vimeo.com/video/${id}` };
    }
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(parsed.pathname)) {
      return { kind: "video", src: url };
    }
    return { kind: "link", src: url };
  } catch {
    return null;
  }
}

const LEARNING_PATH_CACHE_TTL_MS = 60_000;
let learningPathCache: { courses: Course[]; fetchedAt: number } | null = null;

export function LearningPathWorkspace() {
  const hasFreshInit = Boolean(
    learningPathCache && Date.now() - learningPathCache.fetchedAt < LEARNING_PATH_CACHE_TTL_MS
  );
  const [courses, setCourses] = useState<Course[]>(hasFreshInit ? learningPathCache!.courses : []);
  const [selectedCourseId, setSelectedCourseId] = useState(() => {
    if (typeof window !== "undefined") {
      const fromUrl = new URLSearchParams(window.location.search).get("courseId");
      if (fromUrl) return fromUrl;
    }
    if (hasFreshInit && learningPathCache?.courses[0]) {
      return learningPathCache.courses[0].enrollmentId ?? learningPathCache.courses[0].id ?? "";
    }
    return "";
  });
  const [selectedLectureId, setSelectedLectureId] = useState(() =>
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("lectureId") ?? ""
  );
  const [lessonTab, setLessonTab] = useState<"lesson" | "materials">("lesson");
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [requirementsOpen, setRequirementsOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [activeNote, setActiveNote] = useState<LectureResource | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!hasFreshInit);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (bypassCache = false) => {
    const fresh =
      !bypassCache &&
      learningPathCache &&
      Date.now() - learningPathCache.fetchedAt < LEARNING_PATH_CACHE_TTL_MS;
    if (!fresh) setLoading(true);
    try {
      const response = await fetch("/api/v1/learning-path", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Could not load your learning path.");
      }
      const nextCourses = data.courses as Course[];
      learningPathCache = { courses: nextCourses, fetchedAt: Date.now() };
      setCourses(nextCourses);
      setSelectedCourseId((current) => {
        const match =
          nextCourses.find((c) => c.enrollmentId === current || c.id === current) ?? nextCourses[0];
        return match?.enrollmentId ?? match?.id ?? "";
      });
      setSelectedLectureId((current) =>
        nextCourses
          .flatMap((course) => course.modules.flatMap((module) => module.lectures))
          .some((lecture) => lecture.id === current)
          ? current
          : ""
      );
      setMessage("");
    } catch (error) {
      setCourses([]);
      setMessage(
        error instanceof Error ? error.message : "Could not load your learning path."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!focusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode]);

  const course = courses.find((item) => (item.enrollmentId ?? item.id) === selectedCourseId);
  const lectures = useMemo(
    () => course?.modules.flatMap((module) => module.lectures) ?? [],
    [course]
  );
  const selected =
    lectures.find((lecture) => lecture.unlocked && lecture.id === selectedLectureId) ??
    lectures.find((lecture) => lecture.unlocked && lecture.id === course?.nextLectureId) ??
    lectures.find((lecture) => lecture.unlocked) ??
    null;

  const selectedModule = useMemo(
    () =>
      course?.modules.find((m) => m.lectures.some((l) => l.id === selected?.id)) ??
      course?.modules[0] ??
      null,
    [course, selected]
  );

  const selectedIdx = selected ? lectures.findIndex((l) => l.id === selected.id) : -1;
  const previousLecture = selectedIdx > 0 ? lectures[selectedIdx - 1] : null;
  const nextLecture =
    selectedIdx >= 0 && selectedIdx < lectures.length - 1 ? lectures[selectedIdx + 1] : null;

  const doneCount = lectures.filter((lecture) => lecture.completed).length;
  const completion = lectures.length ? Math.round((doneCount / lectures.length) * 100) : 0;

  async function completeActivity() {
    if (!selected) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/learning-path", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete_activity",
          lectureId: selected.id,
          enrollmentId: course?.enrollmentId,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Could not record lecture completion.");
      }
      setMessage("Lecture activity completed. Your next steps have been updated.");
      await load(true);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not record lecture completion."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Compact Course Banner */}
      {course && (
        <Card className="border-[var(--primary)]/20 bg-gradient-to-r from-[var(--primary-soft)] via-[var(--surface)] to-[var(--surface)] p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              {course.coverImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={course.coverImageUrl}
                  alt={`${course.title} cover`}
                  className="h-14 w-20 shrink-0 rounded-xl border border-[var(--border)] object-cover"
                />
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                  <BookOpen className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                {courses.length > 1 ? (
                  <select
                    aria-label="Select enrolled course"
                    value={selectedCourseId}
                    onChange={(event) => {
                      setSelectedCourseId(event.target.value);
                      setSelectedLectureId("");
                    }}
                    className="h-9 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--text-primary)]"
                  >
                    {courses.map((item) => (
                      <option key={item.enrollmentId ?? item.id} value={item.enrollmentId ?? item.id}>
                        {item.title} · {item.batchName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-[var(--text-primary)]">
                      {course.title}
                    </h2>
                    <StatusBadge tone="brand">{course.batchName}</StatusBadge>
                  </div>
                )}
                <div className="flex items-center gap-3">
                  <div className="max-w-xs flex-1">
                    <ProgressBar value={completion} />
                  </div>
                  <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                    {doneCount} of {lectures.length} lesson{lectures.length === 1 ? "" : "s"} ({completion}%)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileOutlineOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold xl:hidden"
              >
                <Layers className="h-3.5 w-3.5 text-[var(--primary)]" />
                Outline
              </button>
              <button
                type="button"
                onClick={() => setOutlineOpen((v) => !v)}
                title={outlineOpen ? "Hide course outline" : "Show course outline"}
                className="hidden h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold hover:border-[var(--primary)] xl:inline-flex"
              >
                {outlineOpen ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
                Outline
              </button>
              <button
                type="button"
                onClick={() => setRequirementsOpen((v) => !v)}
                title={requirementsOpen ? "Hide requirements panel" : "Show requirements panel"}
                className="hidden h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold hover:border-[var(--primary)] xl:inline-flex"
              >
                {requirementsOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
                Checklist
              </button>
              <button
                type="button"
                onClick={() => setFocusMode((v) => !v)}
                title={focusMode ? "Exit focus reading mode" : "Fullscreen focus reading mode"}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold hover:border-[var(--primary)]"
              >
                {focusMode ? <Minimize2 className="h-3.5 w-3.5 text-[var(--primary)]" /> : <Maximize2 className="h-3.5 w-3.5 text-[var(--primary)]" />}
                {focusMode ? "Exit focus" : "Focus mode"}
              </button>
              <button
                type="button"
                onClick={() => void load(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold hover:bg-[var(--surface-muted)]"
              >
                <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
              </button>
            </div>
          </div>
        </Card>
      )}

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {loading ? (
        <div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)_240px]">
          <SkeletonBlock className="h-96 w-full" />
          <SkeletonBlock className="h-96 w-full" />
          <SkeletonBlock className="h-96 w-full" />
        </div>
      ) : !course ? (
        <Card className="p-10 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-[var(--primary)]" />
          <h2 className="mt-3 text-base font-bold">No active course enrollment</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            An active course enrollment will appear here when your organization adds you to a batch.
          </p>
        </Card>
      ) : (
        <div
          className={cn(
            "grid gap-5 xl:items-start",
            focusMode
              ? "grid-cols-1"
              : outlineOpen && requirementsOpen
              ? "xl:grid-cols-[248px_minmax(0,1fr)_248px]"
              : outlineOpen
              ? "xl:grid-cols-[248px_minmax(0,1fr)]"
              : requirementsOpen
              ? "xl:grid-cols-[minmax(0,1fr)_248px]"
              : "grid-cols-1"
          )}
        >
          {/* LEFT: Course Outline */}
          {!focusMode && (
          <Card className={cn("p-4", !mobileOutlineOpen && "hidden", outlineOpen && "xl:block")}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Course Outline</h2>
              <StatusBadge tone="neutral">
                {lectures.length} lesson{lectures.length === 1 ? "" : "s"}
              </StatusBadge>
            </div>

            <div className="space-y-3">
              {course.modules.map((module) => {
                const isCollapsed = Boolean(collapsedModules[module.id]);
                return (
                  <section key={module.id} className="rounded-xl border border-[var(--border)] bg-[var(--background)]/60">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedModules((prev) => ({ ...prev, [module.id]: !prev[module.id] }))
                      }
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                    >
                      <span className="min-w-0 truncate text-xs font-bold text-[var(--text-primary)]">
                        Module {module.moduleNumber}: {module.title}
                      </span>
                      {isCollapsed ? (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      )}
                    </button>

                    {!isCollapsed && (
                      <div className="space-y-1 border-t border-[var(--border)] p-1.5">
                        {module.lectures.map((lecture) => {
                          const isSelected = selected?.id === lecture.id;
                          return (
                            <button
                              key={lecture.id}
                              type="button"
                              disabled={!lecture.unlocked}
                              onClick={() => {
                                setSelectedLectureId(lecture.id);
                                setLessonTab("lesson");
                                setMobileOutlineOpen(false);
                              }}
                              className={cn(
                                "w-full rounded-lg px-2.5 py-2 text-left transition",
                                isSelected
                                  ? "bg-[var(--primary-soft)] text-[var(--primary-accessible)] ring-1 ring-[var(--primary)]/30"
                                  : lecture.unlocked
                                  ? "hover:bg-[var(--surface)]"
                                  : "cursor-not-allowed opacity-70"
                              )}
                            >
                              <div className="flex items-center gap-2">
                                {lecture.completed ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />
                                ) : lecture.unlocked ? (
                                  <PlayCircle className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                                ) : (
                                  <LockKeyhole className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                                )}
                                <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                                  {lecture.lectureNumber}. {lecture.title}
                                </span>
                              </div>
                              {!lecture.unlocked && lecture.lockReasons.length > 0 && (
                                <p className="mt-1 pl-6 text-[11px] leading-4 text-[var(--warning)]">
                                  {lecture.lockReasons[0]}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </Card>
          )}

          {/* CENTER: Main Lesson Reader */}
          <Card className={cn("min-w-0 p-5 sm:p-6", focusMode && "mx-auto w-full max-w-4xl shadow-[var(--shadow-md)]")}>
            {selected ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--primary-accessible)]">
                      {selectedModule ? `Module ${selectedModule.moduleNumber}: ${selectedModule.title}` : course.title}{" "}
                      · Lesson {selected.lectureNumber}
                    </p>
                    <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
                      {selected.title}
                    </h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-muted)] tabular-nums">
                      <Clock3 className="h-3.5 w-3.5" />
                      {selected.durationMinutes} min
                    </p>
                  </div>
                  <StatusBadge dot tone={selected.completed ? "success" : "brand"}>
                    {selected.completed ? "Completed" : "In progress"}
                  </StatusBadge>
                </div>

                {/* Contextual Lesson Tabs */}
                <div className="mt-4 flex flex-wrap gap-1 border-b border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setLessonTab("lesson")}
                    className={cn(
                      "inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition",
                      lessonTab === "lesson"
                        ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                        : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Lesson
                  </button>
                  <button
                    type="button"
                    onClick={() => setLessonTab("materials")}
                    className={cn(
                      "inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition",
                      lessonTab === "materials"
                        ? "border-[var(--primary)] text-[var(--primary-accessible)]"
                        : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    <Layers className="h-3.5 w-3.5" /> Materials ({(selected.resources ?? []).length})
                  </button>
                </div>

                {lessonTab === "lesson" ? (
                  <div className="mt-5 space-y-5">
                    {selected.summary && (
                      <p className="rounded-xl border border-[var(--primary)]/20 bg-[var(--primary-soft)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)]">
                        {selected.summary}
                      </p>
                    )}

                    {(() => {
                      const media = resolveVideoEmbed(selected.videoUrl);
                      if (!media) return null;
                      if (media.kind === "iframe") {
                        return (
                          <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-black">
                            <iframe
                              src={media.src}
                              title={`${selected.title} video`}
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              className="aspect-video w-full"
                            />
                          </div>
                        );
                      }
                      if (media.kind === "video") {
                        return (
                          <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-black">
                            <video src={media.src} controls className="aspect-video w-full" />
                          </div>
                        );
                      }
                      return (
                        <a
                          href={media.src}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-4 py-2.5 text-xs font-bold text-[var(--primary-accessible)] hover:bg-[var(--primary-subtle)]"
                        >
                          <PlayCircle className="h-4 w-4" />
                          Open Lecture Video
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      );
                    })()}

                    <article className="min-w-0">
                      <MarkdownReader
                        content={
                          selected.contentMarkdown ||
                          "Your instructor has not added written lecture notes yet."
                        }
                      />
                    </article>

                    {/* Compact Materials & Reading Notes List under Lesson (full notes open in Materials tab) */}
                    {Boolean((selected.resources ?? []).length) && (
                      <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4">
                        <div className="mb-2.5 flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                            Materials for this lesson
                          </h3>
                          <button
                            type="button"
                            onClick={() => setLessonTab("materials")}
                            className="text-xs font-semibold text-[var(--primary-accessible)] hover:underline"
                          >
                            View all ({(selected.resources ?? []).length}) →
                          </button>
                        </div>
                        <div className="divide-y divide-[var(--border)]">
                          {(selected.resources ?? []).slice(0, 4).map((res) => (
                            <div key={res.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                              <div className="flex min-w-0 items-center gap-2">
                                {res.resourceType === "NOTE" ? (
                                  <StickyNote className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                                ) : (
                                  <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                                )}
                                <span className="truncate font-semibold text-[var(--text-primary)]">
                                  {res.fileName || res.title}
                                </span>
                              </div>
                              {res.resourceType === "NOTE" ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveNote(res)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                                >
                                  <Eye className="h-3 w-3" /> Read note
                                </button>
                              ) : res.resourceType === "URL" && res.resourceUrl ? (
                                <a
                                  href={res.resourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                                >
                                  Open <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <a
                                    href={`/api/v1/resources?preview=${encodeURIComponent(res.id)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold hover:border-[var(--primary)]"
                                  >
                                    <Eye className="h-3 w-3" /> View
                                  </a>
                                  {res.allowDownload !== false ? (
                                    <a
                                      href={`/api/v1/resources?download=${encodeURIComponent(res.id)}`}
                                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary-soft)] px-2.5 py-1 font-semibold text-[var(--primary-accessible)] hover:bg-[var(--primary-subtle)]"
                                    >
                                      <Download className="h-3 w-3" /> Download
                                    </a>
                                  ) : (
                                    <StatusBadge tone="neutral">View-only</StatusBadge>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 space-y-3">
                    {!(selected.resources ?? []).length ? (
                      <p className="rounded-2xl border border-dashed border-[var(--border)] p-8 text-center text-xs text-[var(--text-muted)]">
                        No slides, videos, links, or reading notes attached to this lesson yet.
                      </p>
                    ) : (
                      (selected.resources ?? []).map((res) => (
                        <div
                          key={res.id}
                          className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              {res.resourceType === "NOTE" ? (
                                <StickyNote className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                              ) : (
                                <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-[var(--text-primary)]">{res.title}</p>
                                {res.fileName && (
                                  <p className="text-xs text-[var(--text-muted)]">{res.fileName}</p>
                                )}
                              </div>
                            </div>
                            {res.resourceType === "URL" && res.resourceUrl ? (
                              <a
                                href={res.resourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                              >
                                Open link <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : res.resourceType === "FILE" ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <a
                                  href={`/api/v1/resources?preview=${encodeURIComponent(res.id)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
                                >
                                  <Eye className="h-3.5 w-3.5" /> Read in web
                                </a>
                                {res.allowDownload !== false ? (
                                  <a
                                    href={`/api/v1/resources?download=${encodeURIComponent(res.id)}`}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
                                  >
                                    <Download className="h-3.5 w-3.5" /> Download
                                  </a>
                                ) : (
                                  <StatusBadge tone="neutral">View-only</StatusBadge>
                                )}
                              </div>
                            ) : null}
                          </div>

                          {res.resourceType === "FILE" &&
                            (res.mimeType?.startsWith("video/") || /\.(mp4|webm)$/i.test(res.fileName ?? "")) && (
                              <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border)] bg-black">
                                <video
                                  src={`/api/v1/resources?preview=${encodeURIComponent(res.id)}`}
                                  controls
                                  controlsList={res.allowDownload === false ? "nodownload" : undefined}
                                  className="aspect-video w-full"
                                />
                              </div>
                            )}

                          {res.resourceType === "NOTE" && res.noteContent && (
                            <div className="mt-3 border-t border-[var(--border)] pt-3">
                              <MarkdownReader content={res.noteContent} />
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Sticky Bottom Lesson Stepper */}
                <div className="sticky bottom-2 z-10 mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-3.5 py-3 shadow-[var(--shadow-sm)] backdrop-blur-sm">
                  <button
                    type="button"
                    disabled={!previousLecture || !previousLecture.unlocked}
                    onClick={() => previousLecture && setSelectedLectureId(previousLecture.id)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--primary)] disabled:opacity-45"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>

                  <button
                    type="button"
                    disabled={selected.activityCompleted || selected.completed || saving}
                    onClick={() => void completeActivity()}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {selected.activityCompleted || selected.completed
                      ? "Activity complete"
                      : saving
                      ? "Saving…"
                      : "Mark activity complete"}
                  </button>

                  <button
                    type="button"
                    disabled={!nextLecture || !nextLecture.unlocked}
                    onClick={() => nextLecture && setSelectedLectureId(nextLecture.id)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--primary)] disabled:opacity-45"
                  >
                    Next
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <div className="grid min-h-[380px] place-items-center text-center text-sm text-[var(--text-muted)]">
                No unlocked lecture is available yet. Review the lock reasons in the course outline.
              </div>
            )}
          </Card>

          {/* RIGHT: Complete this lesson panel */}
          {selected && !focusMode && requirementsOpen && (
            <Card className="space-y-4 p-4 sm:p-5">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Complete this lesson</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Progress &amp; progression requirements for this lesson.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                    {selected.activityCompleted || selected.completed ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                    ) : (
                      <Circle className="h-4 w-4 text-[var(--text-muted)]" />
                    )}
                    Review content
                  </span>
                  <StatusBadge tone={selected.activityCompleted || selected.completed ? "success" : "neutral"}>
                    {selected.activityCompleted || selected.completed ? "Complete" : "Pending"}
                  </StatusBadge>
                </div>

                {selected.mandatoryAssignmentCount > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5">
                    <span className="font-medium text-[var(--text-primary)]">Assignments</span>
                    <StatusBadge tone="warning">
                      {selected.mandatoryAssignmentCount} required
                    </StatusBadge>
                  </div>
                )}

                {selected.mandatoryQuizCount > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5">
                    <span className="font-medium text-[var(--text-primary)]">Quizzes</span>
                    <StatusBadge tone="warning">
                      {selected.mandatoryQuizCount} required
                    </StatusBadge>
                  </div>
                )}
              </div>

              {Boolean(selected.requirements?.length) && (
                <div className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)] p-3 text-xs text-[var(--text-primary)]">
                  <p className="font-bold">Requirements</p>
                  <p className="mt-1 leading-5 text-[var(--text-secondary)]">
                    {selected.requirements?.join(" ")}
                  </p>
                </div>
              )}

              {(selected.mandatoryAssignmentCount > 0 || selected.mandatoryQuizCount > 0) && (
                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                  {selected.mandatoryAssignmentCount > 0 && (
                    <Link
                      href={`/dashboard/student/assessments?courseId=${course.id}&lectureId=${selected.id}`}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                    >
                      <span>Open assignment</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {selected.mandatoryQuizCount > 0 && (
                    <Link
                      href={`/dashboard/student/assessments?tab=quizzes&courseId=${course.id}&lectureId=${selected.id}`}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                    >
                      <span>Take quiz</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Spacious Note Reader Dialog */}
      <Dialog
        open={Boolean(activeNote)}
        onClose={() => setActiveNote(null)}
        title={activeNote?.title ?? "Reading Note"}
        description="Formatted lecture reading material."
        maxWidth="max-w-3xl"
      >
        {activeNote?.noteContent ? (
          <div className="max-h-[70vh] overflow-y-auto pr-1">
            <MarkdownReader content={activeNote.noteContent} />
          </div>
        ) : (
          <p className="text-xs text-[var(--text-muted)]">No note content available.</p>
        )}
      </Dialog>
    </div>
  );
}
