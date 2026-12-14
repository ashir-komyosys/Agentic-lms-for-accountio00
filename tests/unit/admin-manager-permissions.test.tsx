import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { CourseManager } from "@/components/dashboard/CourseManager";
import { BatchManager } from "@/components/dashboard/BatchManager";
import { EnrollmentManager } from "@/components/dashboard/EnrollmentManager";

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Admin workspace action permissions", () => {
  it("hides course creation after an unauthorized catalog response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response({ message: "Forbidden" }, 403));

    render(<CourseManager/>);

    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Create Draft Course" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage curriculum" })).not.toBeInTheDocument();
  });

  it("shows course creation but hides publish controls when only publish is denied", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response({
      canCreate: true,
      canPublish: false,
      courses: [{ id: "course-1", slug: "draft-course", title: "Draft Course", status: "DRAFT", durationWeeks: 6, totalSessions: 12 }],
    }));

    render(<CourseManager/>);

    expect(await screen.findByText("Draft Course")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Draft Course" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });

  it("hides batch creation when the batches API denies access", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response({ message: "Forbidden" }, 403));

    render(<BatchManager/>);

    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Create Batch" })).not.toBeInTheDocument();
  });

  it("hides enrollment creation when the enrollments API denies access", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response({ message: "Forbidden" }, 403));

    render(<EnrollmentManager/>);

    await waitFor(() => expect(screen.getByText("Forbidden")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Enroll student" })).not.toBeInTheDocument();
  });
});
