import { describe, expect, it } from "vitest";
import { STUDENT_NAV, STUDENT_ROUTE_GROUPS } from "@/components/layout/RoleNav";

describe("Student Workspace V3 consolidation", () => {
  it("exposes exactly 6 primary sidebar navigation destinations", () => {
    const items = STUDENT_NAV.flatMap((group) => group.items);
    expect(items).toHaveLength(6);
    expect(items.map((item) => item.label)).toEqual([
      "Dashboard",
      "My Learning",
      "Assessments",
      "Schedule & Attendance",
      "My Projects",
      "My Progress",
    ]);
    expect(items.map((item) => item.href)).toEqual([
      "/dashboard/student",
      "/dashboard/student/learning-path",
      "/dashboard/student/assessments",
      "/dashboard/student/schedule-attendance",
      "/dashboard/student/projects",
      "/dashboard/student/progress",
    ]);
  });

  it("maps legacy student routes to their consolidated parent workspace", () => {
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/assignments"]).toBe("/dashboard/student/assessments");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/quizzes"]).toBe("/dashboard/student/assessments");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/attendance"]).toBe("/dashboard/student/schedule-attendance");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/schedules"]).toBe("/dashboard/student/schedule-attendance");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/certificates"]).toBe("/dashboard/student/progress");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/reports"]).toBe("/dashboard/student/progress");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/portfolio"]).toBe("/dashboard/student/progress");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/resources"]).toBe("/dashboard/student/learning-path");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/research"]).toBe("/dashboard/student/projects");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/group-projects"]).toBe("/dashboard/student/projects");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/discussions"]).toBe("/dashboard/student/learning-path");
  });
});
