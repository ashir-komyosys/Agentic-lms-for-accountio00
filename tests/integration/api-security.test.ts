import { describe, expect, it, vi, beforeEach } from "vitest";
import { POST as registerPost } from "@/app/api/v1/auth/register/route";
import { GET as healthGet } from "@/app/api/v1/health/route";
import { GET as policiesGet } from "@/app/api/v1/policies/route";

describe("API Security Guards", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports explicit missing integrations on /api/v1/health when unconfigured", async () => {
    const res = await healthGet();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.service).toBe("accountio-agentic-lms");
    expect(json.integrations.supabaseConfigured).toBe(false);
    expect(json.integrations.missingRequired).toContain("NEXT_PUBLIC_SUPABASE_URL");
  });

  it("does not return policy defaults as successful live data when Supabase is unconfigured", async () => {
    const response = await policiesGet();
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("SERVICE_UNAVAILABLE");
  });

  it("blocks public signup for SUPER_ADMIN and ADMIN roles", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pk_test_example");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sk_test_example");

    const req = new Request("http://localhost:3000/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicantType: "SUPER_ADMIN",
        email: "attacker@example.com",
        password: "Password12345!",
        fullName: "Attacker",
        phone: "+923000000000",
      }),
    });

    const res = await registerPost(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe("FORBIDDEN");
  });
});
