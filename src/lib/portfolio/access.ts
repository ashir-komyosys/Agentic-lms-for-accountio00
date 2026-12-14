import type { ServerAuthContext } from "@/lib/auth/session";
import { authorizeDemoUser, getDemoStore, getDemoUserOrganizationIds } from "@/lib/demo/store";
import type { DemoPortfolioItem, DemoStore } from "@/lib/demo/types";

type PortfolioContext = ServerAuthContext | null;

export function portfolioOrganizationId(store: DemoStore, item: DemoPortfolioItem) {
  return store.enrollments.find((enrollment) => enrollment.studentId === item.studentId && enrollment.courseId === item.courseId && ["ACTIVE", "COMPLETED"].includes(enrollment.status))?.organizationId
    ?? store.users.find((user) => user.id === item.studentId)?.organizationId
    ?? null;
}

export function canReviewPortfolio(context: PortfolioContext, store: DemoStore, item: DemoPortfolioItem) {
  if (!context) return false;
  const organizationId = portfolioOrganizationId(store, item);
  const user = store.users.find((candidate) => candidate.id === context.userId);
  if (!user || !authorizeDemoUser(store, user, "portfolios.review", organizationId).allowed) return false;

  if (context.primaryRole === "SUPER_ADMIN") return true;
  if (!organizationId) return false;
  if (context.primaryRole === "ADMIN") return !user.organizationId || user.organizationId === organizationId;
  if (context.primaryRole === "ORGANIZATION_COORDINATOR") {
    return user.organizationId === organizationId && store.organizations.some((org) => org.id === organizationId && org.status === "ACTIVE");
  }
  if (context.primaryRole !== "TEACHER") return false;
  return store.batches.some((batch) => batch.courseId === item.courseId && batch.status === "ACTIVE" && batch.organizationIds.includes(organizationId)
    && batch.teacherIds.includes(context.userId)
    && store.enrollments.some((enrollment) => enrollment.studentId === item.studentId && enrollment.batchId === batch.id && enrollment.status === "ACTIVE" && enrollment.organizationId === organizationId));
}

export function canViewPortfolio(context: PortfolioContext, store: DemoStore, item: DemoPortfolioItem) {
  if (context?.userId === item.studentId) return true;
  if (item.reviewStatus === "PENDING_REVIEW" && canReviewPortfolio(context, store, item)) return true;
  if (item.reviewStatus !== "APPROVED" || !item.isApproved) return false;
  if (item.visibility === "PUBLIC") return true;
  if (item.visibility !== "ORGANIZATION" || !context) return false;
  const organizationId = portfolioOrganizationId(store, item);
  const viewer = store.users.find((user) => user.id === context.userId);
  if (!organizationId || !viewer) return false;
  if (getDemoUserOrganizationIds(store, viewer).includes(organizationId)) return true;
  return canReviewPortfolio(context, store, item);
}

export function publicPortfolio(studentId: string) {
  const store = getDemoStore();
  const student = store.users.find((user) => user.id === studentId && user.primaryRole === "STUDENT" && user.accountStatus === "ACTIVE" && user.emailVerified);
  if (!student) return null;
  const items = store.portfolios.filter((item) => item.studentId === studentId && item.reviewStatus === "APPROVED" && item.isApproved && item.visibility === "PUBLIC");
  if (!items.length) return null;
  return {
    student: { id: student.id, fullName: student.fullName },
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      summary: item.summary,
      verifiedSkills: item.verifiedSkills,
      repositoryUrl: item.repositoryUrl,
      courseTitle: store.courses.find((course) => course.id === item.courseId)?.title ?? "Academic project",
      artifacts: store.portfolioArtifacts.filter((artifact) => artifact.portfolioId === item.id).map(({ id, fileName, contentType, sizeBytes, createdAt }) => ({ id, fileName, contentType, sizeBytes, createdAt })),
      createdAt: item.createdAt,
    })),
  };
}
