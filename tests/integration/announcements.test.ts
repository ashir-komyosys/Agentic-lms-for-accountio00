import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as announcementsGet, POST as announcementsPost } from "@/app/api/v1/announcements/route";
import { GET as notificationsGet } from "@/app/api/v1/notifications/route";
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

function apiRequest(body: unknown, endpoint = "announcements") {
  return new Request(`http://localhost/api/v1/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function targetClass() {
  const store = getDemoStore();
  for (const batch of store.batches.filter((item) => item.status === "ACTIVE")) {
    const teacher = batch.teacherIds.map((id) => store.users.find((user) => user.id === id)).find((user) => user?.primaryRole === "TEACHER" && user.accountStatus === "ACTIVE" && user.emailVerified);
    if (!teacher) continue;
    for (const organizationId of batch.organizationIds) {
      const studentEnrollment = store.enrollments.find((item) => item.batchId === batch.id && item.organizationId === organizationId && item.status === "ACTIVE" && store.users.some((user) => user.id === item.studentId && user.primaryRole === "STUDENT" && user.organizationId === organizationId && user.accountStatus === "ACTIVE" && user.emailVerified));
      if (!studentEnrollment) continue;
      const student = store.users.find((item) => item.id === studentEnrollment.studentId)!;
      return { store, batch, teacher, student, organizationId, course: store.courses.find((item) => item.id === batch.courseId)! };
    }
  }
  throw new Error("Expected an active assigned batch with an enrolled student fixture.");
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("scoped announcements", () => {
  it("connects a teacher announcement to a student notification, related course, and support thread", async () => {
    const { store, batch, teacher, student, organizationId, course } = targetClass();
    useContext(teacher.id);
    const posted = await announcementsPost(apiRequest({
      action: "create", targetScope: "BATCH", organizationId, batchId: batch.id, courseId: null,
      title: "Lecture materials are ready", body: "The new lecture notes and examples are ready for review.", mode: "PUBLISH_NOW",
    }));
    const created = await posted.json();
    expect(posted.status).toBe(201);
    expect(created.announcement.courseId).toBe(course.id);

    const announcementNotice = store.notifications.find((item) => item.recipientUserId === student.id && item.category === "ANNOUNCEMENT" && item.title === "Lecture materials are ready");
    expect(announcementNotice?.actionUrl).toBe(`/dashboard/student/learning-path?courseId=${course.id}`);

    useContext(student.id);
    const visibleAnnouncements = await announcementsGet();
    const studentAnnouncements = await visibleAnnouncements.json();
    expect(studentAnnouncements.announcements.some((item: { id: string }) => item.id === created.announcement.id)).toBe(true);
    const notificationInbox = await notificationsGet();
    expect((await notificationInbox.json()).notifications.some((item: { id: string }) => item.id === announcementNotice?.id)).toBe(true);

    const ticketResponse = await supportPost(apiRequest({ action: "create", category: "ACADEMIC", subject: `Question about ${course.title}`, description: "I reviewed the announced course materials and need help with one of the new examples." }, "support"));
    expect(ticketResponse.status).toBe(201);
    const { ticket } = await ticketResponse.json();
    expect(ticket.requesterId).toBe(student.id);
    expect(ticket.organizationId).toBe(organizationId);

    const coordinator = store.users.find((item) => item.primaryRole === "ORGANIZATION_COORDINATOR" && item.organizationId === organizationId)!;
    useContext(coordinator.id);
    const assignment = await supportPost(apiRequest({ action: "update", ticketId: ticket.id, assignedTo: teacher.id, status: "IN_PROGRESS", reason: "Assign the course question to its instructor." }, "support"));
    expect(assignment.status).toBe(200);

    useContext(teacher.id);
    const reply = await supportPost(apiRequest({ action: "reply", ticketId: ticket.id, body: "I clarified the example and added a worked solution to the course resources." }, "support"));
    expect(reply.status).toBe(201);
    expect(store.supportTicketMessages.some((item) => item.ticketId === ticket.id && item.authorId === teacher.id)).toBe(true);

    useContext(student.id);
    const thread = await supportGet();
    const tickets = (await thread.json()).tickets;
    expect(tickets.find((item: { id: string }) => item.id === ticket.id)?.messages).toHaveLength(1);
  });

  it("keeps course and batch audiences within the selected organization", async () => {
    const { store, batch, teacher, organizationId } = targetClass();
    const otherStudent = store.users.find((user) => user.primaryRole === "STUDENT" && user.accountStatus === "ACTIVE" && user.emailVerified && user.organizationId !== organizationId)!;
    useContext(teacher.id);
    const response = await announcementsPost(apiRequest({
      action: "create", targetScope: "BATCH", organizationId, batchId: batch.id, courseId: null,
      title: "Organization-specific reminder", body: "This reminder is only for enrolled learners in one organization.", mode: "PUBLISH_NOW",
    }));
    expect(response.status).toBe(201);
    const { announcement } = await response.json();

    useContext(otherStudent.id);
    const responseForOtherStudent = await announcementsGet();
    const dataForOtherStudent = await responseForOtherStudent.json();
    expect(dataForOtherStudent.announcements.some((item: { id: string }) => item.id === announcement.id)).toBe(false);
    expect(store.notifications.some((item) => item.recipientUserId === otherStudent.id && item.title === announcement.title)).toBe(false);
  });

  it("blocks learner publishing and makes scheduled delivery idempotent", async () => {
    const store = getDemoStore();
    const student = store.users.find((user) => user.primaryRole === "STUDENT" && user.accountStatus === "ACTIVE" && user.emailVerified)!;
    useContext(student.id);
    const forbidden = await announcementsPost(apiRequest({
      action: "create", targetScope: "PLATFORM", organizationId: null, courseId: null, batchId: null,
      title: "Unauthorized notice", body: "Students cannot publish platform-wide notices.", mode: "PUBLISH_NOW",
    }));
    expect(forbidden.status).toBe(403);

    const owner = store.users.find((user) => user.primaryRole === "SUPER_ADMIN")!;
    useContext(owner.id);
    const title = "Scheduled platform maintenance";
    const scheduled = await announcementsPost(apiRequest({
      action: "create", targetScope: "PLATFORM", organizationId: null, courseId: null, batchId: null,
      title, body: "The platform will have a short scheduled maintenance window.", mode: "SCHEDULE", scheduledAt: new Date(Date.now() + 60_000).toISOString(),
    }));
    expect(scheduled.status).toBe(201);
    const { announcement } = await scheduled.json();
    expect(store.notifications.some((item) => item.title === title)).toBe(false);

    store.announcements.find((item) => item.id === announcement.id)!.scheduledAt = new Date(Date.now() - 1_000).toISOString();
    useContext(student.id);
    expect((await announcementsGet()).status).toBe(200);
    expect((await announcementsGet()).status).toBe(200);
    expect(store.announcements.find((item) => item.id === announcement.id)?.status).toBe("PUBLISHED");
    expect(store.notifications.filter((item) => item.recipientUserId === student.id && item.title === title)).toHaveLength(1);
  });

  it("prevents repeat delivery when a published announcement is submitted again", async () => {
    const { store } = targetClass();
    const owner = store.users.find((user) => user.primaryRole === "SUPER_ADMIN")!;
    useContext(owner.id);
    const response = await announcementsPost(apiRequest({
      action: "create", targetScope: "PLATFORM", organizationId: null, courseId: null, batchId: null,
      title: "One-time announcement", body: "This item should notify each account only once.", mode: "PUBLISH_NOW",
    }));
    const { announcement } = await response.json();
    expect(response.status).toBe(201);
    const previousCount = store.notifications.filter((item) => item.recipientUserId === store.users.find((user) => user.primaryRole === "STUDENT")!.id && item.title === announcement.title).length;
    const repeated = await announcementsPost(apiRequest({ action: "publish", announcementId: announcement.id }));
    expect(repeated.status).toBe(409);
    expect(store.notifications.filter((item) => item.recipientUserId === store.users.find((user) => user.primaryRole === "STUDENT")!.id && item.title === announcement.title)).toHaveLength(previousCount);
  });
});
