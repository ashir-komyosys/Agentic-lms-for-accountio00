import crypto from "node:crypto";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, getDemoStore, isDemoModeRuntimeActive } from "@/lib/demo/store";
import { canReviewPortfolio, canViewPortfolio, portfolioOrganizationId } from "@/lib/portfolio/access";
import { getSupabasePortfolios, postSupabasePortfolio } from "@/lib/portfolio/supabase";

export const runtime = "nodejs";

const visibilitySchema = z.enum(["PRIVATE", "ORGANIZATION", "PUBLIC"]);
const urlSchema = z.string().trim().max(2048).refine((value) => !value || (() => {
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
})(), "Use a valid HTTP or HTTPS repository link.");
const entryFields = z.object({
  courseId: z.string().uuid(),
  title: z.string().trim().min(4).max(140),
  summary: z.string().trim().min(20).max(3000),
  verifiedSkills: z.array(z.string().trim().min(2).max(48)).max(12),
  repositoryUrl: urlSchema.default(""),
});
const schema = z.discriminatedUnion("action", [
  entryFields.extend({ action: z.literal("create") }),
  entryFields.extend({ action: z.literal("update"), portfolioId: z.string().uuid() }),
  z.object({ action: z.literal("submit"), portfolioId: z.string().uuid(), visibility: visibilitySchema }),
  z.object({ action: z.literal("review"), portfolioId: z.string().uuid(), decision: z.enum(["APPROVE", "REJECT"]), notes: z.string().trim().max(1200).default("") }),
  z.object({ action: z.literal("delete"), portfolioId: z.string().uuid() }),
]);

function artifactPath(storageKey: string) {
  if (!/^[a-f0-9-]{36}\.(pdf|png|jpg|webp)$/.test(storageKey)) return null;
  return path.join(process.cwd(), ".data", "portfolio-artifacts", storageKey);
}

async function authorizedContext() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "ACCOUNT_NOT_READY" }, { status: 403 }) };
  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
    }
    return { context, response: null };
  }
  if (!isDemoModeRuntimeActive()) return { context: null, response: NextResponse.json({ error: "DEMO_WORKFLOW_ONLY" }, { status: 501 }) };
  return { context, response: null };
}

function publicItem(item: ReturnType<typeof getDemoStore>["portfolios"][number], store: ReturnType<typeof getDemoStore>) {
  return {
    ...item,
    courseTitle: store.courses.find((course) => course.id === item.courseId)?.title ?? "Course",
    artifacts: store.portfolioArtifacts.filter((artifact) => artifact.portfolioId === item.id).map(({ id, fileName, contentType, sizeBytes, createdAt }) => ({ id, fileName, contentType, sizeBytes, createdAt })),
  };
}

function studentEnrollment(store: ReturnType<typeof getDemoStore>, studentId: string, courseId: string) {
  return store.enrollments.find((enrollment) => enrollment.studentId === studentId && enrollment.courseId === courseId && ["ACTIVE", "COMPLETED"].includes(enrollment.status));
}

export async function GET() {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  if (context.mode === "supabase") return getSupabasePortfolios(context);
  const store = getDemoStore();
  if (context.primaryRole === "STUDENT") {
    const manageableEnrollments = store.enrollments.filter((enrollment) => enrollment.studentId === context.userId
      && ["ACTIVE", "COMPLETED"].includes(enrollment.status)
      && authorizeAction(context, "portfolios.manage", { organizationId: enrollment.organizationId, studentEnrolled: true }).allowed);
    const manageableCourseIds = new Set(manageableEnrollments.map((enrollment) => enrollment.courseId));
    const courses = store.courses.filter((course) => manageableCourseIds.has(course.id)).map(({ id, title }) => ({ id, title }));
    const items = store.portfolios.filter((item) => item.studentId === context.userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((item) => ({
      ...publicItem(item, store),
      canManage: manageableCourseIds.has(item.courseId),
    }));
    const canManage = courses.length > 0;
    return NextResponse.json({ mode: "owner", canManage, courses, items });
  }
  const items = store.portfolios.filter((item) => canReviewPortfolio(context, store, item) || canViewPortfolio(context, store, item))
    .sort((a, b) => (a.reviewStatus === "PENDING_REVIEW" ? -1 : 1) - (b.reviewStatus === "PENDING_REVIEW" ? -1 : 1) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 100).map((item) => ({ ...publicItem(item, store), canReview: canReviewPortfolio(context, store, item), studentName: store.users.find((user) => user.id === item.studentId)?.fullName ?? "Student" }));
  if (!items.some((item) => item.canReview) && !authorizeAction(context, "portfolios.review").allowed) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({ mode: "review", items });
}

export async function POST(request: Request) {
  const { context, response } = await authorizedContext();
  if (!context) return response!;
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 422 });
  if (context.mode === "supabase") return postSupabasePortfolio(context, parsed.data);
  const input = parsed.data;
  const store = getDemoStore();
  const now = new Date().toISOString();

  if (input.action === "create" || input.action === "update") {
    if (context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const enrollment = studentEnrollment(store, context.userId, input.courseId);
    if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId: enrollment.organizationId, studentEnrolled: true }).allowed) {
      return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    }
    const duplicateSkills = new Set(input.verifiedSkills.map((skill) => skill.toLowerCase())).size !== input.verifiedSkills.length;
    if (duplicateSkills) return NextResponse.json({ error: "DUPLICATE_SKILLS" }, { status: 422 });
    if (input.action === "create") {
      const item = { id: crypto.randomUUID(), studentId: context.userId, courseId: input.courseId, title: input.title, summary: input.summary, verifiedSkills: input.verifiedSkills, repositoryUrl: input.repositoryUrl, isApproved: false, reviewStatus: "DRAFT" as const, visibility: "PRIVATE" as const, reviewedBy: null, reviewedAt: null, reviewNotes: null, createdAt: now, updatedAt: now };
      store.portfolios.unshift(item);
      appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: enrollment.organizationId, action: "PORTFOLIO_ENTRY_CREATED", resourceType: "portfolio", resourceId: item.id });
      return NextResponse.json({ item: publicItem(item, store) }, { status: 201 });
    }
    const item = store.portfolios.find((portfolio) => portfolio.id === input.portfolioId && portfolio.studentId === context.userId);
    if (!item) return NextResponse.json({ error: "PORTFOLIO_NOT_FOUND" }, { status: 404 });
    if (!["DRAFT", "REJECTED"].includes(item.reviewStatus)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
    item.courseId = input.courseId;
    item.title = input.title;
    item.summary = input.summary;
    item.verifiedSkills = input.verifiedSkills;
    item.repositoryUrl = input.repositoryUrl;
    item.isApproved = false;
    item.reviewStatus = "DRAFT";
    item.visibility = "PRIVATE";
    item.reviewedBy = null;
    item.reviewedAt = null;
    item.reviewNotes = null;
    item.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId: enrollment.organizationId, action: "PORTFOLIO_ENTRY_UPDATED", resourceType: "portfolio", resourceId: item.id });
    return NextResponse.json({ item: publicItem(item, store) });
  }

  const item = store.portfolios.find((portfolio) => portfolio.id === input.portfolioId);
  if (!item) return NextResponse.json({ error: "PORTFOLIO_NOT_FOUND" }, { status: 404 });
  const organizationId = portfolioOrganizationId(store, item);

  if (input.action === "submit") {
    if (item.studentId !== context.userId || context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (!["DRAFT", "REJECTED"].includes(item.reviewStatus)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
    if (!studentEnrollment(store, context.userId, item.courseId) || !authorizeAction(context, "portfolios.manage", { organizationId, studentEnrolled: true }).allowed) return NextResponse.json({ error: "COURSE_OUT_OF_SCOPE" }, { status: 403 });
    if (!item.repositoryUrl && !store.portfolioArtifacts.some((artifact) => artifact.portfolioId === item.id)) return NextResponse.json({ error: "EVIDENCE_REQUIRED", message: "Add a repository link or an artifact before submitting this portfolio entry." }, { status: 422 });
    item.visibility = input.visibility;
    item.reviewStatus = "PENDING_REVIEW";
    item.isApproved = false;
    item.reviewedBy = null;
    item.reviewedAt = null;
    item.reviewNotes = null;
    item.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: "PORTFOLIO_ENTRY_SUBMITTED", resourceType: "portfolio", resourceId: item.id, details: { visibility: item.visibility } });
    return NextResponse.json({ item: publicItem(item, store) });
  }

  if (input.action === "review") {
    if (item.reviewStatus !== "PENDING_REVIEW" || !canReviewPortfolio(context, store, item)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (input.decision === "REJECT" && input.notes.length < 8) return NextResponse.json({ error: "REVIEW_REASON_REQUIRED" }, { status: 422 });
    item.reviewStatus = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    item.isApproved = input.decision === "APPROVE";
    item.reviewedBy = context.userId;
    item.reviewedAt = now;
    item.reviewNotes = input.notes || null;
    if (input.decision === "REJECT") item.visibility = "PRIVATE";
    item.updatedAt = now;
    appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: input.decision === "APPROVE" ? "PORTFOLIO_ENTRY_APPROVED" : "PORTFOLIO_ENTRY_REJECTED", resourceType: "portfolio", resourceId: item.id, details: { notesProvided: Boolean(input.notes) } });
    store.notifications.unshift({ id: crypto.randomUUID(), recipientUserId: item.studentId, category: "PORTFOLIO", title: input.decision === "APPROVE" ? "Portfolio entry approved" : "Portfolio entry needs revision", body: input.decision === "APPROVE" ? `${item.title} is now available at the visibility you selected.` : `${item.title} was returned for revision. ${input.notes}`, actionUrl: "/dashboard/student/portfolio", isRead: false, readAt: null, createdAt: now });
    return NextResponse.json({ item: publicItem(item, store) });
  }

  if (item.studentId !== context.userId || context.primaryRole !== "STUDENT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!["DRAFT", "REJECTED"].includes(item.reviewStatus)) return NextResponse.json({ error: "PORTFOLIO_LOCKED" }, { status: 409 });
  const enrollment = studentEnrollment(store, context.userId, item.courseId);
  if (!enrollment || !authorizeAction(context, "portfolios.manage", { organizationId: enrollment.organizationId, studentEnrolled: true }).allowed) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  for (const artifact of store.portfolioArtifacts.filter((entry) => entry.portfolioId === item.id)) {
    const filePath = artifactPath(artifact.storageKey);
    if (filePath) await unlink(filePath).catch(() => undefined);
  }
  store.portfolioArtifacts = store.portfolioArtifacts.filter((artifact) => artifact.portfolioId !== item.id);
  store.portfolios = store.portfolios.filter((portfolio) => portfolio.id !== item.id);
  appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action: "PORTFOLIO_ENTRY_DELETED", resourceType: "portfolio", resourceId: item.id });
  return NextResponse.json({ deleted: true });
}
