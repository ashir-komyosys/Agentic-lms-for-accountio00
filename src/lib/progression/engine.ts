export interface LecturePrerequisiteInput {
  lectureId: string;
  lectureNumber: number;
  title: string;
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
  prerequisiteLecture: {
    lectureId: string;
    lectureNumber: number;
    title: string;
    activitiesCompleted: boolean;
    hasMandatoryAssignment: boolean;
    assignmentSubmitted: boolean;
    assignmentTeacherApproved: boolean;
    hasMandatoryQuiz: boolean;
    quizPassed: boolean;
    bestQuizScorePct: number | null;
    attendanceSatisfied: boolean;
  } | null;
  hasAuthorizedProgressionException: boolean;
}

export interface ProgressionPolicyRules {
  sequentialEnabled: boolean;
  requireAssignmentSubmission: boolean;
  requireTeacherAssignmentApproval: boolean;
  requireMandatoryQuizPass: boolean;
  requireAttendance: boolean;
  quizPassingPercentage: number;
}

export interface LectureUnlockEvaluation {
  lectureId: string;
  unlocked: boolean;
  lockReasons: string[];
}

/**
 * Sequential Learning Engine evaluator.
 * Produces deterministic lock states and exact student-facing lock explanations.
 */
export function evaluateLectureUnlock(
  input: LecturePrerequisiteInput,
  rules: ProgressionPolicyRules
): LectureUnlockEvaluation {
  const lockReasons: string[] = [];

  if (input.status !== "PUBLISHED") {
    return {
      lectureId: input.lectureId,
      unlocked: false,
      lockReasons: [`Lecture ${String(input.lectureNumber).padStart(2, "0")} is not published yet.`],
    };
  }

  if (input.hasAuthorizedProgressionException || !rules.sequentialEnabled || !input.prerequisiteLecture) {
    return {
      lectureId: input.lectureId,
      unlocked: true,
      lockReasons: [],
    };
  }

  const prev = input.prerequisiteLecture;
  const prevLabel = `Lecture ${String(prev.lectureNumber).padStart(2, "0")}`;

  if (!prev.activitiesCompleted) {
    lockReasons.push(`${prevLabel} learning activities are not completed.`);
  }

  if (prev.hasMandatoryAssignment) {
    if (rules.requireAssignmentSubmission && !prev.assignmentSubmitted) {
      lockReasons.push(`${prevLabel} assignment not submitted.`);
    }
    if (rules.requireTeacherAssignmentApproval && !prev.assignmentTeacherApproved) {
      lockReasons.push(`${prevLabel} assignment awaiting teacher approval.`);
    }
  }

  if (prev.hasMandatoryQuiz && rules.requireMandatoryQuizPass && !prev.quizPassed) {
    if (prev.bestQuizScorePct === null) {
      lockReasons.push(`${prevLabel} mandatory quiz has not been passed (required score is ${rules.quizPassingPercentage}%).`);
    } else {
      lockReasons.push(
        `${prevLabel} quiz score is ${prev.bestQuizScorePct}%; required score is ${rules.quizPassingPercentage}%.`
      );
    }
  }

  if (rules.requireAttendance && !prev.attendanceSatisfied) {
    lockReasons.push(`${prevLabel} classroom attendance requirement is not satisfied.`);
  }

  return {
    lectureId: input.lectureId,
    unlocked: lockReasons.length === 0,
    lockReasons,
  };
}
