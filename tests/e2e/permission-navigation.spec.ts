import { expect, test, type Page } from "@playwright/test";

type DemoAccount = { id: string; email: string; password: string; role: string; organizationId: string | null };

async function signIn(page: Page, label: string, account: DemoAccount, dashboard: string) {
  await page.goto("/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign In to Accountio Agentic LMS" })).toBeVisible();
  await page.getByRole("button", { name: label, exact: true }).click();
  const selector = page.getByRole("combobox", { name: "Choose a demo account" });
  await expect(selector.locator(`option[value="${account.email}"]`)).toHaveCount(1);
  await selector.selectOption(account.email);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(account.email);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue(account.password);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 20_000 });
}

test("explicit denials hide the roadmap and attendance action and block the protected route", async ({ page }) => {
  test.setTimeout(120_000);
  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });
  const accountResponse = await page.request.get("/api/v1/demo/session");
  expect(accountResponse.ok()).toBeTruthy();
  const { accounts } = await accountResponse.json();
  const owner = accounts.find((account: DemoAccount) => account.role === "SUPER_ADMIN") as DemoAccount | undefined;
  const student = accounts.find((account: DemoAccount) => account.role === "STUDENT") as DemoAccount | undefined;
  const teacher = accounts.find((account: DemoAccount) => account.role === "TEACHER") as DemoAccount | undefined;
  expect(owner).toBeTruthy();
  expect(student).toBeTruthy();
  expect(teacher).toBeTruthy();
  expect(student?.organizationId).toBeTruthy();

  await signIn(page, "Super Admin", owner!, "/dashboard/super-admin");
  const overrides = await page.evaluate(async (inputs) => Promise.all(inputs.map(async (input) => {
    const response = await fetch("/api/v1/permissions/overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return { status: response.status, body: await response.json() };
  })), [
    { userId: student!.id, permissionKey: "courses.read", organizationId: student!.organizationId, effect: "DENY", reason: "Verify explicit course access denial in browser." },
    { userId: teacher!.id, permissionKey: "attendance.start", organizationId: teacher!.organizationId, effect: "DENY", reason: "Verify explicit attendance action denial in browser." },
  ]);
  for (const override of overrides) expect(override.status, JSON.stringify(override.body)).toBe(200);

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Student", student!, "/dashboard/student");
  await expect(page.getByRole("link", { name: "Learning Roadmap" })).toHaveCount(0);

  await page.goto("/dashboard/student/learning-path");
  await expect(page).toHaveURL(/\/dashboard\/student$/);

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Teacher", teacher!, "/dashboard/teacher");
  const scheduleOptions = await page.evaluate(async () => {
    const response = await fetch("/api/v1/schedules");
    return { status: response.status, body: await response.json() };
  });
  expect(scheduleOptions.status, JSON.stringify(scheduleOptions.body)).toBe(200);
  const batch = scheduleOptions.body.batches[0];
  expect(batch?.lectures.length).toBeGreaterThan(0);
  const start = new Date(Date.now() + 30 * 86400000);
  const end = new Date(start.getTime() + 60 * 60000);
  const createdClass = await page.evaluate(async (input) => {
    const response = await fetch("/api/v1/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return { status: response.status, body: await response.json() };
  }, {
    action: "create",
    title: "Restricted Attendance Session",
    batchId: batch.id,
    lectureId: batch.lectures[0].id,
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    deliveryMode: "ONLINE",
    classroomLocation: "Demo Room",
    recurrenceWeeks: 1,
  });
  expect(createdClass.status, JSON.stringify(createdClass.body)).toBe(201);
  const calendar = await page.evaluate(async () => {
    const response = await fetch("/api/v1/schedules");
    return response.json();
  });
  expect(calendar.canManage).toBe(true);
  expect(calendar.classes.find((item: { title: string }) => item.title === "Restricted Attendance Session")?.canStartAttendance).toBe(false);
  await page.goto("/dashboard/teacher/schedules");
  await expect(page.getByText("Restricted Attendance Session")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start attendance" })).toHaveCount(0);
});
