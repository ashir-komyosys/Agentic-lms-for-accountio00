"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Bot, Check, Clock3, FileText, Plus, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  StatusBadge,
} from "@/components/ui/primitives";
import type { AppRoleCode } from "@/types/domain";

type AgentRole = Extract<
  AppRoleCode,
  "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT"
>;
type AgentSession = { id: string; title: string; courseId?: string | null; createdAt: string; updatedAt: string };
type AgentCourse = { id: string; title: string; description?: string };
type AgentMessage = {
  id: string;
  sessionId: string;
  sender: "USER" | "ASSISTANT" | "TOOL";
  content: string;
  attachments: Array<{ fileName: string; sizeBytes: number }>;
  createdAt: string;
};
type ToolExecution = {
  id: string;
  sessionId: string;
  requesterId: string;
  toolName: string;
  requiredPermission: string;
  proposedAction: string;
  status: "PENDING_CONFIRMATION" | "DRAFT_SAVED" | "DENIED";
  resultSummary: Record<string, unknown>;
  createdAt: string;
  decidedAt: string | null;
};
type AgentData = {
  aiConfigured?: boolean;
  courses?: AgentCourse[];
  sessions: AgentSession[];
  messages: AgentMessage[];
  toolExecutions: ToolExecution[];
};

const prompts: Record<AgentRole, string[]> = {
  SUPER_ADMIN: [
    "Summarize platform status",
    "Explain a policy rule",
    "Draft a permission change preview",
  ],
  ADMIN: [
    "Summarize academic operations",
    "Summarize pending approvals",
    "Draft a quiz for teacher review",
  ],
  ORGANIZATION_COORDINATOR: [
    "Summarize our student progress",
    "Summarize attendance",
    "Explain certificate distribution",
  ],
  TEACHER: [
    "Summarize my submissions to review",
    "Draft a quiz for my course",
    "Create a lesson outline",
  ],
  STUDENT: [
    "Explain my learning progress",
    "Explain a hard topic in Urdu",
    "Make a practice quiz",
  ],
};
const assistantTitle: Record<AgentRole, string> = {
  SUPER_ADMIN: "Platform Operations Assistant",
  ADMIN: "Academic Operations Assistant",
  ORGANIZATION_COORDINATOR: "Institution Assistant",
  TEACHER: "Teaching Copilot",
  STUDENT: "AI Learning Tutor",
};

const emptyData: AgentData = { sessions: [], messages: [], toolExecutions: [] };

export function AgentWorkspace({ role, isDemoMode = false }: { role: AgentRole; isDemoMode?: boolean }) {
  const [data, setData] = useState<AgentData>(emptyData);
  const [activeSessionId, setActiveSessionId] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/v1/agents", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message ?? result.error ?? "Could not load assistant history.");
      }
      setData(result as AgentData);
      setActiveSessionId((current) =>
        current && result.sessions.some((session: AgentSession) => session.id === current)
          ? current
          : result.sessions[0]?.id ?? ""
      );
      setSelectedCourseId((current) =>
        current || result.courses?.[0]?.id || ""
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load assistant history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activeMessages = useMemo(
    () => data.messages.filter((item) => item.sessionId === activeSessionId),
    [data.messages, activeSessionId]
  );
  const activeTools = useMemo(
    () => data.toolExecutions.filter((item) => item.sessionId === activeSessionId),
    [data.toolExecutions, activeSessionId]
  );
  const latestPendingTool = activeTools.find((item) => item.status === "PENDING_CONFIRMATION");

  async function sendMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || (!message.trim() && !files.length)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.set("action", "send_message");
      body.set("message", message.trim() || "Review these files.");
      if (activeSessionId) body.set("sessionId", activeSessionId);
      if (selectedCourseId) body.set("courseId", selectedCourseId);
      for (const file of files) body.append("attachments", file);
      const response = await fetch("/api/v1/agents", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Message could not be sent.");
      setActiveSessionId(result.session.id);
      setMessage("");
      setFiles([]);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Message could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function decideTool(executionId: string, decision: "approve_draft" | "reject") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/v1/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decide_tool", executionId, decision }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message ?? result.error ?? "The draft decision could not be saved.");
      }
      setNotice(
        decision === "approve_draft"
          ? "Draft preview saved. It is still unexecuted."
          : "Draft preview rejected. No action was taken."
      );
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The draft decision could not be saved."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 acc-animate-fade-up">
      <PageHeader
        eyebrow={isDemoMode ? "Simulated Assistant · Development Mode" : "Accountio AI · Course Tutor"}
        title="Munshi Tutor"
        description={
          isDemoMode
            ? "Role-scoped demo assistance with persistent chat history, safe summaries, and draft previews."
            : "Friendly, course-grounded AI tutor that explains topics step-by-step, answers questions, and creates practice quizzes."
        }
        badge={<StatusBadge tone={isDemoMode ? "ai" : "success"}>{isDemoMode ? "Simulated" : "Live AI"}</StatusBadge>}
        actions={
          (data.courses ?? []).length > 0 ? (
            <select
              aria-label="Select course context"
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="h-10 max-w-[260px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              {(data.courses ?? []).map((course) => (
                <option key={course.id} value={course.id}>
                  Course: {course.title}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {error && (
        <AlertBanner tone="error" role="alert">
          {error}
        </AlertBanner>
      )}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

      <div className="grid min-h-[640px] gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="p-3.5">
          <div className="flex items-center justify-between px-2 py-1">
            <h2 className="text-xs font-bold text-[var(--text-primary)]">Conversation history</h2>
            <button
              type="button"
              onClick={() => {
                setActiveSessionId("");
                setError("");
              }}
              className="rounded-xl p-1.5 text-[var(--primary)] hover:bg-[var(--primary-soft)]"
              aria-label="Start a new conversation"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <label className="acc-form-field mt-3">Search conversations
            <input type="search" value={historyQuery} onChange={event => setHistoryQuery(event.target.value)} />
          </label>
          <div className="mt-2 max-h-80 space-y-1 overflow-y-auto">
            {data.sessions.filter(session => session.title.toLowerCase().includes(historyQuery.trim().toLowerCase())).map((session) => (
              <button
                key={session.id}
                type="button"
                onClick={() => setActiveSessionId(session.id)}
                className={`block w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                  activeSessionId === session.id
                    ? "bg-[var(--primary-subtle)] font-bold text-[var(--primary-accessible)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <span className="block truncate">{session.title}</span>
                <span className="mt-1 block text-[10px] font-normal text-[var(--text-muted)] tabular-nums">
                  {new Date(session.updatedAt).toLocaleString()}
                </span>
              </button>
            ))}
            {!loading && !data.sessions.length && (
              <p className="px-3 py-4 text-xs text-[var(--text-muted)]">No conversations yet.</p>
            )}
          </div>
        </Card>

        <Card className="flex min-h-[640px] flex-col overflow-hidden">
          <header className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-subtle)] text-[var(--primary)]">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold">{assistantTitle[role]}</h2>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {isDemoMode ? "Demo responses · no external AI provider" : "Course-aware friendly AI · Powered by Gemini"}
                </p>
              </div>
            </div>
            <StatusBadge tone={isDemoMode ? "warning" : "success"}>{isDemoMode ? "Simulated" : "Ready"}</StatusBadge>
          </header>

          <div className="acc-scroll flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {!activeMessages.length && (
              <div className="mx-auto mt-8 max-w-xl text-center">
                <span className="mx-auto inline-flex rounded-2xl bg-[var(--primary-subtle)] p-4 text-[var(--primary)]">
                  <Sparkles className="h-8 w-8" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold">How can I help?</h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Ask about the records and workflows available to your role.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {prompts[role].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setMessage(prompt)}
                      className="rounded-full border border-[var(--primary)]/25 bg-[var(--primary-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--primary)]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeMessages.map((item) => (
              <div
                key={item.id}
                className={`flex ${item.sender === "USER" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm sm:max-w-[78%] ${
                    item.sender === "USER"
                      ? "bg-[var(--primary)] text-white"
                      : "border border-[var(--border)] bg-[var(--background)] text-[var(--text-primary)]"
                  }`}
                >
                  <p>{item.content}</p>
                  {item.attachments.length > 0 && (
                    <div
                      className={`mt-2 space-y-1 border-t pt-2 ${
                        item.sender === "USER" ? "border-white/30" : "border-[var(--border)]"
                      }`}
                    >
                      {item.attachments.map((attachment) => (
                        <p key={attachment.fileName} className="flex items-center gap-1.5 text-xs">
                          <FileText className="h-3 w-3" />
                          {attachment.fileName} · {(attachment.sizeBytes / 1024).toFixed(0)} KB
                        </p>
                      ))}
                    </div>
                  )}
                  <time
                    className={`mt-2 block text-[10px] tabular-nums ${
                      item.sender === "USER" ? "text-orange-100" : "text-[var(--text-muted)]"
                    }`}
                  >
                    {new Date(item.createdAt).toLocaleTimeString()}
                  </time>
                </div>
              </div>
            ))}

            {latestPendingTool && (
              <div className="ml-0 max-w-xl rounded-2xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-4 sm:ml-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--warning)]">
                  <ShieldCheck className="h-4 w-4" /> Action preview · requires your confirmation
                </div>
                <p className="mt-2 text-sm text-[var(--text-primary)]">
                  {latestPendingTool.proposedAction}
                </p>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Required authority: <code>{latestPendingTool.requiredPermission}</code>. Approval saves an unexecuted draft only; official records stay unchanged.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decideTool(latestPendingTool.id, "approve_draft")}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--success)] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve draft preview
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decideTool(latestPendingTool.id, "reject")}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--danger)]/30 bg-[var(--surface)] px-3.5 py-2 text-xs font-bold text-[var(--danger)] disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            )}

            {activeTools
              .filter((item) => item.status !== "PENDING_CONFIRMATION")
              .map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs text-[var(--text-secondary)]"
                >
                  <div className="flex items-center gap-2 font-bold">
                    <Clock3 className="h-3.5 w-3.5" />
                    {item.toolName.replaceAll("_", " ")} · {item.status.replaceAll("_", " ")}
                  </div>
                  <p className="mt-1">
                    {String(
                      item.resultSummary.notice ??
                        item.resultSummary.reason ??
                        "No action was executed."
                    )}
                  </p>
                </div>
              ))}

            {busy && (
              <div role="status" className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--primary)]" />
                {isDemoMode ? "Preparing a simulated response…" : "Munshi Tutor is thinking…"}
              </div>
            )}
          </div>

          <form
            onSubmit={sendMessage}
            className="border-t border-[var(--border)] bg-[var(--background)] p-3 sm:p-4"
          >
            <label htmlFor="agent-message" className="sr-only">
              Message the assistant
            </label>
            <div className="flex items-end gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 focus-within:border-[var(--primary)]">
              <textarea
                id="agent-message"
                rows={2}
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
                className="max-h-40 min-h-10 flex-1 resize-y border-0 bg-transparent p-2 text-sm text-[var(--text-primary)] outline-none"
                placeholder="Ask Munshi Tutor anything about your course (English or Urdu)…"
              />
              <button
                type="submit"
                disabled={busy || (!message.trim() && !files.length)}
                className="rounded-xl bg-[var(--primary)] p-3 text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
              <label className="cursor-pointer text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)]">
                Attach files
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(event) =>
                    setFiles(Array.from(event.target.files ?? []).slice(0, 3))
                  }
                />
              </label>
              <span className="text-[10px] text-[var(--text-muted)]">
                Up to 3 files, 2 MB each · files are untrusted and not sent to a provider
              </span>
            </div>
            {files.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {files.map((file) => (
                  <StatusBadge key={`${file.name}-${file.size}`} tone="brand">
                    {file.name} · {(file.size / 1024).toFixed(0)} KB
                  </StatusBadge>
                ))}
              </div>
            )}
          </form>
        </Card>
      </div>

      <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs text-[var(--text-muted)]">
        The assistant uses simulated responses and reads only the data scope permitted to your current role. Approval here stores a draft preview only; it does not publish courses, change grades or permissions, correct attendance, approve users, or issue certificates.
      </p>
    </div>
  );
}
