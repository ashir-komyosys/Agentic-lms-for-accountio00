import { afterEach, describe, expect, it, vi } from "vitest";

const { adminFrom } = vi.hoisted(() => ({ adminFrom: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseAdminClient: () => ({ from: adminFrom }),
}));

import { GET } from "@/app/api/v1/health/supabase/route";

describe("Supabase setup connection check", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    adminFrom.mockReset();
  });

  it("reports missing credentials without attempting a network request", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ACCOUNTIO_BACKEND_MODE", "auto");
    vi.stubEnv("ENABLE_MOCK_DATA", "true");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("credentials_missing");
    expect(data.backendMode).toBe("demo");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confirms the public Supabase REST API without exposing credentials", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ACCOUNTIO_BACKEND_MODE", "auto");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public-example");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      backendMode: "supabase",
      status: "api_connected_schema_not_checked",
      apiReachable: true,
      coreSchema: "not_checked",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/auth/v1/health",
      expect.objectContaining({ headers: { apikey: "public-example" } }),
    );
    expect(JSON.stringify(data)).not.toContain("public-example");
  });


  it("reports missing service-role SQL grants separately from a missing schema", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ACCOUNTIO_BACKEND_MODE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public-example");
    vi.stubEnv("SUPABASE_SECRET_KEY", "server-only-example");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));
    adminFrom.mockImplementation(() => {
      const query: Record<string, unknown> = {};
      query.select = vi.fn(() => query);
      query.limit = vi.fn().mockResolvedValue({ error: { code: "42501" } });
      return query;
    });

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(503);
    expect(data).toMatchObject({
      status: "database_privileges_missing",
      coreSchema: "unreachable",
      privilegeErrors: ["user_profiles", "roles", "organizations", "permissions"],
    });
    expect(JSON.stringify(data)).not.toContain("server-only-example");
  });

  it("does not expose the setup probe in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public-example");
    vi.stubEnv("SUPABASE_SECRET_KEY", "server-only-example");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data).toEqual({ error: "NOT_AVAILABLE" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
