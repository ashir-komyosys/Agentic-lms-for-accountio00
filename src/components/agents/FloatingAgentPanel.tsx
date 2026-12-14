"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, Bot, MessageCircle, Send, X } from "lucide-react";

type AssistantRole = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type AssistantMessage = { id: string; sessionId: string; sender: "USER" | "ASSISTANT"; content: string; createdAt: string };
type ToolExecution = { id: string; sessionId: string; toolName: string; status: string; proposedAction: string; requiresHumanConfirmation: boolean };
type AgentResponse = { session?: { id: string }; userMessage?: AssistantMessage; assistantMessage?: AssistantMessage; toolExecution?: ToolExecution; execution?: ToolExecution; error?: string; message?: string };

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
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "unauthenticated" | "unavailable">("idle");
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
      if (authResponse.status === 401) { setState("unauthenticated"); return; }
      if (!authResponse.ok) { setState("unavailable"); return; }
      const authData = await authResponse.json();
      const signedInRole = authData?.user?.primaryRole;
      if (!isAssistantRole(signedInRole)) { setState("unavailable"); return; }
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
      setMessages(latest ? (data.messages ?? []).filter((item: AssistantMessage) => item.sessionId === latest.id) : []);
      setToolExecutions(latest ? (data.toolExecutions ?? []).filter((item: ToolExecution) => item.sessionId === latest.id) : []);
      setState("ready");
    } catch {
      setError("Could not reach the development assistant. Try again in a moment.");
      setState("unavailable");
    }
  }, []);

  useEffect(() => { if (open && state === "idle") void load(); }, [open, state, load]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, toolExecutions]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy || state !== "ready") return;
    setBusy(true); setError(""); setDraft("");
    try {
      const response = await fetch("/api/v1/agents", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_message", ...(sessionId ? { sessionId } : {}), message: content }),
      });
      const result = await response.json() as AgentResponse;
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Message could not be sent.");
      if (result.session?.id) setSessionId(result.session.id);
      if (result.userMessage && result.assistantMessage) setMessages((current) => [...current, result.userMessage!, result.assistantMessage!].slice(-30));
      if (result.toolExecution) setToolExecutions((current) => [result.toolExecution!, ...current.filter((item) => item.id !== result.toolExecution!.id)]);
    } catch (cause) {
      setDraft(content);
      setError(cause instanceof Error ? cause.message : "Message could not be sent.");
    } finally { setBusy(false); }
  }

  async function decideTool(execution: ToolExecution, decision: "approve_draft" | "reject") {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/v1/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "decide_tool", executionId: execution.id, decision }) });
      const result = await response.json() as AgentResponse;
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not record your decision.");
      if (result.execution) setToolExecutions((current) => current.map((item) => item.id === execution.id ? result.execution! : item));
      if (result.assistantMessage) setMessages((current) => [...current, result.assistantMessage!].slice(-30));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not record your decision."); }
    finally { setBusy(false); }
  }

  const assistantHref = role ? assistantRoute[role] : "/auth/signin";

  return <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
    {open && <section id="floating-agent-panel" aria-label="Ask AI Munshi assistant" className="flex h-[min(34rem,calc(100dvh-7rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-2xl shadow-slate-900/20">
      <header className="flex items-center justify-between gap-3 border-b border-orange-100 bg-orange-50/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5"><span className="rounded-xl bg-white p-2 text-[#EA5003] shadow-sm"><Bot className="h-4 w-4"/></span><div><h2 className="text-sm font-extrabold text-slate-900">Ask AI Munshi</h2><p className="text-[10px] text-slate-600">{state === "ready" ? "Simulated · scoped to your role" : "Development assistant"}</p></div></div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close AI Munshi" className="rounded-lg p-2 text-slate-500 hover:bg-white"><X className="h-4 w-4"/></button>
      </header>
      {state === "loading" && <div className="grid flex-1 place-items-center p-6 text-sm text-slate-500">Loading your assistant…</div>}
      {state === "unauthenticated" && <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"><Bot className="h-9 w-9 text-[#EA5003]"/><p className="text-sm font-semibold text-slate-900">Sign in to use your role-based assistant.</p><Link href="/auth/signin" className="rounded-xl bg-[#EA5003] px-4 py-2 text-sm font-bold text-white">Sign in</Link></div>}
      {state === "unavailable" && <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"><Bot className="h-9 w-9 text-[#EA5003]"/><p className="text-sm font-semibold text-slate-900">Assistant unavailable</p><p className="text-xs leading-5 text-slate-600">{error || "The simulated assistant is enabled in development demo mode."}</p><button type="button" onClick={() => void load()} className="rounded-xl border border-orange-200 px-4 py-2 text-xs font-bold text-[#B9470C]">Try again</button></div>}
      {state === "ready" && <>
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
          {!messages.length && <div className="rounded-xl bg-orange-50 p-3 text-xs leading-5 text-slate-700">Ask for a scoped summary, learning explanation, or a draft preview. This assistant uses simulated responses in development mode.</div>}
          {messages.map((item) => <div key={item.id} className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-5 ${item.sender === "USER" ? "ml-auto bg-[#EA5003] text-white" : "bg-slate-100 text-slate-800"}`}>{item.content}</div>)}
          {toolExecutions.filter((item) => item.status === "PENDING_CONFIRMATION" && item.requiresHumanConfirmation).map((item) => <div key={item.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-xs font-bold text-slate-900">Review draft preview</p><p className="mt-1 text-[11px] leading-4 text-slate-700">{item.proposedAction}</p><p className="mt-1 text-[10px] text-slate-600">Approval stores an unexecuted draft preview only.</p><div className="mt-2 flex gap-2"><button disabled={busy} onClick={() => void decideTool(item, "approve_draft")} className="rounded-lg bg-[#EA5003] px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50">Save preview</button><button disabled={busy} onClick={() => void decideTool(item, "reject")} className="rounded-lg border px-3 py-1.5 text-[11px] font-bold disabled:opacity-50">Reject</button></div></div>)}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-[11px] text-red-700">{error}</p>}
        </div>
        <form onSubmit={(event: FormEvent<HTMLFormElement>) => void sendMessage(event)} className="border-t p-3"><label htmlFor="floating-agent-message" className="sr-only">Ask AI Munshi</label><div className="flex items-end gap-2 rounded-xl border border-slate-200 p-2 focus-within:border-[#EA5003]"><textarea id="floating-agent-message" rows={2} maxLength={4000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask AI Munshi…" className="max-h-24 min-h-10 flex-1 resize-y text-xs outline-none"/><button type="submit" disabled={busy || !draft.trim()} aria-label="Send message" className="rounded-lg bg-[#EA5003] p-2.5 text-white disabled:opacity-50">{busy ? <span className="block h-4 w-4 animate-pulse rounded-full bg-white/80"/> : <Send className="h-4 w-4"/>}</button></div><p className="mt-2 text-[10px] text-slate-500">No external AI provider is connected.</p></form>
        <Link href={assistantHref} className="flex items-center justify-center gap-1 border-t px-4 py-2.5 text-xs font-bold text-[#B9470C] hover:bg-orange-50">Open full assistant workspace <ArrowUpRight className="h-3.5 w-3.5"/></Link>
      </>}
    </section>}
    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="floating-agent-panel" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-3 text-sm font-extrabold text-white shadow-lg shadow-orange-500/30 transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700"><MessageCircle className="h-4 w-4"/><span>Ask AI Munshi</span></button>
  </div>;
}
