import type { DemoStore } from "@/lib/demo/types";
import { resolveEffectivePolicy } from "@/lib/policy/engine";

export interface CertificateEligibilityRequirement {
  key: string;
  label: string;
  current: string | number;
  required: string | number;
  passed: boolean;
  applicable: boolean;
}

export interface CertificateEligibility {
  studentId: string;
  studentName: string;
  organizationId: string | null;
  courseId: string;
  courseName: string;
  batchId: string;
  batchName: string;
  eligible: boolean;
  eligibleByException: boolean;
  exceptionReason: string | null;
  calculatedAt: string;
  requirements: CertificateEligibilityRequirement[];
  unresolvedRequirements: string[];
  policyVersionIds: string[];
}

export function evaluateCertificateEligibility(store: DemoStore, enrollment: DemoStore["enrollments"][number]): CertificateEligibility {
  const student = store.users.find((item) => item.id === enrollment.studentId);
  const course = store.courses.find((item) => item.id === enrollment.courseId);
  const batch = store.batches.find((item) => item.id === enrollment.batchId);
  const scope = { organizationId: enrollment.organizationId, courseId: enrollment.courseId, batchId: enrollment.batchId, userId: enrollment.studentId };
  const policyKeys = ["certification.required_lecture_completion_percentage", "certification.min_attendance_percentage", "certification.min_assignment_completion_percentage", "certification.min_overall_marks_percentage", "certification.mandatory_quiz_pass_required", "certification.require_all_mandatory_requirements", "quiz.passing_percentage"];
  const resolvedPolicies = Object.fromEntries(policyKeys.map((key) => [key, resolveEffectivePolicy(key, store.policyVersions, store.policyExceptions, scope)]));
  const policy = (key: string) => resolvedPolicies[key] ?? resolveEffectivePolicy(key, store.policyVersions, store.policyExceptions, scope);
  const percentage = (key: string) => Math.max(0, Math.min(100, Number(policy(key).value) || 0));
  const requiredLecturePct = percentage("certification.required_lecture_completion_percentage");
  const requiredAttendancePct = percentage("certification.min_attendance_percentage");
  const requiredAssignmentPct = percentage("certification.min_assignment_completion_percentage");
  const requiredMarksPct = percentage("certification.min_overall_marks_percentage");
  const requireAllMandatory = Boolean(policy("certification.require_all_mandatory_requirements").value);
  const mandatoryQuizPassRequired = Boolean(policy("certification.mandatory_quiz_pass_required").value) && requireAllMandatory;
  const publishedLectures = store.lectures.filter((lecture) => lecture.courseId === enrollment.courseId && lecture.status === "PUBLISHED");
  const completedLectureIds = new Set(store.activityCompletedLectureIds[enrollment.studentId] ?? []);
  const completedLectures = publishedLectures.filter((lecture) => completedLectureIds.has(lecture.id)).length;
  const lecturePct = publishedLectures.length ? Math.round(completedLectures / publishedLectures.length * 100) : null;

  const assignments = store.assignments.filter((assignment) => assignment.courseId === enrollment.courseId && assignment.batchId === enrollment.batchId && assignment.isMandatory && assignment.status !== "DRAFT");
  const submittedAssignments = assignments.filter((assignment) => store.submissions.some((submission) => submission.assignmentId === assignment.id && submission.studentId === enrollment.studentId && submission.status !== "DRAFT"));
  const gradedAssignments = assignments.map((assignment) => store.submissions.find((submission) => submission.assignmentId === assignment.id && submission.studentId === enrollment.studentId && submission.status === "GRADED" && submission.score !== null)).filter((submission): submission is NonNullable<typeof submission> => Boolean(submission));
  const assignmentPct = assignments.length ? Math.round(submittedAssignments.length / assignments.length * 100) : null;

  const mandatoryQuizzes = store.quizzes.filter((quiz) => quiz.courseId === enrollment.courseId && quiz.isMandatory && quiz.status !== "DRAFT" && quiz.status !== "ARCHIVED" && (!quiz.batchId || quiz.batchId === enrollment.batchId));
  const quizResults = mandatoryQuizzes.map((quiz) => {
    const attempts = store.quizAttempts.filter((attempt) => attempt.quizId === quiz.id && attempt.studentId === enrollment.studentId && attempt.status === "GRADED");
    const best = attempts.reduce<number | null>((value, attempt) => value === null ? attempt.scorePercentage : Math.max(value, attempt.scorePercentage), null);
    const pass = Number(quiz.passingPercentage ?? policy("quiz.passing_percentage").value);
    return { quiz, best, passed: best !== null && best >= pass };
  });
  const passedQuizzes = quizResults.filter((item) => item.passed).length;

  const courseSessions = store.attendanceSessions.filter((session) => session.batchId === enrollment.batchId && session.courseId === enrollment.courseId && session.status !== "CANCELLED");
  const attendedSessions = courseSessions.filter((session) => store.attendanceRecords.some((record) => record.sessionId === session.id && record.studentId === enrollment.studentId && ["PRESENT", "LATE", "MANUAL_PRESENT"].includes(record.status))).length;
  const attendancePct = courseSessions.length ? Math.round(attendedSessions / courseSessions.length * 100) : null;

  const gradedQuizResults = store.quizzes.filter((quiz) => quiz.courseId === enrollment.courseId && quiz.status !== "DRAFT" && quiz.status !== "ARCHIVED" && (!quiz.batchId || quiz.batchId === enrollment.batchId)).map((quiz) => {
    const attempts = store.quizAttempts.filter((attempt) => attempt.quizId === quiz.id && attempt.studentId === enrollment.studentId && attempt.status === "GRADED");
    return attempts.length ? { total: 100, earned: Math.max(...attempts.map((attempt) => attempt.scorePercentage)) } : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null);
  const gradedAssignmentMarks = gradedAssignments.map((submission) => ({ total: submission.maxMarks, earned: submission.score ?? 0 }));
  const marks = [...gradedAssignmentMarks, ...gradedQuizResults];
  const maxMarks = marks.reduce((sum, item) => sum + item.total, 0);
  const earnedMarks = marks.reduce((sum, item) => sum + item.earned, 0);
  const marksPct = maxMarks ? Math.round(earnedMarks / maxMarks * 100) : null;

  const exception = store.policyExceptions.find((item) => item.userId === enrollment.studentId && item.policyKey === "certification.eligibility_override" && item.isActive && (!item.expiresAt || new Date(item.expiresAt).getTime() > Date.now()) && (!item.contextEntityId || [enrollment.courseId, enrollment.batchId].includes(item.contextEntityId)) && item.overrideValue === true);
  const requirements: CertificateEligibilityRequirement[] = [
    { key: "lectures", label: "Lecture completion", current: publishedLectures.length ? `${completedLectures}/${publishedLectures.length} (${lecturePct}%)` : "Not applicable · no published lectures", required: `${requiredLecturePct}%`, passed: lecturePct === null || lecturePct >= requiredLecturePct, applicable: lecturePct !== null },
    { key: "attendance", label: "Attendance", current: courseSessions.length ? `${attendedSessions}/${courseSessions.length} sessions (${attendancePct}%)` : "Not applicable · no attendance sessions", required: `${requiredAttendancePct}%`, passed: attendancePct === null || attendancePct >= requiredAttendancePct, applicable: attendancePct !== null },
    { key: "assignments", label: "Mandatory assignment completion", current: assignments.length ? `${submittedAssignments.length}/${assignments.length} (${assignmentPct}%) · ${gradedAssignments.length} graded` : "Not applicable · no mandatory assignments", required: `${requiredAssignmentPct}%`, passed: assignmentPct === null || assignmentPct >= requiredAssignmentPct, applicable: assignmentPct !== null },
    { key: "marks", label: "Academic marks", current: marksPct === null ? "Not applicable · no graded assessments" : `${earnedMarks}/${maxMarks} (${marksPct}%)`, required: `${requiredMarksPct}%`, passed: marksPct === null ? !assignments.length && !mandatoryQuizzes.length : marksPct >= requiredMarksPct, applicable: marksPct !== null || assignments.length > 0 || mandatoryQuizzes.length > 0 },
    { key: "quizzes", label: "Required mandatory quizzes", current: mandatoryQuizzes.length ? `${passedQuizzes}/${mandatoryQuizzes.length} passed` : "Not applicable · no mandatory quizzes", required: mandatoryQuizPassRequired ? "All passed" : "Not required", passed: !mandatoryQuizPassRequired || passedQuizzes === mandatoryQuizzes.length, applicable: mandatoryQuizPassRequired && mandatoryQuizzes.length > 0 },
  ];
  const unresolvedRequirements = requirements.filter((item) => item.applicable && !item.passed).map((item) => `${item.label}: ${item.current}; required ${item.required}.`);
  const hardBlockers: string[] = [];
  if (requireAllMandatory) {
    assignments.forEach((assignment) => {
      const submission = store.submissions.find((item) => item.assignmentId === assignment.id && item.studentId === enrollment.studentId);
      if (!submission || submission.status === "DRAFT") unresolvedRequirements.push(`Mandatory assignment "${assignment.title}" has not been submitted.`);
      else if (submission.status !== "GRADED") unresolvedRequirements.push(`Mandatory assignment "${assignment.title}" is awaiting grading.`);
    });
    if (mandatoryQuizPassRequired) quizResults.filter((item) => !item.passed).forEach((item) => unresolvedRequirements.push(`Mandatory quiz "${item.quiz.title}" has not been passed.`));
  }
  if (!student || student.accountStatus !== "ACTIVE" || !student.emailVerified) hardBlockers.push("Student account must be active and email verified.");
  if (enrollment.status !== "ACTIVE" && enrollment.status !== "COMPLETED") hardBlockers.push("Course enrollment is not active or completed.");
  unresolvedRequirements.push(...hardBlockers);
  const exceptionReason = exception?.reason ?? null;
  return {
    studentId: enrollment.studentId,
    studentName: student?.fullName ?? "Student",
    organizationId: enrollment.organizationId,
    courseId: enrollment.courseId,
    courseName: course?.title ?? "Course",
    batchId: enrollment.batchId,
    batchName: batch?.name ?? "Batch",
    eligible: Boolean((enrollment.status === "ACTIVE" || enrollment.status === "COMPLETED") && !hardBlockers.length && (!unresolvedRequirements.length || exception)),
    eligibleByException: Boolean(exception),
    exceptionReason,
    calculatedAt: new Date().toISOString(),
    requirements,
    unresolvedRequirements: exception ? hardBlockers : [...new Set(unresolvedRequirements)],
    policyVersionIds: [...new Set(Object.values(resolvedPolicies).map((item) => item.policyVersionId).filter((id): id is string => Boolean(id)))],
  };
}
