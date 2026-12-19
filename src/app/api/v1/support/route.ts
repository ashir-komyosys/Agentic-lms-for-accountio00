import { workspaceRequest } from "@/lib/supabase/workspace";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import type { DemoSupportTicket } from "@/lib/demo/types";

const categories = ["ACADEMIC", "TECHNICAL", "ATTENDANCE", "QUIZ_ISSUE", "CERTIFICATE", "BILLING", "OTHER"] as const;
const priorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
const statuses = ["OPEN", "IN_PROGRESS", "WAITING_USER", "RESOLVED", "CLOSED"] as const;
const createSchema = z.object({ action: z.literal("create"), category: z.enum(categories), priority: z.enum(priorities).default("NORMAL"), subject: z.string().trim().min(4).max(160), description: z.string().trim().min(10).max(4000) });
const replySchema = z.object({ action: z.literal("reply"), ticketId: z.string().min(1), body: z.string().trim().min(2).max(4000) });
const updateSchema = z.object({ action: z.literal("update"), ticketId: z.string().min(1), status: z.enum(statuses).optional(), priority: z.enum(priorities).optional(), assignedTo: z.string().uuid().nullable().optional(), reason: z.string().trim().min(5).max(500) }).refine((value) => value.status || value.priority || value.assignedTo !== undefined, { message: "Provide a ticket field to update." });
const schema = z.union([createSchema, replySchema, updateSchema]);

async function authorizedContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  if (!["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"].includes(context.primaryRole)) return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  return { context, response: null };
}

function canManage(context: NonNullable<Awaited<ReturnType<typeof authorizedContext>>["context"]>, organizationId: string | null) {
  if (context.primaryRole === "ORGANIZATION_COORDINATOR" && (!organizationId || !context.subject.activeOrgMemberships.includes(organizationId))) return false;
  return authorizeAction(context, "support.manage", { organizationId }).allowed;
}

function canView(context: NonNullable<Awaited<ReturnType<typeof authorizedContext>>["context"]>, ticket: DemoSupportTicket) {
  return ticket.requesterId === context.userId || ticket.assignedTo === context.userId || canManage(context, ticket.organizationId);
}

function supportPath(role: string) {
  const segment = role === "ORGANIZATION_COORDINATOR" ? "organization" : role.toLowerCase().replace("_", "-");
  return `/dashboard/${segment}/support`;
}

function notify(store: ReturnType<typeof getDemoStore>, recipientUserId: string, title: string, body: string, actionUrl: string) {
  store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId, category: "SUPPORT", title, body, actionUrl, isRead: false, readAt: null, createdAt: new Date().toISOString() });
}

function notifySupportTeam(store: ReturnType<typeof getDemoStore>, ticket: DemoSupportTicket, skipUserId?: string) {
  const staff = store.users.filter((user) => {
    if (user.id === skipUserId || user.accountStatus !== "ACTIVE" || !user.emailVerified) return false;
    if (user.primaryRole === "SUPER_ADMIN") return true;
    if (user.primaryRole === "ADMIN") return !ticket.organizationId || !user.organizationId || user.organizationId === ticket.organizationId;
    return user.primaryRole === "ORGANIZATION_COORDINATOR" && Boolean(ticket.organizationId && user.organizationId === ticket.organizationId);
  });
  for (const user of staff) notify(store, user.id, `New support ticket ${ticket.ticketCode}`, ticket.subject, supportPath(user.primaryRole));
}

function eligibleAssignees(store: ReturnType<typeof getDemoStore>, organizationId: string | null) {
  return store.users.filter((user) => {
    if (!user.emailVerified || user.accountStatus !== "ACTIVE") return false;
    if (!["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER"].includes(user.primaryRole)) return false;
    if (!organizationId || user.primaryRole === "SUPER_ADMIN") return true;
    if (user.primaryRole === "ADMIN" && !user.organizationId) return true;
    if (user.organizationId === organizationId) return true;
    return user.primaryRole === "TEACHER" && store.batches.some((batch) => batch.organizationIds.includes(organizationId) && batch.teacherIds.includes(user.id));
  }).map(({ id, fullName, primaryRole }) => ({ id, fullName, role: primaryRole }));
}

export async function GET() {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  if (context.mode === "supabase") return workspaceRequest("support_workspace", context.userId);
  const store = getDemoStore();
  const tickets = store.supportTickets.filter((ticket) => canView(context, ticket)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((ticket) => ({
    ...ticket,
    requesterName: store.users.find((user) => user.id === ticket.requesterId)?.fullName ?? "User",
    assigneeName: store.users.find((user) => user.id === ticket.assignedTo)?.fullName ?? null,
    canManage: canManage(context, ticket.organizationId),
    canReply: ticket.status !== "CLOSED" && (ticket.requesterId === context.userId || ticket.assignedTo === context.userId || canManage(context, ticket.organizationId)),
    messages: store.supportTicketMessages.filter((message) => message.ticketId === ticket.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((message) => ({ ...message, authorName: store.users.find((user) => user.id === message.authorId)?.fullName ?? "User", authorRole: store.users.find((user) => user.id === message.authorId)?.primaryRole ?? "CUSTOM" })),
  }));
  const user = store.users.find((item) => item.id === context.userId);
  const organizationId = user?.organizationId ?? null;
  return NextResponse.json({ tickets, assignees: canManage(context, organizationId) ? eligibleAssignees(store, organizationId) : [] });
}

export async function POST(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  const payload = await request.json().catch(() => null);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (context.mode === "supabase") return workspaceRequest("support_workspace", context.userId, input);
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === context.userId);
  if (!user) return NextResponse.json({ error: "PROFILE_MISSING" }, { status: 403 });
  const now = new Date().toISOString();

  if (input.action === "create") {
    const ticket: DemoSupportTicket = {
      id: crypto.randomUUID(),
      ticketCode: `SUP-${new Date().getFullYear()}-${String(store.supportTickets.length + 1).padStart(5, "0")}`,
      requesterId: context.userId,
      organizationId: user.organizationId,
      category: input.category,
      subject: input.subject,
      description: input.description,
      priority: input.priority,
      status: "OPEN",
      assignedTo: null,
      createdAt: now,
      updatedAt: now,
    };
    while (store.supportTickets.some((item) => item.ticketCode === ticket.ticketCode)) ticket.ticketCode = `SUP-${new Date().getFullYear()}-${String(Number(ticket.ticketCode.split("-").at(-1)) + 1).padStart(5, "0")}`;
    store.supportTickets.unshift(ticket);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: ticket.organizationId, action: "SUPPORT_TICKET_CREATED", resourceType: "support_tickets", resourceId: ticket.id, details: { category: ticket.category, priority: ticket.priority } });
    notifySupportTeam(store, ticket, context.userId);
    return NextResponse.json({ ticket }, { status: 201 });
  }

  const ticket = store.supportTickets.find((item) => item.id === input.ticketId);
  if (!ticket || !canView(context, ticket)) return NextResponse.json({ error: "TICKET_NOT_FOUND" }, { status: 404 });

  if (input.action === "reply") {
    if (ticket.status === "CLOSED") return NextResponse.json({ error: "TICKET_CLOSED" }, { status: 409 });
    const mayReply = ticket.requesterId === context.userId || ticket.assignedTo === context.userId || canManage(context, ticket.organizationId);
    if (!mayReply) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const message = { id: crypto.randomUUID(), ticketId: ticket.id, authorId: context.userId, body: input.body, createdAt: now };
    store.supportTicketMessages.push(message);
    if (ticket.requesterId === context.userId && ["WAITING_USER", "RESOLVED"].includes(ticket.status)) ticket.status = "OPEN";
    ticket.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: ticket.organizationId, action: "SUPPORT_TICKET_REPLIED", resourceType: "support_tickets", resourceId: ticket.id, details: { messageId: message.id } });
    if (ticket.requesterId === context.userId) {
      if (ticket.assignedTo) notify(store, ticket.assignedTo, `New reply on ${ticket.ticketCode}`, ticket.subject, supportPath(store.users.find((item) => item.id === ticket.assignedTo)?.primaryRole ?? "TEACHER"));
      else notifySupportTeam(store, ticket, context.userId);
    } else {
      notify(store, ticket.requesterId, `Support replied to ${ticket.ticketCode}`, ticket.subject, supportPath(store.users.find((item) => item.id === ticket.requesterId)?.primaryRole ?? "STUDENT"));
    }
    return NextResponse.json({ message, status: ticket.status }, { status: 201 });
  }

  if (!canManage(context, ticket.organizationId)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const updates: Record<string, unknown> = {};
  if (input.status) { ticket.status = input.status; updates.status = input.status; }
  if (input.priority) { ticket.priority = input.priority; updates.priority = input.priority; }
  if (input.assignedTo !== undefined) {
    const assignee = input.assignedTo ? store.users.find((item) => item.id === input.assignedTo) : null;
    if (input.assignedTo && (!assignee || !eligibleAssignees(store, ticket.organizationId).some((item) => item.id === assignee.id))) return NextResponse.json({ error: "INVALID_ASSIGNEE" }, { status: 422 });
    ticket.assignedTo = assignee?.id ?? null;
    updates.assignedTo = ticket.assignedTo;
  }
  ticket.updatedAt = now;
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: ticket.organizationId, action: "SUPPORT_TICKET_UPDATED", resourceType: "support_tickets", resourceId: ticket.id, details: { ...updates, reason: input.reason } });
  if (ticket.requesterId !== context.userId) notify(store, ticket.requesterId, `Ticket ${ticket.ticketCode} updated`, input.reason, supportPath(store.users.find((item) => item.id === ticket.requesterId)?.primaryRole ?? "STUDENT"));
  if (ticket.assignedTo && ticket.assignedTo !== context.userId) notify(store, ticket.assignedTo, `Ticket ${ticket.ticketCode} assigned`, input.reason, supportPath(store.users.find((item) => item.id === ticket.assignedTo)?.primaryRole ?? "TEACHER"));
  return NextResponse.json({ ticket });
}
