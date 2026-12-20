import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as coursesGet, POST as coursesPost, PATCH as coursesPatch } from "@/app/api/v1/courses/route";
import { GET as curriculumGet, POST as curriculumPost } from "@/app/api/v1/curriculum/route";
import { GET as approvalsGet, POST as approvalsPost } from "@/app/api/v1/approvals/route";
import { GET as policiesGet, POST as policiesPost } from "@/app/api/v1/policies/route";
import { GET as batchesGet, POST as batchesPost } from "@/app/api/v1/batches/route";
import { GET as enrollmentsGet, POST as enrollmentsPost } from "@/app/api/v1/enrollments/route";
import { POST as permissionOverridePost } from "@/app/api/v1/permissions/overrides/route";
import { POST as rolePermissionPost } from "@/app/api/v1/permissions/roles/route";
import { GET as authSessionGet } from "@/app/api/v1/auth/session/route";
import { GET as assignmentsGet, POST as assignmentsPost } from "@/app/api/v1/assignments/route";
import { GET as quizzesGet, POST as quizzesPost } from "@/app/api/v1/quizzes/route";
import { GET as learningPathGet, POST as learningPathPost } from "@/app/api/v1/learning-path/route";
import { GET as attendanceGet, POST as attendancePost } from "@/app/api/v1/attendance/route";
import { GET as attendanceQrGet, POST as attendanceQrPost } from "@/app/api/v1/attendance/qr/route";
import { GET as reportsGet, POST as reportsPost } from "@/app/api/v1/reports/route";
import { GET as certificatesGet, POST as certificatesPost } from "@/app/api/v1/certificates/route";
import { GET as certificateVerifyGet } from "@/app/api/v1/certificates/verify/route";
import { GET as organizationsGet, POST as organizationsPost, PATCH as organizationsPatch } from "@/app/api/v1/organizations/route";
import { GET as schedulesGet, POST as schedulesPost } from "@/app/api/v1/schedules/route";
import { GET as resourcesGet, POST as resourcesPost, PATCH as resourcesPatch } from "@/app/api/v1/resources/route";
import { GET as permissionTemplatesGet, POST as permissionTemplatesPost } from "@/app/api/v1/permissions/templates/route";
import { POST as workspacePreviewPost } from "@/app/api/v1/permissions/workspace-preview/route";
import { evaluateDemoLectureProgression } from "@/lib/demo/store";

function useDemoContext(userId = "22222222-2222-4222-8222-222222222201") {
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === userId)!;
  const subject = buildDemoAuthorizationSubject(store, user);
  const context: ServerAuthContext = {
    mode: "demo_mock", userId: user.id, email: user.email, fullName: user.fullName,
    primaryRole: user.primaryRole, accountStatus: subject.accountStatus,
    emailVerified: user.emailVerified, mfaEnabled: false, preferredTheme: "light",
    preferredLocale: "en", assignedRoles: [], subject,
  };
  loadContext.mockResolvedValue({ context, errorCode: null });
  return store;
}

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => { vi.stubEnv("NODE_ENV", "development"); resetDemoStore(); loadContext.mockReset(); });

describe("demo academic course setup", () => {
  it("renders a scoped read-only workspace preview without impersonation or writes", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const student = store.users.find((item) => item.primaryRole === "STUDENT")!;
    const before = JSON.stringify({ users: store.users, overrides: store.userPermissionOverrides, audit: store.auditLogs });
    const response = await workspacePreviewPost(jsonRequest("/api/v1/permissions/workspace-preview", "POST", { userId: student.id }));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.readOnly).toBe(true);
    expect(result.impersonatesAccount).toBe(false);
    expect(result.consequentialActionsEnabled).toBe(false);
    expect(result.account.roleCode).toBe("STUDENT");
    expect(result.accessiblePages).toContainEqual(expect.objectContaining({ route: "/dashboard/student/learning-path" }));
    expect(result.accessiblePages.some((page: { route: string }) => page.route.startsWith("/dashboard/teacher"))).toBe(false);
    expect(JSON.stringify({ users: store.users, overrides: store.userPermissionOverrides, audit: store.auditLogs })).toBe(before);
  });

  it("restricts workspace preview to active Super Admin demo sessions", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = getDemoStore();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER")!;
    useDemoContext(teacher.id);
    const response = await workspacePreviewPost(jsonRequest("/api/v1/permissions/workspace-preview", "POST", { userId: teacher.id }));
    expect(response.status).toBe(403);
  });

  it("keeps permission templates Super Admin only and excludes owner-role templates", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = getDemoStore();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER")!;
    useDemoContext(teacher.id);
    expect((await permissionTemplatesGet()).status).toBe(403);
    useDemoContext();
    expect((await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "create", template: { name: "Owner override", description: "", roleCode: "SUPER_ADMIN", organizationId: null, rules: [{ permissionKey: "audit.read", effect: "DENY" }] } }))).status).toBe(400);
  });

  it("previews, applies and safely rolls back role permission templates", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const templateResponse = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "create", template: { name: "Scoped admin operations", description: "Review administrative export access", roleCode: "ADMIN", organizationId: null, rules: [{ permissionKey: "reports.export", effect: "DENY" }, { permissionKey: "courses.create", effect: "ALLOW" }] } }));
    expect(templateResponse.status).toBe(201);
    const { template } = await templateResponse.json();
    const priorOverrides = store.rolePermissionOverrides.length;
    const previewResponse = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "preview", templateId: template.id }));
    const preview = (await previewResponse.json()).preview;
    expect(previewResponse.status).toBe(200);
    expect(preview.accountsWithChanges).toBeGreaterThan(0);
    expect(preview.changedPermissionCount).toBe(preview.accountsWithChanges);
    expect(store.rolePermissionOverrides).toHaveLength(priorOverrides);

    const applyResponse = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "apply", templateId: template.id, reason: "Align admin access with a new review policy." }));
    expect(applyResponse.status).toBe(201);
    const applied = await applyResponse.json();
    expect(applied.preview).toEqual(preview);
    expect(store.rolePermissionOverrides.some((item) => item.roleCode === "ADMIN" && item.permissionKey === "reports.export" && item.effect === "DENY")).toBe(true);
    expect((await permissionTemplatesGet()).status).toBe(200);

    const rollbackResponse = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "rollback", changeSetId: applied.changeSetId, reason: "Restore the previously reviewed role configuration." }));
    expect(rollbackResponse.status).toBe(200);
    expect(store.rolePermissionOverrides).toHaveLength(priorOverrides);
    expect(store.permissionChangeSets[0].rolledBackAt).toBeTruthy();
    expect(store.rolePermissionHistory[0].reason).toContain("Rollback:");
    expect(store.auditLogs.some((item) => item.action === "PERMISSION_TEMPLATE_ROLLED_BACK")).toBe(true);
    expect((await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "rollback", changeSetId: applied.changeSetId, reason: "Try to roll back twice." }))).status).toBe(409);
  });

  it("rejects permission template rollback when the target rules changed afterward", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const created = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "create", template: { name: "Temporary export denial", description: "", roleCode: "ADMIN", organizationId: null, rules: [{ permissionKey: "reports.export", effect: "DENY" }] } }));
    const { template } = await created.json();
    const applied = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "apply", templateId: template.id, reason: "Temporarily disable export while auditing." }));
    const { changeSetId } = await applied.json();
    await rolePermissionPost(jsonRequest("/api/v1/permissions/roles", "POST", { roleCode: "ADMIN", organizationId: null, permissionKey: "reports.export", effect: "ALLOW", reason: "A newer reviewed decision restores access." }));
    const before = store.rolePermissionOverrides.map((item) => ({ ...item }));
    const rollback = await permissionTemplatesPost(jsonRequest("/api/v1/permissions/templates", "POST", { action: "rollback", changeSetId, reason: "Do not override the newer reviewed decision." }));
    expect(rollback.status).toBe(409);
    expect((await rollback.json()).error).toBe("ROLLBACK_CONFLICT");
    expect(store.rolePermissionOverrides).toEqual(before);
  });

  it("creates, suspends and reactivates institutions with public signup scoping and audit", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const input = { name: "Northbridge Technical University", shortCode: "NTU", organizationType: "UNIVERSITY", city: "Lahore" };
    const created = await organizationsPost(jsonRequest("/api/v1/organizations", "POST", input));
    expect(created.status).toBe(201);
    const organization = (await created.json()).organization;
    expect(organization.slug).toBe("northbridge-technical-university");
    expect((await organizationsPost(jsonRequest("/api/v1/organizations", "POST", input))).status).toBe(409);
    const coordinatorTemplate = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR")!;
    const linkedCoordinator = { ...coordinatorTemplate, id: "22222222-2222-4222-8222-222222229999", email: "coordinator@northbridge.demo", organizationId: organization.id };
    store.users.push(linkedCoordinator);
    useDemoContext(linkedCoordinator.id);
    expect((await organizationsPost(jsonRequest("/api/v1/organizations", "POST", { ...input, name: "Unauthorized Institution", shortCode: "NOPE" }))).status).toBe(403);
    useDemoContext();
    expect((await organizationsPatch(jsonRequest("/api/v1/organizations", "PATCH", { id: organization.id, status: "SUSPENDED" }))).status).toBe(200);
    const publicListing = await organizationsGet(new Request("http://localhost/api/v1/organizations?public=true"));
    expect((await publicListing.json()).organizations.some((item: { id: string }) => item.id === organization.id)).toBe(false);
    useDemoContext(linkedCoordinator.id);
    expect((await reportsGet(new Request("http://localhost/api/v1/reports?reportType=students"))).status).toBe(403);
    useDemoContext();
    expect((await organizationsPatch(jsonRequest("/api/v1/organizations", "PATCH", { id: organization.id, status: "ACTIVE" }))).status).toBe(200);
    expect((await organizationsGet(new Request("http://localhost/api/v1/organizations"))).status).toBe(200);
    expect(store.auditLogs.filter((entry) => entry.resourceId === organization.id).length).toBe(3);
  });

  it("runs the certificate prepare, issue, allocate, distribute and private download lifecycle", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const legacyEligible = store.certificates.find((item) => item.status === "ELIGIBLE")!;
    const enrollment = store.enrollments.find((item) => item.studentId === legacyEligible.studentId && item.courseId === legacyEligible.courseId && item.batchId === legacyEligible.batchId)!;
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER" && store.batches.some((batch) => batch.id === enrollment.batchId && batch.teacherIds.includes(item.id)))!;
    const student = store.users.find((item) => item.id === enrollment.studentId)!;
    store.certificates = store.certificates.filter((item) => item.id !== legacyEligible.id);
    store.activityCompletedLectureIds[student.id] = store.lectures.filter((item) => item.courseId === enrollment.courseId && item.status === "PUBLISHED").map((item) => item.id);
    const attendanceSessions = store.attendanceSessions.filter((item) => item.courseId === enrollment.courseId && item.batchId === enrollment.batchId && item.status !== "CANCELLED");
    attendanceSessions.forEach((session) => {
      const record = store.attendanceRecords.find((item) => item.sessionId === session.id && item.studentId === student.id);
      if (record) record.status = "PRESENT";
      else store.attendanceRecords.push({ id: `test-${session.id}-${student.id}`, sessionId: session.id, studentId: student.id, organizationId: student.organizationId, status: "PRESENT", checkedInAt: new Date().toISOString(), checkInMethod: "MANUAL" });
    });
    const mandatoryAssignments = store.assignments.filter((item) => item.courseId === enrollment.courseId && item.batchId === enrollment.batchId && item.isMandatory && item.status !== "DRAFT");
    mandatoryAssignments.forEach((assignment) => {
      const submission = store.submissions.find((item) => item.assignmentId === assignment.id && item.studentId === student.id);
      if (submission) {
        submission.status = "GRADED"; submission.score = Math.round(assignment.maxMarks * 0.85); submission.maxMarks = assignment.maxMarks;
      } else store.submissions.push({ id: `test-${assignment.id}-${student.id}`, assignmentId: assignment.id, batchId: enrollment.batchId, studentId: student.id, organizationId: student.organizationId, status: "GRADED", currentVersion: 1, versions: [{ versionNumber: 1, submittedAt: new Date().toISOString(), isDraft: false, notes: "Completed for certificate eligibility lifecycle coverage.", files: [] }], score: Math.round(assignment.maxMarks * 0.85), maxMarks: assignment.maxMarks, feedback: "Passed", rubricBreakdown: [], gradedBy: teacher.id, gradedAt: new Date().toISOString() });
    });
    store.quizzes.filter((item) => item.courseId === enrollment.courseId && item.isMandatory && item.status !== "DRAFT" && item.status !== "ARCHIVED" && (!item.batchId || item.batchId === enrollment.batchId)).forEach((quiz) => {
      store.quizAttempts.push({ id: `test-${quiz.id}-${student.id}`, quizId: quiz.id, studentId: student.id, organizationId: student.organizationId, attemptNumber: 99, status: "GRADED", totalMarks: 100, earnedMarks: 90, scorePercentage: 90, passingPercentageSnapshot: quiz.passingPercentage ?? 70, passed: true, startedAt: new Date().toISOString(), submittedAt: new Date().toISOString(), answers: {} });
    });
    useDemoContext(teacher.id);
    const eligibilityResponse = await certificatesGet(new Request("http://localhost/api/v1/certificates"));
    const eligibilityPayload = await eligibilityResponse.json();
    expect(eligibilityPayload.eligibilities.find((item: { studentId: string }) => item.studentId === student.id)?.eligible).toBe(true);
    const recommendationResponse = await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "recommend", studentId: student.id, courseId: enrollment.courseId, batchId: enrollment.batchId, reason: "All course completion and assessment requirements are satisfied." }));
    expect(recommendationResponse.status).toBe(201);
    const certificate = (await recommendationResponse.json()).certificate;
    expect(store.certificates.find((item) => item.id === certificate.id)?.status).toBe("RECOMMENDED");
    expect(certificate.eligibilitySnapshot.requirements).toHaveLength(5);

    useDemoContext("22222222-2222-4222-8222-222222222202");
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "prepare", certificateId: certificate.id }))).status).toBe(200);
    expect(store.certificates.find((item) => item.id === certificate.id)?.status).toBe("PREPARED");
    useDemoContext();
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "issue", certificateId: certificate.id }))).status).toBe(200);
    expect(store.certificates.find((item) => item.id === certificate.id)?.status).toBe("ISSUED");
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "allocate", certificateId: certificate.id, distributionMode: "BOTH" }))).status).toBe(200);
    expect(store.certificates.find((item) => item.id === certificate.id)?.status).toBe("ALLOCATED");

    const coordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === certificate.organizationId)!;
    useDemoContext(coordinator.id);
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "distribute", certificateId: certificate.id }))).status).toBe(200);
    expect(store.certificates.find((item) => item.id === certificate.id)?.status).toBe("DISTRIBUTED");

    useDemoContext(certificate.studentId);
    const response = await certificatesGet(new Request(`http://localhost/api/v1/certificates?download=${certificate.id}`));
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(new TextDecoder().decode(new Uint8Array(await response.arrayBuffer()).slice(0, 4))).toBe("%PDF");
    const verification = await certificateVerifyGet(new Request(`http://localhost/api/v1/certificates/verify?code=${certificate.verificationCode}`));
    expect((await verification.json()).valid).toBe(true);
    useDemoContext();
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "revoke", certificateId: certificate.id, reason: "Duplicate completion record" }))).status).toBe(200);
    const revoked = await certificateVerifyGet(new Request(`http://localhost/api/v1/certificates/verify?code=${certificate.verificationCode}`));
    expect((await revoked.json()).valid).toBe(false);
    expect(store.auditLogs.filter((entry) => entry.resourceType === "certificates").length).toBe(6);
  });

  it("reviews certificate corrections and safely supersedes the original on reissue", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = getDemoStore();
    const original = store.certificates.find((item) => item.status === "DISTRIBUTED")!;
    const student = store.users.find((item) => item.id === original.studentId)!;
    const admin = store.users.find((item) => item.primaryRole === "ADMIN")!;

    useDemoContext(student.id);
    const studentWorkspace = await certificatesGet(new Request("http://localhost/api/v1/certificates"));
    const studentPayload = await studentWorkspace.json();
    expect(studentPayload.canRequestCorrection).toBe(true);
    expect(studentPayload.certificateCorrections).toEqual([]);
    const requestBody = { action: "request_correction", certificateId: original.id, requestedChanges: { studentNameSnapshot: "Hamza R. Iqbal" }, reason: "The printed recipient name is missing the approved middle initial." };
    const requestResponse = await certificatesPost(jsonRequest("/api/v1/certificates", "POST", requestBody));
    expect(requestResponse.status).toBe(201);
    const correction = (await requestResponse.json()).correction;
    expect(store.certificateCorrections[0]).toMatchObject({ status: "PENDING", requestedBy: student.id, requestedChanges: requestBody.requestedChanges });
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", requestBody))).status).toBe(409);
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "review_correction", correctionId: correction.id, decision: "APPROVED", reviewReason: "Student cannot approve their own request." }))).status).toBe(403);

    useDemoContext();
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "reissue", correctionId: correction.id }))).status).toBe(409);
    useDemoContext(admin.id);
    const adminWorkspace = await certificatesGet(new Request("http://localhost/api/v1/certificates"));
    const adminPayload = await adminWorkspace.json();
    expect(adminPayload.canReviewCorrections).toBe(true);
    expect(adminPayload.certificateCorrections).toHaveLength(1);
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "review_correction", correctionId: correction.id, decision: "APPROVED", reviewReason: "Verified against the approved identity record." }))).status).toBe(200);

    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "reissue", correctionId: correction.id }))).status).toBe(403);
    useDemoContext();
    const reissueResponse = await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "reissue", correctionId: correction.id }));
    expect(reissueResponse.status).toBe(200);
    const replacement = (await reissueResponse.json()).certificate;
    expect(replacement).toMatchObject({ studentNameSnapshot: "Hamza R. Iqbal", reissuedFromId: original.id, status: "PREPARED" });
    expect(original.status).toBe("DISTRIBUTED");
    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "reissue", correctionId: correction.id }))).status).toBe(409);

    expect((await certificatesPost(jsonRequest("/api/v1/certificates", "POST", { action: "issue", certificateId: replacement.id }))).status).toBe(200);
    expect(store.certificates.find((item) => item.id === replacement.id)?.status).toBe("ISSUED");
    expect(original.status).toBe("REVOKED");
    expect(original.revocationReason).toContain(replacement.verificationCode);
    const originalVerification = await certificateVerifyGet(new Request(`http://localhost/api/v1/certificates/verify?code=${original.verificationCode}`));
    const replacementVerification = await certificateVerifyGet(new Request(`http://localhost/api/v1/certificates/verify?code=${replacement.verificationCode}`));
    expect((await originalVerification.json()).valid).toBe(false);
    expect((await replacementVerification.json()).valid).toBe(true);
    expect(store.auditLogs.some((entry) => entry.action === "CERTIFICATE_SUPERSEDED" && entry.resourceId === original.id)).toBe(true);
  });

  it("creates recurring timetable entries, prevents conflicts, and notifies enrolled learners", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER" && store.batches.some((batch) => batch.teacherIds.includes(item.id)))!;
    const batch = store.batches.find((item) => item.teacherIds.includes(teacher.id))!;
    const lecture = store.lectures.find((item) => item.courseId === batch.courseId && item.status === "PUBLISHED")!;
    const start = new Date(Date.now() + 30 * 86400000); start.setUTCHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60000);
    const input = { action: "create", title: "Certificate scheduling integration class", batchId: batch.id, lectureId: lecture.id, teacherId: teacher.id, startsAt: start.toISOString(), endsAt: end.toISOString(), deliveryMode: "ONLINE", classroomLocation: "Accountio Demo Room", recurrenceWeeks: 2 };
    useDemoContext(teacher.id);
    const created = await schedulesPost(jsonRequest("/api/v1/schedules", "POST", input));
    expect(created.status).toBe(201);
    const records = (await created.json()).classes;
    expect(records).toHaveLength(2);
    expect(new Date(records[1].startsAt).getTime() - new Date(records[0].startsAt).getTime()).toBe(7 * 86400000);
    expect(store.notifications.some((item) => item.title === "Class scheduled")).toBe(true);
    const teacherCalendar = await schedulesGet();
    const allowedCalendar = await teacherCalendar.json();
    expect(allowedCalendar.classes.find((item: { id: string }) => item.id === records[0].id)?.canStartAttendance).toBe(true);
    expect((await attendancePost(jsonRequest("/api/v1/attendance", "POST", { action: "start_session", scheduledClassId: records[1].id }))).status).toBe(201);
    expect(store.scheduledClasses.find((item) => item.id === records[1].id)?.status).toBe("IN_PROGRESS");
    store.userPermissionOverrides.push({ userId: teacher.id, permissionKey: "attendance.start", organizationId: teacher.organizationId, effect: "DENY", expiresAt: null });
    useDemoContext(teacher.id);
    const deniedCalendarResponse = await schedulesGet();
    const deniedCalendar = await deniedCalendarResponse.json();
    expect(deniedCalendar.canManage).toBe(true);
    expect(deniedCalendar.classes.find((item: { id: string }) => item.id === records[0].id)?.canStartAttendance).toBe(false);
    expect((await attendancePost(jsonRequest("/api/v1/attendance", "POST", { action: "start_session", scheduledClassId: records[0].id }))).status).toBe(403);
    const conflict = await schedulesPost(jsonRequest("/api/v1/schedules", "POST", { ...input, title: "Conflicting class", recurrenceWeeks: 1 }));
    expect(conflict.status).toBe(409);
    const proposedStart = new Date(Date.now() + 60 * 86400000); proposedStart.setUTCHours(11, 0, 0, 0);
    const proposedEnd = new Date(proposedStart.getTime() + 60 * 60000);
    const change = await schedulesPost(jsonRequest("/api/v1/schedules", "POST", { action: "request_reschedule", classId: records[0].id, startsAt: proposedStart.toISOString(), endsAt: proposedEnd.toISOString(), reason: "The instructor has a timetable conflict." }));
    expect(change.status).toBe(201);
    const changeRequest = (await change.json()).request;
    expect((await schedulesPost(jsonRequest("/api/v1/schedules", "POST", { action: "request_reschedule", classId: records[0].id, startsAt: proposedStart.toISOString(), endsAt: proposedEnd.toISOString(), reason: "Duplicate request test." }))).status).toBe(409);
    useDemoContext();
    const platformCalendar = await schedulesGet();
    expect((await platformCalendar.json()).classes.some((item: { id: string }) => item.id === records[0].id)).toBe(true);
    expect((await schedulesPost(jsonRequest("/api/v1/schedules", "POST", { action: "review_reschedule", classId: records[0].id, requestId: changeRequest.id, decision: "APPROVED", reason: "Approved after checking the calendar." }))).status).toBe(200);
    expect(store.scheduledClasses.find((item) => item.id === records[0].id)?.startsAt).toBe(proposedStart.toISOString());
    useDemoContext("22222222-2222-4222-8222-222222222202");
    expect((await schedulesPost(jsonRequest("/api/v1/schedules", "POST", { action: "cancel", classId: records[0].id, reason: "Approved cancellation after review" }))).status).toBe(200);
    expect(store.scheduledClasses.find((item) => item.id === records[0].id)?.status).toBe("CANCELLED");
    const student = store.users.find((item) => item.primaryRole === "STUDENT" && store.enrollments.some((enrollment) => enrollment.studentId === item.id && enrollment.batchId === batch.id))!;
    useDemoContext(student.id);
    expect((await schedulesPost(jsonRequest("/api/v1/schedules", "POST", { action: "complete", classId: records[1].id }))).status).toBe(403);
    expect((await schedulesGet()).status).toBe(200);
  }, 30000);

  it("stores real resource files privately, versions them, and blocks students from locked lectures", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    const store = useDemoContext();
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER" && store.batches.some((batch) => batch.teacherIds.includes(item.id)))!;
    const student = store.users.find((item) => item.primaryRole === "STUDENT" && store.enrollments.some((enrollment) => enrollment.studentId === item.id && enrollment.courseId === store.batches.find((batch) => batch.teacherIds.includes(teacher.id))?.courseId && enrollment.status === "ACTIVE"))!;
    const batch = store.batches.find((item) => item.teacherIds.includes(teacher.id))!;
    const studentRoadmap = evaluateDemoLectureProgression(store, student.id, batch.courseId);
    const lockedLecture = studentRoadmap.find((item) => !item.unlocked)?.lecture;
    const unlockedLecture = studentRoadmap.find((item) => item.unlocked)?.lecture;
    expect(lockedLecture).toBeTruthy();
    expect(unlockedLecture).toBeTruthy();
    useDemoContext(teacher.id);
    const upload = async (fileName: string, content: string, action = "upload", resourceId = "", lectureId = lockedLecture!.id) => {
      const form = new FormData(); form.set("action", action); form.set("courseId", batch.courseId); form.set("entityType", "LECTURE"); form.set("entityId", lectureId); form.set("category", "Class notes"); form.set("description", "Private learning resource test"); form.set("publicationStatus", "PUBLISHED"); if (resourceId) form.set("resourceId", resourceId); const testFile = new File([content], fileName, { type: "application/pdf" }); Object.defineProperty(testFile, "arrayBuffer", { value: async () => new TextEncoder().encode(content).buffer }); form.set("file", testFile);
      return resourcesPost({ headers: new Headers({ "Content-Type": "multipart/form-data; boundary=test-boundary" }), formData: async () => form } as unknown as Request);
    };
    const uploaded = await upload("locked-lecture-notes.pdf", "%PDF-1.4\nDemo file\n%%EOF");
    expect(uploaded.status, JSON.stringify(await uploaded.clone().json())).toBe(201);
    const resource = (await uploaded.json()).resource;
    expect(resource.versions[0].version).toBe(1);
    const linkResponse = await resourcesPost(jsonRequest("/api/v1/resources", "POST", { action: "create_link", courseId: batch.courseId, entityType: "LECTURE", entityId: unlockedLecture!.id, category: "Reference", description: "External reading", publicationStatus: "PUBLISHED", url: "https://example.org/reading" }));
    const noteResponse = await resourcesPost(jsonRequest("/api/v1/resources", "POST", { action: "create_note", courseId: batch.courseId, entityType: "LECTURE", entityId: unlockedLecture!.id, category: "Study guide", description: "Short guide", publicationStatus: "PUBLISHED", content: "Read the first section, then compare the worked example." }));
    expect(linkResponse.status).toBe(201);
    expect(noteResponse.status).toBe(201);
    const link = (await linkResponse.json()).resource;
    const note = (await noteResponse.json()).resource;
    expect(link).toMatchObject({ resourceType: "URL", resourceUrl: "https://example.org/reading", downloadUrl: null });
    expect(note).toMatchObject({ resourceType: "NOTE", noteContent: "Read the first section, then compare the worked example.", versions: [] });
    expect((await resourcesPost(jsonRequest("/api/v1/resources", "POST", { action: "create_link", courseId: batch.courseId, entityType: "LECTURE", entityId: unlockedLecture!.id, url: "javascript:alert(1)" }))).status).toBe(400);
    expect((await resourcesPatch(jsonRequest("/api/v1/resources", "PATCH", { action: "edit_link", resourceId: link.id, category: "Reference", description: "Updated reading", url: "https://example.org/updated" }))).status).toBe(200);
    expect((await resourcesPatch(jsonRequest("/api/v1/resources", "PATCH", { action: "edit_note", resourceId: note.id, category: "Study guide", description: "Revised guide", content: "Review the examples and answer the two practice questions." }))).status).toBe(200);
    const availableUpload = await upload("unlocked-lecture-notes.pdf", "%PDF-1.4\nAvailable demo file\n%%EOF", "upload", "", unlockedLecture!.id);
    expect(availableUpload.status).toBe(201);
    const availableResource = (await availableUpload.json()).resource;
    expect((await resourcesGet(new Request("http://localhost/api/v1/resources"))).status).toBe(200);
    const replacement = await upload("locked-lecture-notes.pdf", "%PDF-1.4\nUpdated demo file\n%%EOF", "replace", resource.id);
    expect(replacement.status).toBe(200);
    expect((await replacement.json()).resource.versions).toHaveLength(2);
    const rejectedExecutable = await upload("bad.exe", "MZ");
    expect(rejectedExecutable.status).toBe(415);
    useDemoContext(student.id);
    const studentListing = await resourcesGet(new Request("http://localhost/api/v1/resources"));
    const studentPayload = await studentListing.json();
    expect(studentPayload.resources, JSON.stringify(studentPayload)).toBeDefined();
    expect(studentPayload.resources.some((item: { id: string }) => item.id === resource.id)).toBe(false);
    expect(studentPayload.resources.some((item: { id: string }) => item.id === availableResource.id)).toBe(true);
    expect(studentPayload.resources.find((item: { id: string }) => item.id === link.id)).toMatchObject({ resourceType: "URL", resourceUrl: "https://example.org/updated" });
    expect(studentPayload.resources.find((item: { id: string }) => item.id === note.id)).toMatchObject({ resourceType: "NOTE", noteContent: "Review the examples and answer the two practice questions." });
    const directDownload = await resourcesGet(new Request(`http://localhost/api/v1/resources?download=${resource.id}`));
    expect(directDownload.status).toBe(404);
    const permittedDownload = await resourcesGet(new Request(`http://localhost/api/v1/resources?download=${availableResource.id}`));
    expect(permittedDownload.status).toBe(200);
    expect(new TextDecoder().decode(new Uint8Array(await permittedDownload.arrayBuffer())).startsWith("%PDF-1.4")).toBe(true);
    expect((await resourcesPost(new Request("http://localhost/api/v1/resources", { method: "POST", body: new FormData() }))).status).toBe(400);
    useDemoContext(teacher.id);
    expect((await resourcesPatch(jsonRequest("/api/v1/resources", "PATCH", { action: "archive", resourceId: resource.id }))).status).toBe(200);
    expect((await resourcesPatch(jsonRequest("/api/v1/resources", "PATCH", { action: "restore", resourceId: resource.id }))).status).toBe(200);
    useDemoContext(student.id);
    expect((await resourcesGet(new Request(`http://localhost/api/v1/resources?preview=${resource.id}`))).status).toBe(404);
  }, 15000);

  it("exports scoped report files and records the simulated job", async () => {
    const store = useDemoContext();
    const exported = await reportsPost(jsonRequest("/api/v1/reports", "POST", { reportType: "progress", format: "ZIP" }));
    expect(exported.status).toBe(200);
    expect(exported.headers.get("X-Accountio-Simulated")).toBe("true");
    expect(exported.headers.get("X-Accountio-Record-Count")).toBeTruthy();
    expect(new Uint8Array(await exported.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([0x50, 0x4b]));
    expect(store.exportJobs[0].format).toBe("ZIP");
    expect(store.auditLogs[0].action).toBe("DEMO_REPORT_EXPORTED");

    const enrollment = store.enrollments.find((item) => item.status === "ACTIVE" && store.users.some((user) => user.id === item.studentId && user.accountStatus === "ACTIVE" && user.emailVerified))!;
    useDemoContext(enrollment.studentId);
    const preview = await reportsGet(new Request("http://localhost/api/v1/reports?reportType=progress"));
    expect(preview.status).toBe(200);
    const payload = await preview.json();
    expect(payload.rows.length).toBeGreaterThan(0);
    expect(payload.rows.every((row: { student: string }) => row.student === store.users.find((user) => user.id === enrollment.studentId)?.fullName)).toBe(true);
    const outOfScope = await reportsGet(new Request(`http://localhost/api/v1/reports?reportType=progress&studentId=${store.users.find((user) => user.primaryRole === "STUDENT" && user.id !== enrollment.studentId)!.id}`));
    expect((await outOfScope.json()).total).toBe(0);

    const coordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId)!;
    useDemoContext(coordinator.id);
    const organizationReport = await reportsGet(new Request("http://localhost/api/v1/reports?reportType=students"));
    expect(organizationReport.status).toBe(200);
    const organizationRows = await organizationReport.json();
    expect(organizationRows.rows.length).toBeGreaterThan(0);
    expect(organizationRows.rows.every((row: { organization: string }) => row.organization === store.organizations.find((org) => org.id === coordinator.organizationId)?.name)).toBe(true);
  });

  it("runs a scoped attendance session through rotating QR check-in, duplicate rejection, and close", async () => {
    const store = useDemoContext("22222222-2222-4222-8222-222222222211");
    const scheduled = store.scheduledClasses.find((item) => item.teacherId === "22222222-2222-4222-8222-222222222211" && !store.attendanceSessions.some((session) => session.scheduledClassId === item.id && session.status === "ACTIVE"))!;
    const started = await attendancePost(jsonRequest("/api/v1/attendance", "POST", { action: "start_session", scheduledClassId: scheduled.id }));
    expect(started.status).toBe(201);
    const session = (await started.json()).session;
    expect(session.rotationSeconds).toBe(30);
    expect(session.windowMinutes).toBe(10);

    const qrResponse = await attendanceQrGet(new Request(`http://localhost/api/v1/attendance/qr?sessionId=${session.id}`));
    expect(qrResponse.status).toBe(200);
    const token = (await qrResponse.json()).token as string;
    const studentId = store.enrollments.find((item) => item.batchId === session.batchId && store.users.some((user) => user.id === item.studentId && user.accountStatus === "ACTIVE" && user.emailVerified))!.studentId;
    const inactiveStudent = store.users.find((user) => user.primaryRole === "STUDENT" && user.accountStatus !== "ACTIVE")!;
    useDemoContext(inactiveStudent.id);
    expect((await attendanceQrPost(jsonRequest("/api/v1/attendance/qr", "POST", { token }))).status).toBe(403);
    useDemoContext(studentId);
    const checkedIn = await attendanceQrPost(jsonRequest("/api/v1/attendance/qr", "POST", { token }));
    expect(checkedIn.status).toBe(201);
    expect(store.attendanceRecords.some((record) => record.sessionId === session.id && record.studentId === studentId)).toBe(true);
    const duplicate = await attendanceQrPost(jsonRequest("/api/v1/attendance/qr", "POST", { token }));
    expect(duplicate.status).toBe(409);

    useDemoContext("22222222-2222-4222-8222-222222222211");
    expect((await attendancePost(jsonRequest("/api/v1/attendance", "POST", { action: "close_session", sessionId: session.id }))).status).toBe(200);
    useDemoContext(studentId);
    expect((await attendanceQrPost(jsonRequest("/api/v1/attendance/qr", "POST", { token }))).status).toBe(409);
    expect((await attendanceGet()).status).toBe(200);
  });

  it("serves enrolled lecture roadmaps and only records completion for unlocked lectures", async () => {
    const store = getDemoStore();
    const enrollment = store.enrollments.find((item) => item.status === "ACTIVE" && store.users.some((user) => user.id === item.studentId && user.accountStatus === "ACTIVE" && user.emailVerified))!;
    useDemoContext(enrollment.studentId);
    const listing = await learningPathGet();
    expect(listing.status).toBe(200);
    const payload = await listing.json();
    const course = payload.courses.find((item: { id: string }) => item.id === enrollment.courseId);
    expect(course).toBeDefined();
    const firstOpen = course.modules.flatMap((module: { lectures: Array<{ id: string; unlocked: boolean }> }) => module.lectures).find((lecture: { unlocked: boolean }) => lecture.unlocked);
    expect(firstOpen).toBeDefined();

    const completed = await learningPathPost(jsonRequest("/api/v1/learning-path", "POST", { action: "complete_activity", lectureId: firstOpen.id }));
    expect(completed.status).toBe(200);
    expect(store.activityCompletedLectureIds[enrollment.studentId]).toContain(firstOpen.id);

    const locked = course.modules.flatMap((module: { lectures: Array<{ id: string; unlocked: boolean }> }) => module.lectures).find((lecture: { unlocked: boolean }) => !lecture.unlocked);
    expect(locked).toBeDefined();
    const rejected = await learningPathPost(jsonRequest("/api/v1/learning-path", "POST", { action: "complete_activity", lectureId: locked.id }));
    expect(rejected.status).toBe(423);
  });

  it("requires a published lecture before publishing a course", async () => {
    const store = useDemoContext();
    const adminUser = store.users.find((item) => item.id === "22222222-2222-4222-8222-222222222201")!;
    const create = await coursesPost(jsonRequest("/api/v1/courses", "POST", {
      title: "Demo Course Builder Test", description: "A test course with a valid description.",
      durationWeeks: 12, totalSessions: 24, trainingHours: 72, isFree: true, feeAmountPkr: 0,
    }));
    const created = await create.json();
    expect(create.status).toBe(201);
    expect(store.courses[0].title).toBe("Demo Course Builder Test");
    const fullCourseAccess = await (await coursesGet(new Request("http://localhost/api/v1/courses"))).json();
    expect(fullCourseAccess.courses[0].id).toBe(created.course.id);
    expect(fullCourseAccess.canCreate).toBe(true);
    expect(fullCourseAccess.canPublish).toBe(true);

    store.userPermissionOverrides.push({ userId: adminUser.id, permissionKey: "courses.publish", organizationId: adminUser.organizationId, effect: "DENY", expiresAt: null });
    useDemoContext(adminUser.id);
    const limitedCourseAccess = await (await coursesGet(new Request("http://localhost/api/v1/courses"))).json();
    expect(limitedCourseAccess.canCreate).toBe(true);
    expect(limitedCourseAccess.canPublish).toBe(false);
    const deniedPublish = await coursesPatch(jsonRequest("/api/v1/courses", "PATCH", { courseId: created.course.id, status: "PUBLISHED" }));
    expect(deniedPublish.status).toBe(403);
    store.userPermissionOverrides = store.userPermissionOverrides.filter((item) => !(item.userId === adminUser.id && item.permissionKey === "courses.publish"));
    useDemoContext(adminUser.id);

    const blockedPublish = await coursesPatch(jsonRequest("/api/v1/courses", "PATCH", { courseId: created.course.id, status: "PUBLISHED" }));
    expect(blockedPublish.status).toBe(422);
    const moduleResponse = await curriculumPost(jsonRequest("/api/v1/curriculum", "POST", { action: "create_module", courseId: created.course.id, moduleNumber: 1, title: "Foundations" }));
    const createdModule = (await moduleResponse.json()).module;
    const lectureResponse = await curriculumPost(jsonRequest("/api/v1/curriculum", "POST", { action: "create_lecture", courseId: created.course.id, moduleId: createdModule.id, lectureNumber: 1, weekNumber: 1, title: "Welcome", contentMarkdown: "Introduction to the course and its learning goals." }));
    const lecture = (await lectureResponse.json()).lecture;
    const lecturePublish = await curriculumPost(jsonRequest("/api/v1/curriculum", "POST", { action: "update_lecture_status", lectureId: lecture.id, status: "PUBLISHED" }));
    expect(lecturePublish.status).toBe(200);
    const coursePublish = await coursesPatch(jsonRequest("/api/v1/courses", "PATCH", { courseId: created.course.id, status: "PUBLISHED" }));
    expect(coursePublish.status).toBe(200);
    expect(store.courses[0].status).toBe("PUBLISHED");
    const archive = await coursesPatch(jsonRequest("/api/v1/courses", "PATCH", { courseId: created.course.id, status: "ARCHIVED" }));
    expect(archive.status).toBe(200);
  });

  it("creates curriculum, rejects duplicate lecture numbering, and lists the course outline", async () => {
    const store = useDemoContext();
    const courseId = store.courses[0].id;
    const moduleResponse = await curriculumPost(jsonRequest("/api/v1/curriculum", "POST", { action: "create_module", courseId, moduleNumber: 99, title: "Demo Module", weekStart: 1, weekEnd: 2 }));
    const createdModule = (await moduleResponse.json()).module;
    expect(moduleResponse.status).toBe(201);
    const lectureResponse = await curriculumPost(jsonRequest("/api/v1/curriculum", "POST", { action: "create_lecture", courseId, moduleId: createdModule.id, lectureNumber: 99, weekNumber: 1, title: "Demo Lecture", contentMarkdown: "This is a sufficiently long lesson body for the demo.", durationMinutes: 60 }));
    const lecture = (await lectureResponse.json()).lecture;
    expect(lectureResponse.status).toBe(201);
    const duplicate = await curriculumPost(jsonRequest("/api/v1/curriculum", "POST", { action: "create_lecture", courseId, moduleId: createdModule.id, lectureNumber: 99, weekNumber: 1, title: "Duplicate Lecture" }));
    expect(duplicate.status).toBe(409);
    const listing = await curriculumGet(new Request(`http://localhost/api/v1/curriculum?courseId=${courseId}`));
    expect((await listing.json()).lectures.some((item: { id: string }) => item.id === lecture.id)).toBe(true);
  });

  it("enforces institutional denial and grants configured quiz-reset attempts after approval", async () => {
    const store = useDemoContext("22222222-2222-4222-8222-222222222205");
    const denied = await approvalsPost(jsonRequest("/api/v1/approvals", "POST", { requestId: "apr-qrr-ali", decision: "APPROVED", reason: "Reviewed and approved", expectedVersion: 1 }));
    expect(denied.status).toBe(403);
    expect(store.quizResetRequests[0].status).toBe("PENDING");
    useDemoContext();
    const queue = await approvalsGet(new Request("http://localhost/api/v1/approvals?status=PENDING"));
    expect((await queue.json()).requests.length).toBeGreaterThan(0);
    const approved = await approvalsPost(jsonRequest("/api/v1/approvals", "POST", { requestId: "apr-qrr-ali", decision: "APPROVED", reason: "Reviewed and approved", expectedVersion: 1 }));
    expect(approved.status).toBe(200);
    expect(store.quizResetRequests[0].status).toBe("APPROVED");
    expect(store.quizResetRequests[0].additionalAttemptsGranted).toBe(10);
  });

  it("publishes validated policy versions and refuses disabling a security invariant", async () => {
    const store = useDemoContext();
    expect((await (await policiesGet()).json()).source).toBe("demo_mock");
    const valid = await policiesPost(jsonRequest("/api/v1/policies", "POST", { policyKey: "quiz.passing_percentage", scope: "GLOBAL", value: 75, changeReason: "Raise the cohort pass threshold." }));
    expect(valid.status).toBe(201);
    expect(store.policyVersions[0].value).toBe(75);
    const invalid = await policiesPost(jsonRequest("/api/v1/policies", "POST", { policyKey: "security.tenant_isolation_required", scope: "GLOBAL", value: false, changeReason: "Attempt to disable isolation." }));
    expect(invalid.status).toBe(422);
  });
  it("creates mixed-organization batches only with active organizations and teachers", async () => {
    const store = useDemoContext();
    const course = store.courses.find((item) => item.status === "PUBLISHED")!;
    const organizationIds = store.organizations.slice(0, 2).map((item) => item.id);
    const teacherIds = store.users.filter((item) => item.primaryRole === "TEACHER").slice(0, 2).map((item) => item.id);
    const body = { courseId: course.id, code: "DEMO-TEST-01", name: "Demo Test Cohort", startDate: "2027-01-01", endDate: "2027-06-30", organizationIds, teacherIds };
    const created = await batchesPost(jsonRequest("/api/v1/batches", "POST", body));
    expect(created.status).toBe(201);
    expect(store.batches[0].isMultiOrganization).toBe(true);
    expect(store.batches[0].teacherIds).toEqual(teacherIds);
    expect((await (await batchesGet(new Request("http://localhost/api/v1/batches"))).json()).batches[0].code).toBe("DEMO-TEST-01");
    const duplicate = await batchesPost(jsonRequest("/api/v1/batches", "POST", body));
    expect(duplicate.status).toBe(409);
    const invalid = await batchesPost(jsonRequest("/api/v1/batches", "POST", { ...body, code: "DEMO-TEST-02", teacherIds: ["33333333-3333-4333-8333-333333330036"] }));
    expect(invalid.status).toBe(422);
  });

  it("rejects duplicate enrollments and non-student accounts", async () => {
    const store = useDemoContext();
    const batch = store.batches[0];
    const eligible = store.users.find((item) => item.primaryRole === "STUDENT" && item.accountStatus === "ACTIVE" && batch.organizationIds.includes(item.organizationId ?? ""))!;
    const created = await enrollmentsPost(jsonRequest("/api/v1/enrollments", "POST", { batchId: batch.id, studentId: eligible.id }));
    expect(created.status).toBe(409); // seeded enrollment already exists
    const listing = await enrollmentsGet(new Request("http://localhost/api/v1/enrollments"));
    expect((await listing.json()).enrollments.length).toBeGreaterThan(0);
    const teacher = store.users.find((item) => item.primaryRole === "TEACHER")!;
    const rejected = await enrollmentsPost(jsonRequest("/api/v1/enrollments", "POST", { batchId: batch.id, studentId: teacher.id }));
    expect(rejected.status).toBe(422);
  });

  it("persists Super Admin user overrides, enforces explicit deny, and protects the owner", async () => {
    const store = useDemoContext();
    const student = store.users.find((user) => user.primaryRole === "STUDENT" && user.accountStatus === "ACTIVE")!;
    const grant = await permissionOverridePost(jsonRequest("/api/v1/permissions/overrides", "POST", {
      userId: student.id, permissionKey: "courses.publish", effect: "ALLOW", organizationId: student.organizationId, reason: "Allow the student to preview course publishing.",
    }));
    expect(grant.status).toBe(200);
    expect(store.userPermissionOverrides.some((item) => item.userId === student.id && item.permissionKey === "courses.publish" && item.effect === "ALLOW")).toBe(true);
    expect(store.permissionHistory[0].effect).toBe("ALLOW");

    const deny = await permissionOverridePost(jsonRequest("/api/v1/permissions/overrides", "POST", {
      userId: student.id, permissionKey: "reports.export", effect: "DENY", organizationId: student.organizationId, reason: "Restrict reports during account review.",
    }));
    expect(deny.status).toBe(200);
    const decision = (await import("@/lib/demo/store")).authorizeDemoUser(store, student, "reports.export", student.organizationId);
    expect(decision.allowed).toBe(false);
    expect(decision.matchedRule).toBe("USER_EXPLICIT_DENY");

    const owner = store.users.find((user) => user.primaryRole === "SUPER_ADMIN")!;
    const protectedUpdate = await permissionOverridePost(jsonRequest("/api/v1/permissions/overrides", "POST", {
      userId: owner.id, permissionKey: "permissions.manage", effect: "DENY", reason: "Attempt to alter protected owner permissions.",
    }));
    expect(protectedUpdate.status).toBe(403);
    expect(store.auditLogs.some((entry) => entry.resourceType === "user_permission_override")).toBe(true);
  });

  it("applies persisted role permissions at global and organization scope", async () => {
    const store = useDemoContext();
    const uaf = store.organizations.find((org) => org.shortCode === "UAF")!;
    const gcuf = store.organizations.find((org) => org.shortCode === "GCUF")!;
    const uafCoordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === uaf.id)!;
    const gcufCoordinator = store.users.find((user) => user.primaryRole === "ORGANIZATION_COORDINATOR" && user.organizationId === gcuf.id)!;
    const denyUaf = await rolePermissionPost(jsonRequest("/api/v1/permissions/roles", "POST", {
      roleCode: "ORGANIZATION_COORDINATOR", organizationId: uaf.id, permissionKey: "students.approve", effect: "DENY", reason: "Limit UAF approvals during the review.",
    }));
    expect(denyUaf.status).toBe(200);
    const { authorizeDemoUser } = await import("@/lib/demo/store");
    expect(authorizeDemoUser(store, uafCoordinator, "students.approve", uaf.id).matchedRule).toBe("ROLE_EXPLICIT_DENY");
    expect(authorizeDemoUser(store, gcufCoordinator, "students.approve", gcuf.id).allowed).toBe(true);
    store.rolePermissionOverrides.push({ roleCode: "ORGANIZATION_COORDINATOR", organizationId: gcuf.id, permissionKey: "quizzes.create", effect: "ALLOW", expiresAt: new Date(Date.now() - 60_000).toISOString() });
    expect(authorizeDemoUser(store, gcufCoordinator, "quizzes.create", gcuf.id).allowed).toBe(false);
    useDemoContext(uafCoordinator.id);
    const session = await authSessionGet();
    expect((await session.json()).effectivePermissions).not.toContain("students.approve");

    const protectedRole = await rolePermissionPost(jsonRequest("/api/v1/permissions/roles", "POST", {
      roleCode: "SUPER_ADMIN", permissionKey: "permissions.manage", effect: "DENY", reason: "Should be rejected for protected owner.",
    }));
    expect(protectedRole.status).toBe(403);
    expect(store.rolePermissionHistory).toHaveLength(1);
  });

  it("lets an assigned teacher publish a multi-deliverable assignment into the persistent course workflow", async () => {
    const store = getDemoStore();
    const batch = store.batches.find((item) => item.status === "ACTIVE")!;
    const teacherId = batch.teacherIds[0];
    expect(teacherId).toBeTruthy();
    useDemoContext(teacherId);
    const lecture = store.lectures.find((item) => item.courseId === batch.courseId && item.status === "PUBLISHED")!;
    const response = await assignmentsPost(jsonRequest("/api/v1/assignments", "POST", {
      action: "create", status: "DRAFT", courseId: batch.courseId, lectureId: lecture.id, batchId: batch.id,
      title: "Multi-file model evaluation", instructionsMarkdown: "Submit the notebook and its supporting structured outputs.",
      maxMarks: 100, dueAt: "2027-06-30T23:59:00.000Z", isMandatory: true,
      deliverables: [
        { fieldKey: "notebook", label: "Jupyter notebook", allowedExtensions: [".ipynb"], maxFileSizeMb: 25, isRequired: true },
        { fieldKey: "metrics", label: "Metrics JSON", allowedExtensions: [".json"], maxFileSizeMb: 5, isRequired: true },
      ],
    }));
    expect(response.status).toBe(201);
    const created = (await response.json()).assignment;
    expect(created.deliverables).toHaveLength(2);
    expect(created.deliverables[0].id).toBeTruthy();
    expect(store.assignments[0].id).toBe(created.id);
    expect((await (await assignmentsGet(new Request("http://localhost/api/v1/assignments"))).json()).assignments.some((item: { id: string }) => item.id === created.id)).toBe(true);
  });

  it("persists a student file submission and published teacher grade with feedback", async () => {
    const store = getDemoStore();
    const batch = store.batches.find((item) => item.status === "ACTIVE")!;
    const teacherId = batch.teacherIds[0];
    const enrollment = store.enrollments.find((item) => item.batchId === batch.id && item.status === "ACTIVE")!;
    const lecture = store.lectures.find((item) => item.courseId === batch.courseId && item.lectureNumber === 1 && item.status === "PUBLISHED")!;
    useDemoContext(teacherId);
    const createResponse = await assignmentsPost(jsonRequest("/api/v1/assignments", "POST", {
      action: "create", status: "DRAFT", courseId: batch.courseId, lectureId: lecture.id, batchId: batch.id,
      title: "Lifecycle test deliverable", instructionsMarkdown: "Provide one valid JSON file for this persistent workflow test.",
      maxMarks: 20, dueAt: "2027-06-30T23:59:00.000Z", isMandatory: false,
      rubricCriteria: [{ criterion: "Correctness", maxScore: 15 }, { criterion: "Clarity", maxScore: 5 }],
      deliverables: [{ fieldKey: "json", label: "Structured record", allowedExtensions: [".json"], maxFileSizeMb: 2, isRequired: true }],
    }));
    expect(createResponse.status).toBe(201);
    const assignment = (await createResponse.json()).assignment;
    expect(assignment.rubricCriteria).toHaveLength(2);
    useDemoContext(enrollment.studentId);
    expect((await (await assignmentsGet(new Request("http://localhost/api/v1/assignments"))).json()).assignments.some((item: { id: string }) => item.id === assignment.id)).toBe(false);
    useDemoContext(teacherId);
    const publishResponse = await assignmentsPost(jsonRequest("/api/v1/assignments", "POST", { action: "publish", assignmentId: assignment.id }));
    expect(publishResponse.status).toBe(200);
    useDemoContext(enrollment.studentId);
    const draftResponse = await assignmentsPost(jsonRequest("/api/v1/assignments", "POST", {
      action: "save_draft", assignmentId: assignment.id, notes: "Draft checkpoint.",
      files: [{ fieldKey: "json", fileName: "result.json", sizeBytes: 15, contentDataUrl: "data:application/json;base64,e30=" }],
    }));
    expect(draftResponse.status).toBe(200);
    expect((await draftResponse.json()).submission.status).toBe("DRAFT");
    useDemoContext(enrollment.studentId);
    const submissionResponse = await assignmentsPost(jsonRequest("/api/v1/assignments", "POST", {
      action: "submit", assignmentId: assignment.id, notes: "Submitted for review.",
      files: [{ fieldKey: "json", fileName: "result.json", sizeBytes: 15, contentDataUrl: "data:application/json;base64,e30=" }],
    }));
    expect(submissionResponse.status).toBe(201);
    const submission = (await submissionResponse.json()).submission;
    expect(submission.versions).toHaveLength(2);
    expect(submission.versions[0].files[0].contentDataUrl).toContain("base64");
    useDemoContext(teacherId);
    const gradeResponse = await assignmentsPost(jsonRequest("/api/v1/assignments", "POST", {
      action: "grade", submissionId: submission.id, score: 18, feedback: "Clear and correct work.", rubric: [{ criterion: "Correctness", score: 14, maxScore: 15 }, { criterion: "Clarity", score: 4, maxScore: 5 }],
    }));
    expect(gradeResponse.status).toBe(200);
    expect(store.submissions.find((item) => item.id === submission.id)?.status).toBe("GRADED");
    expect(store.submissions.find((item) => item.id === submission.id)?.feedback).toBe("Clear and correct work.");
  });

  it("creates a quiz from persisted questions, grades attempts, and enforces attempt state", async () => {
    const store = getDemoStore();
    const batch = store.batches.find((item) => item.status === "ACTIVE")!;
    const teacherId = batch.teacherIds[0];
    const enrollment = store.enrollments.find((item) => item.batchId === batch.id && item.status === "ACTIVE")!;
    const lecture = store.lectures.find((item) => item.courseId === batch.courseId && item.lectureNumber === 1 && item.status === "PUBLISHED")!;
    useDemoContext(teacherId);
    const questionResponse = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", {
      action: "create_question", courseId: batch.courseId, topic: "Workflow testing", difficulty: "EASY", questionType: "SINGLE_MCQ",
      prompt: "Which option is correct?", marks: 10, options: [{ key: "A", text: "Correct", isCorrect: true }, { key: "B", text: "Incorrect", isCorrect: false }],
      correctAnswer: "A", explanation: "A is correct.", learningObjective: "Apply the concept.",
    }));
    expect(questionResponse.status).toBe(201);
    const question = (await questionResponse.json()).question;
    const quizResponse = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", {
      action: "create_quiz", courseId: batch.courseId, lectureId: lecture.id, batchId: batch.id, title: "Persistent Quiz Test",
      instructions: "Choose the best answer.", timeLimitMinutes: 5, isMandatory: true, questionIds: [question.id],
    }));
    expect(quizResponse.status).toBe(201);
    const quiz = (await quizResponse.json()).quiz;
    expect(store.quizzes[0].id).toBe(quiz.id);
    useDemoContext(enrollment.studentId);
    const start = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "start_attempt", quizId: quiz.id }));
    expect(start.status).toBe(201);
    const attempt = (await start.json()).attempt;
    const savedAnswers = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "save_answers", attemptId: attempt.id, answers: { [question.id]: "B" } }));
    expect(savedAnswers.status).toBe(200);
    const resumed = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "resume_attempt", attemptId: attempt.id }));
    const recovered = await resumed.json();
    expect(recovered.attempt.answers[question.id]).toBe("B");
    expect(recovered.questions[0].options[0].isCorrect).toBeUndefined();
    expect(recovered.remainingSeconds).toBeGreaterThan(0);
    const result = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "submit_attempt", attemptId: attempt.id, answers: { [question.id]: "B" } }));
    expect(result.status).toBe(200);
    expect(store.quizAttempts.find((item) => item.id === attempt.id)?.passed).toBe(false);
    const secondStart = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "start_attempt", quizId: quiz.id }));
    expect(secondStart.status).toBe(201);
    const secondAttempt = (await secondStart.json()).attempt;
    const passed = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "submit_attempt", attemptId: secondAttempt.id, answers: { [question.id]: "A" } }));
    expect((await passed.json()).attempt.passed).toBe(true);
  });

  it("supports question bank edit, duplicate, archive, and excludes archived questions", async () => {
    const store = getDemoStore();
    const batch = store.batches.find((item) => item.status === "ACTIVE")!;
    useDemoContext(batch.teacherIds[0]);
    const base = { courseId: batch.courseId, topic: "Question lifecycle", difficulty: "EASY", questionType: "SINGLE_MCQ", prompt: "What is the first answer?", marks: 2, options: [{ key: "A", text: "First", isCorrect: true }, { key: "B", text: "Second", isCorrect: false }], correctAnswer: "A", explanation: "The first option is correct.", learningObjective: "Check basic recall." };
    const created = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "create_question", ...base }));
    expect(created.status).toBe(201);
    const question = (await created.json()).question;
    const edited = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "edit_question", questionId: question.id, ...base, prompt: "Updated question wording?" }));
    expect((await edited.json()).question.prompt).toBe("Updated question wording?");
    const duplicated = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "duplicate_question", questionId: question.id }));
    const copy = (await duplicated.json()).question;
    expect(copy.id).not.toBe(question.id);
    const archived = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "archive_question", questionId: copy.id }));
    expect((await archived.json()).question.status).toBe("ARCHIVED");
    expect((await (await quizzesGet()).json()).questions.some((item: { id: string }) => item.id === copy.id)).toBe(false);
    expect(store.questions.find((item) => item.id === copy.id)?.status).toBe("ARCHIVED");
  });

  it("holds written quiz scores for teacher review and publishes the final grade", async () => {
    const store = getDemoStore();
    const batch = store.batches.find((item) => item.status === "ACTIVE")!;
    const student = store.enrollments.find((item) => item.batchId === batch.id && item.status === "ACTIVE")!;
    const lecture = store.lectures.find((item) => item.courseId === batch.courseId && item.lectureNumber === 1 && item.status === "PUBLISHED")!;
    const teacherId = batch.teacherIds[0];
    useDemoContext(teacherId);
    const questionResponse = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "create_question", courseId: batch.courseId, topic: "Written review", difficulty: "EASY", questionType: "SUBJECTIVE", prompt: "Explain why testing matters.", marks: 10, correctAnswer: "", options: [], explanation: "", learningObjective: "Explain testing." }));
    const question = (await questionResponse.json()).question;
    const quizResponse = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "create_quiz", courseId: batch.courseId, lectureId: lecture.id, batchId: batch.id, title: "Written review quiz", instructions: "Answer in a sentence.", timeLimitMinutes: 5, isMandatory: false, questionIds: [question.id] }));
    const quiz = (await quizResponse.json()).quiz;
    useDemoContext(student.studentId);
    const start = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "start_attempt", quizId: quiz.id }));
    const attempt = (await start.json()).attempt;
    const submitted = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "submit_attempt", attemptId: attempt.id, answers: { [question.id]: "Testing catches regressions." } }));
    expect((await submitted.json()).result).toBeNull();
    expect((await (await quizzesGet()).json()).attempts[0].scorePercentage).toBeNull();
    const coordinator = store.users.find((item) => item.primaryRole === "ORGANIZATION_COORDINATOR")!;
    useDemoContext(coordinator.id);
    expect((await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "grade_attempt", attemptId: attempt.id, scores: { [question.id]: 10 }, feedback: "Strong explanation." }))).status).toBe(403);
    useDemoContext(teacherId);
    const graded = await quizzesPost(jsonRequest("/api/v1/quizzes", "POST", { action: "grade_attempt", attemptId: attempt.id, scores: { [question.id]: 9 }, feedback: "Strong explanation." }));
    expect((await graded.json()).result).toMatchObject({ earnedMarks: 9, scorePercentage: 90, passed: true });
    useDemoContext(student.studentId);
    const studentAttempt = (await (await quizzesGet()).json()).attempts[0];
    expect(studentAttempt.scorePercentage).toBe(90);
    expect(studentAttempt.teacherFeedback).toBe("Strong explanation.");
  });

});
