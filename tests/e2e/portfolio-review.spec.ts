import { expect, test } from "@playwright/test";

async function signIn(page: import("@playwright/test").Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  const accountPicker = page.getByRole("combobox", { name: "Choose a demo account" });
  await expect(accountPicker).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  await accountPicker.selectOption(email);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`), { timeout: 20_000 });
}

test("student portfolio is reviewed by its organization before public sharing", async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });

  const title = `Accessible learning project ${Date.now()}`;
  await signIn(page, "Student", "student1@demo.accountio.test", "/dashboard/student");
  await page.goto("/dashboard/student/portfolio");
  await expect(page.getByRole("heading", { name: "My Portfolio" })).toBeVisible();
  await page.getByLabel("Project title").fill(title);
  await page.getByLabel("Project summary").fill("A browser-tested course project describing its implementation and measurable learning outcome.");
  await page.getByLabel("Skills, comma separated").fill("TypeScript, Accessibility");
  await page.getByLabel("Repository URL").fill("https://example.com/accountio-portfolio-demo");
  await page.getByLabel("Share after approval").selectOption("PUBLIC");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("Submitted for review.")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("In review", { exact: true })).toBeVisible();

  await signIn(page, "Organization", "uaf@demo.accountio.test", "/dashboard/organization");
  await page.goto("/dashboard/organization/portfolio");
  const reviewResponse = await page.request.get("/api/v1/portfolio");
  const reviewBody = await reviewResponse.json();
  const reviewedItem = reviewBody.items.find((item: { title: string }) => item.title === title);
  expect(reviewedItem).toBeTruthy();
  const portfolioCard = page.locator(`#portfolio-${reviewedItem.id}`);
  await expect(portfolioCard.getByRole("heading", { name: title })).toBeVisible();
  await portfolioCard.getByRole("button", { name: "Approve" }).click();
  await expect(portfolioCard.getByText("Approved", { exact: true })).toBeVisible();

  await signIn(page, "Student", "student1@demo.accountio.test", "/dashboard/student");
  await page.goto("/dashboard/student/portfolio");
  await expect(page.getByRole("link", { name: /Open public profile/ })).toBeVisible();
  const [publicPage] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("link", { name: /Open public profile/ }).click(),
  ]);
  await expect(publicPage.getByRole("heading", { name: title })).toBeVisible();
  await expect(publicPage.getByText("Only entries approved for public sharing appear here.")).toBeVisible();
});
