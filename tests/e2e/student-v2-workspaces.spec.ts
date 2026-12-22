import { expect, test } from "@playwright/test";

const STUDENT_EMAIL = "student1@demo.accountio.test";

test("student V2 five-workspace navigation, tabs, and responsive layout", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });
  await page.goto("/auth/signin");
  await page.getByRole("button", { name: "Student", exact: true }).click();
  await page.getByRole("combobox", { name: "Choose a demo account" }).selectOption(STUDENT_EMAIL);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 20_000 });

  const routes = [
    { url: "/dashboard/student", heading: /Welcome back,/i },
    { url: "/dashboard/student/learning-path", heading: "My Learning" },
    { url: "/dashboard/student/assessments", heading: "Assessments" },
    { url: "/dashboard/student/schedule-attendance", heading: "Schedule & Attendance" },
    { url: "/dashboard/student/progress", heading: "My Progress" },
  ];

  // Desktop 1366x900
  await page.setViewportSize({ width: 1366, height: 900 });
  for (const route of routes) {
    await page.goto(route.url);
    await expect(page.getByRole("heading", { name: route.heading }).first()).toBeVisible({
      timeout: 15_000,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow, `Desktop horizontal overflow on ${route.url}`).toBe(false);
  }

  // Mobile 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of routes) {
    await page.goto(route.url);
    await expect(page.getByRole("heading", { name: route.heading }).first()).toBeVisible({
      timeout: 15_000,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow, `Mobile horizontal overflow on ${route.url}`).toBe(false);
  }

  expect(errors, `Uncaught page errors: ${errors.join("; ")}`).toEqual([]);
});
