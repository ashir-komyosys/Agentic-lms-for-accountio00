import { expect, test } from "@playwright/test";

const teacherEmail = "teacher1@demo.accountio.test";
const studentEmail = "student1@demo.accountio.test";

async function signIn(page: import("@playwright/test").Page, role: string, email: string, dashboard: string) {
  await page.goto("/auth/signin");
  const picker = page.getByRole("combobox", { name: "Choose a demo account" });
  await expect(picker).toBeVisible();
  await page.getByRole("button", { name: role, exact: true }).click();
  await picker.selectOption(email);
  await page.getByRole("button", { name: /Quick sign in/ }).click();
  await expect(page).toHaveURL(new RegExp(`${dashboard.replaceAll("/", "\\/")}$`));
}

test("teacher allocates a team project, student submits it, and the teacher returns individual marks", async ({ page }) => {
  test.setTimeout(120_000);
  await page.request.post("/api/v1/demo/session", { data: { action: "reset_store" } });

  const title = `Team evaluation project ${Date.now()}`;
  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  await page.goto("/dashboard/teacher/group-projects");
  await expect(page.getByRole("heading", { name: "Group Projects" })).toBeVisible();
  await page.getByLabel("Project title").fill(title);
  await page.getByLabel("Instructions").fill("Build a synthetic evaluation report, document your methods, and record each team member's contribution.");
  await page.getByRole("button", { name: "Create project and allocate teams" }).click();
  await expect(page.getByText("Group project created and students allocated to teams.")).toBeVisible();

  const teacherList = await page.request.get("/api/v1/group-projects");
  const teacherData = await teacherList.json();
  const project = teacherData.projects.find((item: { title: string }) => item.title === title);
  expect(project?.groups.length).toBeGreaterThan(0);
  const group = project.groups.find((candidate: { memberUserIds: string[] }) => candidate.memberUserIds.includes("33333333-3333-4333-8333-333333330001"));
  expect(group).toBeTruthy();
  const groupId = group.id as string;
  const memberNames = group.members.map((member: { name: string }) => member.name) as string[];

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  await page.goto("/dashboard/student/group-projects");
  const studentGroup = page.getByTestId(`project-group-${groupId}`);
  await expect(studentGroup.getByRole("heading", { name: group.name })).toBeVisible();
  await studentGroup.getByPlaceholder("What did you contribute?").fill("I reviewed field-level precision across the synthetic evaluation examples and documented the results.");
  await studentGroup.getByRole("button", { name: "Log contribution" }).click();
  await expect(page.getByText("Contribution added to the project record.")).toBeVisible();
  await studentGroup.getByPlaceholder("Summarize the completed work, methods, and results.").fill("Our team compared normalized output, recorded field-level metrics, and reviewed the remaining errors.");
  await studentGroup.getByRole("button", { name: "Submit group project" }).click();
  await expect(page.getByText("Group submission sent to the teaching team.")).toBeVisible();

  await signIn(page, "Teacher", teacherEmail, "/dashboard/teacher");
  await page.goto("/dashboard/teacher/group-projects");
  const teacherGroup = page.getByTestId(`project-group-${groupId}`);
  await expect(teacherGroup.getByText(/SUBMITTED/)).toBeVisible();
  await teacherGroup.getByLabel("Group score").fill("86");
  await teacherGroup.getByLabel("Feedback").fill("Clear shared method and a useful error review.");
  for (const memberName of memberNames) await teacherGroup.getByLabel(`${memberName} individual mark`).fill("84");
  await teacherGroup.getByRole("button", { name: "Publish grade" }).click();
  await expect(page.getByText("Group grade published with feedback.")).toBeVisible();

  await signIn(page, "Student", studentEmail, "/dashboard/student");
  await page.goto("/dashboard/student/group-projects");
  await expect(page.getByTestId(`project-group-${groupId}`).getByText(/your individual score: 84/i)).toBeVisible();
});
