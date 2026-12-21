"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MessageSquareText, Pin, Search, ShieldAlert } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import type { DemoDiscussionTopic, DemoDiscussionReply } from "@/lib/demo/types";
import type { AppRoleCode } from "@/types/domain";

type ScopeOption = {
  courseId: string;
  courseTitle: string;
  organizationId: string;
  batchId: string | null;
  batchName: string;
};
type LectureOption = { id: string; title: string; courseId: string };
type ReportItem = { id: string; replyId: string | null; reason: string; reporterName: string };
type ReplyView = DemoDiscussionReply & { authorName: string; canReport: boolean };
type TopicView = DemoDiscussionTopic & {
  authorName: string;
  canModerate: boolean;
  canReply: boolean;
  canReport: boolean;
  replies: ReplyView[];
  reports: ReportItem[];
};
type Draft = {
  courseId: string;
  scopeKey: string;
  lectureId: string;
  title: string;
  body: string;
};

function ReportControl({
  topicId,
  replyId,
  onDone,
}: {
  topicId: string;
  replyId: string | null;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function report() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/discussions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "report", topicId, replyId, reason }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not submit this report.");
      setReason("");
      onDone();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message.replaceAll("_", " ")
          : "Could not submit this report."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="text-xs">
      <summary className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]">
        <ShieldAlert className="h-3.5 w-3.5" /> Report
      </summary>
      <div className="mt-2 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
        <label className="acc-form-field">
          Why should a moderator review this?
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            rows={2}
          />
        </label>
        {error && (
          <p role="alert" className="text-xs text-[var(--danger)]">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy || reason.trim().length < 8}
          onClick={() => void report()}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-semibold disabled:opacity-50"
        >
          Submit report
        </button>
      </div>
    </details>
  );
}

export function DiscussionWorkspace({ role }: { role: AppRoleCode }) {
  const [topics, setTopics] = useState<TopicView[]>([]);
  const [scopes, setScopes] = useState<ScopeOption[]>([]);
  const [lectures, setLectures] = useState<LectureOption[]>([]);
  const [draft, setDraft] = useState<Draft>({
    courseId: "",
    scopeKey: "",
    lectureId: "",
    title: "",
    body: "",
  });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("OPEN");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      params.set("status", status);
      const response = await fetch(`/api/v1/discussions?${params}`, { cache: "no-store" });
      const body = await response.json();
      if (response.status === 501 || body.error === "DEMO_WORKFLOW_ONLY") {
        throw new Error("Course discussions are currently available in development demo mode only. Live Supabase persistence for this module is pending.");
      }
      if (!response.ok) throw new Error(body.error ?? "Discussion access is unavailable.");
      const nextScopes = body.scopes as ScopeOption[];
      setScopes(nextScopes);
      setTopics(body.topics as TopicView[]);
      setLectures(body.lectures as LectureOption[]);
      setDraft((current) =>
        current.scopeKey &&
        nextScopes.some(
          (item) => `${item.courseId}|${item.organizationId}|${item.batchId ?? "course"}` === current.scopeKey
        )
          ? current
          : {
              ...current,
              courseId: nextScopes[0]?.courseId ?? "",
              scopeKey: nextScopes[0]
                ? `${nextScopes[0].courseId}|${nextScopes[0].organizationId}|${
                    nextScopes[0].batchId ?? "course"
                  }`
                : "",
            }
      );
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message.replaceAll("_", " ") : "Could not load discussions."
      );
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedScope = useMemo(
    () =>
      scopes.find(
        (item) =>
          `${item.courseId}|${item.organizationId}|${item.batchId ?? "course"}` === draft.scopeKey
      ),
    [scopes, draft.scopeKey]
  );
  const availableLectures = lectures.filter(
    (lecture) => lecture.courseId === (selectedScope?.courseId ?? draft.courseId)
  );

  async function act(payload: Record<string, unknown>, successText: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/v1/discussions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save the discussion change.");
      setMessage(successText);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message.replaceAll("_", " ")
          : "Could not save the discussion change."
      );
    } finally {
      setBusy(false);
    }
  }

  async function createTopic() {
    if (!selectedScope) return;
    await act(
      {
        action: "create",
        courseId: selectedScope.courseId,
        organizationId: selectedScope.organizationId,
        batchId: selectedScope.batchId,
        lectureId: draft.lectureId || null,
        title: draft.title,
        body: draft.body,
      },
      "Discussion topic posted."
    );
    setDraft((current) => ({ ...current, title: "", body: "", lectureId: "" }));
  }

  const roleDescription =
    role === "STUDENT"
      ? "Ask course questions, share helpful answers, and report concerns within your enrolled classes."
      : role === "TEACHER"
      ? "Answer learner questions and moderate discussions within your assigned courses and batches."
      : "Review course discussions, support learning conversations, and moderate reports within your authorized scope.";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Learning Collaboration"
        title="Course Discussions"
        description={roleDescription}
      />

      {message && <AlertBanner tone="success">{message}</AlertBanner>}
      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}

      {scopes.length > 0 && (
        <Card className="space-y-3.5 p-5">
          <SectionHeader icon={<MessageSquareText className="h-4 w-4" />} title="Start a discussion" />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="acc-form-field">
              Course and audience
              <select
                value={draft.scopeKey}
                onChange={(event) =>
                  setDraft({ ...draft, scopeKey: event.target.value, lectureId: "" })
                }
              >
                {scopes.map((scope) => {
                  const key = `${scope.courseId}|${scope.organizationId}|${
                    scope.batchId ?? "course"
                  }`;
                  return (
                    <option key={key} value={key}>
                      {scope.courseTitle} · {scope.batchName}
                    </option>
                  );
                })}
              </select>
            </label>
            <label className="acc-form-field">
              Lecture (optional)
              <select
                value={draft.lectureId}
                onChange={(event) => setDraft({ ...draft, lectureId: event.target.value })}
              >
                <option value="">General course discussion</option>
                {availableLectures.map((lecture) => (
                  <option key={lecture.id} value={lecture.id}>
                    {lecture.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="acc-form-field">
            Question or topic
            <input
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              maxLength={160}
              placeholder="What would you like help with?"
            />
          </label>
          <label className="acc-form-field">
            Details
            <textarea
              value={draft.body}
              onChange={(event) => setDraft({ ...draft, body: event.target.value })}
              maxLength={4000}
              rows={3}
              placeholder="Add the context and what you have tried so far."
            />
          </label>
          <button
            type="button"
            disabled={
              busy || !selectedScope || draft.title.trim().length < 6 || draft.body.trim().length < 20
            }
            onClick={() => void createTopic()}
            className="rounded-xl bg-[var(--primary)] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
          >
            Post topic
          </button>
        </Card>
      )}

      {!scopes.length && !loading && (
        <Card className="p-4 text-xs text-[var(--text-secondary)]">
          No active course or batch is available for your account yet.
        </Card>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search discussions</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search questions and replies"
              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="sr-only">Filter discussion status</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold"
            >
              <option value="OPEN">Open questions</option>
              <option value="RESOLVED">Resolved</option>
              <option value="ALL">All visible topics</option>
            </select>
          </label>
        </div>
      </Card>

      <section className="space-y-3" aria-label="Discussion topics">
        {loading ? (
          <SkeletonBlock className="h-44 w-full" />
        ) : topics.length ? (
          topics.map((topic) => (
            <Card key={topic.id} className="space-y-4 p-5" id={`topic-${topic.id}`}>
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {topic.isPinned && (
                      <Pin className="h-4 w-4 text-[var(--primary)]" aria-label="Pinned" />
                    )}
                    <h2 className="text-base font-bold text-[var(--text-primary)]">{topic.title}</h2>
                    <StatusBadge
                      tone={
                        topic.status === "OPEN"
                          ? "success"
                          : topic.status === "RESOLVED"
                          ? "neutral"
                          : "warning"
                      }
                    >
                      {topic.status === "OPEN"
                        ? "Open"
                        : topic.status === "RESOLVED"
                        ? "Resolved"
                        : "Archived"}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                    {topic.courseId === selectedScope?.courseId
                      ? selectedScope.courseTitle
                      : topic.courseId}{" "}
                    · {topic.authorName} · {new Date(topic.createdAt).toLocaleDateString()}
                  </p>
                </div>

                {topic.canModerate && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          {
                            action: "moderate",
                            topicId: topic.id,
                            operation: topic.isPinned ? "unpin" : "pin",
                          },
                          topic.isPinned ? "Topic unpinned." : "Topic pinned."
                        )
                      }
                      className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      {topic.isPinned ? "Unpin" : "Pin"}
                    </button>
                    {topic.status !== "ARCHIVED" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            {
                              action: "moderate",
                              topicId: topic.id,
                              operation: topic.status === "OPEN" ? "resolve" : "reopen",
                            },
                            topic.status === "OPEN" ? "Question resolved." : "Question reopened."
                          )
                        }
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                      >
                        {topic.status === "OPEN" ? "Resolve" : "Reopen"}
                      </button>
                    )}
                    {topic.status !== "ARCHIVED" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            { action: "moderate", topicId: topic.id, operation: "archive" },
                            "Topic archived."
                          )
                        }
                        className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
                      >
                        Archive
                      </button>
                    )}
                  </div>
                )}
              </header>

              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                {topic.body}
              </p>

              <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
                <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                  {topic.replies.length} {topic.replies.length === 1 ? "reply" : "replies"}
                </span>
                {topic.canReport && (
                  <ReportControl topicId={topic.id} replyId={null} onDone={() => void load()} />
                )}
              </div>

              {topic.replies.map((reply) => (
                <div
                  key={reply.id}
                  className={`ml-3 space-y-2 border-l-2 pl-4 ${
                    reply.isInstructorResponse
                      ? "border-[var(--primary)]"
                      : "border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold">{reply.authorName}</span>
                    {reply.isInstructorResponse && (
                      <StatusBadge tone="brand">Teacher response</StatusBadge>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                    {reply.body}
                  </p>
                  {reply.canReport && (
                    <ReportControl
                      topicId={topic.id}
                      replyId={reply.id}
                      onDone={() => void load()}
                    />
                  )}
                </div>
              ))}

              {topic.reports.map((report) => (
                <div
                  key={report.id}
                  className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-3 text-xs"
                >
                  <p>
                    <b>Reported by {report.reporterName}:</b> {report.reason}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void act(
                          {
                            action: "resolve_report",
                            reportId: report.id,
                            decision: "dismiss",
                            note: "Reviewed by authorized course moderator.",
                          },
                          "Report dismissed."
                        )
                      }
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-semibold"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void act(
                          {
                            action: "resolve_report",
                            reportId: report.id,
                            decision: "action",
                            note: "Content hidden or archived after review.",
                          },
                          "Report action recorded."
                        )
                      }
                      className="rounded-xl bg-[var(--primary)] px-3 py-1.5 font-semibold text-white"
                    >
                      Take action
                    </button>
                  </div>
                </div>
              ))}

              {topic.canReply && (
                <ReplyBox
                  topicId={topic.id}
                  busy={busy}
                  onSend={(body) => void act({ action: "reply", topicId: topic.id, body }, "Reply posted.")}
                />
              )}
            </Card>
          ))
        ) : (
          <Card className="p-8 text-center">
            <p className="text-sm font-semibold">No discussions match this filter.</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Start a course question or change the status/search filter.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}

function ReplyBox({
  topicId,
  busy,
  onSend,
}: {
  topicId: string;
  busy: boolean;
  onSend: (body: string) => void;
}) {
  const [body, setBody] = useState("");
  return (
    <div className="space-y-2 border-t border-[var(--border)] pt-3">
      <label htmlFor={`reply-${topicId}`} className="acc-form-field">
        Add a reply
        <textarea
          id={`reply-${topicId}`}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={3000}
          rows={2}
          placeholder="Share a helpful answer or follow-up question."
        />
      </label>
      <button
        type="button"
        disabled={busy || body.trim().length < 2}
        onClick={() => {
          onSend(body);
          setBody("");
        }}
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)] disabled:opacity-50"
      >
        Reply
      </button>
    </div>
  );
}
