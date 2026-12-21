import { expect, test } from "@playwright/test";

async function signIn(page: import("@playwright/test").Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  const picker = page.getByRole("combobox", { name: "Choose a demo account" });
  await expect(picker).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  await picker.selectOption(email);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 20_000 });
}

test("students discuss course work and the assigned teacher resolves the question", async ({ page }) => {
  test.setTimeout(90_000);
  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });

  const title = `Browser QA course question ${Date.now()}`;
  await signIn(page, "Student", "student1@demo.accountio.test", "/dashboard/student");
  await page.goto("/dashboard/student/discussions");
  await expect(page.getByRole("heading", { name: "Course Discussions" })).toBeVisible();
  await page.getByLabel("Question or topic").fill(title);
  await page.getByLabel("Details").fill("I compared two synthetic examples and want to understand how the evaluation handles uncertain field values.");
  await page.getByRole("button", { name: "Post topic" }).click();
  await expect(page.getByText("Discussion topic posted.")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await signIn(page, "Student", "student2@demo.accountio.test", "/dashboard/student");
  await page.goto("/dashboard/student/discussions");
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const studentTopic = page.locator('[id^="topic-"]').filter({ has: page.getByRole("heading", { name: title }) });
  const reply = "Compare the field-level precision for each sample, then list ambiguous values separately for review.";
  await studentTopic.getByLabel("Add a reply").fill(reply);
  await studentTopic.getByRole("button", { name: "Reply" }).click();
  await expect(page.getByText("Reply posted.")).toBeVisible();
  await expect(page.getByText(reply, { exact: true })).toBeVisible();

  await signIn(page, "Teacher", "teacher1@demo.accountio.test", "/dashboard/teacher");
  await page.goto("/dashboard/teacher/discussions");
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const topic = page.locator('[id^="topic-"]').filter({ has: page.getByRole("heading", { name: title }) });
  await topic.getByRole("button", { name: "Resolve" }).click();
  await expect(page.getByText("Question resolved.")).toBeVisible();
  await page.getByLabel("Filter discussion status").selectOption("ALL");
  await expect(topic.getByText("Resolved", { exact: true })).toBeVisible();
});
