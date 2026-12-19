import { expect, test } from "@playwright/test";

const teacherEmail = "teacher1@demo.accountio.test";
const studentEmail = "student1@demo.accountio.test";
const coordinatorEmail = "uaf@demo.accountio.test";

async function signIn(page: import("@playwright/test").Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  await expect(page.getByRole("combobox", { name: "Choose a demo account" })).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  const accountPicker = page.getByRole("combobox", { name: "Choose a demo account" });
  await accountPicker.selectOption(email);
  const selectedAccountLabel = await accountPicker.locator("option:checked").innerText();
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 15_000 });
  return selectedAccountLabel;
}

test("teacher announcement reaches a student and continues through a scoped support conversation", async ({ page }) => {
  test.setTimeout(120_000);
  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });

  const teacherAccountLabel = await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  const teacherName = teacherAccountLabel.split(" · ")[0];
  const targetsResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/announcements" && response.request().method() === "GET";
  }, { timeout: 45_000 });
  await page.goto("/dashboard/teacher/announcements");
  await expect(page.getByRole("heading", { name: "Announcements" })).toBeVisible();
  const targetsResponse = await targetsResponsePromise;
  expect(targetsResponse.ok()).toBeTruthy();
  const targetsData = await targetsResponse.json() as { targets?: { canCreate?: boolean } };
  expect(targetsData.targets?.canCreate, JSON.stringify(targetsData.targets)).toBe(true);
  await expect(page.getByRole("heading", { name: "Compose announcement" })).toBeVisible({ timeout: 15_000 });
  const batchSelector = page.getByRole("combobox", { name: /^Batch/ });
  await expect(batchSelector).toBeVisible();

  const title = `Lecture update ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Message").fill("Please review the newly published course materials before the next class.");
  await page.getByRole("button", { name: "Publish announcement" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 15_000 });

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  const notificationToggle = page.getByRole("button", { name: /Notifications/ });
  await expect(notificationToggle).toBeEnabled({ timeout: 15_000 });
  await notificationToggle.click();
  await expect(page.locator("#notification-menu")).toBeVisible();
  const announcementNotification = page.getByRole("button", { name: new RegExp(title) });
  await expect(announcementNotification).toBeVisible();
  await announcementNotification.click();
  await expect(page).toHaveURL(/\/dashboard\/student\/learning-path\?courseId=/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Learning Roadmap" })).toBeVisible({ timeout: 15_000 });

  const subject = `Question about ${title}`;
  await page.goto("/dashboard/student/support");
  await page.getByLabel("Subject").fill(subject);
  await page.getByLabel("Details").fill("I opened the announced course materials and need help with one of the new examples.");
  await page.getByRole("button", { name: "Create ticket" }).click();
  await expect(page.getByRole("button", { name: new RegExp(subject) })).toBeVisible({ timeout: 15_000 });

  await signIn(page, "Organization", coordinatorEmail, "/dashboard/organization");
  await page.goto("/dashboard/organization/support");
  const coordinatorTicket = page.getByRole("button", { name: new RegExp(subject) });
  await expect(coordinatorTicket).toBeVisible({ timeout: 15_000 });
  await coordinatorTicket.click();
  const assignee = page.getByLabel("Assignee");
  await expect(assignee).toBeVisible({ timeout: 15_000 });
  const teacherOption = (await assignee.locator("option").evaluateAll((options) => options.map((option) => ({ value: (option as HTMLOptionElement).value, label: option.textContent ?? "" }))))
    .find((option) => option.label.includes(teacherName));
  expect(teacherOption?.value).toBeTruthy();
  await assignee.selectOption(teacherOption!.value);
  await page.getByPlaceholder("Reason for this queue update").fill("Assign the student question to the course teacher.");
  const assignment = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/support" && r.request().method() === "POST");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  expect((await assignment).ok()).toBe(true);

  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  await page.goto("/dashboard/teacher/support");
  const teacherTicket = page.getByRole("button", { name: new RegExp(subject) });
  await expect(teacherTicket).toBeVisible({ timeout: 15_000 });
  await teacherTicket.click();
  const reply = "I clarified the example and added a worked solution to the course resources.";
  const replyInput = page.getByPlaceholder("Write a reply…");
  await expect(replyInput).toBeVisible({ timeout: 15_000 });
  await replyInput.fill(reply);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText(reply, { exact: true })).toBeVisible({ timeout: 15_000 });

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  const studentSupportResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/support" && response.request().method() === "GET";
  }, { timeout: 45_000 });
  await page.goto("/dashboard/student/support");
  const studentSupportResponse = await studentSupportResponsePromise;
  expect(studentSupportResponse.ok()).toBeTruthy();
  const studentSupportData = await studentSupportResponse.json() as { tickets?: Array<{ subject: string }> };
  expect(studentSupportData.tickets?.some((ticket) => ticket.subject === subject), JSON.stringify(studentSupportData.tickets)).toBe(true);
  const studentTicket = page.getByRole("button", { name: new RegExp(subject) });
  await expect(studentTicket).toBeVisible({ timeout: 15_000 });
  await studentTicket.click();
  await expect(page.getByText(reply, { exact: true })).toBeVisible({ timeout: 15_000 });
});
