"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LifeBuoy, MessageCircle, Send } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import type { DemoSupportTicket, DemoSupportTicketMessage } from "@/lib/demo/types";

type SupportRole = "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "TEACHER" | "STUDENT";
type Ticket = DemoSupportTicket & {
  requesterName: string;
  assigneeName: string | null;
  canManage: boolean;
  canReply: boolean;
  messages: Array<DemoSupportTicketMessage & { authorName: string; authorRole: string }>;
};
type Assignee = { id: string; fullName: string; role: string };
const categories = [
  "ACADEMIC",
  "TECHNICAL",
  "ATTENDANCE",
  "QUIZ_ISSUE",
  "CERTIFICATE",
  "BILLING",
  "OTHER",
] as const;
const priorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
const statuses = ["OPEN", "IN_PROGRESS", "WAITING_USER", "RESOLVED", "CLOSED"] as const;

export function SupportWorkspace({ role }: { role: SupportRole }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const selectedIdRef = useRef("");
  const [category, setCategory] = useState<(typeof categories)[number]>("ACADEMIC");
  const [priority, setPriority] = useState<(typeof priorities)[number]>("NORMAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [reply, setReply] = useState("");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]>("OPEN");
  const [assigneeId, setAssigneeId] = useState("");
  const [selectedPriority, setSelectedPriority] =
    useState<(typeof priorities)[number]>("NORMAL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = tickets.find((ticket) => ticket.id === selectedId) ?? null;

  const request = useRef<AbortController | null>(null);
  const load = useCallback(async (preferredId?: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    try {
      const response = await fetch("/api/v1/support", {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load support tickets.");
      if (controller !== request.current) return;
      const nextTickets = data.tickets as Ticket[];
      setTickets(nextTickets);
      setAssignees(data.assignees as Assignee[]);
      const rememberedId = selectedIdRef.current;
      const nextId =
        preferredId && nextTickets.some((ticket) => ticket.id === preferredId)
          ? preferredId
          : nextTickets.some((ticket) => ticket.id === rememberedId)
          ? rememberedId
          : nextTickets[0]?.id ?? "";
      selectedIdRef.current = nextId;
      setSelectedId(nextId);
      const ticket = nextTickets.find((item) => item.id === nextId);
      if (ticket) {
        setStatus(ticket.status);
        setSelectedPriority(ticket.priority);
        setAssigneeId(ticket.assignedTo ?? "");
      }
      setError("");
    } catch (cause) {
      if (request.current !== controller) return;
      setTickets([]);
      setAssignees([]);
      setError(
        controller.signal.aborted
          ? "Loading timed out. Refresh to retry."
          : cause instanceof Error
          ? cause.message
          : "Could not load support tickets."
      );
    } finally {
      window.clearTimeout(timeout);
      if (controller === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [load]);

  async function send(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Support request failed.");
      if (!request.current) return null;
      await load(data.ticket?.id ?? selectedId);
      return data;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Support request failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = await send({ action: "create", category, priority, subject, description });
    if (data?.ticket) {
      setSubject("");
      setDescription("");
    }
  }

  async function replyToTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !reply.trim()) return;
    const data = await send({ action: "reply", ticketId: selected.id, body: reply });
    if (data) setReply("");
  }

  async function updateTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || reason.trim().length < 5) return;
    const data = await send({
      action: "update",
      ticketId: selected.id,
      status,
      priority: selectedPriority,
      assignedTo: assigneeId || null,
      reason,
    });
    if (data) setReason("");
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Help & Service"
        title="Support Center"
        description="Create a request, follow its conversation, and receive updates in your notification center. Ticket access follows your account and organization scope."
      />

      {error && (
        <AlertBanner tone="error" role="alert">
          {error.replaceAll("_", " ")}
        </AlertBanner>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        <Card className="p-5 xl:col-span-4">
          <SectionHeader
            icon={<LifeBuoy className="h-4 w-4" />}
            title="Open a support ticket"
            description="Your organization is set from your signed-in account."
          />
          <form onSubmit={createTicket} className="mt-4 space-y-3">
            <label className="acc-form-field">
              Category
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as typeof category)}
              >
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Priority
              <select
                value={priority}
                onChange={(event) => setPriority(event.target.value as typeof priority)}
              >
                {priorities.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-form-field">
              Subject
              <input
                required
                minLength={4}
                maxLength={160}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Briefly describe the issue"
              />
            </label>
            <label className="acc-form-field">
              Details
              <textarea
                required
                minLength={10}
                maxLength={4000}
                rows={5}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Include what happened and what you need"
              />
            </label>
            <button
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> Create ticket
            </button>
          </form>
        </Card>

        <Card className="p-5 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">
              {role === "STUDENT" || role === "TEACHER" ? "My tickets" : "Support queue"}
            </h2>
            <StatusBadge tone="brand">{tickets.length}</StatusBadge>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              <SkeletonBlock className="h-16 w-full" />
              <SkeletonBlock className="h-16 w-full" />
            </div>
          ) : tickets.length ? (
            <div className="acc-scroll max-h-[680px] space-y-2 overflow-y-auto">
              {tickets.map((ticket) => (
                <button
                  type="button"
                  key={ticket.id}
                  onClick={() => {
                    selectedIdRef.current = ticket.id;
                    setSelectedId(ticket.id);
                    setStatus(ticket.status);
                    setSelectedPriority(ticket.priority);
                    setAssigneeId(ticket.assignedTo ?? "");
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    ticket.id === selectedId
                      ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                      : "border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {ticket.ticketCode}
                    </span>
                    <StatusBadge tone="neutral">{ticket.status.replaceAll("_", " ")}</StatusBadge>
                  </div>
                  <b className="mt-1 block truncate text-sm text-[var(--text-primary)]">
                    {ticket.subject}
                  </b>
                  <span className="mt-1 block text-[11px] text-[var(--text-muted)]">
                    {ticket.requesterName} · {ticket.category.replaceAll("_", " ")} ·{" "}
                    {ticket.priority}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-[var(--background)] p-6 text-center text-xs text-[var(--text-muted)]">
              No tickets yet. Create a request to start a conversation.
            </p>
          )}
        </Card>

        <Card className="min-h-[430px] p-5 xl:col-span-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="text-sm font-bold">{selected?.ticketCode ?? "Conversation"}</h2>
              </div>
              <p className="mt-1 text-sm font-semibold">
                {selected?.subject ?? "Select a ticket"}
              </p>
            </div>
            {selected && (
              <StatusBadge tone="neutral">{selected.status.replaceAll("_", " ")}</StatusBadge>
            )}
          </div>

          {selected ? (
            <>
              <div className="acc-scroll mt-4 max-h-[320px] space-y-3 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <div className="rounded-xl border border-[var(--primary)]/20 bg-[var(--surface)] p-3">
                  <p className="text-xs font-bold">{selected.requesterName} · Request</p>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                    {selected.description}
                  </p>
                  <small className="mt-2 block text-[10px] text-[var(--text-muted)] tabular-nums">
                    {new Date(selected.createdAt).toLocaleString()}
                  </small>
                </div>

                {selected.messages.map((message) => (
                  <div
                    key={message.id}
                    className={`rounded-xl border p-3 ${
                      message.authorRole === "STUDENT" || message.authorRole === "TEACHER"
                        ? "border-[var(--border)] bg-[var(--surface)]"
                        : "border-[var(--primary)]/20 bg-[var(--primary-soft)]"
                    }`}
                  >
                    <p className="text-xs font-bold">
                      {message.authorName} · {message.authorRole.replaceAll("_", " ")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                      {message.body}
                    </p>
                    <small className="mt-2 block text-[10px] text-[var(--text-muted)] tabular-nums">
                      {new Date(message.createdAt).toLocaleString()}
                    </small>
                  </div>
                ))}
              </div>

              {selected.canManage && (
                <form
                  onSubmit={updateTicket}
                  className="mt-3 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="text-[11px] font-semibold">
                      Status
                      <select
                        value={status}
                        onChange={(event) => setStatus(event.target.value as typeof status)}
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-xs"
                      >
                        {statuses.map((item) => (
                          <option key={item} value={item}>
                            {item.replaceAll("_", " ")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold">
                      Priority
                      <select
                        value={selectedPriority}
                        onChange={(event) =>
                          setSelectedPriority(event.target.value as typeof selectedPriority)
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-xs"
                      >
                        {priorities.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold">
                      Assignee
                      <select
                        value={assigneeId}
                        onChange={(event) => setAssigneeId(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {assignees.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.fullName} · {agent.role.replaceAll("_", " ")}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      required
                      minLength={5}
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Reason for this queue update"
                      className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                    />
                    <button
                      disabled={busy}
                      className="rounded-xl border border-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-accessible)] disabled:opacity-50"
                    >
                      Update
                    </button>
                  </div>
                </form>
              )}

              {selected.canReply ? (
                <form onSubmit={replyToTicket} className="mt-3 flex gap-2">
                  <textarea
                    required
                    minLength={2}
                    maxLength={4000}
                    rows={2}
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-sm"
                    placeholder="Write a reply…"
                  />
                  <button
                    disabled={busy}
                    aria-label="Send reply"
                    className="self-end rounded-xl bg-[var(--primary)] p-3 text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <p className="mt-3 rounded-xl bg-[var(--background)] p-2.5 text-xs text-[var(--text-muted)]">
                  This ticket is closed. Contact the support team if you need further help.
                </p>
              )}
            </>
          ) : (
            <p className="mt-12 text-center text-xs text-[var(--text-muted)]">
              Choose a ticket to review its status and replies.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
