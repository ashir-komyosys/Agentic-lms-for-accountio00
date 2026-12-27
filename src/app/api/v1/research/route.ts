import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import {
  canAuthorizeResearchUsage,
  canManageResearchOrganization,
  canReviewResearchTask,
  canViewResearchContribution,
  canViewResearchTask,
} from "@/lib/research/access";
import {
  authorizeSupabaseResearchUsage,
  createSupabaseProject,
  createSupabaseTask,
  getSupabaseResearchWorkspace,
  reviewSupabaseContribution,
  submitSupabaseContribution,
} from "@/lib/research/supabase";

export const runtime = "nodejs";

const projectInput = z.object({
  action: z.literal("create_project"),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(70),
  name: z.string().trim().min(3).max(100),
  domain: z.string().trim().min(3).max(140),
  description: z.string().trim().min(10).max(3000),
  governanceNotes: z.string().trim().min(10).max(3000),
});
const taskInput = z.object({
  action: z.literal("create_task"),
  projectId: z.string().min(1).max(80),
  organizationId: z.string().uuid(),
  title: z.string().trim().min(4).max(160),
  description: z.string().trim().min(10).max(4000),
  dueAt: z.string().datetime().nullable(),
  reviewerIds: z.array(z.string().uuid()).min(1).max(10),
});
const metricRecord = z.record(z.string().trim().min(1).max(50), z.union([
  z.string().trim().max(120),
  z.number().finite().min(-1_000_000).max(1_000_000),
]));
const contributionInput = z.object({
  action: z.literal("submit_contribution"),
  taskId: z.string().min(1).max(80),
  title: z.string().trim().min(4).max(160),
  datasetVersion: z.string().trim().min(1).max(40),
  annotationFormat: z.string().trim().min(2).max(120),
  evaluationMetrics: metricRecord,
  termsAccepted: z.boolean(),
});
const reviewInput = z.object({
  action: z.literal("review_contribution"),
  contributionId: z.string().min(1),
  decision: z.enum(["UNDER_TECHNICAL_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED"]),
  technicalNotes: z.string().trim().min(5).max(3000),
});
const usageInput = z.object({
  action: z.literal("set_usage_authorization"),
  contributionId: z.string().min(1),
  authorized: z.boolean(),
  scope: z.string().trim().max(1000).default(""),
  reason: z.string().trim().min(5).max(1000),
});

const artifactTypes: Record<string, string> = {
  csv: "text/csv", json: "application/json", pdf: "application/pdf", zip: "application/zip",
  md: "text/markdown", txt: "text/plain", py: "text/x-python", ipynb: "application/x-ipynb+json",
  onnx: "application/octet-stream", pt: "application/octet-stream", h5: "application/octet-stream",
};
const maxArtifactBytes = 5 * 1024 * 1024;

type UploadedArtifact = { fileName: string; bytes: Uint8Array; contentType: string };

async function parseRequest(request: Request): Promise<{ body: unknown; files: File[] }> {
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    return { body: await request.json(), files: [] };
  }
  const form = await request.formData();
  const fields: Record<string, FormDataEntryValue> = {};
  for (const [key, value] of form.entries()) {
    if (key !== "artifacts" && typeof value === "string") fields[key] = value;
  }
  let metrics: unknown = {};
  try { metrics = JSON.parse(String(fields.evaluationMetrics ?? "{}")); }
  catch { metrics = null; }
  const body = {
    ...fields,
    termsAccepted: fields.termsAccepted === "true",
    evaluationMetrics: metrics,
    dueAt: fields.dueAt === "" ? null : fields.dueAt,
    reviewerIds: typeof fields.reviewerIds === "string" && fields.reviewerIds ? JSON.parse(fields.reviewerIds) : [],
  };
  return { body, files: form.getAll("artifacts").filter((item): item is File => item instanceof File && item.size > 0) };
}

async function checkUploadedArtifact(file: File): Promise<UploadedArtifact> {
  const fileName = path.basename(file.name).replace(/[\u0000-\u001f\\/]/g, "_").trim().slice(0, 160);
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (!fileName || !artifactTypes[extension] || file.size > maxArtifactBytes) {
    throw new Error("Artifacts must be CSV, JSON, PDF, ZIP, text, Python, notebook, or model files no larger than 5 MB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new Error("Empty artifacts cannot be uploaded.");
  if (extension === "pdf" && Buffer.from(bytes).subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("The PDF artifact signature is invalid.");
  if (extension === "zip" && Buffer.from(bytes).subarray(0, 2).toString("ascii") !== "PK") throw new Error("The ZIP artifact signature is invalid.");
  if (["json", "ipynb"].includes(extension)) {
    try { JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
    catch { throw new Error("The JSON artifact is invalid."); }
  }
  if (["csv", "md", "txt", "py"].includes(extension)) {
    try {
      if (new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\u0000")) throw new Error("Text artifacts cannot contain binary data.");
    } catch { throw new Error("Text artifacts must contain valid UTF-8 text."); }
  }
  return { fileName, bytes, contentType: artifactTypes[extension] };
}

function demoOnly(context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>) {
  return context.mode === "demo_mock" && isDemoModeRuntimeActive();
}

function scopeUnavailable(code: string) {
  return NextResponse.json({ error: code, message: "You do not have access to this research record in the current scope." }, { status: 403 });
}

export async function GET() {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "SERVICE_UNAVAILABLE", message: "Supabase admin client is not configured." }, { status: 503 });
    }
    return getSupabaseResearchWorkspace(context);
  }
  if (!demoOnly(context)) return NextResponse.json({ error: "DEMO_RESEARCH_UNAVAILABLE", message: "Research workflows are currently enabled only in the development demo store." }, { status: 503 });

  const store = getDemoStore();
  const tasks = store.researchTasks.filter((task) => canViewResearchTask(context, store, task));
  const contributions = store.researchContributions.filter((item) => canViewResearchContribution(context, store, item));
  const contributionIds = new Set(contributions.map((item) => item.id));
  const visibleProjects = store.researchProjects.filter((project) =>
    context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN" ||
    tasks.some((task) => task.projectId === project.id) || contributions.some((item) => item.projectId === project.id));
  const organizations = store.organizations.filter((organization) => canManageResearchOrganization(context, store, organization.id));
  const reviewers = store.users.filter((user) => user.primaryRole === "TEACHER" && user.accountStatus === "ACTIVE" &&
    store.batches.some((batch) => batch.teacherIds.includes(user.id) && organizations.some((organization) => batch.organizationIds.includes(organization.id))))
    .map((user) => ({ id: user.id, fullName: user.fullName, organizationIds: store.batches.filter((batch) => batch.teacherIds.includes(user.id)).flatMap((batch) => batch.organizationIds) }));

  return NextResponse.json({
    projects: visibleProjects,
    organizations: organizations.map(({ id, name, shortCode }) => ({ id, name, shortCode })),
    reviewers,
    tasks: tasks.map((task) => ({
      ...task,
      projectName: store.researchProjects.find((project) => project.id === task.projectId)?.name ?? "Research project",
      organizationName: store.organizations.find((organization) => organization.id === task.organizationId)?.name ?? "Organization",
      reviewerNames: task.reviewerIds.map((id) => store.users.find((user) => user.id === id)?.fullName ?? "Assigned reviewer"),
      contributionCount: store.researchContributions.filter((item) => item.taskId === task.id && canViewResearchContribution(context, store, item)).length,
    })),
    contributions: contributions.map((contribution) => {
      const task = store.researchTasks.find((item) => item.id === contribution.taskId);
      return {
        ...contribution,
        projectName: store.researchProjects.find((project) => project.id === contribution.projectId)?.name ?? "Research project",
        taskTitle: task?.title ?? "Legacy contribution",
        contributorName: store.users.find((user) => user.id === contribution.contributorId)?.fullName ?? "Contributor",
        reviews: store.researchReviews.filter((review) => review.contributionId === contribution.id).map((review) => ({
          ...review,
          reviewerName: store.users.find((user) => user.id === review.reviewerId)?.fullName ?? "Reviewer",
        })),
        versions: store.researchContributionVersions.filter((version) => version.contributionId === contribution.id),
        artifacts: store.researchArtifacts.filter((artifact) => artifact.contributionId === contribution.id && contributionIds.has(contribution.id)).map(({ id, versionNumber, fileName, contentType, sizeBytes, createdAt }) => ({ id, versionNumber, fileName, contentType, sizeBytes, createdAt })),
        reviewerCanReview: Boolean(task && canReviewResearchTask(context, store, task) && contribution.contributorId !== context.userId),
        canAuthorizeUsage: canAuthorizeResearchUsage(context, store, contribution.organizationId),
      };
    }),
  });
}

export async function POST(request: Request) {
  const { context } = await loadServerAuthContext();
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 });
  if (context.mode !== "supabase" && !demoOnly(context)) return NextResponse.json({ error: "DEMO_RESEARCH_UNAVAILABLE" }, { status: 503 });

  let parsedRequest: { body: unknown; files: File[] };
  try { parsedRequest = await parseRequest(request); }
  catch { return NextResponse.json({ error: "INVALID_REQUEST", message: "Send valid JSON or a multipart research submission." }, { status: 400 }); }
  const body = parsedRequest.body as Record<string, unknown>;
  const action = body && typeof body === "object" ? body.action : undefined;

  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "SERVICE_UNAVAILABLE", message: "Supabase admin client is not configured." }, { status: 503 });
    }
    if (action === "create_project") {
      const result = projectInput.safeParse(body);
      if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
      return createSupabaseProject(context, result.data);
    }
    if (action === "create_task") {
      const result = taskInput.safeParse(body);
      if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
      return createSupabaseTask(context, result.data);
    }
    if (action === "submit_contribution") {
      const result = contributionInput.safeParse(body);
      if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
      if (parsedRequest.files.length > 5) return NextResponse.json({ error: "TOO_MANY_ARTIFACTS" }, { status: 413 });
      let uploaded: UploadedArtifact[];
      try {
        uploaded = await Promise.all(parsedRequest.files.map(checkUploadedArtifact));
      } catch (error) {
        return NextResponse.json({ error: "INVALID_ARTIFACT", message: error instanceof Error ? error.message : "Artifact validation failed." }, { status: 422 });
      }
      return submitSupabaseContribution(context, result.data, uploaded);
    }
    if (action === "review_contribution") {
      const result = reviewInput.safeParse(body);
      if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
      return reviewSupabaseContribution(context, result.data);
    }
    if (action === "set_usage_authorization") {
      const result = usageInput.safeParse(body);
      if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
      return authorizeSupabaseResearchUsage(context, result.data);
    }
    return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  }

  const store = getDemoStore();
  const now = new Date().toISOString();

  if (action === "create_project") {
    const result = projectInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    if (!["SUPER_ADMIN", "ADMIN"].includes(context.primaryRole) || !authorizeAction(context, "research.manage").allowed) return scopeUnavailable("FORBIDDEN");
    if (store.researchProjects.some((item) => item.slug === result.data.slug)) return NextResponse.json({ error: "SLUG_EXISTS" }, { status: 409 });
    const { slug, name, domain, description, governanceNotes } = result.data;
    const project = { id: crypto.randomUUID(), slug, name, domain, description, governanceNotes };
    store.researchProjects.unshift(project);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, action: "RESEARCH_PROJECT_CREATED", resourceType: "research_project", resourceId: project.id, details: { slug: project.slug } });
    return NextResponse.json({ project }, { status: 201 });
  }

  if (action === "create_task") {
    const result = taskInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    const input = result.data;
    const project = store.researchProjects.find((item) => item.id === input.projectId);
    const organization = store.organizations.find((item) => item.id === input.organizationId && item.status === "ACTIVE");
    if (!project || !organization) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    if (!canManageResearchOrganization(context, store, input.organizationId)) return scopeUnavailable("FORBIDDEN");
    const reviewerValid = input.reviewerIds.every((id) => {
      const reviewer = store.users.find((user) => user.id === id && user.primaryRole === "TEACHER" && user.accountStatus === "ACTIVE");
      return Boolean(reviewer && store.batches.some((batch) => batch.teacherIds.includes(id) && batch.organizationIds.includes(input.organizationId)));
    });
    if (!reviewerValid) return NextResponse.json({ error: "REVIEWER_OUT_OF_SCOPE", message: "Every reviewer must be an active teacher assigned to a batch in this organization." }, { status: 422 });
    const task = { id: crypto.randomUUID(), projectId: input.projectId, organizationId: input.organizationId, title: input.title, description: input.description, dueAt: input.dueAt, reviewerIds: input.reviewerIds, status: "OPEN" as const, createdBy: context.userId, createdAt: now };
    store.researchTasks.unshift(task);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: task.organizationId, action: "RESEARCH_TASK_CREATED", resourceType: "research_task", resourceId: task.id, details: { projectId: task.projectId, reviewerIds: task.reviewerIds } });
    return NextResponse.json({ task }, { status: 201 });
  }

  if (action === "submit_contribution") {
    const result = contributionInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    const input = result.data;
    const task = store.researchTasks.find((item) => item.id === input.taskId);
    const user = store.users.find((item) => item.id === context.userId);
    if (context.primaryRole !== "STUDENT" || !user || !authorizeAction(context, "research.contribute", { organizationId: task?.organizationId }).allowed) return scopeUnavailable("FORBIDDEN");
    if (!task || task.status !== "OPEN" || task.dueAt && new Date(task.dueAt).getTime() < Date.now()) return NextResponse.json({ error: "TASK_CLOSED", message: "This research task is closed or past its deadline." }, { status: 409 });
    if (user.organizationId !== task.organizationId) return scopeUnavailable("FORBIDDEN");
    if (!input.termsAccepted) return NextResponse.json({ error: "TERMS_REQUIRED", message: "Accept the research use terms before submitting a contribution." }, { status: 422 });
    if (Object.keys(input.evaluationMetrics).length > 20) return NextResponse.json({ error: "TOO_MANY_METRICS" }, { status: 422 });
    const project = store.researchProjects.find((item) => item.id === task.projectId);
    if (!project) return NextResponse.json({ error: "INVALID_RELATIONSHIP" }, { status: 422 });
    const existing = store.researchContributions.find((item) => item.taskId === task.id && item.contributorId === context.userId);
    if (existing && existing.reviewStatus !== "CHANGES_REQUESTED") return NextResponse.json({ error: "CONTRIBUTION_LOCKED", message: "A contribution for this task is already under review or has a final decision." }, { status: 409 });

    let uploaded: UploadedArtifact[];
    try {
      if (parsedRequest.files.length > 5) return NextResponse.json({ error: "TOO_MANY_ARTIFACTS" }, { status: 413 });
      uploaded = await Promise.all(parsedRequest.files.map(checkUploadedArtifact));
    } catch (error) {
      return NextResponse.json({ error: "INVALID_ARTIFACT", message: error instanceof Error ? error.message : "Artifact validation failed." }, { status: 422 });
    }
    const contributionId = existing?.id ?? crypto.randomUUID();
    const versionNumber = (existing?.versionNumber ?? 0) + 1;
    const artifactDirectory = path.join(process.cwd(), ".data", "research-artifacts");
    const artifacts = uploaded.map((file) => ({
      id: crypto.randomUUID(), contributionId, versionNumber, fileName: file.fileName,
      storageKey: `${crypto.randomUUID()}.${file.fileName.split(".").pop()!.toLowerCase()}`,
      contentType: file.contentType, sizeBytes: file.bytes.byteLength,
      sha256: crypto.createHash("sha256").update(file.bytes).digest("hex"), uploadedBy: context.userId, createdAt: now,
    }));
    try {
      await mkdir(artifactDirectory, { recursive: true });
      for (let index = 0; index < artifacts.length; index++) await writeFile(path.join(artifactDirectory, artifacts[index].storageKey), uploaded[index].bytes, { flag: "wx" });
    } catch {
      return NextResponse.json({ error: "ARTIFACT_STORAGE_FAILED", message: "The private demo artifact could not be saved." }, { status: 500 });
    }

    const artifactIds = artifacts.map((item) => item.id);
    const contribution = existing ?? {
      id: contributionId, projectId: project.id, taskId: task.id, contributorId: context.userId,
      organizationId: user.organizationId, assignmentId: null, title: input.title,
      datasetVersion: input.datasetVersion, annotationFormat: input.annotationFormat,
      evaluationMetrics: input.evaluationMetrics, reviewStatus: "RECOMMENDED" as const,
      usageAuthorized: false, usageAuthorizationScope: null, usageAuthorizedBy: null,
      usageAuthorizedAt: null, termsAccepted: input.termsAccepted, versionNumber: 0,
      artifactIds: [], technicalNotes: null, reviewedBy: null, createdAt: now, updatedAt: now,
    };
    contribution.title = input.title;
    contribution.datasetVersion = input.datasetVersion;
    contribution.annotationFormat = input.annotationFormat;
    contribution.evaluationMetrics = input.evaluationMetrics;
    contribution.reviewStatus = "RECOMMENDED";
    contribution.usageAuthorized = false;
    contribution.usageAuthorizationScope = null;
    contribution.usageAuthorizedBy = null;
    contribution.usageAuthorizedAt = null;
    contribution.termsAccepted = input.termsAccepted;
    contribution.versionNumber = versionNumber;
    contribution.artifactIds = [...contribution.artifactIds, ...artifactIds];
    contribution.technicalNotes = null;
    contribution.reviewedBy = null;
    contribution.updatedAt = now;
    if (!existing) store.researchContributions.unshift(contribution);
    store.researchArtifacts.unshift(...artifacts);
    store.researchContributionVersions.unshift({
      id: crypto.randomUUID(), contributionId, versionNumber, title: input.title,
      datasetVersion: input.datasetVersion, annotationFormat: input.annotationFormat,
      evaluationMetrics: input.evaluationMetrics, artifactIds, submittedBy: context.userId,
      termsAccepted: input.termsAccepted, createdAt: now,
    });
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: user.organizationId, action: "RESEARCH_CONTRIBUTION_SUBMITTED", resourceType: "research_contribution", resourceId: contributionId, details: { taskId: task.id, versionNumber, artifactCount: artifacts.length, termsAccepted: true } });
    return NextResponse.json({ contribution: { id: contribution.id, title: contribution.title, reviewStatus: contribution.reviewStatus, versionNumber } }, { status: existing ? 200 : 201 });
  }

  if (action === "review_contribution") {
    const result = reviewInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    const contribution = store.researchContributions.find((item) => item.id === result.data.contributionId);
    const task = store.researchTasks.find((item) => item.id === contribution?.taskId);
    if (!contribution || !task) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (!canReviewResearchTask(context, store, task) || contribution.contributorId === context.userId) return scopeUnavailable("FORBIDDEN");
    if (["APPROVED", "REJECTED", "ARCHIVED"].includes(contribution.reviewStatus)) return NextResponse.json({ error: "FINAL_REVIEW", message: "A final technical decision has already been recorded." }, { status: 409 });
    const review = { id: crypto.randomUUID(), contributionId: contribution.id, reviewerId: context.userId, decision: result.data.decision, technicalNotes: result.data.technicalNotes, createdAt: now };
    contribution.reviewStatus = result.data.decision;
    contribution.technicalNotes = result.data.technicalNotes;
    contribution.reviewedBy = context.userId;
    contribution.updatedAt = now;
    if (result.data.decision !== "APPROVED") {
      contribution.usageAuthorized = false;
      contribution.usageAuthorizationScope = null;
      contribution.usageAuthorizedBy = null;
      contribution.usageAuthorizedAt = null;
    }
    store.researchReviews.unshift(review);
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: contribution.organizationId, action: "RESEARCH_TECHNICAL_REVIEW_RECORDED", resourceType: "research_contribution", resourceId: contribution.id, details: { decision: result.data.decision } });
    return NextResponse.json({ review, usageAuthorized: contribution.usageAuthorized });
  }

  if (action === "set_usage_authorization") {
    const result = usageInput.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: result.error.flatten() }, { status: 422 });
    const contribution = store.researchContributions.find((item) => item.id === result.data.contributionId);
    if (!contribution) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (!canAuthorizeResearchUsage(context, store, contribution.organizationId)) return scopeUnavailable("FORBIDDEN");
    if (result.data.authorized && (contribution.reviewStatus !== "APPROVED" || !contribution.termsAccepted || !result.data.scope)) return NextResponse.json({ error: "USAGE_GATES_NOT_MET", message: "Usage requires an approved technical review, accepted contribution terms, and a specific authorization scope." }, { status: 409 });
    contribution.usageAuthorized = result.data.authorized;
    contribution.usageAuthorizationScope = result.data.authorized ? result.data.scope : null;
    contribution.usageAuthorizedBy = result.data.authorized ? context.userId : null;
    contribution.usageAuthorizedAt = result.data.authorized ? now : null;
    contribution.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: contribution.organizationId, action: result.data.authorized ? "RESEARCH_USAGE_AUTHORIZED" : "RESEARCH_USAGE_AUTHORIZATION_REVOKED", resourceType: "research_contribution", resourceId: contribution.id, details: { scope: contribution.usageAuthorizationScope, reason: result.data.reason } });
    return NextResponse.json({ contributionId: contribution.id, usageAuthorized: contribution.usageAuthorized, usageAuthorizationScope: contribution.usageAuthorizationScope });
  }

  return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
}
