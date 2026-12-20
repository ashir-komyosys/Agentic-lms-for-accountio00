import { beforeEach, it, expect, vi } from "vitest";

const { rpc, load } = vi.hoisted(() => ({ rpc: vi.fn(), load: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.mock("@/lib/auth/session", () => ({ loadServerAuthContext: load }));
import { GET, PATCH, POST } from "@/app/api/v1/courses/route";
import { POST as curriculum } from "@/app/api/v1/curriculum/route";

import * as batches from "@/app/api/v1/batches/route";
import * as enrollments from "@/app/api/v1/enrollments/route";
import * as application from "@/app/api/v1/application/route";
import * as path from "@/app/api/v1/learning-path/route";

const actor = "11111111-1111-4111-8111-111111111111";
const org = "22222222-2222-4222-8222-222222222222";
const courseId = "33333333-3333-4333-8333-333333333333";
const context = { userId: actor, mode: "supabase", primaryRole: "ADMIN", emailVerified: true, accountStatus: "ACTIVE" };
const draft = { title: "Research Methods", description: "Research methods course", durationWeeks: 6, totalSessions: 12, trainingHours: 36 };
const request = (body: unknown) => new Request("http://localhost/api/v1/courses", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => {
  load.mockReset().mockResolvedValue({ context });
  rpc.mockReset().mockResolvedValue({ data: { course: { id: courseId } }, error: null });
});

it("uses the session actor and passes only bounded course filters", async () => {
  rpc.mockResolvedValueOnce({ data: { courses: [] } });
  const res = await GET(new Request("http://localhost/api/v1/courses?actor=fake&limit=4&status=PUBLISHED&search=abc"));
  expect(await res.json()).toEqual({ courses: [] });
  expect(rpc).toHaveBeenCalledWith("academic_courses", { actor, payload: { action: "list", limit: 4, status: "PUBLISHED", search: "abc" } });
  expect((await GET(new Request("http://localhost/?limit=1200"))).status).toBe(400);
});
it("rejects owner changes and status smuggling", async () => {
  expect((await PATCH(request({ courseId, title:"Changed",ownerOrganizationId:org }))).status).toBe(400);
  expect((await PATCH(request({ courseId, title:"Changed",status:"ARCHIVED" }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it("passes explicit ownership to the atomic create operation", async () => {
  expect((await POST(request({ ...draft, ownerOrganizationId: org, actor: org }))).status).toBe(201);
  expect(rpc).toHaveBeenCalledWith("academic_courses",{ actor, payload: expect.objectContaining({ownerOrganizationId:org,action:"create"}) });
});
it("uses distinct edit and publication operations", async () => {
  for (const status of ["PUBLISHED","ARCHIVED","RESTORE"]) {
    expect((await PATCH(request({ courseId, status }))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("academic_courses",{actor,payload:{courseId,status,action:status}});
  }
  await PATCH(request({courseId,title:"New title"}));
  expect(rpc).toHaveBeenLastCalledWith("academic_courses",{actor,payload:{courseId,title:"New title",action:"edit"}});
});
it("propagates database teacher denial without a second write", async () => {
  load.mockResolvedValue({ context: {...context, primaryRole:"TEACHER"} });
  rpc.mockResolvedValue({ error:{code:"42501"} });
  expect((await curriculum(request({action:"update_lecture_status",lectureId:courseId,status:"PUBLISHED"}))).status).toBe(403);
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("never returns demo data or database details on failure", async () => {
  rpc.mockResolvedValue({error:{code:"PGRST202",message:"confidential"}});
  const res=await GET(new Request("http://localhost/api/v1/courses"));
  expect(res.status).toBe(503);
  expect(await res.text()).not.toMatch(/courses|confidential|demo_mock/);
});
it("blocks suspended sessions before any privileged request", async () => {
  load.mockResolvedValue({context:{...context,accountStatus:"SUSPENDED"}});
  expect((await GET(new Request("http://localhost/api/v1/courses"))).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});

it("rejects duplicate teachers and inverted dates without making a write", async () => {
  const spec = { courseId, code: "AAA", name: "January 2027", organizationIds: [org], teacherIds: [actor],
    startDate: "2027-01-01", endDate: "2027-02-01" };
  expect((await batches.POST(request({ ...spec, teacherIds: [actor, actor] }))).ok).toBe(false);
  expect((await batches.POST(request({ ...spec, endDate: "2026-12-31" }))).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
  expect((await batches.PATCH(request({ ...spec, action: "edit", batchId: org }))).ok).toBe(true);
  expect(rpc).toHaveBeenCalledWith("academic_batches", { actor, payload: { ...spec, batchId: org, action: "edit" } });
});
it("uses institution choice for enrollment and prevents reassignment on restore", async () => {
  const link = { batchId: courseId, studentId: actor, organizationId: org };
  expect((await enrollments.POST(request(link))).status).toBe(201);
  expect(rpc).toHaveBeenCalledWith("academic_enrollments", { actor, payload: { ...link, action: "enroll" } });
  const update = { action: "restore", enrollmentId: courseId };
  await enrollments.PATCH(request({ ...update, ...link }));
  expect(rpc).toHaveBeenLastCalledWith("academic_enrollments", { actor, payload: update });
});
it("requires an enrollment to complete an activity and reports locks", async () => {
  load.mockResolvedValue({ context: { ...context, primaryRole: "STUDENT" } });
  const activity = { action: "complete_activity", lectureId: courseId };
  expect((await path.POST(request(activity))).status).toBe(422);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ error: { message: "LECTURE_LOCKED" } });
  expect((await path.POST(request({ ...activity, enrollmentId: org }))).status).toBe(423);
  expect(rpc).toHaveBeenCalledWith("academic_roadmap", { actor, payload: { ...activity, enrollmentId: org } });
});
it("only accepts a verified applicant’s own versioned reply", async () => {
  const body = { reply: "Autumn intake", version: 3 };
  expect((await application.GET()).status).toBe(403);
  load.mockResolvedValue({ context: { ...context, primaryRole: "STUDENT", accountStatus: "INFO_REQUESTED" } });
  expect((await application.POST(request({ ...body, actor: org }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  expect((await application.POST(request(body))).ok).toBe(true);
  expect(rpc).toHaveBeenCalledWith("academic_application", { actor, payload: { ...body, action: "reply" } });
});
it("keeps database failures out of demo mode on all academic lists", async () => {
  rpc.mockResolvedValue({ error: { code: "PGRST202", message: "private" } });
  for (const list of [batches.GET, enrollments.GET, path.GET]) {
    const res = await list(new Request("http://localhost/"));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/private|demo_mock/);
  }
});
