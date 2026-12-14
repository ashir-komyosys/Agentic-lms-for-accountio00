import { expect, test } from "@playwright/test";

const roles = [
  { label: "Super Admin", role: "SUPER_ADMIN", dashboard: "/dashboard/super-admin" },
  { label: "Admin", role: "ADMIN", dashboard: "/dashboard/admin" },
  { label: "Organization", role: "ORGANIZATION_COORDINATOR", dashboard: "/dashboard/organization" },
  { label: "Teacher", role: "TEACHER", dashboard: "/dashboard/teacher" },
  { label: "Student", role: "STUDENT", dashboard: "/dashboard/student" },
];

test("all five development demo roles can sign in to their own dashboard", async ({ page }) => {
  test.setTimeout(120_000);
  const resetResponse = await page.request.post("/api/v1/demo/session", {
    data: { action: "reset_store" },
  });
  expect(resetResponse.ok(), "Could not reset the isolated Playwright demo store").toBeTruthy();

  for (const role of roles) {
    await page.goto("/auth/signin");
    await expect(page.getByRole("heading", { name: "Sign In to Accountio Agentic LMS" })).toBeVisible();
    const accountsResponse = await page.request.get("/api/v1/demo/session");
    const accountsData = await accountsResponse.json();
    expect(
      accountsResponse.ok() && accountsData.enabled && accountsData.mockModeActive && Array.isArray(accountsData.accounts),
      `Development demo login is unavailable: ${JSON.stringify({ status: accountsResponse.status(), enabled: accountsData.enabled, mockModeActive: accountsData.mockModeActive, accountCount: accountsData.accounts?.length ?? 0 })}`
    ).toBeTruthy();
    const accountSelector = page.getByRole("combobox", { name: "Choose a demo account" });
    await expect(accountSelector).toBeVisible();
    await page.getByRole("button", { name: role.label, exact: true }).click();
    const account = accountsData.accounts.find((candidate: { role: string }) => candidate.role === role.role);
    expect(account, `No development demo account configured for ${role.label}`).toBeTruthy();
    await expect(accountSelector.locator(`option[value="${account.email}"]`)).toHaveCount(1);
    await accountSelector.selectOption(account.email);
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue(account.email);
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue(account.password);

    const loginResponsePromise = page.waitForResponse((response) =>
      response.url().includes("/api/v1/demo/session") && response.request().method() === "POST"
    );
    await page.getByRole("button", { name: /Quick sign in/ }).click();
    const loginResponse = await loginResponsePromise;
    expect(loginResponse.ok(), `${role.label} demo sign-in failed (${loginResponse.status()})`).toBeTruthy();
    const sessionResponse = await page.request.get("/api/v1/auth/session");
    const sessionData = await sessionResponse.json();
    expect(sessionResponse.ok(), `${role.label} sign-in did not establish a browser session`).toBeTruthy();
    expect(sessionData.user?.primaryRole, `${role.label} sign-in established the wrong role`).toBe(role.role);
    await expect(page).toHaveURL(new RegExp(`${role.dashboard.replaceAll("/", "\\/")}$`));
    await expect(page.getByText("DEVELOPMENT DEMO MODE")).toBeVisible();
    const signOutResponse = await page.request.delete("/api/v1/demo/session");
    expect(signOutResponse.ok()).toBeTruthy();
  }
});
