import { rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as researchGet, POST as researchPost } from "@/app/api/v1/research/route";
import { GET as artifactGet } from "@/app/api/v1/research/artifacts/[artifactId]/route";

const artifactKeys: string[] = [];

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
  return new Request("http://localhost/api/v1/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function multipartRequest(form: FormData) {
  return { headers: new Headers({ "Content-Type": "multipart/form-data; boundary=research-test" }), formData: async () => form } as unknown as Request;
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

afterEach(async () => {
  await Promise.all(artifactKeys.splice(0).map((key) => rm(path.join(process.cwd(), ".data", "research-artifacts", key), { force: true })));
});

describe("research workspace demo workflows", () => {
  it("scopes task and contribution lists to student, organization, and assigned reviewer", async () => {
    const store = getDemoStore();
    const student = store.users.find((item) => item.id === "33333333-3333-4333-8333-333333330001")!;
    useDemoContext(student.id);
    const studentResponse = await researchGet();
    expect(studentResponse.status).toBe(200);
    const studentData = await studentResponse.json();
    expect(studentData.tasks.every((task: { organizationId: string }) => task.organizationId === student.organizationId)).toBe(true);
    expect(studentData.contributions.every((item: { contributorId: string }) => item.contributorId === student.id)).toBe(true);
    expect(studentData.tasks.some((task: { id: string }) => task.id === "rt-officesight-gcuf")).toBe(false);

    const reviewer = store.users.find((item) => item.primaryRole === "TEACHER" && item.id.endsWith("2211"))!;
    useDemoContext(reviewer.id);
    const reviewerData = await (await researchGet()).json();
    expect(reviewerData.tasks.map((task: { id: string }) => task.id)).toContain("rt-ai-munshi-uaf");
    expect(reviewerData.tasks.some((task: { id: string }) => task.id === "rt-officesight-gcuf")).toBe(false);
    expect(reviewerData.contributions.map((item: { id: string }) => item.id)).toContain("rc-1");
    expect(reviewerData.contributions.map((item: { id: string }) => item.id)).not.toContain("rc-2");
  });

  it("requires consent and rejects contributions outside the student's organization", async () => {
    const store = getDemoStore();
    const student = store.users.find((item) => item.primaryRole === "STUDENT" && item.organizationId === "11111111-1111-4111-8111-111111111101" && item.id !== "33333333-3333-4333-8333-333333330001")!;
    useDemoContext(student.id);
    const base = { action: "submit_contribution", taskId: "rt-ai-munshi-speech-uaf", title: "Short transcript review", datasetVersion: "v1.0", annotationFormat: "CSV + UTF-8", evaluationMetrics: { sampleCount: 3 } };
    expect((await researchPost(jsonRequest({ ...base, termsAccepted: false }))).status).toBe(422);
    expect((await researchPost(jsonRequest({ ...base, taskId: "rt-officesight-gcuf", termsAccepted: true }))).status).toBe(403);
    expect(store.researchContributions.some((item) => item.contributorId === student.id)).toBe(false);
  });

  it("lets an organization coordinator assign only research tasks in its own organization", async () => {
    const store = getDemoStore();
    const coordinator = store.users.find((item) => item.primaryRole === "ORGANIZATION_COORDINATOR" && item.organizationId === "11111111-1111-4111-8111-111111111101")!;
    useDemoContext(coordinator.id);
    const localTask = await researchPost(jsonRequest({
      action: "create_task", projectId: "rp-ai-munshi", organizationId: coordinator.organizationId,
      title: "Verify Urdu receipt labels", description: "Check a small synthetic sample and record uncertain field labels.",
      dueAt: null, reviewerIds: ["22222222-2222-4222-8222-222222222211"],
    }));
    expect(localTask.status).toBe(201);
    const crossOrganizationTask = await researchPost(jsonRequest({
      action: "create_task", projectId: "rp-officesight", organizationId: "11111111-1111-4111-8111-111111111102",
      title: "Review occupancy labels", description: "Check aggregate occupancy annotations for errors.",
      dueAt: null, reviewerIds: ["22222222-2222-4222-8222-222222222212"],
    }));
    expect(crossOrganizationTask.status).toBe(403);
    expect(store.researchTasks.some((item) => item.title === "Review occupancy labels")).toBe(false);
  });

  it("persists a private artifact and version, supports assigned technical review, and separates usage authorization", async () => {
    const store = getDemoStore();
    const student = store.users.find((item) => item.primaryRole === "STUDENT" && item.organizationId === "11111111-1111-4111-8111-111111111101" && item.id !== "33333333-3333-4333-8333-333333330001")!;
    useDemoContext(student.id);
    const form = new FormData();
    form.set("action", "submit_contribution");
    form.set("taskId", "rt-ai-munshi-speech-uaf");
    form.set("title", "Short Urdu transcript review");
    form.set("datasetVersion", "v1.1.0");
    form.set("annotationFormat", "CSV + UTF-8");
    form.set("evaluationMetrics", JSON.stringify({ sampleCount: 4, flaggedWords: 1 }));
    form.set("termsAccepted", "true");
    const csvFile = new File(["sample,transcript\n1,سلام"], "transcripts.csv", { type: "text/csv" });
    Object.defineProperty(csvFile, "arrayBuffer", { value: async () => new TextEncoder().encode("sample,transcript\n1,سلام").buffer });
    form.append("artifacts", csvFile);
    const submitted = await researchPost(multipartRequest(form));
    const submittedBody = await submitted.json();
    expect(submitted.status, JSON.stringify(submittedBody)).toBe(201);
    const { contribution: saved } = submittedBody;
    const contribution = store.researchContributions.find((item) => item.id === saved.id)!;
    const artifact = store.researchArtifacts.find((item) => item.contributionId === saved.id)!;
    artifactKeys.push(artifact.storageKey);
    expect(contribution.versionNumber).toBe(1);
    expect(contribution.termsAccepted).toBe(true);
    expect(store.researchContributionVersions.some((item) => item.contributionId === saved.id && item.versionNumber === 1)).toBe(true);

    const otherStudent = store.users.find((item) => item.id === "33333333-3333-4333-8333-333333330036")!;
    useDemoContext(otherStudent.id);
    const privateDownload = await artifactGet(new Request(`http://localhost/api/v1/research/artifacts/${artifact.id}`), { params: Promise.resolve({ artifactId: artifact.id }) });
    expect(privateDownload.status).toBe(404);

    const reviewer = store.users.find((item) => item.id.endsWith("2211"))!;
    useDemoContext(reviewer.id);
    const download = await artifactGet(new Request(`http://localhost/api/v1/research/artifacts/${artifact.id}`), { params: Promise.resolve({ artifactId: artifact.id }) });
    expect(download.status).toBe(200);
    expect(download.headers.get("Content-Disposition")).toContain("transcripts.csv");

    const unauthorizedBeforeReview = await researchPost(jsonRequest({ action: "set_usage_authorization", contributionId: saved.id, authorized: true, scope: "Model evaluation only", reason: "Allow controlled use" }));
    expect(unauthorizedBeforeReview.status).toBe(403);
    const reviewed = await researchPost(jsonRequest({ action: "review_contribution", contributionId: saved.id, decision: "APPROVED", technicalNotes: "Transcripts match the synthetic sample audio." }));
    expect(reviewed.status).toBe(200);
    expect((await reviewed.json()).usageAuthorized).toBe(false);
    expect(contribution.reviewStatus).toBe("APPROVED");

    useDemoContext(store.users.find((item) => item.primaryRole === "SUPER_ADMIN")!.id);
    const usage = await researchPost(jsonRequest({ action: "set_usage_authorization", contributionId: saved.id, authorized: true, scope: "Synthetic benchmark evaluation only", reason: "Contributor consent and technical review verified." }));
    expect(usage.status).toBe(200);
    expect(contribution.usageAuthorized).toBe(true);
    expect(contribution.usageAuthorizedBy).toBe(store.users.find((item) => item.primaryRole === "SUPER_ADMIN")!.id);
    expect(store.auditLogs.some((item) => item.resourceId === saved.id && item.action === "RESEARCH_USAGE_AUTHORIZED")).toBe(true);
  });

  it("keeps the demo research endpoints unavailable to non-demo sessions", async () => {
    const store = getDemoStore();
    const admin = store.users.find((item) => item.primaryRole === "ADMIN")!;
    useDemoContext(admin.id, "supabase");
    expect((await researchGet()).status).toBe(503);
    expect((await researchPost(jsonRequest({ action: "create_project" }))).status).toBe(503);
  });
});
