import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { buildRoleScopedSnapshot, detectSensitiveDraft, generateSimulatedResponse } from "@/lib/agents/simulated";

export const runtime = "nodejs";

const messageInput = z.object({ action: z.literal("send_message"), sessionId: z.string().uuid().optional(), message: z.string().trim().min(1).max(4000) });
const decisionInput = z.object({ action: z.literal("decide_tool"), executionId: z.string().uuid(), decision: z.enum(["approve_draft", "reject"]) });

async function parseRequest(request: Request) {
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) return { body: await request.json(), attachments: [] as File[] };
  const form = await request.formData();
  const body = Object.fromEntries(Array.from(form.entries()).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const attachments = form.getAll("attachments").filter((item): item is File => item instanceof File && item.size > 0);
  return { body, attachments };
}

function organizationIdForUser(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, store: ReturnType<typeof getDemoStore>) {
  const user = store.users.find((item) => item.id === context.userId);
  return user?.organizationId ?? context.assignedRoles.find((item) => item.roleCode === context.primaryRole)?.organizationId ?? null;
}

function demoOnly(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>) {
  return context.mode === "demo_mock" && isDemoModeRuntimeActive();
}

export async function GET() {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!demoOnly(context)) return NextResponse.json({ error: "DEMO_ASSISTANT_UNAVAILABLE", message: "The simulated assistant is available in development demo mode only." }, { status: 503 });
  const organizationId = organizationIdForUser(context, getDemoStore());
  if (!authorizeAction(context, "agents.execute", { organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const store = getDemoStore();
  const sessions = store.aiAgentSessions.filter((item) => item.ownerUserId === context.userId && item.roleCode === context.primaryRole).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50);
  const sessionIds = new Set(sessions.map((item) => item.id));
  return NextResponse.json({
    sessions,
    messages: store.aiAgentMessages.filter((item) => sessionIds.has(item.sessionId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    toolExecutions: store.aiToolExecutions.filter((item) => sessionIds.has(item.sessionId)),
  });
}

export async function POST(request: Request) {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!demoOnly(context)) return NextResponse.json({ error: "DEMO_ASSISTANT_UNAVAILABLE" }, { status: 503 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  const store = getDemoStore();
  const organizationId = organizationIdForUser(context, store);
  if (!authorizeAction(context, "agents.execute", { organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN", message: "Your current role cannot use the assistant." }, { status: 403 });

  let requestData: { body: unknown; attachments: File[] };
  try { requestData = await parseRequest(request); }
  catch { return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 }); }
  const body = requestData.body as Record<string, unknown>;
  if (body.action === "send_message") {
    const result = messageInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    if (requestData.attachments.length > 3 || requestData.attachments.some((file) => file.size > 2 * 1024 * 1024)) return NextResponse.json({ error: "ATTACHMENT_LIMIT", message: "Attach up to 3 files, 2 MB each." }, { status: 413 });
    const session = result.data.sessionId
      ? store.aiAgentSessions.find((item) => item.id === result.data.sessionId && item.ownerUserId === context.userId && item.roleCode === context.primaryRole)
      : null;
    if (result.data.sessionId && !session) return NextResponse.json({ error: "SESSION_NOT_FOUND" }, { status: 404 });
    const now = new Date().toISOString();
    const activeSession = session ?? {
      id: crypto.randomUUID(), ownerUserId: context.userId, roleCode: context.primaryRole, organizationId,
      title: result.data.message.slice(0, 72), createdAt: now, updatedAt: now,
    };
    if (!session) store.aiAgentSessions.unshift(activeSession);
    const attachments = requestData.attachments.map((file) => ({ fileName: file.name.replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 140), sizeBytes: file.size }));
    store.aiAgentMessages.push({ id: crypto.randomUUID(), sessionId: activeSession.id, sender: "USER", content: result.data.message, attachments, createdAt: now });
    activeSession.updatedAt = now;

    const sensitiveDraft = detectSensitiveDraft(result.data.message);
    let toolExecution: typeof store.aiToolExecutions[number] | null = null;
    let assistantContent: string;
    if (sensitiveDraft) {
      const permission = authorizeAction(context, sensitiveDraft.permission, { organizationId });
      const toolId = crypto.randomUUID();
      const previewOnly = `Draft preview: ${sensitiveDraft.description}. Request: ${result.data.message.slice(0, 240)}`;
      toolExecution = {
        id: toolId, sessionId: activeSession.id, requesterId: context.userId, toolName: sensitiveDraft.toolName,
        requiredPermission: sensitiveDraft.permission, organizationId, proposedAction: previewOnly,
        status: permission.allowed ? "PENDING_CONFIRMATION" : "DENIED", requiresHumanConfirmation: true,
        confirmedByUser: permission.allowed ? null : false,
        resultSummary: permission.allowed ? { previewOnly: true, status: "Pending your approval" } : { reason: permission.reason },
        createdAt: now, decidedAt: permission.allowed ? null : now,
      };
      store.aiToolExecutions.unshift(toolExecution);
      assistantContent = permission.allowed
        ? `${sensitiveDraft.description}. Review the preview below. If you approve it, the assistant will save an unexecuted draft in this conversation. No official record will change.`
        : `I can explain how to request this, but your current role does not have ${sensitiveDraft.permission}. No action was taken.`;
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: permission.allowed ? "AI_TOOL_PREVIEW_CREATED" : "AI_TOOL_ACTION_DENIED", resourceType: "ai_tool_execution", resourceId: toolId, outcome: permission.allowed ? "SUCCESS" : "DENIED", details: { toolName: sensitiveDraft.toolName, permission: sensitiveDraft.permission, previewOnly: true } });
    } else {
      const wantsSnapshot = /\b(summary|progress|status|attendance|enrollment|enrolment|courses|learners|students|reports?)\b/i.test(result.data.message);
      const snapshot = wantsSnapshot ? buildRoleScopedSnapshot(context, store) : undefined;
      assistantContent = generateSimulatedResponse({ roleCode: context.primaryRole, prompt: result.data.message, attachmentNames: attachments.map((item) => item.fileName), snapshot });
      if (wantsSnapshot) appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: "AI_SCOPED_SUMMARY_READ", resourceType: "ai_agent_session", resourceId: activeSession.id, details: { roleCode: context.primaryRole } });
    }
    const assistantMessage = { id: crypto.randomUUID(), sessionId: activeSession.id, sender: "ASSISTANT" as const, content: assistantContent, attachments: [], createdAt: new Date().toISOString() };
    store.aiAgentMessages.push(assistantMessage);
    const sessionMessages = store.aiAgentMessages.filter((item) => item.sessionId === activeSession.id);
    if (sessionMessages.length > 80) store.aiAgentMessages.splice(0, sessionMessages.length - 80);
    return NextResponse.json({ session: activeSession, userMessage: store.aiAgentMessages.at(-2), assistantMessage, toolExecution }, { status: session ? 200 : 201 });
  }

  if (body.action === "decide_tool") {
    const result = decisionInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    const execution = store.aiToolExecutions.find((item) => item.id === result.data.executionId && item.requesterId === context.userId);
    if (!execution) return NextResponse.json({ error: "TOOL_NOT_FOUND" }, { status: 404 });
    if (execution.status !== "PENDING_CONFIRMATION" || !execution.requiresHumanConfirmation) return NextResponse.json({ error: "TOOL_DECISION_FINAL" }, { status: 409 });
    const permission = authorizeAction(context, execution.requiredPermission, { organizationId: execution.organizationId });
    const now = new Date().toISOString();
    const approved = result.data.decision === "approve_draft" && permission.allowed;
    execution.confirmedByUser = approved;
    execution.status = approved ? "DRAFT_SAVED" : "DENIED";
    execution.decidedAt = now;
    execution.resultSummary = approved
      ? { draftOnly: true, action: execution.toolName, proposedAction: execution.proposedAction, notice: "Saved as an unexecuted draft. No official record was changed." }
      : { draftOnly: true, reason: result.data.decision === "reject" ? "The user rejected this draft preview." : permission.reason };
    const note = approved
      ? "Draft preview approved and saved in this conversation. It remains unexecuted; no official record was changed."
      : result.data.decision === "reject" ? "Draft preview rejected. No action was taken." : "Your permission changed before confirmation, so no action was taken.";
    const assistantMessage = { id: crypto.randomUUID(), sessionId: execution.sessionId, sender: "ASSISTANT" as const, content: note, attachments: [], createdAt: now };
    store.aiAgentMessages.push(assistantMessage);
    const session = store.aiAgentSessions.find((item) => item.id === execution.sessionId)!;
    session.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: execution.organizationId, action: approved ? "AI_DRAFT_PREVIEW_APPROVED" : "AI_DRAFT_PREVIEW_REJECTED", resourceType: "ai_tool_execution", resourceId: execution.id, outcome: approved ? "SUCCESS" : result.data.decision === "reject" ? "SUCCESS" : "DENIED", details: { toolName: execution.toolName, previewOnly: true } });
    return NextResponse.json({ execution, assistantMessage });
  }

  return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
}
