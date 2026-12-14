import { describe, expect, it } from "vitest";
import { evaluateLectureUnlock, type ProgressionPolicyRules } from "@/lib/progression/engine";

const DEFAULT_RULES: ProgressionPolicyRules = {
  sequentialEnabled: true,
  requireAssignmentSubmission: true,
  requireTeacherAssignmentApproval: false,
  requireMandatoryQuizPass: true,
  requireAttendance: false,
  quizPassingPercentage: 70,
};

describe("Sequential Learning Engine", () => {
  it("unlocks Lecture 04 when Ahmed submits Lecture 03 assignment and scores 85%", () => {
    const result = evaluateLectureUnlock(
      {
        lectureId: "lec-4",
        lectureNumber: 4,
        title: "Supervised Learning",
        status: "PUBLISHED",
        hasAuthorizedProgressionException: false,
        prerequisiteLecture: {
          lectureId: "lec-3",
          lectureNumber: 3,
          title: "Data Preprocessing",
          activitiesCompleted: true,
          hasMandatoryAssignment: true,
          assignmentSubmitted: true,
          assignmentTeacherApproved: false,
          hasMandatoryQuiz: true,
          quizPassed: true,
          bestQuizScorePct: 85,
          attendanceSatisfied: false, // physical attendance separate by default
        },
      },
      DEFAULT_RULES
    );

    expect(result.unlocked).toBe(true);
    expect(result.lockReasons).toEqual([]);
  });

  it("keeps Lecture 04 locked with exact reasons when Ali scores 65% and misses assignment", () => {
    const result = evaluateLectureUnlock(
      {
        lectureId: "lec-4",
        lectureNumber: 4,
        title: "Supervised Learning",
        status: "PUBLISHED",
        hasAuthorizedProgressionException: false,
        prerequisiteLecture: {
          lectureId: "lec-3",
          lectureNumber: 3,
          title: "Data Preprocessing",
          activitiesCompleted: true,
          hasMandatoryAssignment: true,
          assignmentSubmitted: false,
          assignmentTeacherApproved: false,
          hasMandatoryQuiz: true,
          quizPassed: false,
          bestQuizScorePct: 65,
          attendanceSatisfied: true,
        },
      },
      DEFAULT_RULES
    );

    expect(result.unlocked).toBe(false);
    expect(result.lockReasons).toContain("Lecture 03 assignment not submitted.");
    expect(result.lockReasons).toContain("Lecture 03 quiz score is 65%; required score is 70%.");
  });
});
