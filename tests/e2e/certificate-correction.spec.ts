import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  await expect(page.getByRole("heading", { name: "Sign In to Accountio Agentic LMS" })).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  const accountSelector = page.getByRole("combobox", { name: "Choose a demo account" });
  await accountSelector.selectOption(email);
  const responsePromise = page.waitForResponse((response) => response.url().includes("/api/v1/demo/session") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 15_000 });
}

test("student correction request is reviewed and the issued replacement supersedes the original", async ({ page }) => {
  test.setTimeout(120_000);
  const resetResponse = await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });
  expect(resetResponse.ok()).toBeTruthy();

  await signIn(page, "Student", "completed@demo.accountio.test", "/dashboard/student");
  await page.goto("/dashboard/student/certificates");
  await expect(page.getByRole("heading", { name: "Certificate Center" })).toBeVisible();
  const originalRow = page.getByRole("row").filter({ hasText: "ACC-CERT-DEV0001" });
  await originalRow.getByRole("button", { name: "Request correction" }).click();
  await page.getByLabel("Correct recipient name").fill("Hamza R. Iqbal");
  await page.locator("textarea").fill("The issued certificate is missing the approved middle initial.");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("PENDING", { exact: true })).toBeVisible();

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Admin", "admin@demo.accountio.test", "/dashboard/admin");
  await page.goto("/dashboard/admin/certificates");
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByLabel("Review reason").fill("Verified against the approved identity record.");
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect(page.getByRole("status")).toContainText("Correction approved.");

  await page.evaluate(() => fetch("/api/v1/demo/session", { method: "DELETE" }));
  await signIn(page, "Super Admin", "superadmin@demo.accountio.test", "/dashboard/super-admin");
  await page.goto("/dashboard/super-admin/certificates");
  await page.getByRole("button", { name: "Prepare replacement" }).click();
  const replacementRow = page.getByRole("row").filter({ hasText: "Hamza R. Iqbal" });
  await expect(replacementRow).toContainText("PREPARED");
  await replacementRow.getByRole("button", { name: "Issue", exact: true }).click();
  await expect(replacementRow).toContainText("ISSUED");
  await expect(originalRow).toContainText("REVOKED");

  const certificatesResponse = await page.request.get("/api/v1/certificates");
  const certificates = await certificatesResponse.json();
  const replacement = certificates.certificates.find((item: { reissuedFromId?: string }) => item.reissuedFromId === "cert-dev-0001");
  if (!replacement) throw new Error("The corrected replacement certificate was not saved.");
  expect(replacement?.status).toBe("ISSUED");
  const originalVerification = await page.request.get("/api/v1/certificates/verify?code=ACC-CERT-DEV0001");
  const replacementVerification = await page.request.get(`/api/v1/certificates/verify?code=${replacement.verificationCode}`);
  expect((await originalVerification.json()).valid).toBe(false);
  expect((await replacementVerification.json()).valid).toBe(true);
});
