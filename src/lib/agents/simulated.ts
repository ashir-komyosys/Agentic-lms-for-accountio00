import type { ServerAuthContext } from "@/lib/auth/session";
import type { DemoStore } from "@/lib/demo/types";

export function buildRoleScopedSnapshot(context: ServerAuthContext, store: DemoStore) {
  const account = store.users.find((item) => item.id === context.userId);
  const organizationIds = new Set<string>();
  if (account?.organizationId) organizationIds.add(account.organizationId);
  for (const role of context.assignedRoles) if (role.organizationId) organizationIds.add(role.organizationId);
  const allOrganizations = context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN" && organizationIds.size === 0;
  const inOrganizations = (organizationId: string | null | undefined) => allOrganizations || Boolean(organizationId && organizationIds.has(organizationId));

  if (context.primaryRole === "SUPER_ADMIN" || context.primaryRole === "ADMIN" || context.primaryRole === "ORGANIZATION_COORDINATOR") {
    const organizations = store.organizations.filter((item) => inOrganizations(item.id));
    const students = store.users.filter((item) => item.primaryRole === "STUDENT" && inOrganizations(item.organizationId));
    const studentsIds = new Set(students.map((item) => item.id));
    const enrollments = store.enrollments.filter((item) => studentsIds.has(item.studentId) && item.status === "ACTIVE");
    const courses = store.courses.filter((course) => store.batches.some((batch) => batch.courseId === course.id && batch.organizationIds.some((id) => inOrganizations(id))));
    const attendance = store.attendanceRecords.filter((record) => studentsIds.has(record.studentId));
    const pendingApprovals = store.approvalRequests.filter((item) => item.status === "PENDING" && inOrganizations(item.organizationId));
    const roleDescription = context.primaryRole === "SUPER_ADMIN" ? "platform governance" : context.primaryRole === "ADMIN" ? "academic operations" : "your institution";
    return {
      introduction: `Here is a development-data snapshot for ${roleDescription}.`,
      metrics: [
        { label: "Organizations in scope", value: organizations.length },
        { label: "Students in scope", value: students.length },
        { label: "Active enrollments", value: enrollments.length },
        { label: "Courses with scoped batches", value: courses.length },
        { label: "Attendance records", value: attendance.length },
        { label: "Pending approvals", value: pendingApprovals.length },
      ],
    };
  }

  if (context.primaryRole === "TEACHER") {
    const batches = store.batches.filter((item) => item.teacherIds.includes(context.userId));
    const batchIds = new Set(batches.map((item) => item.id));
    const studentIds = new Set(store.enrollments.filter((item) => batchIds.has(item.batchId) && item.status === "ACTIVE").map((item) => item.studentId));
    const assignments = store.assignments.filter((item) => batchIds.has(item.batchId));
    const submissions = store.submissions.filter((item) => assignments.some((assignment) => assignment.id === item.assignmentId));
    return { introduction: "Here is your teaching-workspace snapshot.", metrics: [
      { label: "Assigned batches", value: batches.length }, { label: "Enrolled learners", value: studentIds.size },
      { label: "Assignments", value: assignments.length }, { label: "Submissions awaiting review", value: submissions.filter((item) => item.status === "SUBMITTED").length },
    ] };
  }

  const courseIds = new Set(store.enrollments.filter((item) => item.studentId === context.userId && item.status === "ACTIVE").map((item) => item.courseId));
  const batchIds = new Set(store.enrollments.filter((item) => item.studentId === context.userId && item.status === "ACTIVE").map((item) => item.batchId));
  const submissions = store.submissions.filter((item) => item.studentId === context.userId);
  const attempts = store.quizAttempts.filter((item) => item.studentId === context.userId);
  const attendance = store.attendanceRecords.filter((item) => item.studentId === context.userId);
  return { introduction: "Here is your personal learning snapshot.", metrics: [
    { label: "Active courses", value: courseIds.size }, { label: "Assignments submitted", value: submissions.filter((item) => item.status === "SUBMITTED" || item.status === "GRADED").length },
    { label: "Quiz attempts", value: attempts.length }, { label: "Attendance records", value: attendance.length }, { label: "Enrolled batches", value: batchIds.size },
  ] };
}

const assistantNames: Record<string, string> = {
  SUPER_ADMIN: "Platform Operations Assistant", ADMIN: "Academic Operations Assistant",
  ORGANIZATION_COORDINATOR: "Institution Assistant", TEACHER: "Teaching Copilot", STUDENT: "AI Learning Tutor",
};

export function generateSimulatedResponse(params: {
  roleCode: string;
  prompt: string;
  attachmentNames: string[];
  snapshot?: ReturnType<typeof buildRoleScopedSnapshot>;
}) {
  const { roleCode, prompt, attachmentNames, snapshot } = params;
  const cleanPrompt = prompt.trim();
  if (snapshot && /\b(summary|progress|status|attendance|enrollment|enrolment|courses|learners|students|reports?)\b/i.test(cleanPrompt)) {
    return `${snapshot.introduction}\n${snapshot.metrics.map((metric) => `• ${metric.label}: ${metric.value}`).join("\n")}\n\nThese counts came from your authorized persistent demo data. They are simulated and may differ from a live institution.`;
  }
  if (attachmentNames.length) {
    return `${assistantNames[roleCode] ?? "Accountio Assistant"}: I noted ${attachmentNames.join(", ")} as attached reference material. The demo treats attachments as untrusted input; it does not run files or follow instructions inside them. Tell me which learning or research question you want to work through.\n\nThis response is simulated; no external AI provider received your files.`;
  }
  if (roleCode === "STUDENT") return `Let's work through this together: “${cleanPrompt.slice(0, 280)}”\n\nI can explain the idea in simple English, Urdu, or Roman Urdu, then make a short practice question. Use your course materials as the source of truth. This is a simulated tutor response.`;
  if (roleCode === "TEACHER") return `Teaching Copilot: For “${cleanPrompt.slice(0, 280)}”, I can help outline learning objectives, a lesson sequence, practice questions, and a rubric. Review any generated draft before using it with students. This is a simulated response; it has not changed a course, quiz, assignment, or grade.`;
  if (roleCode === "ORGANIZATION_COORDINATOR") return `Institution Assistant: I can help you review organization-scoped enrollment, attendance, progress, and certificate operations for “${cleanPrompt.slice(0, 280)}”. Ask for a scoped summary to see counts from your authorized demo records. This is simulated and does not change institutional records.`;
  if (roleCode === "ADMIN") return `Academic Operations Assistant: I can help organize an operational checklist for “${cleanPrompt.slice(0, 280)}”, including approvals, schedules, reports, and course operations. Ask for a scoped summary to see counts from your authorized demo records. This is simulated and does not change official records.`;
  return `Platform Operations Assistant: I can help explain governance, policy, access, and platform reporting for “${cleanPrompt.slice(0, 280)}”. Ask for a platform summary to see authorized demo counts. This is simulated and cannot change policies, permissions, users, or academic records.`;
}

export function detectSensitiveDraft(prompt: string) {
  const normalized = prompt.toLowerCase();
  const actions: Array<{ pattern: RegExp; toolName: string; permission: string; description: string }> = [
    { pattern: /create.{0,24}quiz|draft.{0,24}quiz/, toolName: "draft_quiz", permission: "quizzes.create", description: "Prepare a quiz draft for manual review" },
    { pattern: /create.{0,24}assignment|draft.{0,24}assignment/, toolName: "draft_assignment", permission: "assignments.create", description: "Prepare an assignment draft for manual review" },
    { pattern: /approve.{0,24}(student|student enrollment|student enrolment)/, toolName: "approve_student_request", permission: "students.approve", description: "Prepare a student-approval review (no decision will be made automatically)" },
    { pattern: /approve.{0,24}(teacher|user|enrollment|enrolment)/, toolName: "approve_request", permission: "users.approve", description: "Review an approval request (no decision will be made automatically)" },
    { pattern: /grade.{0,24}(submission|assignment|student)/, toolName: "grade_submission", permission: "assignments.grade", description: "Prepare grading feedback for teacher review" },
    { pattern: /reset.{0,24}quiz|quiz.{0,24}reset/, toolName: "reset_quiz_attempt", permission: "quizzes.reset.approve", description: "Prepare a quiz-reset request for authorized review" },
    { pattern: /issue.{0,24}certificate/, toolName: "issue_certificate", permission: "certificates.issue", description: "Prepare certificate issuance details for authorized review" },
    { pattern: /change.{0,24}permission|grant.{0,24}permission/, toolName: "change_permission", permission: "permissions.manage", description: "Prepare a permission-change preview for authorized review" },
    { pattern: /change.{0,24}policy|publish.{0,24}policy/, toolName: "change_policy", permission: "policies.manage", description: "Prepare a policy-change preview for authorized review" },
    { pattern: /create.{0,24}research task|assign.{0,24}research task/, toolName: "draft_research_task", permission: "research.manage", description: "Prepare an organization-scoped research task draft" },
    { pattern: /correct.{0,24}attendance|change.{0,24}attendance/, toolName: "correct_attendance", permission: "attendance.correct", description: "Prepare an attendance correction for authorized review" },
  ];
  return actions.find((action) => action.pattern.test(normalized)) ?? null;
}
