import { expect, test } from "@playwright/test";

test("student settings persist profile preferences and revoke the current demo session", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign In to Accountio Agentic LMS" })).toBeVisible();
  await page.getByRole("button", { name: "Student", exact: true }).click();
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/student$/, { timeout: 15_000 });

  await page.goto("/dashboard/student/settings");
  await expect(page.getByRole("heading", { name: "Profile & Settings" })).toBeVisible();
  await page.getByLabel("Preferred display name").fill("Student Settings Journey");
  await page.getByLabel("Contact phone").fill("+92 300 7654321");
  await page.getByLabel("Biography").fill("A learner testing persistent profile and accessibility preferences.");
  await page.getByLabel("Language preference").selectOption("roman-ur");
  await page.getByRole("radio", { name: /dark/i }).check();
  await page.getByRole("switch", { name: /reduce motion/i }).check();
  await page.getByRole("switch", { name: /simulated email preference/i }).check();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Your settings have been saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Preferred display name")).toHaveValue("Student Settings Journey");
  await expect(page.getByLabel("Contact phone")).toHaveValue("+92 300 7654321");
  await expect(page.getByLabel("Language preference")).toHaveValue("roman-ur");
  await expect(page.getByRole("radio", { name: /dark/i })).toBeChecked();
  await expect(page.getByRole("switch", { name: /reduce motion/i })).toBeChecked();
  await expect(page.getByRole("switch", { name: /simulated email preference/i })).toBeChecked();

  await page.getByRole("button", { name: "Sign out this browser" }).click();
  await expect(page).toHaveURL(/\/auth\/signin$/, { timeout: 15_000 });
});
