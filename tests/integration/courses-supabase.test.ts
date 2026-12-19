import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const mocks = vi.hoisted(() => ({
  loadContext: vi.fn(), from: vi.fn(), audit: vi.fn(),
  responses: {} as Record<string, { data?: unknown; error?: unknown; count?: number }>,
  calls: [] as Array<{ table: string; action: string; field?: string; value?: unknown }>,
}));
vi.mock("@/lib/auth/session", async (original) => ({
  ...await original<typeof import("@/lib/auth/session")>(), loadServerAuthContext: mocks.loadContext,
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/audit/logger", () => ({ recordAuditEvent: mocks.audit }));

import { GET, POST, PATCH } from "@/app/api/v1/courses/route";

const courseId = "11111111-1111-4111-8111-111111111111";
const batchId = "22222222-2222-4222-8222-222222222222";
const course = { id: courseId, title: "Research Methods", status: "DRAFT", is_free: true, fee_amount_pkr: 0 };

function chain(table: string) {
  const query = {
    select: () => query,
    eq: (field: string, value: unknown) => { mocks.calls.push({ table, action: "eq", field, value }); return query; },
    in: (field: string, value: unknown) => { mocks.calls.push({ table, action: "in", field, value }); return query; },
    is: (field: string, value: unknown) => { mocks.calls.push({ table, action: "is", field, value }); return query; },
    order: () => query,
    insert: (value: unknown) => { mocks.calls.push({ table, action: "insert", value }); return query; },
    update: (value: unknown) => { mocks.calls.push({ table, action: "update", value }); return query; },
    maybeSingle: async () => mocks.responses[table] ?? { data: null, error: null },
    single: async () => mocks.responses[table] ?? { data: null, error: null },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.responses[table] ?? { data: [], error: null }).then(resolve),
  };
  return query;
}

function signIn(role: ServerAuthContext["primaryRole"], organizationId?: string | null) {
  const store = getDemoStore();
  const user = store.users.find((item) => item.primaryRole === role)!;
  const scopedOrg = organizationId === undefined ? user.organizationId : organizationId;
  const context: ServerAuthContext = {
    mode: "supabase", userId: user.id, email: user.email, fullName: user.fullName,
    primaryRole: role, accountStatus: "ACTIVE", emailVerified: true, mfaEnabled: false,
    preferredTheme: "light", preferredLocale: "en",
    assignedRoles: [{ roleCode: role, roleName: role, organizationId: scopedOrg, organizationName: null }],
    subject: buildDemoAuthorizationSubject(store, user),
  };
  mocks.loadContext.mockResolvedValue({ context, errorCode: null });
  return context;
}

function request(method: "POST" | "PATCH", body: unknown) {
  return new Request("http://localhost/api/v1/courses", { method, body: JSON.stringify(body) });
}

beforeEach(() => {
  resetDemoStore();
  mocks.loadContext.mockReset(); mocks.from.mockReset(); mocks.audit.mockReset();
  mocks.calls = [];
  mocks.responses = {
    courses: { data: course, error: null },
    teacher_assignments: { data: [{ course_id: courseId, batch_id: batchId }], error: null },
    enrollments: { data: [{ course_id: courseId }], error: null },
    batch_organizations: { data: [{ batch_id: batchId, organization_id: getDemoStore().organizations[0].id }], error: null },
    batches: { data: [{ id: batchId, course_id: courseId }], error: null },
    lectures: { count: 1, data: null, error: null },
  };
  mocks.from.mockImplementation(chain);
});

describe("Supabase course management", () => {
  it("lists only enrolled published courses for a student", async () => {
    signIn("STUDENT");
    expect((await GET()).status).toBe(200);
    expect(mocks.calls).toContainEqual({ table: "courses", action: "in", field: "id", value: [courseId] });
    expect(mocks.calls).toContainEqual({ table: "courses", action: "eq", field: "status", value: "PUBLISHED" });
    expect(mocks.from).toHaveBeenCalledWith("enrollments");
  });

  it("lists assigned teacher courses and fails closed when assignment lookup fails", async () => {
    signIn("TEACHER");
    expect((await GET()).status).toBe(200);
    expect(mocks.calls).toContainEqual({ table: "courses", action: "in", field: "id", value: [courseId] });
    mocks.responses.teacher_assignments = { data: null, error: { code: "NETWORK" } };
    expect((await GET()).status).toBe(503);
  });

  it("prevents organization-scoped admins from creating or mutating global masters", async () => {
    signIn("ADMIN", getDemoStore().organizations[0].id);
    const input = { title: "Research Methods", description: "Research methods course", durationWeeks: 6,
      totalSessions: 12, trainingHours: 36, isFree: true, feeAmountPkr: 0 };
    expect((await POST(request("POST", input))).status).toBe(403);
    expect((await PATCH(request("PATCH", { courseId, status: "ARCHIVED" }))).status).toBe(403);
    expect(mocks.calls.find((call) => call.action === "insert" || call.action === "update")).toBeUndefined();
  });

  it("creates, edits and publishes an owner-managed course with audit events", async () => {
    signIn("SUPER_ADMIN", null);
    const input = { title: "Research Methods", description: "Research methods course", durationWeeks: 6,
      totalSessions: 12, trainingHours: 36, isFree: true, feeAmountPkr: 0 };
    expect((await POST(request("POST", input))).status).toBe(201);
    expect((await PATCH(request("PATCH", { courseId, title: "Updated Research Methods" }))).status).toBe(200);
    expect((await PATCH(request("PATCH", { courseId, status: "PUBLISHED" }))).status).toBe(200);
    expect(mocks.calls.filter((call) => call.action === "insert")).toHaveLength(1);
    expect(mocks.calls.filter((call) => call.action === "update")).toHaveLength(2);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "COURSE_UPDATED" }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "COURSE_PUBLISHED" }));
  });

  it("rejects teacher changes without an active assignment", async () => {
    signIn("TEACHER");
    mocks.responses.teacher_assignments = { data: [], error: null };
    expect((await PATCH(request("PATCH", { courseId, status: "PUBLISHED" }))).status).toBe(403);
    expect(mocks.calls.find((call) => call.action === "update")).toBeUndefined();
  });

  it("rejects teacher changes to a shared course with an unassigned batch", async () => {
    signIn("TEACHER");
    mocks.responses.batches = { data: [{ id: batchId }, { id: "33333333-3333-4333-8333-333333333333" }], error: null };
    expect((await PATCH(request("PATCH", { courseId, status: "ARCHIVED" }))).status).toBe(403);
    expect(mocks.calls.find((call) => call.action === "update")).toBeUndefined();
  });

  it("fails closed on course query errors without reading demo courses", async () => {
    signIn("SUPER_ADMIN", null);
    mocks.responses.courses = { data: null, error: { code: "NETWORK" } };
    expect((await GET()).status).toBe(503);
  });
});
