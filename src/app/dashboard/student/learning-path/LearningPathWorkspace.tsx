"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Clock3,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LockKeyhole,
  PlayCircle,
  RotateCw,
} from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  ProgressBar,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";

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
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(!hasFreshInit);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (bypassCache = false) => {
    const fresh = !bypassCache && learningPathCache && Date.now() - learningPathCache.fetchedAt < LEARNING_PATH_CACHE_TTL_MS;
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
        const match = nextCourses.find(c => c.enrollmentId === current || c.id === current) ?? nextCourses[0];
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

  const course = courses.find((item) => (item.enrollmentId ?? item.id) === selectedCourseId);
  const lectures = useMemo(
    () => course?.modules.flatMap((module) => module.lectures) ?? [],
    [course]
  );
  const selected =
    lectures.find((lecture) => lecture.unlocked && lecture.id === selectedLectureId) ??
    lectures.find(lecture => lecture.unlocked && lecture.id === course?.nextLectureId) ??
    lectures.find((lecture) => lecture.unlocked) ??
    null;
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
        body: JSON.stringify({ action: "complete_activity", lectureId: selected.id, enrollmentId: course?.enrollmentId }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message ?? data.error ?? "Could not record lecture completion.");
      }
      setMessage("Lecture activity completed. Your next steps have been recalculated.");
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sequential Course Journey"
        title="Learning Roadmap"
        description="Open published lectures in sequence. Assignment, quiz, and policy requirements control when the next lecture unlocks."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
          >
            <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />

      {course && (
        <Card className="border-[var(--primary)]/25 bg-[var(--primary-soft)] p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            {course.coverImageUrl && (
              <img
                src={course.coverImageUrl}
                alt={`${course.title} cover`}
                className="h-16 w-28 shrink-0 rounded-xl border border-[var(--border)] object-cover"
              />
            )}
            <div className="flex-1 space-y-2">
              {courses.length > 1 && (
                <label className="acc-form-field max-w-md">
                  Course
                  <select
                    value={selectedCourseId}
                    onChange={(event) => {
                      setSelectedCourseId(event.target.value);
                      setSelectedLectureId("");
                    }}
                  >
                    {courses.map((item) => (
                      <option key={item.enrollmentId ?? item.id} value={item.enrollmentId ?? item.id}>
                        {item.title} · {item.batchName}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--text-primary)]">
                  {course.title} · {course.batchName}
                </span>
                <span className="font-semibold text-[var(--text-secondary)] tabular-nums">
                  {doneCount} of {lectures.length} lectures completed
                </span>
              </div>
              <ProgressBar value={completion} />
            </div>
          </div>
        </Card>
      )}

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      {loading ? (
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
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
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          {/* Module & Lecture Tree */}
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold">Course modules</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Locked lectures explain the exact requirement to continue.
                </p>
              </div>
              <StatusBadge tone="brand">{lectures.length} lectures</StatusBadge>
            </div>

            <div className="space-y-4">
              {course.modules.map((module) => (
                <section key={module.id}>
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Module {module.moduleNumber} · {module.title}
                  </h3>
                  <div className="space-y-2">
                    {module.lectures.map((lecture) => (
                      <button
                        key={lecture.id}
                        type="button"
                        disabled={!lecture.unlocked}
                        onClick={() => setSelectedLectureId(lecture.id)}
                        className={`w-full rounded-xl border p-3.5 text-left transition ${
                          selected?.id === lecture.id
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                            : lecture.unlocked
                            ? "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                            : "cursor-not-allowed border-[var(--border)] bg-[var(--background)] opacity-80"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          {lecture.completed ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" />
                          ) : lecture.unlocked ? (
                            <PlayCircle className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                          ) : (
                            <LockKeyhole className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                          )}
                          <b className="min-w-0 flex-1 truncate text-xs sm:text-sm">
                            {String(lecture.lectureNumber).padStart(2, "0")} · {lecture.title}
                          </b>
                          <StatusBadge
                            tone={
                              lecture.completed
                                ? "success"
                                : lecture.unlocked
                                ? "brand"
                                : "neutral"
                            }
                          >
                            {lecture.completed
                              ? "Complete"
                              : lecture.unlocked
                              ? "Open"
                              : "Locked"}
                          </StatusBadge>
                        </span>
                        {!lecture.unlocked && lecture.lockReasons.length > 0 && (
                          <span className="mt-2 block pl-6 text-xs leading-5 text-[var(--warning)]">
                            {lecture.lockReasons.join(" ")}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </Card>

          {/* Lecture Content Reader */}
          <Card className="min-h-[440px] p-5 sm:p-6">
            {selected ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--primary-accessible)]">
                      <BookOpen className="h-4 w-4" />
                      Lecture {String(selected.lectureNumber).padStart(2, "0")}
                    </div>
                    <h2 className="mt-1 text-xl font-extrabold tracking-tight">{selected.title}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-muted)] tabular-nums">
                      <Clock3 className="h-3.5 w-3.5" />
                      {selected.durationMinutes} minutes · {course.title}
                    </p>
                  </div>
                  <StatusBadge tone={selected.completed ? "success" : "brand"}>
                    {selected.completed ? "Completed" : "In progress"}
                  </StatusBadge>
                </div>

                {Boolean(selected.requirements?.length) && <AlertBanner tone="info">{selected.requirements?.join(" ")}</AlertBanner>}
                {selected.summary && (
                  <p className="mt-4 rounded-xl border border-[var(--primary)]/20 bg-[var(--primary-soft)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm">
                    {selected.summary}
                  </p>
                )}

                {(() => {
                  const media = resolveVideoEmbed(selected.videoUrl);
                  if (!media) return null;
                  if (media.kind === "iframe") {
                    return (
                      <div className="mt-5 overflow-hidden rounded-2xl border border-[var(--border)] bg-black">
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
                      <div className="mt-5 overflow-hidden rounded-2xl border border-[var(--border)] bg-black">
                        <video src={media.src} controls className="aspect-video w-full" />
                      </div>
                    );
                  }
                  return (
                    <a
                      href={media.src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-4 py-2.5 text-xs font-bold text-[var(--primary-accessible)] hover:bg-[var(--primary-subtle)]"
                    >
                      <PlayCircle className="h-4 w-4" />
                      Open Lecture Video
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  );
                })()}

                <article className="mt-5 whitespace-pre-wrap text-sm leading-7 text-[var(--text-secondary)]">
                  {selected.contentMarkdown || "Your instructor has not added lecture notes yet."}
                </article>

                {Boolean(selected.resources?.length) && (
                  <div className="mt-6 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Attached Lecture Slides, Videos, Notes &amp; Materials
                    </p>
                    {selected.resources!
                      .filter(
                        (res) =>
                          res.resourceType === "FILE" &&
                          (res.mimeType?.startsWith("video/") || /\.(mp4|webm)$/i.test(res.fileName ?? ""))
                      )
                      .map((vid) => (
                        <div key={`vid-${vid.id}`} className="overflow-hidden rounded-xl border border-[var(--border)] bg-black">
                          <video
                            src={`/api/v1/resources?preview=${encodeURIComponent(vid.id)}`}
                            controls
                            controlsList={vid.allowDownload === false ? "nodownload" : undefined}
                            className="aspect-video w-full"
                          />
                        </div>
                      ))}
                    <div className="divide-y divide-[var(--border)]">
                      {selected.resources!.map((res) => (
                        <div key={res.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[var(--text-primary)]">{res.title}</p>
                              {res.fileName && (
                                <p className="text-[11px] text-[var(--text-muted)]">{res.fileName}</p>
                              )}
                              {res.resourceType === "NOTE" && res.noteContent && (
                                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap">
                                  {res.noteContent}
                                </p>
                              )}
                            </div>
                          </div>
                          {res.resourceType === "URL" && res.resourceUrl ? (
                            <a
                              href={res.resourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--primary-accessible)] hover:border-[var(--primary)]"
                            >
                              Open link <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : res.resourceType === "FILE" ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={`/api/v1/resources?preview=${encodeURIComponent(res.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                              >
                                <Eye className="h-3 w-3" /> Read in web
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
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                  <Link
                    href={`/dashboard/student/assignments?courseId=${course.id}&lectureId=${selected.id}`}
                    className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)] px-4 py-3 text-center text-xs font-bold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-subtle)]"
                  >
                    Open Assignments{" "}
                    {selected.mandatoryAssignmentCount
                      ? `(${selected.mandatoryAssignmentCount} required)`
                      : ""}
                  </Link>
                  <Link
                    href={`/dashboard/student/quizzes?courseId=${course.id}&lectureId=${selected.id}`}
                    className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)] px-4 py-3 text-center text-xs font-bold text-[var(--primary-accessible)] transition hover:bg-[var(--primary-subtle)]"
                  >
                    Open Quizzes{" "}
                    {selected.mandatoryQuizCount ? `(${selected.mandatoryQuizCount} required)` : ""}
                  </Link>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4">
                  <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] max-w-md">
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <span>
                      Mark the lecture activity complete after reviewing its content. Required assignments, quizzes, and attendance can still keep the next lecture locked.
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={selected.activityCompleted || selected.completed || saving}
                    onClick={() => void completeActivity()}
                    className="shrink-0 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {selected.activityCompleted || selected.completed
                      ? "Activity complete"
                      : saving
                      ? "Saving…"
                      : "Mark activity complete"}
                  </button>
                </div>
              </>
            ) : (
              <div className="grid min-h-[380px] place-items-center text-center text-sm text-[var(--text-muted)]">
                No unlocked lecture is available yet. Review the lock reasons in the roadmap.
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
