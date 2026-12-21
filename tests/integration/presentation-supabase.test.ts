import { describe, expect, it, vi, beforeEach } from "vitest";
import { exceedsCourseworkLimit } from "@/lib/upload-limits";

const { rpc, load, select } = vi.hoisted(() => ({ rpc: vi.fn(), load: vi.fn(), select: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => ({ rpc, from: () => ({ select }) }) }));
vi.mock("@/lib/auth/session", () => ({ loadServerAuthContext: load }));
import { GET as session } from "@/app/api/v1/auth/session/route";
import { GET, POST } from "@/app/api/v1/permissions/overrides/route";

const actor = crypto.randomUUID();
const context = { mode: "supabase", primaryRole: "SUPER_ADMIN", accountStatus: "ACTIVE", emailVerified: true, userId: actor };
const url = "http://localhost/api/v1/permissions/overrides";
const input = { userId: crypto.randomUUID(), organizationId: crypto.randomUUID(), permissionKey: "courses.create",
  previousVersion: null, effect: "DENY", reason: "Temporary restriction" };
const post = (data: object) => POST(new Request(url, { method: "POST", body: JSON.stringify(data) }));

describe("Hosted presentation safeguards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    load.mockResolvedValue({ context });
    rpc.mockResolvedValue({ data: { allowed: false }, error: null });
  });

  it("shows implicit owner permissions from the database and respects explicit denials", async () => {
    const role = { roleCode: "SUPER_ADMIN", organizationId: null, permissions: [] };
    const deny = { permissionKey: "courses.create", organizationId: null, effect: "DENY" };
    load.mockResolvedValue({ context: { ...context, assignedRoles: [role], subject: {
      ...context, roleGrants: [role], userOverrides: [deny], organizationPermissions: [],
    } } });
    select.mockResolvedValue({ data: [{ key: "permissions.manage" }, { key: "courses.create" }] });
    expect((await (await session()).json()).effectivePermissions).toEqual(["permissions.manage"]);
    expect(select).toHaveBeenCalledWith("key");
  });

  it("does not substitute demo privileges if the owner catalog is unavailable", async () => {
    select.mockResolvedValue({ error: { message: "database unavailable" } });
    expect((await session()).status).toBe(503);
  });

  it("derives the owner from the session and rejects blind writes", async () => {
    expect((await post({ ...input, previousVersion: undefined })).status).toBe(400);
    expect((await post({ ...input, actor: input.userId })).status).toBe(200);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("academic_permissions", { actor, payload: { ...input, action: "change" } });
  });
  it("does not expose the access directory to operational admins", async () => {
    load.mockResolvedValue({ context: { ...context, primaryRole: "ADMIN" } });
    expect((await GET(new Request(url))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reports a missing migration without supplying local accounts", async () => {
    rpc.mockResolvedValue({ error: { code: "PGRST202", message: "internal detail" } });
    const res = await GET(new Request(url));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toMatch(/internal detail|accounts/);
  });
  it("counts all files together before base64 encoding", () => {
    const bytes = 3 * 1024 * 1024;
    expect(exceedsCourseworkLimit([{ sizeBytes: bytes }], true)).toBe(false);
    expect(exceedsCourseworkLimit([{ sizeBytes: bytes }, { sizeBytes: 1 }], true)).toBe(true);
    expect(exceedsCourseworkLimit([{ sizeBytes: bytes + 1 }], false)).toBe(false);
  });
});
