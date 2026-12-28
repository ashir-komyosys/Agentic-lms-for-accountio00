import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { buildDemoAuthorizationSubject, DEMO_PERMISSION_KEYS, getDemoStore } from "@/lib/demo/store";
import { postSupabaseWorkspacePreview } from "@/lib/permissions/workspace-preview-supabase";
import { simulateEffectiveAccess } from "@/lib/rbac/engine";

const previewSchema = z.object({
  userId: z.string().uuid(),
  organizationId: z.string().uuid().nullable().optional(),
});

type Metric = { label: string; value: number };

function buildMetrics(userId: string, role: string, organizationId: string | null, store: ReturnType<typeof getDemoStore>): Metric[] {
  const batches = store.batches.filter((batch) => {
    if (organizationId && !batch.organizationIds.includes(organizationId)) return false;
    if (role === "TEACHER") return batch.teacherIds.includes(userId);
    if (role === "STUDENT") return store.enrollments.some((enrollment) => enrollment.studentId === userId && enrollment.batchId === batch.id && enrollment.status === "ACTIVE");
    if (role === "ORGANIZATION_COORDINATOR") return Boolean(organizationId && batch.organizationIds.includes(organizationId));
    return true;
  });
  const batchIds = new Set(batches.map((batch) => batch.id));
  const courseIds = new Set(batches.map((batch) => batch.courseId));
  const enrollments = store.enrollments.filter((item) => batchIds.has(item.batchId) && item.status === "ACTIVE");
  const organizationUsers = store.users.filter((item) => !organizationId || item.organizationId === organizationId);
  const scopedApprovals = store.approvalRequests.filter((item) => !organizationId || item.organizationId === organizationId);

  if (role === "STUDENT") {
    const ownEnrollments = store.enrollments.filter((item) => item.studentId === userId && item.status === "ACTIVE");
    const ownBatchIds = new Set(ownEnrollments.map((item) => item.batchId));
    const ownAssignments = store.assignments.filter((item) => ownBatchIds.has(item.batchId) && item.status === "PUBLISHED");
    const submittedAssignmentIds = new Set(store.submissions.filter((item) => item.studentId === userId && item.status !== "DRAFT").map((item) => item.assignmentId));
    return [
      { label: "Enrolled courses", value: new Set(ownEnrollments.map((item) => item.courseId)).size },
      { label: "Completed lectures", value: (store.activityCompletedLectureIds[userId] ?? []).length },
      { label: "Pending assignments", value: ownAssignments.filter((item) => !submittedAssignmentIds.has(item.id)).length },
      { label: "Quiz attempts", value: store.quizAttempts.filter((item) => item.studentId === userId).length },
    ];
  }

  if (role === "TEACHER") {
    return [
      { label: "Assigned batches", value: batches.length },
      { label: "Enrolled students", value: new Set(enrollments.map((item) => item.studentId)).size },
      { label: "Submissions to review", value: store.submissions.filter((item) => batchIds.has(item.batchId) && ["SUBMITTED", "REVISION_REQUESTED"].includes(item.status)).length },
      { label: "Assigned quizzes", value: store.quizzes.filter((item) => courseIds.has(item.courseId) && item.status === "PUBLISHED").length },
    ];
  }

  if (role === "ORGANIZATION_COORDINATOR") {
    return [
      { label: "Organization students", value: organizationUsers.filter((item) => item.primaryRole === "STUDENT").length },
      { label: "Active courses", value: new Set(batches.filter((batch) => batch.status === "ACTIVE").map((batch) => batch.courseId)).size },
      { label: "Pending applications", value: scopedApprovals.filter((item) => item.status === "PENDING").length },
      { label: "Attendance records", value: store.attendanceRecords.filter((item) => !organizationId || item.organizationId === organizationId).length },
    ];
  }

  const organizations = store.organizations.filter((item) => !organizationId || item.id === organizationId);
  return [
    { label: "Organizations", value: organizations.length },
    { label: "Users in scope", value: organizationUsers.length },
    { label: "Active batches", value: batches.filter((batch) => batch.status === "ACTIVE").length },
    { label: "Pending approvals", value: scopedApprovals.filter((item) => item.status === "PENDING").length },
  ];
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (context.primaryRole !== "SUPER_ADMIN" || context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const parsed = previewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });

  if (context.mode === "supabase") {
    if (!checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
    }
    return postSupabaseWorkspacePreview(parsed.data.userId, parsed.data.organizationId ?? null);
  }

  const store = getDemoStore();
  const target = store.users.find((user) => user.id === parsed.data.userId);
  if (!target) return NextResponse.json({ error: "NOT_FOUND", message: "Target user not found." }, { status: 404 });
  const requestedOrganizationId = parsed.data.organizationId ?? target.organizationId;
  const organization = requestedOrganizationId ? store.organizations.find((item) => item.id === requestedOrganizationId) : null;
  if (requestedOrganizationId && !organization) return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });

  const subject = buildDemoAuthorizationSubject(store, target);
  const permissionKeys = new Set<string>(DEMO_PERMISSION_KEYS);
  subject.roleGrants.forEach((grant) => grant.permissions.forEach((key) => permissionKeys.add(key)));
  subject.organizationPermissions.forEach((permission) => permissionKeys.add(permission.permissionKey));
  subject.userOverrides.forEach((permission) => permissionKeys.add(permission.permissionKey));
  const access = simulateEffectiveAccess(subject, [...permissionKeys].filter((key) => key !== "*"), requestedOrganizationId);

  return NextResponse.json({
    mode: "demo_mock",
    readOnly: true,
    impersonatesAccount: false,
    consequentialActionsEnabled: false,
    account: {
      id: target.id,
      fullName: target.fullName,
      roleCode: target.primaryRole,
      accountStatus: access.accountStatus,
      organizationName: organization?.name ?? null,
    },
    metrics: buildMetrics(target.id, target.primaryRole, requestedOrganizationId, store),
    accessiblePages: access.accessiblePages,
  });
}
