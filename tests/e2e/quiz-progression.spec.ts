import { expect, test, type Page } from "@playwright/test";

const studentEmail = "completed@demo.accountio.test";
const teacherEmail = "teacher1@demo.accountio.test";

type Batch = { id: string; courseId: string };
type Lecture = { id: string; courseId: string; lectureNumber: number; status: string };
type LearningPathLecture = { id: string; lectureNumber: number; unlocked: boolean; lockReasons: string[] };

async function signIn(page: Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign In to Accountio Agentic LMS" })).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.getByRole("combobox", { name: "Choose a demo account" }).selectOption(email);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 15_000 });
}

async function signOut(page: Page) {
  const response = await page.evaluate(async () => {
    const result = await fetch("/api/v1/demo/session", { method: "DELETE" });
    return { ok: result.ok, status: result.status };
  });
  expect(response.ok, `Demo sign-out returned HTTP ${response.status}`).toBeTruthy();
}

test("passing a required lecture quiz unlocks the next lecture", async ({ page }) => {
  test.setTimeout(180_000);
  const reset = await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });
  expect(reset.ok()).toBeTruthy();

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  const studentAssignmentsResponse = await page.request.get("/api/v1/assignments");
  expect(studentAssignmentsResponse.ok()).toBeTruthy();
  const studentAssignments = await studentAssignmentsResponse.json();
  const enrolledBatch = (studentAssignments.batches as Batch[])[0];
  expect(enrolledBatch, "The completed demo learner needs an active course enrollment").toBeTruthy();
  const existingMandatoryAssignment = studentAssignments.assignments.find((assignment: { courseId: string; isMandatory: boolean; lectureId: string }) => assignment.courseId === enrolledBatch.courseId && assignment.isMandatory && studentAssignments.lectures.find((lecture: Lecture) => lecture.id === assignment.lectureId)?.lectureNumber === 1);
  expect(existingMandatoryAssignment, "The first lecture should have its seeded prerequisite assignment").toBeTruthy();
  expect(studentAssignments.submissions.some((submission: { assignmentId: string; status: string }) => submission.assignmentId === existingMandatoryAssignment.id && submission.status === "GRADED")).toBeTruthy();

  await signOut(page);
  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  const teacherQuizResponse = await page.request.get("/api/v1/quizzes");
  expect(teacherQuizResponse.ok()).toBeTruthy();
  const teacherData = await teacherQuizResponse.json();
  const batch = (teacherData.batches as Batch[]).find((item) => item.id === enrolledBatch.id);
  expect(batch, "The selected teacher must be assigned to the learner's batch").toBeTruthy();
  const firstLecture = (teacherData.lectures as Lecture[])
    .filter((item) => item.courseId === enrolledBatch.courseId && item.status === "PUBLISHED")
    .sort((left, right) => left.lectureNumber - right.lectureNumber)[0];
  expect(firstLecture).toBeTruthy();

  const prompt = `Browser progression check ${Date.now()}: which value is correct?`;
  const quizTitle = `Required unlock quiz ${Date.now()}`;
  await page.goto("/dashboard/teacher/quizzes");
  await expect(page.getByRole("heading", { name: "Question Bank & Quiz Builder" })).toBeVisible();
  await page.getByLabel("Course").selectOption(enrolledBatch.courseId);
  await page.getByPlaceholder("Topic / category").fill("Browser progression acceptance");
  await page.getByPlaceholder("Question text").fill(prompt);
  await page.getByRole("button", { name: "Save Question", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Question saved to the persistent bank.");
  const questionArticle = page.locator("article").filter({ hasText: prompt });
  await expect(questionArticle).toBeVisible();
  await questionArticle.locator('input[type="checkbox"]').check();
  await page.getByPlaceholder("Quiz title").fill(quizTitle);
  await page.locator("select").nth(3).selectOption(batch!.id);
  await page.locator("select").nth(4).selectOption(firstLecture!.id);
  await expect(page.getByLabel("Mandatory for progression")).toBeChecked();
  const publishResponsePromise = page.waitForResponse((response) => response.url().includes("/api/v1/quizzes") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Preview & Publish · 1 questions/ }).click();
  const publishResponse = await publishResponsePromise;
  expect(publishResponse.status()).toBe(201);
  await expect(page.getByRole("status")).toContainText("Quiz published for enrolled students.");

  const quizData = await (await page.request.get("/api/v1/quizzes")).json();
  const quiz = quizData.quizzes.find((item: { title: string }) => item.title === quizTitle);
  expect(quiz, "The mandatory quiz should be saved for the selected lecture").toMatchObject({ courseId: enrolledBatch.courseId, lectureId: firstLecture!.id, batchId: batch!.id, isMandatory: true });

  await signOut(page);
  await signIn(page, "Student", studentEmail, "/dashboard/student");
  const beforeResponse = await page.request.get("/api/v1/learning-path");
  expect(beforeResponse.ok()).toBeTruthy();
  const before = await beforeResponse.json();
  const beforeLectures = (before.courses.find((course: { id: string }) => course.id === enrolledBatch.courseId).modules as Array<{ lectures: LearningPathLecture[] }>).flatMap((module) => module.lectures);
  expect(beforeLectures.find((lecture) => lecture.lectureNumber === 2)?.unlocked).toBe(false);

  await page.goto(`/dashboard/student/quizzes?courseId=${enrolledBatch.courseId}&lectureId=${firstLecture!.id}`);
  await expect(page.getByRole("heading", { name: "My Quizzes" })).toBeVisible();
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(page.getByRole("heading", { name: prompt })).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Submit quiz" }).click();
  await page.getByRole("button", { name: "Confirm submission" }).click();
  await expect(page.getByRole("status")).toContainText("Passed. Continue with the next unlocked lecture.");

  const afterResponse = await page.request.get("/api/v1/learning-path");
  expect(afterResponse.ok()).toBeTruthy();
  const after = await afterResponse.json();
  const afterLectures = (after.courses.find((course: { id: string }) => course.id === enrolledBatch.courseId).modules as Array<{ lectures: LearningPathLecture[] }>).flatMap((module) => module.lectures);
  expect(afterLectures.find((lecture) => lecture.lectureNumber === 1)?.unlocked).toBe(true);
  expect(afterLectures.find((lecture) => lecture.lectureNumber === 2)?.unlocked).toBe(true);
});
