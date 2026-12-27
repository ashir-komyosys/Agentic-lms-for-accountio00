import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const mocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  getUserById: vi.fn(),
  recordAuditEvent: vi.fn(),
  loadContext: vi.fn(),
  rpc: vi.fn(),
  inviteUserByEmail: vi.fn(),
  deleteUser: vi.fn(),
  adminFrom: vi.fn(),
  serverFrom: vi.fn(),
  adminResult: { data: null as unknown, error: null as unknown },
  serverResult: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: mocks.loadContext };
});
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { resetPasswordForEmail: mocks.resetPasswordForEmail } }) }));
vi.mock("@/lib/audit/logger", () => ({ recordAuditEvent: mocks.recordAuditEvent }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => ({
    rpc: mocks.rpc,
    from: mocks.adminFrom,
    auth: { admin: { inviteUserByEmail: mocks.inviteUserByEmail, deleteUser: mocks.deleteUser, getUserById: mocks.getUserById } },
  }),
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom }),
}));

import { GET, PATCH, POST } from "@/app/api/v1/organizations/route";
import { POST as inviteCoordinator } from "@/app/api/v1/organizations/coordinator/route";
import { GET as getAccounts, PATCH as patchAccount, POST as recoverAccount } from "@/app/api/v1/accounts/route";

function thenableQuery(result: typeof mocks.adminResult | typeof mocks.serverResult) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "in", "order", "range", "ilike", "limit"]) query[method] = vi.fn(() => query);
  query.maybeSingle = vi.fn(() => Promise.resolve(result));
  query.limit = vi.fn(() => Promise.resolve(result));
  query.then = (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject);
  return query;
}

function useContext(mode: "demo_mock" | "supabase" = "demo_mock", role: ServerAuthContext["primaryRole"] = "SUPER_ADMIN") {
  const user = getDemoStore().users.find((candidate) => candidate.primaryRole === "SUPER_ADMIN")!;
  const subject = buildDemoAuthorizationSubject(getDemoStore(), user);
  const context: ServerAuthContext = {
    mode,
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    primaryRole: role,
    accountStatus: subject.accountStatus,
    emailVerified: true,
    mfaEnabled: false,
    preferredTheme: "system",
    preferredLocale: "en",
    assignedRoles: [{ roleCode: role, roleName: role, organizationId: null, organizationName: null }],
    subject,
  };
  mocks.loadContext.mockResolvedValue({ context, errorCode: null });
  return context;
}

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const organizationRow = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Northbridge University",
  slug: "northbridge-university",
  short_code: "NBU",
  organization_type: "UNIVERSITY",
  city: "Lahore",
  status: "ACTIVE",
};

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ACCOUNTIO_BACKEND_MODE", "supabase");
  vi.stubEnv("ENABLE_MOCK_DATA", "false");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public-test-key");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret-test-key");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  resetDemoStore();
  mocks.loadContext.mockReset();
  mocks.rpc.mockReset();
  mocks.inviteUserByEmail.mockReset();
  mocks.deleteUser.mockReset();
  mocks.adminFrom.mockReset();
  mocks.serverFrom.mockReset();
  mocks.serverResult = { data: [organizationRow], error: null };
  mocks.adminResult = { data: { id: organizationRow.id, name: organizationRow.name }, error: null };
  mocks.serverFrom.mockImplementation(() => thenableQuery(mocks.serverResult));
  mocks.adminFrom.mockImplementation(() => thenableQuery(mocks.adminResult));
  mocks.rpc.mockResolvedValue({ data: organizationRow, error: null });
  mocks.inviteUserByEmail.mockResolvedValue({ data: { user: { id: "66666666-6666-4666-8666-666666666666" } }, error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
});

describe("organization management with Supabase and development data", () => {
  it("denies non-Super-Admin access before reading the private organization list", async () => {
    const context = useContext("supabase", "ADMIN");
    context.subject.roleGrants = [{ roleCode: "ADMIN", organizationId: null, permissions: [] }];
    const response = await GET(new Request("http://localhost/api/v1/organizations"));
    expect(response.status).toBe(403);
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("shares the organization directory with an authorized Admin and applies per-organization denies", async () => {
    const context = useContext("supabase", "ADMIN");
    context.subject.roleGrants = [{ roleCode: "ADMIN", organizationId: null, permissions: ["organizations.manage"] }];
    const denied = { ...organizationRow, id: crypto.randomUUID() };
    context.subject.userOverrides = [{ permissionKey: "organizations.manage", organizationId: denied.id, effect: "DENY" }];
    mocks.adminResult.data = [organizationRow, denied];
    const response = await GET(new Request("http://localhost/api/v1/organizations"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).organizations.map((row: { id: string }) => row.id)).toEqual([organizationRow.id]);
    expect((await PATCH(jsonRequest("http://localhost/api/v1/organizations", "PATCH", { id: denied.id, status: "ARCHIVED" }))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect((await PATCH(jsonRequest("http://localhost/api/v1/organizations", "PATCH", { id: organizationRow.id, status: "ARCHIVED" }))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("ignores enabled mock flags in Supabase directory mode", async () => {
    vi.stubEnv("ENABLE_MOCK_DATA","true");
    const result = await GET(new Request("http://localhost/api/v1/organizations?public=true"));
    expect((await result.json()).mode).toBe("supabase");
    expect(mocks.serverFrom).toHaveBeenCalledWith("organizations");
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("maps the guarded Supabase rows to the existing workspace data contract", async () => {
    useContext("supabase");
    mocks.adminResult.data = [organizationRow];
    const response = await GET(new Request("http://localhost/api/v1/organizations"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ mode: "supabase", simulated: false });
    expect(body.organizations[0]).toMatchObject({
      id: organizationRow.id,
      shortCode: "NBU",
      organizationType: "UNIVERSITY",
      city: "Lahore",
      status: "ACTIVE",
    });
  });

  it("creates an organization through the guarded transactional database function", async () => {
    const context = useContext("supabase");
    const response = await POST(jsonRequest("http://localhost/api/v1/organizations", "POST", {
      name: "Northbridge University",
      shortCode: "nbu",
      organizationType: "UNIVERSITY",
      city: "Lahore",
    }));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ mode: "supabase", simulated: false });
    expect(body.organization.shortCode).toBe("NBU");
    expect(mocks.rpc).toHaveBeenCalledWith("create_organization_for_super_admin", expect.objectContaining({
      p_actor_user_id: context.userId,
      p_short_code: "NBU",
      p_slug: "northbridge-university",
    }));
  });

  it("keeps organization creation in persistent mock mode when the app uses the demo backend", async () => {
    useContext("demo_mock");
    const response = await POST(jsonRequest("http://localhost/api/v1/organizations", "POST", {
      name: "Demo Learning Institute",
      shortCode: "DLI",
      organizationType: "INSTITUTE",
      city: "Karachi",
    }));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.simulated).toBe(true);
    expect(getDemoStore().organizations.some((item) => item.slug === "demo-learning-institute")).toBe(true);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps duplicate organization errors to a conflict response", async () => {
    useContext("supabase");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23505" } });
    const response = await POST(jsonRequest("http://localhost/api/v1/organizations", "POST", {
      name: "Northbridge University",
      shortCode: "NBU",
      organizationType: "UNIVERSITY",
      city: "Lahore",
    }));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("ORGANIZATION_EXISTS");
  });

  it("updates organization status through the guarded audit-logged database function", async () => {
    useContext("supabase");
    const response = await PATCH(jsonRequest("http://localhost/api/v1/organizations", "PATCH", {
      id: organizationRow.id,
      status: "SUSPENDED",
    }));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("update_organization_for_super_admin", expect.objectContaining({
      p_organization_id: organizationRow.id,
      p_status: "SUSPENDED",
    }));
  });

  it("invites a coordinator and provisions an organization-scoped role and membership", async () => {
    const context = useContext("supabase");
    mocks.rpc.mockResolvedValueOnce({data:{state:"send",id:"reservation"}}).mockResolvedValueOnce({data:{state:"provisioned",user:"66666666-6666-4666-8666-666666666666"}});
    const response = await inviteCoordinator(jsonRequest("http://localhost/api/v1/organizations/coordinator", "POST", {
      organizationId: organizationRow.id,
      fullName: "Ayesha Rahman",
      email: "AYESHA@EXAMPLE.EDU",
    }));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body).toMatchObject({ mode: "supabase", simulated: false });
    expect(mocks.inviteUserByEmail).toHaveBeenCalledWith("ayesha@example.edu", expect.objectContaining({
      redirectTo: "http://localhost:3000/auth/set-password",
    }));
    expect(mocks.rpc).toHaveBeenCalledWith("staff_invitation", expect.objectContaining({
      p_actor: context.userId,
      p_org: organizationRow.id,
      p_finish: "reservation",
      p_email: "ayesha@example.edu",
      p_name: "Ayesha Rahman",
    }));
  });

  it("resumes after delivery without deleting or reinviting the Auth user", async () => {
    useContext("supabase");
    mocks.rpc.mockResolvedValueOnce({data:{state:"send",id:"reservation"}}).mockResolvedValueOnce({ data: null, error: { code: "23514" } }).mockResolvedValueOnce({data:{state:"provisioned"}});
    const response = await inviteCoordinator(jsonRequest("http://localhost/api/v1/organizations/coordinator", "POST", {
      organizationId: organizationRow.id,
      fullName: "Ayesha Rahman",
      email: "ayesha@example.edu",
    }));
    expect(response.status).toBe(503);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect((await response.json()).message).toContain("Retry");
    const retry = await inviteCoordinator(jsonRequest("http://localhost/api/v1/organizations/coordinator","POST",{
      organizationId: organizationRow.id, fullName:"Ayesha Rahman", email:"ayesha@example.edu",
    }));
    expect(retry.status).toBe(200);
    expect(mocks.inviteUserByEmail).toHaveBeenCalledTimes(1);
  });

  it("lists only manageable account roles for a Super Admin on demand", async () => {
    useContext("supabase");
    const account = { id: "99999999-9999-4999-8999-999999999999", full_name: "Test Teacher", email: "teacher@example.test", primary_role_code: "TEACHER", account_status: "ACTIVE" };
    mocks.adminResult = { data: [account], error: null };
    const query = thenableQuery(mocks.adminResult);
    mocks.adminFrom.mockReturnValue(query);
    const response = await getAccounts(new Request("http://localhost/api/v1/accounts?list=true"));
    expect(response.status).toBe(200);
    expect((await response.json()).accounts).toEqual([
      { ...account, organization_id: null, organization_name: "Accountio (Platform)" },
    ]);
    expect(query.in).toHaveBeenCalledWith("primary_role_code", ["STUDENT", "TEACHER", "ADMIN", "ORGANIZATION_COORDINATOR"]);
    expect(query.range).toHaveBeenCalledWith(0, 20);
  });

  it("bounds and filters search on the server and provides the next page offset", async () => {
    useContext("supabase");
    mocks.adminResult = { data: Array.from({ length: 21 }, () => ({ id: crypto.randomUUID() })), error: null };
    const query = thenableQuery(mocks.adminResult);
    mocks.adminFrom.mockReturnValue(query);
    const response = await getAccounts(new Request("http://localhost/api/v1/accounts?list=true&offset=20&q=Local&verified=true"));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.accounts).toHaveLength(20);
    expect(data.nextOffset).toBe(40);
    expect(query.ilike).toHaveBeenCalledWith("full_name", "%Local%");
    expect(query.eq).toHaveBeenCalledWith("email_verified", true);
    expect(query.range).toHaveBeenCalledWith(20, 40);
    expect((await getAccounts(new Request("http://localhost/api/v1/accounts?list=true&offset=-1"))).status).toBe(400);
  });

  it("denies the broad account directory to an Admin without account management authority", async () => {
    const context = useContext("supabase", "ADMIN");
    context.subject.roleGrants = [{ roleCode: "ADMIN", organizationId: null, permissions: [] }];
    const response = await getAccounts(new Request("http://localhost/api/v1/accounts?list=true"));
    expect(response.status).toBe(403);
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("requests an email reset for a confirmed manageable account and records the action", async () => {
    const context = useContext("supabase");
    const target = crypto.randomUUID();
    const email = "recovery@example.test";
    mocks.adminFrom.mockImplementation((table: string) => thenableQuery(table === "user_roles"
      ? { data: [], error: null } : { data: { email, primary_role_code: "TEACHER" }, error: null }));
    mocks.getUserById.mockResolvedValue({ data: { user: { email, email_confirmed_at: "2026-12-21T00:00:00Z" } }, error: null });
    mocks.recordAuditEvent.mockResolvedValue(true);
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    const result = await recoverAccount(jsonRequest("http://localhost/api/v1/accounts", "POST", { target, reason: "Account holder requested recovery" }));
    expect(result.status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      actorUserId: context.userId, resourceId: target, action: "PASSWORD_RECOVERY_REQUESTED",
    }));
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith(email, { redirectTo: "http://localhost:3000/auth/set-password" });
    mocks.resetPasswordForEmail.mockClear();
    mocks.adminFrom.mockImplementation((table: string) => thenableQuery(table === "user_roles"
      ? { data: [{ code: "SUPER_ADMIN" }], error: null } : { data: { email, primary_role_code: "TEACHER" }, error: null }));
    const denied = await recoverAccount(jsonRequest("http://localhost/api/v1/accounts", "POST", { target, reason: "Account holder requested recovery" }));
    expect(denied.status).toBe(403);
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("does not reveal an account in an organization denied to the managing Admin", async () => {
    const context = useContext("supabase", "ADMIN");
    const adminUser = getDemoStore().users.find(user => user.primaryRole === "ADMIN")!;
    context.userId = adminUser.id;
    context.subject = buildDemoAuthorizationSubject(getDemoStore(), adminUser);
    context.subject.userOverrides.push({ permissionKey: "students.manage", organizationId: organizationRow.id, effect: "DENY" });
    const target = { id: "99999999-9999-4999-8999-999999999999", full_name: "Test Student", email: "student@example.test", primary_role_code: "STUDENT", account_status: "ACTIVE" };
    mocks.adminFrom.mockImplementation((table: string) => thenableQuery(table === "organization_memberships"
      ? { data: [{ organization_id: organizationRow.id }], error: null }
      : { data: target, error: null }));
    const response = await getAccounts(new Request("http://localhost/api/v1/accounts?email=student@example.test"));
    expect(response.status).toBe(200);
    expect((await response.json()).account).toBeNull();
    expect(mocks.adminFrom).toHaveBeenCalledWith("organization_memberships");
    const change = await patchAccount(jsonRequest("http://localhost/api/v1/accounts", "PATCH", {
      target: target.id, suspend: true, reason: "Testing organization scope",
    }));
    expect(change.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalledWith("manage_lms_account", expect.anything());
  });
});
