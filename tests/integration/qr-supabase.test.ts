import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";
import { generateSignedQrToken } from "@/lib/attendance/qr";

const mocks = vi.hoisted(() => ({
  loadContext: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  audit: vi.fn(),
  responses: {} as Record<string, { data: unknown; error: unknown }>,
  inserts: [] as Array<{ table: string; value: Record<string, unknown> }>,
}));

vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth/session")>(),
  loadServerAuthContext: mocks.loadContext,
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ from: mocks.from, rpc: mocks.rpc }) }));
vi.mock("@/lib/audit/logger", () => ({ recordAuditEvent: mocks.audit }));

import { GET, POST } from "@/app/api/v1/attendance/qr/route";

const secret = "test-qr-signing-secret-at-least-32-chars";
const sessionId = "11111111-1111-4111-8111-111111111111";
const batchId = "22222222-2222-4222-8222-222222222222";
const courseId = "33333333-3333-4333-8333-333333333333";
const session = {
  id: sessionId, batch_id: batchId, course_id: courseId, teacher_id: "", status: "ACTIVE",
  started_at: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 600_000).toISOString(),
  late_grace_minutes: 15, rotation_seconds: 30,
};

function query(table: string) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    insert: (value: Record<string, unknown>) => { mocks.inserts.push({ table, value }); return chain; },
    maybeSingle: async () => mocks.responses[table] ?? { data: null, error: null },
    single: async () => mocks.responses[table] ?? { data: null, error: null },
  };
  return chain;
}

function signIn(role: ServerAuthContext["primaryRole"]) {
  const store = getDemoStore();
  const user = store.users.find(item => item.primaryRole === role)!;
  const context: ServerAuthContext = {
    mode: "supabase", userId: user.id, email: user.email, fullName: user.fullName,
    primaryRole: role, accountStatus: "ACTIVE", emailVerified: true, mfaEnabled: false,
    preferredTheme: "light", preferredLocale: "en",
    assignedRoles: [{ roleCode: role, roleName: role, organizationId: null, organizationName: null }],
    subject: buildDemoAuthorizationSubject(store, user),
  };
  mocks.loadContext.mockResolvedValue({ context, errorCode: null });
  return context;
}

function token(batch = batchId) {
  return generateSignedQrToken({ sessionId, batchId: batch, rotationSeconds: 30, secret }).token;
}

function checkIn(signed = token()) {
  return POST(new Request("http://localhost/api/v1/attendance/qr", { method: "POST", body: JSON.stringify({ token: signed }) }));
}

beforeEach(() => {
  vi.stubEnv("QR_SIGNING_SECRET", secret);
  resetDemoStore();
  mocks.loadContext.mockReset(); mocks.from.mockReset(); mocks.audit.mockReset();
  mocks.responses = {
    attendance_sessions: { data: { ...session }, error: null },
    enrollments: { data: { id: "enrollment", organization_id: null }, error: null },
    attendance_records: { data: { id: "record", session_id: sessionId, student_id: "student", status: "PRESENT", checked_in_at: new Date().toISOString() }, error: null },
    teacher_assignments: { data: { id: "assignment" }, error: null },
  };
  mocks.rpc.mockReset().mockResolvedValue({ data: { allowed: true } });
  mocks.inserts = [];
  mocks.from.mockImplementation(query);
});

describe("Supabase QR attendance authorization", () => {
  it("rejects a non-student before database check-in", async () => {
    signIn("TEACHER");
    expect((await checkIn()).status).toBe(403);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("rejects a signed token for another batch before enrollment or insert", async () => {
    signIn("STUDENT");
    const response = await checkIn(token("44444444-4444-4444-8444-444444444444"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("INVALID_QR_SCOPE");
    expect(mocks.from).not.toHaveBeenCalledWith("enrollments");
    expect(mocks.inserts).toHaveLength(0);
  });

  it("checks active enrollment and records only a scoped student check-in", async () => {
    const student = signIn("STUDENT");
    const response = await checkIn();
    expect(response.status).toBe(201);
    expect((await response.json()).record).not.toHaveProperty("qr_token_hash");
    expect(mocks.inserts[0]).toMatchObject({ table: "attendance_records", value: { student_id: student.userId, session_id: sessionId } });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "ATTENDANCE_QR_CHECKIN" }));
  });

  it("reports an unconfirmed audit instead of a successful check-in", async () => {
    signIn("STUDENT");
    mocks.audit.mockResolvedValueOnce(false);
    const response = await checkIn();
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("AUDIT_UNCONFIRMED");
    expect(mocks.inserts).toHaveLength(1);
  });

  it("leaves the database uniqueness rule authoritative for duplicate scans", async () => {
    signIn("STUDENT");
    mocks.responses.attendance_records = { data: null, error: { code: "23505" } };
    expect((await checkIn()).status).toBe(409);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("rejects closed sessions and students without an active enrollment", async () => {
    signIn("STUDENT");
    mocks.responses.attendance_sessions = { data: { ...session, status: "CLOSED" }, error: null };
    expect((await checkIn()).status).toBe(409);
    expect(mocks.from).not.toHaveBeenCalledWith("enrollments");
    expect(mocks.inserts).toHaveLength(0);

    mocks.responses.attendance_sessions = { data: { ...session }, error: null };
    mocks.responses.enrollments = { data: null, error: null };
    expect((await checkIn()).status).toBe(403);
    expect(mocks.inserts).toHaveLength(0);
  });

  it("requires the current teacher assignment to issue a classroom token", async () => {
    const teacher = signIn("TEACHER");
    mocks.responses.attendance_sessions = { data: { ...session, teacher_id: teacher.userId }, error: null };
    mocks.responses.teacher_assignments = { data: null, error: null };
    const url = `http://localhost/api/v1/attendance/qr?sessionId=${sessionId}`;
    expect((await GET(new Request(url))).status).toBe(403);
    mocks.responses.teacher_assignments = { data: { id: "assignment" }, error: null };
    mocks.rpc.mockResolvedValueOnce({ error: { code: "42501" } });
    expect((await GET(new Request(url))).status).toBe(403);
    expect((await GET(new Request(url))).status).toBe(200);
  });
});
