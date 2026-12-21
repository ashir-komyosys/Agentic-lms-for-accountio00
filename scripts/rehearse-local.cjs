// Run only against the dedicated Docker rehearsal. No hosted credentials or mail.
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("@playwright/test");
const { randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const JSZip = require("jszip");
const url = "http://127.0.0.1:54321";
const baseURL = "http://127.0.0.1:3187";
const env = process.env;
assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, url);
assert.equal(env.NEXT_PUBLIC_APP_URL, baseURL);
assert.equal(env.ACCOUNTIO_REHEARSAL, "accountio-rehearsal");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const root = createClient(url, env.SUPABASE_SECRET_KEY, opts);
const client = () => createClient(url, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, opts);
const roles = { SUPER_ADMIN: "Super Admin", ADMIN: "Admin", ORGANIZATION_COORDINATOR: "Organization", TEACHER: "Teacher", STUDENT: "Student" };
const accounts = {};
let stage = "preflight";

async function check(task) {
  const { data, error } = await task;
  if (error) throw Error(error.code || error.name);
  return data;
}
const rpc = (fn, args) => check(root.rpc(fn, args));
async function fixture(role, org = null) {
  stage = "local identity " + role;
  // Prior workshops can still overlap the current time. Keep real timetable checks enabled.
  const suffix = role === "TEACHER" ? "-" + randomBytes(5).toString("hex") : "";
  const email = "rehearsal-" + role.toLowerCase().replaceAll("_","-") + suffix + "@example.test";
  const password = randomBytes(30).toString("base64url") + "aA7!";
  const name = "Local practice " + roles[role];
  const existing = (await check(root.auth.admin.listUsers({ perPage: 1000 }))).users.find(u => u.email === email);
  let id = existing?.id;
  if (!id) {
    if (role === "TEACHER" || role === "STUDENT") {
      const form = { applicantType: role, organizationId: org, fullName: name, phone: "123456789",
        policyConsent: true, designation: "Instructor", qualifications: "BS", expertise: "Computing", experienceYears: 2 };
      const generated = await check(root.auth.admin.generateLink({ type: "signup", email, password }));
      id = generated.user.id;
      await rpc("register_application", { p_user: id, p_email: email, p_form: form });
      await check(client().auth.verifyOtp({ token_hash: generated.properties.hashed_token, type: "signup" }));
    } else {
      const params = { p_actor: accounts.SUPER_ADMIN?.id ?? null, p_org: org, p_role: role, p_email: email, p_name: name };
      const reserve = await rpc("staff_invitation", params);
      assert.equal(reserve.state,"send");
      const generated = await check(root.auth.admin.generateLink({ type: "invite", email,
        options: { data: { accountio_invitation: reserve.id, full_name: name } } }));
      id = generated.user.id;
      await rpc("staff_invitation", { ...params, p_finish: reserve.id });
      const auth = client();
      await check(auth.auth.verifyOtp({ token_hash: generated.properties.hashed_token, type: "invite" }));
      await check(auth.auth.updateUser({ password }));
    }
  } else {
    await check(root.auth.admin.updateUserById(id, { password }));
  }
  await rpc("sync_auth_profile", { actor: id });
  if (role === "TEACHER" || role === "STUDENT") {
    const pending = await check(root.from("approval_requests").select("id,status").eq("applicant_user_id", id));
    for (const row of pending.filter(item => item.status === "PENDING")) {
      const reviewer = role === "TEACHER" ? "ADMIN" : "ORGANIZATION_COORDINATOR";
      await api(reviewer, "approvals", { requestId: row.id, decision: "APPROVED", reason: "Local rehearsal", expectedVersion: 1 });
    }
  }
  accounts[role] = { id, email, password };
}

async function api(role, path, data, method = data ? "POST" : "GET", deny = false) {
  stage = role + " " + method + " " + path.split("?")[0] + " " + (data?.action ?? "");
  const request = accounts[role].page.request;
  const options = data?.multipart ? data : { data };
  const res = await request.fetch("/api/v1/" + path, { ...options, method, maxRedirects: 0 });
  if (deny) {
    assert.ok([403,404,409].includes(res.status()),"expected denial, received " + res.status());
    return;
  }
  if (!res.ok()) throw Error(res.status() + " " + (await res.json().catch(()=>({}))).error);
  if (!res.headers()["content-type"]?.includes("application/json")) return res.body();
  const result = await res.json();
  assert.ok(!result.simulated && result.mode !== "demo_mock");
  return result;
}

async function signIn(browser, role) {
  stage = role + " login";
  const { email, password } = accounts[role];
  const context = await browser.newContext({ baseURL, ...(role === "STUDENT" ? { viewport: { width: 390, height: 844 } } : {}) });
  const page = accounts[role].page = await context.newPage();
  await page.goto("/auth/signin");
  await page.locator("#sign-in-form fieldset button").getByText(roles[role], { exact: true }).click();
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('#sign-in-form button[type=submit]').click();
  const dashboard = "/dashboard/" + (role === "ORGANIZATION_COORDINATOR" ? "organization" : role.toLowerCase().replace("_","-"));
  await page.waitForURL(baseURL + dashboard, { timeout: 30000 });
  await page.reload();
  await page.waitForURL(baseURL + dashboard);
  assert.equal((await api(role,"auth/session")).user.primaryRole,role);
  console.log("PASS real local Auth, dashboard, refresh",role);
}
async function main() {
  const health = await (await fetch(baseURL + "/api/v1/health")).json();
  assert.equal(health.backendMode,"supabase");
  assert.equal(health.environment,"production");
  assert.ok(!health.flags.mockDataEnabled && !health.flags.demoAccountsEnabled);
  const demo = await fetch(baseURL + "/api/v1/demo/session");
  assert.ok(demo.status===404 || (await demo.json()).enabled===false);
  assert.equal((await fetch(baseURL + "/api/v1/courses")).status,401);
  const present = env.ACCOUNTIO_OPEN_REHEARSAL === "1";
  const browser = await chromium.launch({ channel: "msedge", headless: !present });
  try {
    await fixture("SUPER_ADMIN");
    await signIn(browser,"SUPER_ADMIN");
    const org = (await check(root.from("organizations").select("id").eq("short_code","LOCALAI").maybeSingle())) ??
      (await api("SUPER_ADMIN","organizations",{name:"Local curriculum rehearsal",shortCode:"LOCALAI",city:"Local",organizationType:"INSTITUTE"})).organization;
    for (const role of Object.keys(roles).slice(1)) {
      await fixture(role, role === "ADMIN" ? null : org.id);
      await signIn(browser,role);
    }
    if (env.ACCOUNTIO_CHECK_V3 === "1") await verifyV3(browser);
    if (env.ACCOUNTIO_CHECK_STABILIZATION === "1") {
      await organizationAndTheme(browser);
      await accountRecovery(browser);
    }
    await exercise(org.id);
  } finally { await browser.close(); }
}
main().catch(err => {
  // Browser call logs can include credentials. Only emit a safe diagnostic.
  const message = String(err.message).split("\n")[0];
  console.error("FAIL",stage,err.name, /^[A-Za-z0-9_ .:-]{1,100}$/.test(message) ? message : "check assertion",
    err.stack?.split("\n").find(line => line.includes("rehearse-local.cjs:"))?.match(/:\d+:\d+/)?.[0]);
  process.exitCode=1;
});
async function verifyV3(browser) {
  for (const [role, account] of Object.entries(accounts)) {
    stage = "independent shell " + role;
    const page = account.page;
    await page.setViewportSize({ width: 1280, height: 540 });
    const nav = page.getByRole("navigation", { name: "Primary Workspace Navigation" });
    const main = page.getByRole("main", { name: "Workspace content" });
    await nav.getByRole("link", { name: "Munshi Tutor", exact: true }).waitFor();
    await main.evaluate(node => {
      const spacer = document.createElement("div");
      spacer.style.height = "120vh";
      node.appendChild(spacer);
    });
    const logo = page.locator("aside").getByRole("link").first();
    const logoBefore = await logo.boundingBox();
    const headerBefore = await page.locator("header").first().boundingBox();
    await main.evaluate(node => { node.scrollTop = 160; });
    assert.equal(await nav.evaluate(node => node.scrollTop), 0);
    assert.equal(await main.evaluate(node => node.scrollTop), 160);
    await nav.evaluate(node => { node.scrollTop = 120; });
    assert.ok(await nav.evaluate(node => node.scrollTop > 0));
    assert.equal(await main.evaluate(node => node.scrollTop), 160);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    assert.deepEqual(await logo.boundingBox(), logoBefore);
    assert.deepEqual(await page.locator("header").first().boundingBox(), headerBefore);
    await page.setViewportSize({ width: 390, height: 844 });
    const toggle = page.getByRole("button", { name: "Open navigation menu" });
    await toggle.click();
    const drawer = page.getByRole("dialog", { name: "Workspace navigation" });
    await drawer.waitFor();
    for (let press = 0; press < 8; press++) await page.keyboard.press("Tab");
    assert.ok(await drawer.evaluate(node => node.contains(document.activeElement) || document.activeElement === document.body));
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    assert.ok(await toggle.evaluate(node => document.activeElement === node));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.setViewportSize({ width: 1280, height: 720 });
    console.log("PASS independent shell, fixed logo/header and mobile keyboard drawer", role);
  }
  const owner = accounts.SUPER_ADMIN.page;
  stage = "shared owner navigation and policy identity";
  await owner.goto("/dashboard/admin");
  await owner.getByRole("link", { name: "Users & Access" }).first().waitFor();
  assert.ok(await owner.getByRole("link", { name: "Users & Access" }).first().getAttribute("href") === "/dashboard/super-admin/users");
  await owner.goto("/dashboard/super-admin/policies");
  const profile = await api("SUPER_ADMIN", "auth/session");
  await owner.locator("aside").getByText(profile.user.fullName, { exact: true }).waitFor();
  stage = "user directory and Tutor";
  const admin = accounts.ADMIN.page;
  await admin.goto("/dashboard/admin/users");
  await admin.getByRole("heading", { name: "Users & Access" }).waitFor();
  await admin.getByLabel("Search by name or email").fill(accounts.TEACHER.email);
  await admin.getByRole("button", { name: "Apply filters" }).click();
  await admin.getByRole("cell", { name: accounts.TEACHER.email, exact: true }).waitFor();
  const student = accounts.STUDENT.page;
  await student.getByRole("link", { name: "Ask Munshi Tutor", exact: true }).click();
  await student.getByRole("heading", { name: "Munshi Tutor" }).waitFor();
  await student.getByText(/Chat is unavailable/).waitFor();
  assert.equal(await student.getByRole("link", { name: "Ask Munshi Tutor", exact: true }).count(), 0);
  console.log("PASS owner navigation and identity, searchable accounts and dedicated Tutor entry");
}

async function organizationAndTheme(browser) {
  const owner = accounts.SUPER_ADMIN.page;
  const admin = accounts.ADMIN.page;
  const label = "Local directory " + randomBytes(4).toString("hex");
  const code = "DIR" + randomBytes(3).toString("hex").toUpperCase();
  stage = "owner organization browser creation";
  await owner.goto("/dashboard/super-admin/organizations");
  const add = owner.getByRole("button", { name: "Add institution", exact: true });
  if (await add.count()) await add.click();
  await owner.getByLabel("Organization name").fill(label);
  await owner.getByLabel("Short code").fill(code);
  await owner.getByLabel("City").fill("Local");
  await owner.getByRole("button", { name: "Create organization" }).click();
  await owner.getByRole("cell", { name: new RegExp(label) }).waitFor();
  const row = (page, name) => page.getByRole("row").filter({ hasText: name });
  const { organizations } = await api("ADMIN", "organizations");
  const saved = organizations.find(item => item.shortCode === code);
  assert.ok(saved);

  stage = "admin organization browser and count";
  await admin.goto("/dashboard/admin");
  const card = admin.getByRole("link", { name: /Active Organizations/ });
  const count = organizations.filter(item => item.status === "ACTIVE").length;
  await card.getByText(String(count), { exact: true }).waitFor();
  await card.click();
  await row(admin, label).waitFor();
  assert.equal(await admin.getByRole("button", { name: "Create organization" }).count(), 0);

  stage = "organization edit and archive";
  await row(owner, label).getByRole("button", { name: "Edit", exact: true }).click();
  await owner.getByLabel("Organization name").fill(label + " edited");
  await owner.getByRole("button", { name: "Save changes" }).click();
  await row(owner, label + " edited").waitFor();
  owner.once("dialog", dialog => dialog.accept());
  await row(owner, label).getByRole("button", { name: "Archive", exact: true }).click();
  await row(owner, label).waitFor({ state: "detached" });
  await admin.reload();
  await admin.getByText("Institutions", { exact: false }).first().waitFor();
  assert.equal((await api("ADMIN", "organizations")).organizations.some(item => item.id === saved.id), false);

  const visitor = await browser.newContext({ baseURL, colorScheme: "dark" });
  try {
    const page = await visitor.newPage();
    stage = "local public directory and explicit theme";
    const list = async () => (await (await page.request.get("/api/v1/organizations?public=true")).json()).organizations;
    assert.ok(!(await list()).some(item => item.id === saved.id));
    await owner.getByRole("checkbox", { name: "Archived institutions" }).check();
    owner.once("dialog", dialog => dialog.accept());
    await row(owner, label).getByRole("button", { name: "Restore", exact: true }).click();
    await row(owner, label).waitFor({ state: "detached" });
    assert.ok((await list()).some(item => item.id === saved.id && item.name === label + " edited"));
    await page.goto("/auth/register");
    await page.locator("option").filter({ hasText: label }).waitFor({ state: "attached" });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.ok(!await page.locator("html").evaluate(node => node.classList.contains("dark")));
    await admin.emulateMedia({ colorScheme: "dark" });
    await admin.evaluate(() => localStorage.setItem("accountio-lms-theme", "system"));
    await admin.reload();
    const html = admin.locator("html");
    assert.ok(!await html.evaluate(node => node.classList.contains("dark")));
    await admin.getByRole("button", { name: "Toggle color theme" }).click();
    assert.ok(await html.evaluate(node => node.classList.contains("dark")));
    await admin.reload();
    assert.ok(await html.evaluate(node => node.classList.contains("dark")));
    await admin.getByRole("button", { name: "Toggle color theme" }).click();
    await admin.reload();
    assert.ok(!await html.evaluate(node => node.classList.contains("dark")));
    await admin.setViewportSize({ width: 390, height: 844 });
    await row(admin, label).waitFor();
    assert.equal(await admin.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await admin.setViewportSize({ width: 1280, height: 720 });
    console.log("PASS organization create, scoped Admin directory and count, edit, archive, restore, signup and explicit theme");
  } finally { await visitor.close(); }
}

async function accountRecovery(browser) {
  stage = "account directory and suspension";
  const teacher = accounts.TEACHER;
  const { accounts: directory } = await api("ADMIN", "accounts?list=true&role=TEACHER&status=ACTIVE");
  assert.ok(directory.some(row => row.id === teacher.id));
  await api("ADMIN", "accounts", { target: teacher.id, suspend: true, reason: "Local lifecycle verification" }, "PATCH");
  try {
    const response = await teacher.page.request.get("/api/v1/assignments");
    assert.ok([401, 403].includes(response.status()));
  } finally {
    await api("ADMIN", "accounts", { target: teacher.id, suspend: false, reason: "Restore local test account" }, "PATCH");
  }
  await api("TEACHER", "assignments");

  stage = "invalid recovery link with an active session";
  await teacher.page.goto("/auth/set-password?code=invalid-local-recovery-code");
  await teacher.page.getByRole("alert").filter({ hasText: "This password link could not be verified" }).waitFor({ timeout: 10000 });
  assert.equal(await teacher.page.getByRole("button", { name: "Save password and continue" }).count(), 0);

  stage = "account recovery with local email";
  const mail = "http://127.0.0.1:54324/api/v1";
  const inbox = async () => (await (await fetch(mail + "/messages")).json()).messages ?? [];
  const before = new Set((await inbox()).map(message => message.ID));
  await api("ADMIN", "accounts", { target: teacher.id, reason: "Local password recovery verification" });
  let message;
  for (let tick = 0; tick < 20 && !message; tick++) {
    message = (await inbox()).find(item => !before.has(item.ID) && item.To.some(to => to.Address === teacher.email));
    if (!message) await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(message, "The local mail catcher must receive a recovery message");
  const contents = await (await fetch(mail + "/message/" + message.ID)).json();
  const link = new URL(contents.HTML.match(/href="([^"]+\/auth\/v1\/verify[^"]+)"/)?.[1]?.replaceAll("&amp;", "&") ?? "about:blank");
  assert.equal(link.origin, url);
  assert.equal(link.searchParams.get("type"), "recovery");
  const verified = await fetch(link, { redirect: "manual" });
  assert.ok([302, 303].includes(verified.status));
  const destination = new URL(verified.headers.get("location"));
  assert.ok(["127.0.0.1", "localhost"].includes(destination.hostname));
  assert.ok(new URLSearchParams(destination.hash.slice(1)).has("access_token"));
  // The local Auth allowlist can fall back to localhost:3000. Use the isolated web process.
  const recovery = await browser.newContext({ baseURL });
  try {
    const page = await recovery.newPage();
    const password = randomBytes(30).toString("base64url") + "aA7!";
    await page.goto(baseURL + "/auth/set-password" + destination.hash);
    await page.getByLabel("New password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Save password and continue" }).click();
    await page.waitForURL(baseURL + "/dashboard/teacher", { timeout: 15000 });
    await check(client().auth.signInWithPassword({ email: teacher.email, password }));
    await teacher.page.context().close();
    teacher.password = password;
    await signIn(browser, "TEACHER");
    console.log("PASS Admin directory, suspension, restoration, local reset email and verified new password");
  } finally { await recovery.close(); }
}

async function exercise(org) {
  stage="owner permission screen";
  const owner=accounts.SUPER_ADMIN.page;
  await owner.goto("/dashboard/super-admin/permissions");
  await owner.waitForLoadState("networkidle");
  const choices=await api("SUPER_ADMIN","permissions/overrides");
  assert.ok(choices.accounts.some(item=>item.id===accounts.ADMIN.id));
  await owner.getByRole("combobox",{name:/Account and scope/}).selectOption({index:0},{timeout:5000});
  await owner.getByRole("combobox",{name:"Permission",exact:true}).selectOption("courses.create");
  await owner.getByText(/Permission check/).first().waitFor();
  const subject={userId:accounts.ADMIN.id,permissionKey:"courses.create"};
  const url="permissions/overrides";
  const initial=await api("SUPER_ADMIN",url+"?"+new URLSearchParams(subject));
  assert.equal(initial.allowed,true);
  const change={...subject,reason:"Local academic permission test",previousVersion:initial.previousVersion};
  const deny=await api("SUPER_ADMIN",url,{...change,effect:"DENY"});
  const course={title:"Artificial Intelligence and Machine Learning",description:"Python, supervised learning, evaluation and two applied projects.",durationWeeks:24,totalSessions:48,trainingHours:144,isFree:true,ownerOrganizationId:org};
  try {
    await api("ADMIN","courses",course,"POST",true);
  } finally {
    await api("SUPER_ADMIN",url,{...change,effect:"INHERIT",previousVersion:deny.previousVersion});
  }
  console.log("PASS owner permission change and restore via API");
  await academicJourney(org,course);
}
async function academicJourney(org, course) {
  const A="ADMIN", T="TEACHER", S="STUDENT", C="ORGANIZATION_COORDINATOR";
  const run = randomBytes(4).toString("hex");
  const dates = days => new Date(Date.now()+days*86400000).toISOString();
  const courseId=(await api(A,"courses",course)).course.id;
  const moduleId=(await api(A,"curriculum",{action:"create_module",courseId,moduleNumber:1,title:"Python and learning from examples"})).module.id;
  const file = name => fs.readFileSync("curriculum/ai-ml/" + name);
  const lectures=[];
  for(let i=1;i<=8;i++) {
    const contentMarkdown=file("lesson-0"+i+".md").toString();
    const title=contentMarkdown.split("\n")[0].slice(2);
    const {lecture}=await api(A,"curriculum",{action:"create_lecture",courseId,moduleId,lectureNumber:i,
      weekNumber:Math.ceil(i/2),title,contentMarkdown,prerequisiteLectureId:lectures.at(-1)});
    lectures.push(lecture.id);
    if(i===1) await api(A,"curriculum",{action:"update_lecture_status",lectureId:lecture.id,status:"PUBLISHED"});
  }
  await api(A,"courses",{courseId,status:"PUBLISHED"},"PATCH");
  const teacherId=accounts[T].id, studentId=accounts[S].id, lectureId=lectures[0];
  const {batchId}=await api(A,"batches",{courseId,code:"LAB-"+run,name:"Rehearsal "+run,startDate:dates(-1).slice(0,10),
    endDate:dates(180).slice(0,10),organizationIds:[org],teacherIds:[teacherId]});
  await api(A,"batches",{batchId,action:"status",status:"ACTIVE"},"PATCH");
  const enrollmentId=(await api(A,"enrollments",{batchId,organizationId:org,studentId})).enrollment.id;
  await api(T,"curriculum",{action:"update_lecture_status",lectureId:lectures[1],status:"PUBLISHED"});
  const lessons=async()=> (await api(S,"learning-path")).courses.find(c=>c.id===courseId).modules[0].lectures;
  assert.equal((await lessons())[1].contentMarkdown,"");
  console.log("PASS course, eight lessons, batch, allocation, enrollment, teacher publishing and lock");

  const starter=file("starter.py");
  const material=await api(T,"resources",{multipart:{action:"upload",courseId,entityType:"LECTURE",entityId:lectureId,
    category:"Exercises",publicationStatus:"PUBLISHED",file:{name:"starter.py",mimeType:"text/x-python",buffer:starter}}});
  const resource="resources?download="+material.resource.id;
  assert.ok((await api(S,resource)).equals(starter));
  const {assignment,questions,quiz}=JSON.parse(file("assessment.json"));
  const scope={batchId,courseId,lectureId};
  const upload=(fieldKey,fileName,bytes)=>({fieldKey,fileName,sizeBytes:bytes.length,contentDataUrl:"data:text/plain;base64,"+bytes.toString("base64")});
  const ref=upload("reference_0","starter.py",starter);
  const assignmentId=(await api(T,"assignments",{...assignment,...scope,action:"create",dueAt:dates(5),status:"PUBLISHED",referenceFiles:[ref]})).assignment.id;
  stage="teacher assignment screen";
  const teacher=accounts[T].page;
  await teacher.goto("/dashboard/teacher/assignments");
  await teacher.getByRole("heading",{name:assignment.title}).first().waitFor({timeout:12000});
  console.log("PASS teacher assignment page and owner permission controls");
  const refUrl=(await api(S,"assignments")).assignments.find(a=>a.id===assignmentId).referenceFiles[0].downloadUrl;
  assert.ok((await api(S,refUrl.replace("/api/v1/",""))).equals(starter));
  console.log("PASS real private resource and assignment reference round trips");

  const answers={};
  for(const question of questions) {
    const {question:row}=await api(T,"quizzes",{action:"create_question",courseId,...question});
    answers[row.id]=question.options.find(o=>o.isCorrect).key;
  }
  const quizId=(await api(T,"quizzes",{action:"create_quiz",...scope,...quiz,questionIds:Object.keys(answers),status:"PUBLISHED"})).quiz.id;
  stage="student roadmap screen";
  const student=accounts[S].page;
  await student.goto("/dashboard/student/learning-path?courseId="+enrollmentId);
  const second=student.getByRole("button",{name:/A reproducible Python workspace/i});
  await second.waitFor({timeout:12000});
  assert.ok(await second.isDisabled());
  const saved=student.waitForResponse(res=>res.url().endsWith("/api/v1/learning-path") && res.request().method()==="POST");
  await student.getByRole("button",{name:"Mark activity complete"}).click();
  assert.ok((await saved).ok());
  assert.equal((await lessons())[1].unlocked,false);
  const script=Buffer.from("train=[(1,0),(2,0),(4,1),(6,1)]\ntest=[(0,0),(3,0),(5,1),(8,1)]\nt=min(range(1,8),key=lambda k:sum((x>=k)!=y for x,y in train))\nprint([int(x>=t) for x,y in test])\nprint(sum((x>=t)==y for x,y in test)/len(test))\n# A tie at 3 misclassifies (3,0). Collect more borderline cases.\n");
  const submission={assignmentId,files:[upload("python","evaluation.py",script)]};
  await api(S,"assignments",{...submission,action:"save_draft"});
  const {submissionId,version}=await api(S,"assignments",{...submission,action:"submit"});
  const submitted=(await api(T,"assignments")).submissions.find(x=>x.id===submissionId);
  const link=submitted.versions[0].files[0].downloadUrl.replace("/api/v1/","");
  assert.ok((await api(T,link)).equals(script));
  await api(C,link,undefined,"GET",true);
  await api(T,"assignments",{action:"grade",submissionId,version,score:10,feedback:"Correct held-out evaluation",
    rubric:assignment.rubricCriteria.map(r=>({...r,score:r.maxScore}))});
  assert.equal((await lessons())[1].unlocked,false);
  const attempt=(await api(S,"quizzes",{action:"start_attempt",quizId})).attempt;
  assert.doesNotMatch(JSON.stringify(attempt),/isCorrect|correctAnswer/);
  await api(S,"quizzes",{action:"save_answers",attemptId:attempt.id,answers});
  assert.equal((await api(S,"quizzes",{action:"submit_attempt",attemptId:attempt.id,answers})).result.passed,true);
  await accounts[S].page.reload();
  assert.equal((await lessons())[1].unlocked,true);
  await student.goto("/dashboard/student/learning-path?courseId="+enrollmentId);
  await second.click({timeout:12000});
  await student.getByRole("heading",{name:"A reproducible Python workspace",exact:true}).waitFor();
  console.log("PASS submission draft, byte comparison, grading, quiz autosave, scoring and unlock after refresh");

  const scheduledClassId=(await api(A,"schedules",{action:"create",title:"Python workshop",...scope,teacherId,
    startsAt:dates(-1/1440),endsAt:dates(1/48),deliveryMode:"IN_PERSON",classroomLocation:"Room "+run,recurrenceWeeks:1})).classes[0].id;
  const sessionId=(await api(T,"attendance",{action:"start_session",scheduledClassId})).session.id;
  const {token}=await api(T,"attendance/qr?sessionId="+sessionId);
  await api(S,"attendance/qr",{token});
  await api(S,"attendance/qr",{token},"POST",true);
  assert.equal((await api(T,"attendance")).sessions.find(x=>x.id===sessionId).presentCount,1);
  await api(T,"attendance",{action:"close_session",sessionId});
  console.log("PASS attendance, duplicate refusal, teacher count and close");
  stage="coordinator report screen";
  const coordinator=accounts[C].page;
  await coordinator.goto("/dashboard/organization/reports");
  await coordinator.getByRole("combobox",{name:"Report",exact:true}).selectOption("progress");
  await coordinator.getByRole("combobox",{name:"Course",exact:true}).selectOption(courseId);
  await coordinator.getByRole("combobox",{name:"Format",exact:true}).selectOption("XLSX");
  const pending=coordinator.waitForEvent("download");
  await coordinator.getByRole("button",{name:"Generate XLSX"}).click();
  const workbook=fs.readFileSync(await (await pending).path());
  const zip=await JSZip.loadAsync(workbook,{checkCRC32:true});
  const sheet = await zip.file("xl/worksheets/sheet1.xml").async("string");
  assert.ok(sheet.includes(studentId) && sheet.includes("Rehearsal " + run));
  const completedColumn = sheet.match(/<c r="([A-Z]+)1"[^>]*><is><t[^>]*>completed<\/t>/)?.[1];
  assert.ok(completedColumn && sheet.includes('<c r="' + completedColumn + '2"><v>1</v></c>'));
  console.log("PASS coordinator progress workbook download and parse");
  if (env.ACCOUNTIO_OPEN_REHEARSAL === "1") {
    console.log("Local synthetic demonstration ready. Latest batch: Rehearsal",run);
    console.log("Press Enter to sign out and close all five local sessions.");
    await new Promise(resolve => process.stdin.once("data", resolve));
    process.stdin.pause();
  }
  for(const role of Object.keys(accounts)) {
    await api(role,"auth/signout",{});
    assert.equal((await accounts[role].page.request.get("/api/v1/auth/session")).status(),401);
  }
  console.log("PASS five sign-outs and session rejection");
}
