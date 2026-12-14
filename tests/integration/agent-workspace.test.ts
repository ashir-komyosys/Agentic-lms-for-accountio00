import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as agentsGet, POST as agentsPost } from "@/app/api/v1/agents/route";

function useDemoContext(userId: string, mode: ServerAuthContext["mode"] = "demo_mock") {
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === userId)!;
  const subject = buildDemoAuthorizationSubject(store, user);
  const context: ServerAuthContext = {
    mode, userId: user.id, email: user.email, fullName: user.fullName,
    primaryRole: user.primaryRole, accountStatus: subject.accountStatus,
    emailVerified: user.emailVerified, mfaEnabled: false, preferredTheme: "light",
    preferredLocale: "en", assignedRoles: user.organizationId ? [{ roleCode: user.primaryRole, roleName: user.primaryRole, organizationId: user.organizationId, organizationName: store.organizations.find((item) => item.id === user.organizationId)?.name ?? null }] : [],
    subject,
  };
  loadContext.mockResolvedValue({ context, errorCode: null });
  return { store, user };
}

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/v1/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("role-scoped simulated AI assistant", () => {
  it("answers with authorized role data and persists conversation history", async () => {
    const store = getDemoStore();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER" && item.id.endsWith("2211"))!;
    useDemoContext(teacher.id);
    const before = store.aiAgentSessions.length;
    const response = await agentsPost(jsonRequest({ action: "send_message", message: "Summarize my progress and attendance." }));
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result.assistantMessage.content).toContain("your teaching-workspace snapshot");
    expect(result.assistantMessage.content).toContain("Assigned batches");
    expect(store.aiAgentSessions).toHaveLength(before + 1);
    expect(store.aiAgentMessages.filter((item) => item.sessionId === result.session.id)).toHaveLength(2);

    const student = store.users.find((item) => item.primaryRole === "STUDENT")!;
    useDemoContext(student.id);
    const studentHistory = await (await agentsGet()).json();
    expect(studentHistory.sessions).toHaveLength(0);
    expect(studentHistory.messages).toHaveLength(0);
  });

  it("requires specific permission and confirmation before saving an action draft", async () => {
    const store = getDemoStore();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER" && item.id.endsWith("2211"))!;
    useDemoContext(teacher.id);
    const quizCount = store.quizzes.length;
    const previewResponse = await agentsPost(jsonRequest({ action: "send_message", message: "Create a quiz draft for my course." }));
    expect(previewResponse.status).toBe(201);
    const preview = await previewResponse.json();
    expect(preview.toolExecution.status).toBe("PENDING_CONFIRMATION");
    expect(preview.toolExecution.requiredPermission).toBe("quizzes.create");
    expect(store.quizzes).toHaveLength(quizCount);

    const approved = await agentsPost(jsonRequest({ action: "decide_tool", executionId: preview.toolExecution.id, decision: "approve_draft" }));
    expect(approved.status).toBe(200);
    expect(store.aiToolExecutions[0].status).toBe("DRAFT_SAVED");
    expect(store.aiToolExecutions[0].resultSummary).toMatchObject({ draftOnly: true });
    expect(store.quizzes).toHaveLength(quizCount);
    expect(store.auditLogs.some((item) => item.action === "AI_DRAFT_PREVIEW_APPROVED")).toBe(true);

    const student = store.users.find((item) => item.primaryRole === "STUDENT")!;
    useDemoContext(student.id);
    const denied = await agentsPost(jsonRequest({ action: "send_message", message: "Create a quiz for me." }));
    const deniedResult = await denied.json();
    expect(denied.status).toBe(201);
    expect(deniedResult.toolExecution.status).toBe("DENIED");
    expect(store.quizzes).toHaveLength(quizCount);
  });

  it("rejects access to another user's session and refuses non-demo sessions", async () => {
    const store = getDemoStore();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER")!;
    useDemoContext(teacher.id);
    const created = await agentsPost(jsonRequest({ action: "send_message", message: "Help me plan class." }));
    const sessionId = (await created.json()).session.id;
    const student = store.users.find((item) => item.primaryRole === "STUDENT")!;
    useDemoContext(student.id);
    expect((await agentsPost(jsonRequest({ action: "send_message", sessionId, message: "Read that chat" }))).status).toBe(404);

    useDemoContext(teacher.id, "supabase");
    expect((await agentsGet()).status).toBe(503);
    expect((await agentsPost(jsonRequest({ action: "send_message", message: "Hello" }))).status).toBe(503);
  });
});
