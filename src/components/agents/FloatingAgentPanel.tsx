"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bot, MessageCircle, Send, Sparkles, X } from "lucide-react";

type AssistantRole = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type AssistantMessage = {
  id: string;
  sessionId: string;
  sender: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
};
type ToolExecution = {
  id: string;
  sessionId: string;
  toolName: string;
  status: string;
  proposedAction: string;
  requiresHumanConfirmation: boolean;
};
type AgentResponse = {
  session?: { id: string };
  userMessage?: AssistantMessage;
  assistantMessage?: AssistantMessage;
  toolExecution?: ToolExecution;
  execution?: ToolExecution;
  error?: string;
  message?: string;
};

const assistantRoute: Record<AssistantRole, string> = {
  SUPER_ADMIN: "/dashboard/super-admin/ai",
  ADMIN: "/dashboard/admin/ai",
  ORGANIZATION_COORDINATOR: "/dashboard/organization/ai",
  TEACHER: "/dashboard/teacher/ai",
  STUDENT: "/dashboard/student/ai",
};

function isAssistantRole(value: unknown): value is AssistantRole {
  return typeof value === "string" && value in assistantRoute;
}

export function FloatingAgentPanel() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<
    "idle" | "loading" | "ready" | "unauthenticated" | "unavailable"
  >("idle");
  const [role, setRole] = useState<AssistantRole | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [toolExecutions, setToolExecutions] = useState<ToolExecution[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const authResponse = await fetch("/api/v1/auth/session", { cache: "no-store" });
      if (authResponse.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (!authResponse.ok) {
        setState("unavailable");
        return;
      }
      const authData = await authResponse.json();
      const signedInRole = authData?.user?.primaryRole;
      if (!isAssistantRole(signedInRole)) {
        setState("unavailable");
        return;
      }
      setRole(signedInRole);

      const historyResponse = await fetch("/api/v1/agents", { cache: "no-store" });
      if (!historyResponse.ok) {
        const result = await historyResponse.json().catch(() => ({}));
        setError(result.message ?? "The assistant is available in development demo mode.");
        setState("unavailable");
        return;
      }
      const data = await historyResponse.json();
      const latest = (data.sessions ?? [])[0] as { id: string } | undefined;
      setSessionId(latest?.id ?? null);
      setMessages(
        latest
          ? (data.messages ?? []).filter((item: AssistantMessage) => item.sessionId === latest.id)
          : []
      );
      setToolExecutions(
        latest
          ? (data.toolExecutions ?? []).filter(
              (item: ToolExecution) => item.sessionId === latest.id
            )
          : []
      );
      setState("ready");
    } catch {
      setError("Could not reach the development assistant. Try again in a moment.");
      setState("unavailable");
    }
  }, []);

  useEffect(() => {
    if (open && state === "idle") void load();
  }, [open, state, load]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("accountio:open-ai-assistant", onOpen);
    return () => window.removeEventListener("accountio:open-ai-assistant", onOpen);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, toolExecutions]);

  // Keep projector LCD classroom screens uncluttered
  if (pathname?.includes("/attendance/lcd")) {
    return null;
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy || state !== "ready") return;
    setBusy(true);
    setError("");
    setDraft("");
    try {
      const response = await fetch("/api/v1/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_message",
          ...(sessionId ? { sessionId } : {}),
          message: content,
        }),
      });
      const result = (await response.json()) as AgentResponse;
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Message could not be sent.");
      if (result.session?.id) setSessionId(result.session.id);
      if (result.userMessage && result.assistantMessage) {
        setMessages((current) =>
          [...current, result.userMessage!, result.assistantMessage!].slice(-30)
        );
      }
      if (result.toolExecution) {
        setToolExecutions((current) => [
          result.toolExecution!,
          ...current.filter((item) => item.id !== result.toolExecution!.id),
        ]);
      }
    } catch (cause) {
      setDraft(content);
      setError(cause instanceof Error ? cause.message : "Message could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function decideTool(execution: ToolExecution, decision: "approve_draft" | "reject") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decide_tool", executionId: execution.id, decision }),
      });
      const result = (await response.json()) as AgentResponse;
      if (!response.ok) {
        throw new Error(result.message ?? result.error ?? "Could not record your decision.");
      }
      if (result.execution) {
        setToolExecutions((current) =>
          current.map((item) => (item.id === execution.id ? result.execution! : item))
        );
      }
      if (result.assistantMessage) {
        setMessages((current) => [...current, result.assistantMessage!].slice(-30));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record your decision.");
    } finally {
      setBusy(false);
    }
  }

  const assistantHref = role ? assistantRoute[role] : "/auth/signin";

  return (
    <div className="fixed bottom-20 right-4 z-[60] flex flex-col items-end gap-3 lg:bottom-6 lg:right-6">
      {open && (
        <section
          id="floating-agent-panel"
          aria-label="Ask AI Munshi assistant"
          className="flex h-[min(34rem,calc(100dvh-9rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-float)] acc-animate-scale-in"
        >
          <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--primary-soft)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--primary)] shadow-[var(--shadow-sm)]">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">Ask AI Munshi</h2>
                <p className="text-[10px] text-[var(--text-secondary)]">
                  {state === "ready" ? "Scoped to your role & courses" : "Course-aware AI assistant"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI Munshi"
              className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {state === "loading" && (
            <div className="grid flex-1 place-items-center p-6 text-sm text-[var(--text-muted)]">
              Loading your assistant…
            </div>
          )}

          {state === "unauthenticated" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <Sparkles className="h-8 w-8 text-[var(--primary)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Sign in to use your role-based assistant.
              </p>
              <Link
                href="/auth/signin"
                onClick={() => setOpen(false)}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white"
              >
                Sign in
              </Link>
            </div>
          )}

          {state === "unavailable" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <Bot className="h-8 w-8 text-[var(--primary)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Assistant unavailable
              </p>
              <p className="text-xs leading-5 text-[var(--text-secondary)]">
                {error || "Munshi Tutor is currently unavailable. Check your AI provider configuration."}
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-semibold text-[var(--primary-accessible)] hover:bg-[var(--surface-muted)]"
              >
                Try again
              </button>
            </div>
          )}

          {state === "ready" && (
            <>
              <div ref={scrollRef} className="acc-scroll flex-1 space-y-3 overflow-y-auto p-3.5" aria-live="polite">
                {!messages.length && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--primary-soft)] p-3 text-xs leading-5 text-[var(--text-secondary)]">
                    Ask for a scoped summary, learning explanation, or course help. Responses stay scoped to your role and never silently change records.
                  </div>
                )}

                {messages.map((item) => (
                  <div
                    key={item.id}
                    className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-5 ${
                      item.sender === "USER"
                        ? "ml-auto bg-[var(--primary)] text-white"
                        : "border border-[var(--border)] bg-[var(--background)] text-[var(--text-primary)]"
                    }`}
                  >
                    {item.content}
                  </div>
                ))}

                {toolExecutions
                  .filter(
                    (item) => item.status === "PENDING_CONFIRMATION" && item.requiresHumanConfirmation
                  )
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-3 text-[var(--text-primary)]"
                    >
                      <p className="text-xs font-bold">Review draft preview</p>
                      <p className="mt-1 text-[11px] leading-4 text-[var(--text-secondary)]">
                        {item.proposedAction}
                      </p>
                      <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                        Approval stores an unexecuted draft preview only.
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          disabled={busy}
                          onClick={() => void decideTool(item, "approve_draft")}
                          className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                        >
                          Save preview
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => void decideTool(item, "reject")}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}

                {error && (
                  <p role="alert" className="rounded-lg bg-[var(--danger-bg)] p-2 text-[11px] text-[var(--danger)]">
                    {error}
                  </p>
                )}
              </div>

              <form
                onSubmit={(event) => void sendMessage(event)}
                className="flex gap-2 border-t border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Ask AI Munshi…"
                  aria-label="Message AI Munshi"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !draft.trim()}
                  aria-label="Send message"
                  className="inline-flex items-center justify-center rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </>
          )}

          <footer className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-[11px]">
            <span className="text-[var(--text-muted)]">Scoped workspace assistant</span>
            <Link
              href={assistantHref}
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 font-semibold text-[var(--primary-accessible)] hover:underline"
            >
              Open full view <ArrowUpRight className="h-3 w-3" />
            </Link>
          </footer>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="floating-agent-panel"
        className="hidden items-center gap-2 rounded-full border border-[var(--primary)]/20 bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-lg)] transition hover:bg-[var(--primary-hover)] active:scale-[0.98] md:inline-flex"
      >
        <MessageCircle className="h-4 w-4" />
        <span>Ask AI Munshi</span>
      </button>
    </div>
  );
}
