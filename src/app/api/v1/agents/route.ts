import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext, type ServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { buildRoleScopedSnapshot, detectSensitiveDraft, generateSimulatedResponse } from "@/lib/agents/simulated";
import { generateMunshiTutorReply, type TutorCourseContext } from "@/lib/agents/provider";
import { checkIntegrationReadiness, resolveAiConfig } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const messageInput = z.object({
  action: z.literal("send_message"),
  sessionId: z.string().uuid().optional(),
  courseId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(4000),
});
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

function agentTypeForRole(role: ServerAuthContext["primaryRole"]): string {
  if (role === "SUPER_ADMIN") return "SUPER_ADMIN_AGENT";
  if (role === "ADMIN") return "ADMIN_AGENT";
  if (role === "ORGANIZATION_COORDINATOR") return "ORGANIZATION_AGENT";
  if (role === "TEACHER") return "TEACHER_AGENT";
  return "STUDENT_TUTOR";
}

async function loadAuthorizedCoursesForSupabase(
  context: ServerAuthContext,
  admin: ReturnType<typeof createSupabaseAdminClient>
): Promise<Array<{ id: string; title: string; description?: string }>> {
  if (context.primaryRole === "STUDENT") {
    const { data: enrollments } = await admin
      .from("enrollments")
      .select("course_id, courses(id, title, description)")
      .eq("student_id", context.userId)
      .in("status", ["ACTIVE", "COMPLETED"])
      .limit(30);
    const map = new Map<string, { id: string; title: string; description?: string }>();
    for (const row of enrollments ?? []) {
      const c = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      if (c?.id && !map.has(c.id)) {
        map.set(c.id, { id: c.id, title: c.title, description: c.description ?? undefined });
      }
    }
    return [...map.values()];
  }

  if (context.primaryRole === "TEACHER") {
    const { data: assignments } = await admin
      .from("teacher_assignments")
      .select("course_id, courses(id, title, description)")
      .eq("teacher_id", context.userId)
      .eq("is_active", true)
      .limit(30);
    const map = new Map<string, { id: string; title: string; description?: string }>();
    for (const row of assignments ?? []) {
      const c = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      if (c?.id && !map.has(c.id)) {
        map.set(c.id, { id: c.id, title: c.title, description: c.description ?? undefined });
      }
    }
    return [...map.values()];
  }

  const { data: courses } = await admin
    .from("courses")
    .select("id, title, description")
    .is("archived_at", null)
    .neq("status", "ARCHIVED")
    .order("title", { ascending: true })
    .limit(30);
  return (courses ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description ?? undefined,
  }));
}

export async function GET() {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  if (!demoOnly(context)) {
    if (context.mode !== "supabase" || !checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "DEMO_ASSISTANT_UNAVAILABLE", message: "The assistant requires configured Supabase or development demo mode." }, { status: 503 });
    }
    const orgId = context.assignedRoles.find((r) => r.roleCode === context.primaryRole)?.organizationId ?? null;
    if (!authorizeAction(context, "agents.execute", { organizationId: orgId }).allowed) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    const ai = resolveAiConfig();
    const admin = createSupabaseAdminClient();
    const [courses, sessionsRes] = await Promise.all([
      loadAuthorizedCoursesForSupabase(context, admin),
      admin
        .from("ai_agent_sessions")
        .select("id, title, course_id, created_at, updated_at")
        .eq("user_id", context.userId)
        .eq("role_code", context.primaryRole)
        .order("updated_at", { ascending: false })
        .limit(30),
    ]);

    const sessions = (sessionsRes.data ?? []).map((s) => ({
      id: s.id,
      title: s.title ?? "Munshi Tutor chat",
      courseId: s.course_id ?? null,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    }));
    const sessionIds = sessions.map((s) => s.id);
    const messagesRes = sessionIds.length
      ? await admin
          .from("ai_agent_messages")
          .select("id, session_id, sender, content, metadata, created_at")
          .in("session_id", sessionIds)
          .order("created_at", { ascending: true })
          .limit(300)
      : { data: [] };

    const messages = (messagesRes.data ?? []).map((m) => ({
      id: m.id,
      sessionId: m.session_id,
      sender: m.sender,
      content: m.content,
      attachments: Array.isArray((m.metadata as Record<string, unknown> | null)?.attachments)
        ? ((m.metadata as Record<string, unknown>).attachments as Array<{ fileName: string; sizeBytes: number }>)
        : [],
      createdAt: m.created_at,
    }));

    return NextResponse.json({
      mode: "supabase",
      aiConfigured: ai.configured,
      courses,
      sessions,
      messages,
      toolExecutions: [],
    });
  }

  const organizationId = organizationIdForUser(context, getDemoStore());
  if (!authorizeAction(context, "agents.execute", { organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const store = getDemoStore();
  const sessions = store.aiAgentSessions.filter((item) => item.ownerUserId === context.userId && item.roleCode === context.primaryRole).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50);
  const sessionIds = new Set(sessions.map((item) => item.id));
  const courses = store.courses.filter((c) => c.status === "PUBLISHED").map((c) => ({ id: c.id, title: c.title, description: c.description }));
  return NextResponse.json({
    mode: "demo_mock",
    aiConfigured: true,
    courses,
    sessions,
    messages: store.aiAgentMessages.filter((item) => sessionIds.has(item.sessionId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    toolExecutions: store.aiToolExecutions.filter((item) => sessionIds.has(item.sessionId)),
  });
}

export async function POST(request: Request) {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });

  if (!demoOnly(context)) {
    if (context.mode !== "supabase" || !checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "DEMO_ASSISTANT_UNAVAILABLE" }, { status: 503 });
    }
    const orgId = context.assignedRoles.find((r) => r.roleCode === context.primaryRole)?.organizationId ?? null;
    if (!authorizeAction(context, "agents.execute", { organizationId: orgId }).allowed) {
      return NextResponse.json({ error: "FORBIDDEN", message: "Your current role cannot use Munshi Tutor." }, { status: 403 });
    }
    const ai = resolveAiConfig();
    if (!ai.configured) {
      return NextResponse.json(
        { error: "AI_NOT_CONFIGURED", message: "Add GEMINI_API_KEY and AI_PROVIDER=gemini in .env.local / Vercel env vars to enable Munshi Tutor." },
        { status: 503 }
      );
    }

    let requestData: { body: unknown; attachments: File[] };
    try { requestData = await parseRequest(request); }
    catch { return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 }); }
    const body = requestData.body as Record<string, unknown>;
    if (body.action !== "send_message") {
      return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
    }
    const parsed = messageInput.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 422 });
    }

    const admin = createSupabaseAdminClient();
    if (context.primaryRole === "STUDENT") {
      const { data: activeQuiz } = await admin
        .from("quiz_attempts")
        .select("id")
        .eq("student_id", context.userId)
        .eq("status", "IN_PROGRESS")
        .gt("expires_at", new Date().toISOString())
        .limit(1);
      if (activeQuiz && activeQuiz.length > 0) {
        return NextResponse.json(
          { error: "QUIZ_IN_PROGRESS", message: "Munshi Tutor is locked while you have an active quiz in progress." },
          { status: 423 }
        );
      }
    }
    const courses = await loadAuthorizedCoursesForSupabase(context, admin);
    const requestedCourseId = parsed.data.courseId;
    const matchedCourse = requestedCourseId ? courses.find((c) => c.id === requestedCourseId) ?? null : courses[0] ?? null;

    let selectedCourseContext: TutorCourseContext | null = null;
    if (matchedCourse) {
      let lectureList: Array<{ lectureNumber: number; title: string; summary?: string }> = [];
      const [{ data: mods }, { data: lecs }, roadmapRes] = await Promise.all([
        admin
          .from("modules")
          .select("title, week_start, week_end")
          .eq("course_id", matchedCourse.id)
          .order("module_number", { ascending: true })
          .limit(15),
        admin
          .from("lectures")
          .select("id, lecture_number, title, summary")
          .eq("course_id", matchedCourse.id)
          .eq("status", "PUBLISHED")
          .order("lecture_number", { ascending: true })
          .limit(25),
        context.primaryRole === "STUDENT"
          ? admin.rpc("academic_roadmap", { actor: context.userId, payload: { action: "list" } })
          : Promise.resolve({ data: null }),
      ]);
      if (context.primaryRole === "STUDENT" && roadmapRes?.data && Array.isArray((roadmapRes.data as { courses?: unknown[] }).courses)) {
        const roadmapCourse = (roadmapRes.data as { courses: Array<{ id: string; modules?: Array<{ lectures?: Array<{ lectureNumber: number; title: string; summary?: string; unlocked?: boolean }> }> }> }).courses.find(
          (c) => c.id === matchedCourse.id
        );
        if (roadmapCourse?.modules) {
          lectureList = roadmapCourse.modules
            .flatMap((m) => m.lectures ?? [])
            .filter((l) => l.unlocked)
            .map((l) => ({ lectureNumber: l.lectureNumber, title: l.title, summary: l.summary || undefined }));
        }
      } else {
        lectureList = (lecs ?? []).map((l) => ({ lectureNumber: l.lecture_number, title: l.title, summary: l.summary ?? undefined }));
      }
      selectedCourseContext = {
        id: matchedCourse.id,
        title: matchedCourse.title,
        description: matchedCourse.description,
        modules: (mods ?? []).map((m) => ({ title: m.title, weekStart: m.week_start, weekEnd: m.week_end })),
        lectures: lectureList,
      };
    }

    let sessionId = parsed.data.sessionId ?? null;
    let sessionRecord: { id: string; title: string; courseId: string | null; createdAt: string; updatedAt: string } | null = null;
    let history: Array<{ sender: "USER" | "ASSISTANT"; content: string }> = [];

    if (sessionId) {
      const { data: existingSession } = await admin
        .from("ai_agent_sessions")
        .select("id, title, course_id, created_at, updated_at")
        .eq("id", sessionId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (!existingSession) {
        return NextResponse.json({ error: "SESSION_NOT_FOUND" }, { status: 404 });
      }
      sessionRecord = {
        id: existingSession.id,
        title: existingSession.title ?? "Munshi Tutor chat",
        courseId: existingSession.course_id ?? null,
        createdAt: existingSession.created_at,
        updatedAt: existingSession.updated_at,
      };
      const { data: prevMsgs } = await admin
        .from("ai_agent_messages")
        .select("sender, content")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true })
        .limit(20);
      history = (prevMsgs ?? []).filter((m): m is { sender: "USER" | "ASSISTANT"; content: string } => m.sender === "USER" || m.sender === "ASSISTANT");
    } else {
      const { data: created, error: createErr } = await admin
        .from("ai_agent_sessions")
        .insert({
          user_id: context.userId,
          role_code: context.primaryRole,
          organization_id: orgId,
          course_id: matchedCourse?.id ?? null,
          agent_type: agentTypeForRole(context.primaryRole),
          title: parsed.data.message.slice(0, 72),
        })
        .select("id, title, course_id, created_at, updated_at")
        .single();
      if (createErr || !created) {
        return NextResponse.json(
          {
            error: "SESSION_CREATE_FAILED",
            message: createErr?.message
              ? `Could not start tutor session: ${createErr.message}`
              : "Could not start tutor session.",
          },
          { status: 503 }
        );
      }
      sessionId = created.id;
      sessionRecord = {
        id: created.id,
        title: created.title ?? parsed.data.message.slice(0, 72),
        courseId: created.course_id ?? null,
        createdAt: created.created_at,
        updatedAt: created.updated_at,
      };
    }

    let replyText: string;
    try {
      replyText = await generateMunshiTutorReply({
        roleCode: context.primaryRole,
        userName: context.fullName,
        prompt: parsed.data.message,
        history,
        selectedCourse: selectedCourseContext,
        availableCourses: courses.map((c) => ({ id: c.id, title: c.title })),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Munshi Tutor could not reach the AI provider.";
      return NextResponse.json(
        { error: "AI_PROVIDER_ERROR", message: msg },
        { status: 502 }
      );
    }

    const now = new Date().toISOString();
    const { data: insertedMsgs } = await admin
      .from("ai_agent_messages")
      .insert([
        { session_id: sessionId, sender: "USER", content: parsed.data.message, metadata: {} },
        { session_id: sessionId, sender: "ASSISTANT", content: replyText, metadata: { courseId: matchedCourse?.id ?? null } },
      ])
      .select("id, session_id, sender, content, created_at");

    await admin
      .from("ai_agent_sessions")
      .update({ updated_at: now, ...(matchedCourse ? { course_id: matchedCourse.id } : {}) })
      .eq("id", sessionId);

    const userMsgRow = insertedMsgs?.find((m) => m.sender === "USER");
    const assistantMsgRow = insertedMsgs?.find((m) => m.sender === "ASSISTANT");

    return NextResponse.json(
      {
        mode: "supabase",
        session: sessionRecord,
        userMessage: userMsgRow
          ? { id: userMsgRow.id, sessionId, sender: "USER", content: userMsgRow.content, attachments: [], createdAt: userMsgRow.created_at }
          : { id: crypto.randomUUID(), sessionId, sender: "USER", content: parsed.data.message, attachments: [], createdAt: now },
        assistantMessage: assistantMsgRow
          ? { id: assistantMsgRow.id, sessionId, sender: "ASSISTANT", content: assistantMsgRow.content, attachments: [], createdAt: assistantMsgRow.created_at }
          : { id: crypto.randomUUID(), sessionId, sender: "ASSISTANT", content: replyText, attachments: [], createdAt: now },
      },
      { status: parsed.data.sessionId ? 200 : 201 }
    );
  }

  const store = getDemoStore();
  const organizationId = organizationIdForUser(context, store);
  if (!authorizeAction(context, "agents.execute", { organizationId }).allowed) return NextResponse.json({ error: "FORBIDDEN", message: "Your current role cannot use the assistant." }, { status: 403 });

  let requestData: { body: unknown; attachments: File[] };
  try { requestData = await parseRequest(request); }
  catch { return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 }); }
  const body = requestData.body as Record<string, unknown>;
  if (body.action === "send_message") {
    if (context.primaryRole === "STUDENT") {
      const activeQuiz = store.quizAttempts.find((item) => {
        if (item.studentId !== context.userId || item.status !== "IN_PROGRESS") return false;
        const quiz = store.quizzes.find((q) => q.id === item.quizId);
        const limitMs = (quiz?.timeLimitMinutes ?? 30) * 60_000;
        return Date.now() < new Date(item.startedAt).getTime() + limitMs;
      });
      if (activeQuiz) {
        return NextResponse.json(
          { error: "QUIZ_IN_PROGRESS", message: "Munshi Tutor is locked while you have an active quiz in progress." },
          { status: 423 }
        );
      }
    }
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
