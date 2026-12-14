import { expect, test } from "@playwright/test";

const teacherEmail = "teacher1@demo.accountio.test";
const studentEmail = "student1@demo.accountio.test";

async function signIn(page: import("@playwright/test").Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  await expect(page.getByRole("combobox", { name: "Choose a demo account" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: role, exact: true }).click();
  const accountPicker = page.getByRole("combobox", { name: "Choose a demo account" });
  await accountPicker.selectOption(email);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 15_000 });
}

test("student notification is marked read before opening its course link", async ({ page }) => {
  test.setTimeout(120_000);
  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });

  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  const targetsResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/announcements" && response.request().method() === "GET";
  }, { timeout: 45_000 });
  await page.goto("/dashboard/teacher/announcements");
  const targetsResponse = await targetsResponsePromise;
  expect(targetsResponse.ok()).toBeTruthy();
  const targetsData = await targetsResponse.json() as { targets?: { canCreate?: boolean } };
  expect(targetsData.targets?.canCreate, JSON.stringify(targetsData.targets)).toBe(true);

  const title = `Notification check ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Message").fill("Please open the newly published course materials before the next class.");
  await page.getByRole("button", { name: "Publish announcement" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 15_000 });

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  const notificationToggle = page.getByRole("button", { name: /Notifications/ });
  await expect(notificationToggle).toBeEnabled({ timeout: 15_000 });
  await notificationToggle.click();
  const announcementNotification = page.getByRole("button", { name: new RegExp(title) });
  await expect(announcementNotification).toBeVisible();

  const readResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/notifications" && response.request().method() === "PATCH";
  });
  await announcementNotification.click();
  const readResponse = await readResponsePromise;
  expect(readResponse.ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/dashboard\/student\/learning-path\?courseId=/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Learning Roadmap" })).toBeVisible({ timeout: 15_000 });
});
