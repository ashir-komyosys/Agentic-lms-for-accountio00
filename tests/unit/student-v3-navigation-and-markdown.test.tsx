import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { STUDENT_NAV, STUDENT_ROUTE_GROUPS } from "@/components/layout/RoleNav";
import { MarkdownReader } from "@/components/ui/MarkdownReader";

describe("Student V3 navigation and MarkdownReader", () => {
  it("exposes the six primary student navigation destinations including My Projects", () => {
    const items = STUDENT_NAV.flatMap((group) => group.items);
    expect(items.map((item) => item.label)).toEqual([
      "Dashboard",
      "My Learning",
      "Assessments",
      "Schedule & Attendance",
      "My Projects",
      "My Progress",
    ]);
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/projects"]).toBe("/dashboard/student/projects");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/research"]).toBe("/dashboard/student/projects");
    expect(STUDENT_ROUTE_GROUPS["/dashboard/student/group-projects"]).toBe("/dashboard/student/projects");
  });

  it("renders headings, lists, and code blocks safely without executing HTML", () => {
    const md = [
      "# Python Functions",
      "",
      "Use **def** to define `greet()`.",
      "",
      "- Reusable blocks",
      "- Clean parameters",
      "",
      "```python",
      "def greet(name):",
      "    return name",
      "```",
      "",
      "<script>alert('xss')</script>",
    ].join("\n");

    const { container } = render(<MarkdownReader content={md} />);
    expect(screen.getByText("Python Functions").tagName).toBe("H2");
    expect(screen.getByText("Reusable blocks")).toBeInTheDocument();
    expect(screen.getByText(/def greet\(name\):/)).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });
});
