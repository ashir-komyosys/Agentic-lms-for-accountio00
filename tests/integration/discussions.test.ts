import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as discussionsGet, POST as discussionsPost } from "@/app/api/v1/discussions/route";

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
  return new Request("http://localhost/api/v1/discussions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function targetClass() {
  const store = getDemoStore();
  const batch = store.batches.find((item) => item.status === "ACTIVE")!;
  const studentEnrollment = store.enrollments.find((item) => item.batchId === batch.id && item.status === "ACTIVE")!;
  const student = store.users.find((item) => item.id === studentEnrollment.studentId)!;
  const teacher = store.users.find((item) => item.id === batch.teacherIds[0])!;
  const course = store.courses.find((item) => item.id === batch.courseId)!;
  return { store, batch, studentEnrollment, student, teacher, course };
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("course discussions", () => {
  it("connects student questions, teacher replies, notifications and moderator resolution", async () => {
    const { store, batch, student, teacher, course } = targetClass();
    useContext(student.id);
    const response = await discussionsPost(request({ action: "create", courseId: course.id, organizationId: student.organizationId, batchId: batch.id, lectureId: null, title: "How can I compare two OCR extraction runs?", body: "I have the same receipt set processed twice and want to compare field-level results. Which metrics should I use?" }));
    const created = await response.json();
    expect(response.status, JSON.stringify(created)).toBe(201);
    expect(created.topic.authorId).toBe(student.id);

    const listed = await discussionsGet(new Request("http://localhost/api/v1/discussions?q=OCR&status=OPEN"));
    expect((await listed.json()).topics.some((topic: { id: string }) => topic.id === created.topic.id)).toBe(true);

    useContext(teacher.id);
    const reply = await discussionsPost(request({ action: "reply", topicId: created.topic.id, body: "Compare precision and recall per field, then review the most common errors manually." }));
    const replyBody = await reply.json();
    expect(reply.status).toBe(201);
    expect(replyBody.reply.isInstructorResponse).toBe(true);
    expect(store.notifications.some((item) => item.recipientUserId === student.id && item.category === "DISCUSSION")).toBe(true);

    const resolved = await discussionsPost(request({ action: "moderate", topicId: created.topic.id, operation: "resolve" }));
    expect(resolved.status).toBe(200);
    useContext(student.id);
    expect((await discussionsPost(request({ action: "reply", topicId: created.topic.id, body: "A follow-up after closure." }))).status).toBe(409);
    expect((await discussionsPost(request({ action: "moderate", topicId: created.topic.id, operation: "reopen" }))).status).toBe(403);
    expect(store.auditLogs.some((item) => item.action === "DISCUSSION_RESOLVE" && item.resourceId === created.topic.id)).toBe(true);
  });

  it("blocks cross-organization access and obeys explicit discussion denials", async () => {
    const { store, batch, student, course } = targetClass();
    useContext(student.id);
    const created = await discussionsPost(request({ action: "create", courseId: course.id, organizationId: student.organizationId, batchId: batch.id, title: "Question about the course validation set", body: "Which validation records should I keep separate from the data used to tune the parser?" }));
    const { topic } = await created.json();
    const foreignCoordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId !== student.organizationId)!;
    useContext(foreignCoordinator.id);
    expect((await discussionsGet(new Request("http://localhost/api/v1/discussions"))).status).toBe(200);
    expect((await (await discussionsGet(new Request("http://localhost/api/v1/discussions"))).json()).topics.some((item: { id: string }) => item.id === topic.id)).toBe(false);
    expect((await discussionsPost(request({ action: "reply", topicId: topic.id, body: "Unauthorized organization reply." }))).status).toBe(404);

    store.userPermissionOverrides.push({ userId: student.id, permissionKey: "discussions.create", organizationId: student.organizationId, effect: "DENY", expiresAt: null });
    useContext(student.id);
    expect((await discussionsPost(request({ action: "create", courseId: course.id, organizationId: student.organizationId, batchId: batch.id, title: "Denied forum operation", body: "A direct API create should honor the explicit deny override." }))).status).toBe(403);
  });

  it("lets learners report other users' content and limits report details to scoped moderators", async () => {
    const { store, batch, student, course } = targetClass();
    const sameOrganizationStudent = store.users.find((user) => user.primaryRole === "STUDENT" && user.id !== student.id && user.organizationId === student.organizationId && user.accountStatus === "ACTIVE")!;
    useContext(student.id);
    const created = await discussionsPost(request({ action: "create", courseId: course.id, organizationId: student.organizationId, batchId: batch.id, title: "Please explain the duplicate field result", body: "I am seeing duplicate fields in the extraction output and want to compare a clean sample." }));
    const { topic } = await created.json();
    useContext(sameOrganizationStudent.id);
    const reply = await discussionsPost(request({ action: "reply", topicId: topic.id, body: "A helpful peer response with a clear explanation." }));
    const { reply: postedReply } = await reply.json();
    useContext(student.id);
    const report = await discussionsPost(request({ action: "report", topicId: topic.id, replyId: postedReply.id, reason: "This message should be reviewed by the teaching team." }));
    expect(report.status).toBe(201);

    useContext(student.id);
    const learnerView = await discussionsGet(new Request("http://localhost/api/v1/discussions?status=ALL"));
    const learnerTopic = (await learnerView.json()).topics.find((item: { id: string }) => item.id === topic.id);
    expect(learnerTopic.reports).toEqual([]);

    const coordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === student.organizationId)!;
    useContext(coordinator.id);
    const moderatorList = await discussionsGet(new Request("http://localhost/api/v1/discussions?status=ALL"));
    const moderatorTopic = (await moderatorList.json()).topics.find((item: { id: string }) => item.id === topic.id);
    expect(moderatorTopic.reports).toHaveLength(1);
    const action = await discussionsPost(request({ action: "resolve_report", reportId: moderatorTopic.reports[0].id, decision: "action", note: "Hidden after review." }));
    expect(action.status).toBe(200);
    expect(store.discussionReplies.find((item) => item.id === postedReply.id)?.isHidden).toBe(true);
  });

  it("returns action capabilities for the discussion controls and follows explicit denials", async () => {
    const { store, batch, student, teacher, course } = targetClass();
    useContext(student.id);
    const created = await discussionsPost(request({ action: "create", courseId: course.id, organizationId: student.organizationId, batchId: batch.id, title: "How should I validate OCR results?", body: "Which held-out samples should I use to compare extraction quality without contaminating the training data?" }));
    const { topic } = await created.json();

    useContext(teacher.id);
    const allowed = await discussionsGet(new Request("http://localhost/api/v1/discussions?status=ALL"));
    const visible = (await allowed.json()).topics.find((item: { id: string }) => item.id === topic.id);
    expect(visible.canReply).toBe(true);
    expect(visible.canReport).toBe(true);

    store.userPermissionOverrides.push(
      { userId: teacher.id, permissionKey: "discussions.reply", organizationId: student.organizationId, effect: "DENY", expiresAt: null },
      { userId: teacher.id, permissionKey: "discussions.report", organizationId: student.organizationId, effect: "DENY", expiresAt: null },
    );
    useContext(teacher.id);
    const denied = await discussionsGet(new Request("http://localhost/api/v1/discussions?status=ALL"));
    const restricted = (await denied.json()).topics.find((item: { id: string }) => item.id === topic.id);
    expect(restricted.canReply).toBe(false);
    expect(restricted.canReport).toBe(false);
  });

  it("returns 503 when Supabase admin client is unconfigured", async () => {
    const { student } = targetClass();
    useContext(student.id, "supabase");
    expect((await discussionsGet(new Request("http://localhost/api/v1/discussions"))).status).toBe(503);
  });
});
