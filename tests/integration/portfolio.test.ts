import { beforeEach, describe, expect, it, vi } from "vitest";
import { File as NodeFile } from "node:buffer";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";
import { canReviewPortfolio, publicPortfolio } from "@/lib/portfolio/access";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as portfolioGet, POST as portfolioPost } from "@/app/api/v1/portfolio/route";
import { POST as artifactPost } from "@/app/api/v1/portfolio/artifacts/route";
import { DELETE as artifactDelete, GET as artifactGet } from "@/app/api/v1/portfolio/artifacts/[artifactId]/route";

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

function targetClass() {
  const store = getDemoStore();
  for (const batch of store.batches.filter((item) => item.status === "ACTIVE")) {
    const teacher = batch.teacherIds.map((id) => store.users.find((user) => user.id === id)).find((user) => user?.primaryRole === "TEACHER");
    const enrollment = store.enrollments.find((item) => item.batchId === batch.id && item.status === "ACTIVE" && store.users.some((user) => user.id === item.studentId && user.primaryRole === "STUDENT" && user.accountStatus === "ACTIVE" && user.emailVerified));
    if (!teacher || !enrollment) continue;
    return { store, batch, teacher, student: store.users.find((user) => user.id === enrollment.studentId)!, enrollment, course: store.courses.find((item) => item.id === enrollment.courseId)! };
  }
  throw new Error("Expected an active teacher, student and course enrollment fixture.");
}

function post(body: unknown, endpoint = "portfolio") {
  return new Request(`http://localhost/api/v1/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function multipartRequest(portfolioId: string, file: { name: string; size: number; type: string; arrayBuffer(): Promise<ArrayBuffer> }) {
  const form = { get: (key: string) => key === "portfolioId" ? portfolioId : key === "file" ? file as unknown as File : null } as unknown as FormData;
  return { formData: async () => form } as Request;
}

function portfolioPayload(courseId: string, overrides: Record<string, unknown> = {}) {
  return { action: "create", courseId, title: "Accessible learning project", summary: "A course project with clear learning outcomes and documented implementation decisions.", verifiedSkills: ["TypeScript", "Accessibility"], repositoryUrl: "https://example.com/project", ...overrides };
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("student portfolio workflow", () => {
  it("reports portfolio-management capability and honors explicit denials", async () => {
    const { store, student, course, enrollment } = targetClass();
    useContext(student.id);
    const allowed = await portfolioGet();
    expect((await allowed.json()).canManage).toBe(true);
    const created = await portfolioPost(post(portfolioPayload(course.id)));
    const { item } = await created.json();
    expect(created.status).toBe(201);

    store.userPermissionOverrides.push({ userId: student.id, permissionKey: "portfolios.manage", organizationId: enrollment.organizationId, effect: "DENY", expiresAt: null });
    useContext(student.id);
    const denied = await portfolioGet();
    const deniedBody = await denied.json();
    expect(deniedBody.canManage).toBe(false);
    expect(deniedBody.items.find((entry: { id: string }) => entry.id === item.id).canManage).toBe(false);
  });

  it("supports private draft submission, organization review, and public sharing without exposing contact details", async () => {
    const { store, student, course, enrollment } = targetClass();
    useContext(student.id);
    const createdResponse = await portfolioPost(post(portfolioPayload(course.id)));
    const created = await createdResponse.json();
    expect(createdResponse.status).toBe(201);
    expect(created.item.reviewStatus).toBe("DRAFT");
    expect(created.item.visibility).toBe("PRIVATE");

    const submittedResponse = await portfolioPost(post({ action: "submit", portfolioId: created.item.id, visibility: "PUBLIC" }));
    expect(submittedResponse.status).toBe(200);
    expect((await submittedResponse.json()).item.reviewStatus).toBe("PENDING_REVIEW");

    const foreignCoordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId !== enrollment.organizationId)!;
    useContext(foreignCoordinator.id);
    expect(canReviewPortfolio({ userId: foreignCoordinator.id, primaryRole: foreignCoordinator.primaryRole } as ServerAuthContext, store, store.portfolios.find((item) => item.id === created.item.id)!)).toBe(false);
    expect((await portfolioPost(post({ action: "review", portfolioId: created.item.id, decision: "APPROVE" }))).status).toBe(403);

    const reviewer = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === enrollment.organizationId)!;
    useContext(reviewer.id);
    const reviewerList = await portfolioGet();
    expect((await reviewerList.json()).items.some((item: { id: string }) => item.id === created.item.id)).toBe(true);
    expect((await portfolioPost(post({ action: "review", portfolioId: created.item.id, decision: "APPROVE", notes: "Strong evidence and clear project summary." }))).status).toBe(200);
    expect(store.auditLogs.some((entry) => entry.action === "PORTFOLIO_ENTRY_APPROVED" && entry.resourceId === created.item.id)).toBe(true);

    const profile = publicPortfolio(student.id);
    expect(profile?.items.some((item) => item.id === created.item.id)).toBe(true);
    expect(JSON.stringify(profile)).not.toContain(student.email);
    expect(store.notifications.some((notification) => notification.recipientUserId === student.id && notification.category === "PORTFOLIO")).toBe(true);
  });

  it("requires evidence, prevents cross-student edits, and requires a reason when requesting changes", async () => {
    const { store, student, course, enrollment } = targetClass();
    const otherStudent = store.users.find((user) => user.primaryRole === "STUDENT" && user.organizationId !== enrollment.organizationId && user.accountStatus === "ACTIVE")!;
    useContext(student.id);
    const withoutEvidence = await portfolioPost(post({ ...portfolioPayload(course.id), repositoryUrl: "" }));
    const created = await portfolioPost(post(portfolioPayload(course.id)));
    const { item } = await created.json();
    expect(withoutEvidence.status).toBe(201);
    const withoutEvidenceSubmit = await portfolioPost(post({ action: "submit", portfolioId: (await withoutEvidence.json()).item.id, visibility: "PRIVATE" }));
    expect(withoutEvidenceSubmit.status).toBe(422);

    useContext(otherStudent.id);
    expect((await portfolioPost(post({ ...portfolioPayload(course.id), action: "update", portfolioId: item.id }))).status).toBe(404);

    useContext(student.id);
    await portfolioPost(post({ action: "submit", portfolioId: item.id, visibility: "ORGANIZATION" }));
    useContext(store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === enrollment.organizationId)!.id);
    const reasonRequired = await portfolioPost(post({ action: "review", portfolioId: item.id, decision: "REJECT", notes: "No" }));
    expect(reasonRequired.status).toBe(422);
    const rejected = await portfolioPost(post({ action: "review", portfolioId: item.id, decision: "REJECT", notes: "Please add the missing implementation evidence." }));
    expect(rejected.status).toBe(200);
    expect((await rejected.json()).item.reviewStatus).toBe("REJECTED");
  });

  it("stores signed PDF artifacts privately and lets the owner remove them before submission", async () => {
    const { store, student, course } = targetClass();
    useContext(student.id);
    const draft = await portfolioPost(post(portfolioPayload(course.id, { repositoryUrl: "" })));
    const { item } = await draft.json();
    const file = new NodeFile(["%PDF-1.4\nportfolio evidence"], "evidence.pdf", { type: "application/pdf" });
    const upload = await artifactPost(multipartRequest(item.id, file));
    const uploaded = await upload.json();
    expect(upload.status, JSON.stringify(uploaded)).toBe(201);
    expect("storageKey" in uploaded.artifact).toBe(false);

    const artifactId = uploaded.artifact.id as string;
    const download = await artifactGet(new Request("http://localhost"), { params: Promise.resolve({ artifactId }) });
    expect(download.status).toBe(200);
    expect(download.headers.get("cache-control")).toBe("private, no-store");
    expect((await download.arrayBuffer()).byteLength).toBeGreaterThan(10);

    const removed = await artifactDelete(new Request("http://localhost"), { params: Promise.resolve({ artifactId }) });
    expect(removed.status).toBe(200);
    expect(store.portfolioArtifacts).toHaveLength(0);
  });

  it("rejects mismatched file signatures and keeps portfolio workflows mock-only", async () => {
    const { student, course } = targetClass();
    useContext(student.id);
    const draft = await portfolioPost(post(portfolioPayload(course.id)));
    const { item } = await draft.json();
    const invalidFile = await artifactPost(multipartRequest(item.id, new NodeFile(["this is not a pdf"], "evidence.pdf", { type: "application/pdf" })));
    expect(invalidFile.status).toBe(422);

    useContext(student.id, "supabase");
    expect((await portfolioGet()).status).toBe(501);
  });
});
