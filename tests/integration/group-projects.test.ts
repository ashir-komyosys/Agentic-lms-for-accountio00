import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, getDemoUserOrganizationIds, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as groupProjectsGet, POST as groupProjectsPost } from "@/app/api/v1/group-projects/route";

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
  return new Request("http://localhost/api/v1/group-projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function seededClass() {
  const store = getDemoStore();
  const batch = store.batches.find((item) => item.status === "ACTIVE")!;
  const course = store.courses.find((item) => item.id === batch.courseId)!;
  const project = store.groupProjects.find((item) => item.batchId === batch.id)!;
  const teacher = store.users.find((item) => batch.teacherIds.includes(item.id) && item.primaryRole === "TEACHER")!;
  const firstGroup = store.projectGroups.find((item) => item.projectId === project.id && !store.groupProjectSubmissions.some((submission) => submission.projectId === project.id && submission.groupId === item.id))
    ?? store.projectGroups.find((item) => item.projectId === project.id)!;
  const student = store.users.find((item) => item.id === firstGroup.memberUserIds[0])!;
  return { store, batch, course, project, teacher, firstGroup, student };
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("group project workflows", () => {
  it("allocates every active student once and creates organization-scoped teams", async () => {
    const { store, batch, course, teacher } = seededClass();
    useContext(teacher.id);
    const response = await groupProjectsPost(request({
      action: "create", courseId: course.id, batchId: batch.id,
      title: "Bilingual OCR evaluation project",
      instructions: "Build an evaluation report using synthetic course samples and document how the team shares its work.",
      dueAt: new Date(Date.now() + 7 * 86400000).toISOString(), maxMarks: 100, groupSize: 4,
      individualMarks: true, allowLateSubmission: false,
    }));
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(201);
    const project = store.groupProjects.find((item) => item.id === body.project.id)!;
    const groups = store.projectGroups.filter((item) => item.projectId === project.id);
    const expectedStudents = store.enrollments.filter((item) => item.batchId === batch.id && item.status === "ACTIVE" && store.users.some((user) => user.id === item.studentId && user.accountStatus === "ACTIVE" && user.emailVerified)).map((item) => item.studentId);
    const allocated = groups.flatMap((group) => group.memberUserIds);
    expect(allocated.sort()).toEqual([...new Set(expectedStudents)].sort());
    expect(new Set(allocated).size).toBe(allocated.length);
    expect(groups.every((group) => group.memberUserIds.length <= project.groupSize)).toBe(true);
    expect(groups.every((group) => new Set(group.memberUserIds.map((id) => store.users.find((user) => user.id === id)?.organizationId)).size === 1)).toBe(true);
    expect(store.auditLogs.some((entry) => entry.action === "GROUP_PROJECT_CREATED" && entry.resourceId === project.id)).toBe(true);
    expect(store.notifications.some((item) => allocated.includes(item.recipientUserId) && item.category === "GROUP_PROJECT")).toBe(true);
  });

  it("limits student tasks and project data to the assigned team", async () => {
    const { store, project, firstGroup, student } = seededClass();
    const outsideGroup = store.projectGroups.find((item) => item.projectId === project.id && item.id !== firstGroup.id)!;
    const outsideStudent = store.users.find((item) => item.id === outsideGroup.memberUserIds[0])!;
    useContext(student.id);
    const createTask = await groupProjectsPost(request({ action: "add_task", projectId: project.id, groupId: firstGroup.id, title: "Review extraction edge cases", assignedTo: student.id }));
    expect(createTask.status).toBe(201);
    const createdTask = await createTask.json();
    expect((await groupProjectsPost(request({ action: "add_task", projectId: project.id, groupId: outsideGroup.id, title: "Read another team's private work", assignedTo: outsideStudent.id }))).status).toBe(403);
    expect((await groupProjectsPost(request({ action: "add_task", projectId: project.id, groupId: firstGroup.id, title: "Assign outside the team", assignedTo: outsideStudent.id }))).status).toBe(422);
    const list = await groupProjectsGet();
    const result = await list.json();
    const visible = result.projects.find((item: { id: string }) => item.id === project.id);
    expect(visible.groups).toHaveLength(1);
    expect(visible.groups[0].tasks.some((item: { id: string }) => item.id === createdTask.task.id)).toBe(true);
    expect(store.projectTasks[0].assignedTo).toBe(student.id);
  });

  it("does not expose empty or foreign-organization teams to scoped coordinators", async () => {
    const { store, project } = seededClass();
    const coordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.accountStatus === "ACTIVE" && user.organizationId)!;
    const allowedOrganizations = getDemoUserOrganizationIds(store, coordinator);
    useContext(coordinator.id);
    const response = await groupProjectsGet();
    const visibleProject = (await response.json()).projects.find((item: { id: string }) => item.id === project.id);
    expect(response.status).toBe(200);
    expect(visibleProject.organizationIds.every((id: string) => allowedOrganizations.includes(id))).toBe(true);
    expect(visibleProject.groups.length).toBeGreaterThan(0);
    expect(visibleProject.groups.every((group: { members: Array<{ id: string }> }) => group.members.length > 0 && group.members.every((member) => {
      const user = store.users.find((item) => item.id === member.id);
      return user?.organizationId && allowedOrganizations.includes(user.organizationId);
    }))).toBe(true);
  });

  it("records individual contributions and grades only the submitted team's work", async () => {
    const { store, project, firstGroup, student, teacher } = seededClass();
    useContext(student.id);
    const contribution = await groupProjectsPost(request({ action: "contribute", projectId: project.id, summary: "Compared the normalized text output against the expected synthetic receipt fields.", artifactUrl: null }));
    expect(contribution.status).toBe(201);
    const submission = await groupProjectsPost(request({ action: "submit", projectId: project.id, summary: "Our team documented the extraction pipeline, evaluation metrics, and error review method.", artifactUrl: "https://github.com/accountio-demo/ocr-team" }));
    const submitted = await submission.json();
    expect(submission.status).toBe(201);
    expect((await groupProjectsPost(request({ action: "submit", projectId: project.id, summary: "Duplicate submission should not replace the first record.", artifactUrl: null }))).status).toBe(409);
    const group = store.projectGroups.find((item) => item.id === firstGroup.id)!;
    const individualScores = Object.fromEntries(group.memberUserIds.map((id, index) => [id, 82 + index]));
    useContext(teacher.id);
    const grade = await groupProjectsPost(request({ action: "grade", submissionId: submitted.submission.id, score: 86, individualScores, feedback: "Clear evaluation design. Add one more error analysis pass." }));
    expect(grade.status).toBe(200);
    expect(store.groupProjectSubmissions.find((item) => item.id === submitted.submission.id)?.status).toBe("GRADED");
    expect(store.groupProjectSubmissions.find((item) => item.id === submitted.submission.id)?.individualScores).toEqual(individualScores);
    expect((await groupProjectsPost(request({ action: "grade", submissionId: submitted.submission.id, score: 90, individualScores, feedback: "A second grade should be rejected." }))).status).toBe(409);
    expect((await groupProjectsPost(request({ action: "request_revision", submissionId: submitted.submission.id, feedback: "A graded submission cannot be returned." }))).status).toBe(409);
    const unauthorizedTeacher = store.users.find((item) => item.primaryRole === "TEACHER" && item.id !== teacher.id && !store.batches.find((candidate) => candidate.id === project.batchId)?.teacherIds.includes(item.id))!;
    useContext(unauthorizedTeacher.id);
    expect((await groupProjectsPost(request({ action: "grade", submissionId: submitted.submission.id, score: 90, individualScores, feedback: "Out of scope." }))).status).toBe(404);
    useContext(student.id);
    const studentList = await groupProjectsGet();
    const studentProject = (await studentList.json()).projects.find((item: { id: string }) => item.id === project.id);
    const studentSubmission = studentProject.groups[0].submission;
    expect(Object.keys(studentSubmission.individualScores)).toEqual([student.id]);
    expect(store.notifications.some((item) => item.recipientUserId === student.id && item.title === "Group project graded")).toBe(true);
  });

  it("returns 503 when Supabase admin client is unconfigured", async () => {
    const { student } = seededClass();
    useContext(student.id, "supabase");
    expect((await groupProjectsGet()).status).toBe(503);
  });
});
