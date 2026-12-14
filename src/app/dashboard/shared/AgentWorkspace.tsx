"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Bot, Check, Clock3, FileText, Plus, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import type { AppRoleCode } from "@/types/domain";

type AgentRole = Extract<AppRoleCode, "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT">;
type AgentSession = { id: string; title: string; createdAt: string; updatedAt: string };
type AgentMessage = { id: string; sessionId: string; sender: "USER" | "ASSISTANT" | "TOOL"; content: string; attachments: Array<{ fileName: string; sizeBytes: number }>; createdAt: string };
type ToolExecution = { id: string; sessionId: string; requesterId: string; toolName: string; requiredPermission: string; proposedAction: string; status: "PENDING_CONFIRMATION" | "DRAFT_SAVED" | "DENIED"; resultSummary: Record<string, unknown>; createdAt: string; decidedAt: string | null };
type AgentData = { sessions: AgentSession[]; messages: AgentMessage[]; toolExecutions: ToolExecution[] };

const prompts: Record<AgentRole, string[]> = {
  SUPER_ADMIN: ["Summarize platform status", "Explain a policy rule", "Draft a permission change preview"],
  ADMIN: ["Summarize academic operations", "Summarize pending approvals", "Draft a quiz for teacher review"],
  ORGANIZATION_COORDINATOR: ["Summarize our student progress", "Summarize attendance", "Explain certificate distribution"],
  TEACHER: ["Summarize my submissions to review", "Draft a quiz for my course", "Create a lesson outline"],
  STUDENT: ["Explain my learning progress", "Explain a hard topic in Urdu", "Make a practice quiz"],
};
const assistantTitle: Record<AgentRole, string> = {
  SUPER_ADMIN: "Platform Operations Assistant", ADMIN: "Academic Operations Assistant",
  ORGANIZATION_COORDINATOR: "Institution Assistant", TEACHER: "Teaching Copilot", STUDENT: "AI Learning Tutor",
};

const emptyData: AgentData = { sessions: [], messages: [], toolExecutions: [] };

export function AgentWorkspace({ role }: { role: AgentRole }) {
  const [data, setData] = useState<AgentData>(emptyData);
  const [activeSessionId, setActiveSessionId] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/v1/agents", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not load assistant history.");
      setData(result as AgentData);
      setActiveSessionId((current) => current && result.sessions.some((session: AgentSession) => session.id === current) ? current : result.sessions[0]?.id ?? "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load assistant history."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const activeMessages = useMemo(() => data.messages.filter((item) => item.sessionId === activeSessionId), [data.messages, activeSessionId]);
  const activeTools = useMemo(() => data.toolExecutions.filter((item) => item.sessionId === activeSessionId), [data.toolExecutions, activeSessionId]);
  const latestPendingTool = activeTools.find((item) => item.status === "PENDING_CONFIRMATION");

  async function sendMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || (!message.trim() && !files.length)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const body = new FormData(); body.set("action", "send_message"); body.set("message", message.trim() || "Review these files.");
      if (activeSessionId) body.set("sessionId", activeSessionId);
      for (const file of files) body.append("attachments", file);
      const response = await fetch("/api/v1/agents", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Message could not be sent.");
      setActiveSessionId(result.session.id); setMessage(""); setFiles([]);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Message could not be sent."); }
    finally { setBusy(false); }
  }

  async function decideTool(executionId: string, decision: "approve_draft" | "reject") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/v1/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "decide_tool", executionId, decision }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "The draft decision could not be saved.");
      setNotice(decision === "approve_draft" ? "Draft preview saved. It is still unexecuted." : "Draft preview rejected. No action was taken.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The draft decision could not be saved."); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6 lg:p-8">
    <header className="acc-dashboard-heading"><div><span className="acc-eyebrow"><Sparkles className="h-4 w-4"/>Simulated assistant · Development mode</span><h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">{assistantTitle[role]}</h1><p className="mt-2 max-w-3xl text-sm text-slate-600">Role-scoped demo assistance with persistent chat history, safe summaries, file references, and approval previews.</p></div><div className="hidden rounded-2xl border border-orange-100 bg-white/80 p-5 text-[#EA5003] sm:block"><Bot className="h-10 w-10"/></div></header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

    <div className="grid min-h-[640px] gap-4 lg:grid-cols-[250px_1fr]">
      <aside className="rounded-2xl border border-[var(--acc-border)] bg-white p-3 shadow-sm"><div className="flex items-center justify-between px-2 py-1"><h2 className="text-xs font-bold">Conversation history</h2><button type="button" onClick={() => { setActiveSessionId(""); setError(""); }} className="rounded-lg p-2 text-[#EA5003] hover:bg-orange-50" aria-label="Start a new conversation"><Plus className="h-4 w-4"/></button></div><div className="mt-2 space-y-1">{data.sessions.map((session) => <button key={session.id} type="button" onClick={() => setActiveSessionId(session.id)} className={`block w-full rounded-xl px-3 py-2 text-left text-xs ${activeSessionId === session.id ? "bg-orange-50 font-bold text-[#EA5003]" : "text-slate-600 hover:bg-slate-50"}`}><span className="block truncate">{session.title}</span><span className="mt-1 block text-[10px] font-normal text-slate-400">{new Date(session.updatedAt).toLocaleString()}</span></button>)}{!loading && !data.sessions.length && <p className="px-3 py-4 text-xs text-slate-500">No conversations yet.</p>}</div></aside>

      <section className="flex min-h-[640px] flex-col overflow-hidden rounded-2xl border border-[var(--acc-border)] bg-white shadow-sm">
        <header className="flex items-center justify-between border-b border-[var(--acc-border)] px-4 py-3"><div className="flex items-center gap-2"><span className="rounded-xl bg-orange-50 p-2 text-[#EA5003]"><Bot className="h-4 w-4"/></span><div><h2 className="text-sm font-bold">{assistantTitle[role]}</h2><p className="text-[10px] text-slate-500">Demo responses · no external AI provider</p></div></div><span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">Simulated</span></header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
          {!activeMessages.length && <div className="mx-auto mt-8 max-w-xl text-center"><span className="mx-auto inline-flex rounded-2xl bg-orange-50 p-4 text-[#EA5003]"><Sparkles className="h-8 w-8"/></span><h3 className="mt-4 text-lg font-extrabold">How can I help?</h3><p className="mt-1 text-sm text-slate-500">Ask about the records and workflows available to your role.</p><div className="mt-5 flex flex-wrap justify-center gap-2">{prompts[role].map((prompt) => <button key={prompt} type="button" onClick={() => setMessage(prompt)} className="rounded-full border border-orange-100 bg-orange-50/60 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-orange-300">{prompt}</button>)}</div></div>}
          {activeMessages.map((item) => <div key={item.id} className={`flex ${item.sender === "USER" ? "justify-end" : "justify-start"}`}><div className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm sm:max-w-[78%] ${item.sender === "USER" ? "bg-[#EA5003] text-white" : "border border-[var(--acc-border)] bg-slate-50 text-slate-800"}`}><p>{item.content}</p>{item.attachments.length > 0 && <div className={`mt-2 space-y-1 border-t pt-2 ${item.sender === "USER" ? "border-white/30" : "border-slate-200"}`}>{item.attachments.map((attachment) => <p key={attachment.fileName} className="flex items-center gap-1.5 text-xs"><FileText className="h-3 w-3"/>{attachment.fileName} · {(attachment.sizeBytes / 1024).toFixed(0)} KB</p>)}</div>}<time className={`mt-2 block text-[10px] ${item.sender === "USER" ? "text-orange-100" : "text-slate-400"}`}>{new Date(item.createdAt).toLocaleTimeString()}</time></div></div>)}
          {latestPendingTool && <div className="ml-0 max-w-xl rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:ml-2"><div className="flex items-center gap-2 text-xs font-extrabold text-amber-950"><ShieldCheck className="h-4 w-4"/>Action preview · requires your confirmation</div><p className="mt-2 text-sm text-amber-950">{latestPendingTool.proposedAction}</p><p className="mt-2 text-xs text-amber-900">Required authority: <code>{latestPendingTool.requiredPermission}</code>. Approval saves an unexecuted draft only; official records stay unchanged.</p><div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => void decideTool(latestPendingTool.id, "approve_draft")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/>Approve draft preview</button><button type="button" disabled={busy} onClick={() => void decideTool(latestPendingTool.id, "reject")} className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"><X className="h-3.5 w-3.5"/>Reject</button></div></div>}
          {activeTools.filter((item) => item.status !== "PENDING_CONFIRMATION").map((item) => <div key={item.id} className="rounded-xl bg-slate-100 p-3 text-xs text-slate-600"><div className="flex items-center gap-2 font-bold"><Clock3 className="h-3.5 w-3.5"/>{item.toolName.replaceAll("_", " ")} · {item.status.replaceAll("_", " ")}</div><p className="mt-1">{String(item.resultSummary.notice ?? item.resultSummary.reason ?? "No action was executed.")}</p></div>)}
          {busy && <div role="status" className="flex items-center gap-2 text-xs text-slate-500"><span className="h-2 w-2 animate-pulse rounded-full bg-[#EA5003]"/>Preparing a simulated response…</div>}
        </div>

        <form onSubmit={sendMessage} className="border-t border-[var(--acc-border)] bg-slate-50/60 p-3 sm:p-4"><label htmlFor="agent-message" className="sr-only">Message the assistant</label><div className="flex items-end gap-2 rounded-2xl border border-[var(--acc-border)] bg-white p-2 focus-within:border-[#EA5003]"><textarea id="agent-message" rows={2} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} className="max-h-40 min-h-10 flex-1 resize-y border-0 bg-transparent p-2 text-sm outline-none" placeholder="Ask for a summary, explanation, or draft preview…"/><button type="submit" disabled={busy || (!message.trim() && !files.length)} className="rounded-xl bg-[#EA5003] p-3 text-white disabled:opacity-50" aria-label="Send message"><Send className="h-4 w-4"/></button></div><div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1"><label className="cursor-pointer text-xs font-semibold text-slate-600 hover:text-[#EA5003]">Attach files<input type="file" multiple className="sr-only" onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 3))}/></label><span className="text-[10px] text-slate-500">Up to 3 files, 2 MB each · files are untrusted and not sent to a provider</span></div>{files.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{files.map((file) => <span key={`${file.name}-${file.size}`} className="rounded-full bg-orange-50 px-2 py-1 text-[10px] text-slate-700">{file.name} · {(file.size / 1024).toFixed(0)} KB</span>)}</div>}</form>
      </section>
    </div>
    <p className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-500">The assistant uses simulated responses and reads only the data scope permitted to your current role. Sensitive requests require explicit review, and approval here stores a draft preview only; it does not publish courses, change grades or permissions, correct attendance, approve users, or issue certificates.</p>
  </main>;
}
