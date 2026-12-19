const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as notificationsGet, PATCH as notificationsPatch } from "@/app/api/v1/notifications/route";
import { GET as supportGet, POST as supportPost } from "@/app/api/v1/support/route";

function useContext(userId: string, mode: "demo_mock" | "supabase" = "demo_mock") {
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === userId)!;
  const subject = buildDemoAuthorizationSubject(store, user);
  const context: ServerAuthContext = {
    mode, userId: user.id, email: user.email, fullName: user.fullName, primaryRole: user.primaryRole,
    accountStatus: subject.accountStatus, emailVerified: user.emailVerified, mfaEnabled: false,
    preferredTheme: "light", preferredLocale: "en", assignedRoles: [], subject,
  };
  loadContext.mockResolvedValue({ context, errorCode: null });
  return { store, user };
}

function request(body: unknown) {
  return new Request("http://localhost/api/v1/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function patchRequest(body: unknown) {
  return new Request("http://localhost/api/v1/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("support tickets and notifications", () => {
  it("creates tickets under the signed-in user's tenant and notifies scoped support staff", async () => {
    const store = getDemoStore();
    const requester = store.users.find((user) => user.primaryRole === "STUDENT" && user.accountStatus === "ACTIVE")!;
    useContext(requester.id);
    const response = await supportPost(request({ action: "create", category: "TECHNICAL", priority: "HIGH", subject: "Cannot open course notes", description: "The course resource page shows an error when I open the lecture notes.", organizationId: "11111111-1111-4111-8111-111111111103", requesterId: "22222222-2222-4222-8222-222222222201" }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.ticket.requesterId).toBe(requester.id);
    expect(body.ticket.organizationId).toBe(requester.organizationId);
    expect(body.ticket.status).toBe("OPEN");
    expect(store.notifications.some((item) => item.category === "SUPPORT" && item.recipientUserId !== requester.id)).toBe(true);
    expect(store.auditLogs.some((item) => item.action === "SUPPORT_TICKET_CREATED" && item.resourceId === body.ticket.id)).toBe(true);
  });

  it("keeps student ticket lists private and blocks unauthorized status changes", async () => {
    const store = getDemoStore();
    const ticket = store.supportTickets[0];
    const requester = store.users.find((user) => user.id === ticket.requesterId)!;
    const other = store.users.find((user) => user.primaryRole === "STUDENT" && user.id !== requester.id && user.accountStatus === "ACTIVE")!;

    useContext(other.id);
    expect((await supportGet()).status).toBe(200);
    expect((await (await supportGet()).json()).tickets).toEqual([]);
    expect((await supportPost(request({ action: "update", ticketId: ticket.id, status: "CLOSED", reason: "Unauthorized close attempt." }))).status).toBe(404);

    useContext(requester.id);
    expect((await supportPost(request({ action: "update", ticketId: ticket.id, status: "IN_PROGRESS", reason: "Student cannot assign staff." }))).status).toBe(403);
  });

  it("lets an organization coordinator assign and update only within its organization and lets the assignee reply", async () => {
    const store = getDemoStore();
    const ticket = store.supportTickets[0];
    const coordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === ticket.organizationId)!;
    const teacher = store.users.find((user) => user.primaryRole === "TEACHER" && user.accountStatus === "ACTIVE" && user.emailVerified && store.batches.some((batch) => batch.organizationIds.includes(ticket.organizationId!) && batch.teacherIds.includes(user.id)))!;
    useContext(coordinator.id);
    const update = await supportPost(request({ action: "update", ticketId: ticket.id, status: "IN_PROGRESS", priority: "HIGH", assignedTo: teacher.id, reason: "Route this quiz issue to the assigned instructor." }));
    expect(update.status).toBe(200);
    expect(ticket.assignedTo).toBe(teacher.id);

    useContext(teacher.id);
    const response = await supportPost(request({ action: "reply", ticketId: ticket.id, body: "I have added the requested revision examples to your course resource list." }));
    expect(response.status).toBe(201);
    expect(store.supportTicketMessages.at(-1)?.authorId).toBe(teacher.id);
    expect(store.notifications.some((item) => item.recipientUserId === ticket.requesterId && item.category === "SUPPORT")).toBe(true);
  });

  it("rejects cross-organization access and invalid assignees", async () => {
    const store = getDemoStore();
    const ticket = store.supportTickets[0];
    const foreignCoordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId !== ticket.organizationId)!;
    useContext(foreignCoordinator.id);
    expect((await supportPost(request({ action: "reply", ticketId: ticket.id, body: "This should not cross the organization boundary." }))).status).toBe(404);

    const correctCoordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === ticket.organizationId)!;
    useContext(correctCoordinator.id);
    const student = store.users.find((user) => user.primaryRole === "STUDENT" && user.organizationId === ticket.organizationId)!;
    expect((await supportPost(request({ action: "update", ticketId: ticket.id, assignedTo: student.id, reason: "Should reject a learner as a support assignee." }))).status).toBe(422);
  });

  it("returns only recipient-owned notifications and marks one or all without touching other users", async () => {
    const store = getDemoStore();
    const own = store.notifications[0];
    const another = store.notifications.find((item) => item.recipientUserId !== own.recipientUserId)!;
    useContext(own.recipientUserId);
    const response = await notificationsGet();
    const result = await response.json();
    expect(result.notifications.every((item: { recipientUserId: string }) => item.recipientUserId === own.recipientUserId)).toBe(true);
    expect((await notificationsPatch(patchRequest({ action: "read", id: another.id }))).status).toBe(404);
    expect((await notificationsPatch(patchRequest({ action: "read_all" }))).status).toBe(200);
    expect(store.notifications.filter((item) => item.recipientUserId === own.recipientUserId).every((item) => item.isRead && item.readAt)).toBe(true);
    expect(another.isRead).toBe(false);
  });

  it("keeps support scoped to the verified Supabase identity and fails closed", async () => {
    const store = getDemoStore();
    const user = store.users[0];
    useContext(user.id, "supabase");
    rpc.mockResolvedValueOnce({ data: { tickets: [], assignees: [] }, error: null }).mockResolvedValueOnce({ data: null, error: {code:"PGRST202"} });
    expect((await supportGet()).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("support_workspace", { actor: user.id, payload: {} });
    expect((await supportGet()).status).toBe(503);
  });
});
