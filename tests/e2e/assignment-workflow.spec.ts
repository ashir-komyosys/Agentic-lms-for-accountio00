import { expect, test, type Page } from "@playwright/test";

const teacherEmail = "teacher1@demo.accountio.test";
const studentEmail = "student1@demo.accountio.test";

type Batch = { id: string; courseId: string };
type Course = { id: string; title: string };
type Lecture = { id: string; courseId: string };

async function signIn(page: Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign In to Accountio Agentic LMS" })).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.getByRole("combobox", { name: "Choose a demo account" }).selectOption(email);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 15_000 });
}

test("teacher publishes a rubric assignment, student submits it, and the teacher returns a grade", async ({ page }) => {
  test.setTimeout(180_000);
  const resetResponse = await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });
  expect(resetResponse.ok()).toBeTruthy();

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  const studentAssignmentsResponse = await page.request.get("/api/v1/assignments");
  expect(studentAssignmentsResponse.ok()).toBeTruthy();
  const studentAssignments = await studentAssignmentsResponse.json();
  const enrolledBatchIds = new Set((studentAssignments.batches as Batch[]).map((batch) => batch.id));

  const signOutResponse = await page.request.delete("/api/v1/demo/session");
  expect(signOutResponse.ok()).toBeTruthy();
  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  const teacherAssignmentsResponse = await page.request.get("/api/v1/assignments");
  expect(teacherAssignmentsResponse.ok()).toBeTruthy();
  const teacherAssignments = await teacherAssignmentsResponse.json();
  const batch = (teacherAssignments.batches as Batch[]).find((item) => enrolledBatchIds.has(item.id));
  expect(batch, "The selected demo student must be enrolled in a batch assigned to this teacher").toBeTruthy();
  const course = (teacherAssignments.courses as Course[]).find((item) => item.id === batch!.courseId);
  const lecture = (teacherAssignments.lectures as Lecture[]).find((item) => item.courseId === batch!.courseId);
  expect(course).toBeTruthy();
  expect(lecture).toBeTruthy();

  const assignmentTitle = `Browser acceptance assignment ${Date.now()}`;
  const fileName = `browser-report-${Date.now()}.txt`;
  await page.goto("/dashboard/teacher/assignments");
  await expect(page.getByRole("heading", { name: "Assignments & Grading" })).toBeVisible();
  await page.getByRole("combobox", { name: "Course", exact: true }).selectOption(course!.id);
  await page.getByLabel("Batch").selectOption(batch!.id);
  await page.getByRole("combobox").nth(2).selectOption(lecture!.id);
  await page.getByLabel("Assignment title").fill(assignmentTitle);
  await page.getByLabel("Instructions").fill("Write a short report explaining your analysis and cite the evidence you used.");
  await page.getByLabel(/Deliverables/).fill("Report|.txt|yes");
  await page.getByLabel(/Grading rubric/).fill("Accuracy | 70\nEvidence | 30");
  await page.getByLabel("Deadline").fill(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Publish Assignment" }).click();
  await expect(page.getByRole("status")).toContainText("Assignment published and saved for the selected batch.");

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Student", studentEmail, "/dashboard/student");
  await page.goto("/dashboard/student/assignments");
  await page.getByRole("button", { name: new RegExp(assignmentTitle) }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "text/plain",
    buffer: Buffer.from("A concise, evidence-based analysis for the assignment."),
  });
  await expect(page.getByText(new RegExp(`Ready: ${fileName}`))).toBeVisible();
  await page.getByLabel("Notes for your teacher").fill("I checked the result against the supplied course evidence.");
  await page.getByRole("button", { name: "Submit assignment" }).click();
  await expect(page.getByRole("status")).toContainText("Your files were submitted and saved.");

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  await page.goto("/dashboard/teacher/assignments");
  const submission = page.locator("article").filter({ hasText: fileName });
  await expect(submission).toBeVisible();
  await submission.getByRole("button", { name: "Grade" }).click();
  await submission.getByLabel(/Accuracy/).fill("64");
  await submission.getByLabel(/Evidence/).fill("26");
  await submission.getByPlaceholder("Feedback for student").fill("Clear analysis with relevant supporting evidence.");
  await submission.getByRole("button", { name: "Publish grade" }).click();
  await expect(page.getByRole("status")).toContainText("Grade published. The student can now see the feedback.");

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Student", studentEmail, "/dashboard/student");
  await page.goto("/dashboard/student/assignments");
  const result = page.getByRole("button", { name: new RegExp(assignmentTitle) });
  await expect(result).toContainText("GRADED");
  await expect(result).toContainText("Grade: 90/100");
  await expect(result).toContainText("Clear analysis with relevant supporting evidence.");
});
