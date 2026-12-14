import { describe, expect, it } from "vitest";
import { isDemoAccountsEnabled, isMockDataEnabled, resolveBackendMode, type ServerEnv } from "@/lib/env";

describe("Production vs Development Separation", () => {
  it("never enables mock data or demo accounts in production even if flags are true", () => {
    const prodEnv = {
      NODE_ENV: "production",
      ENABLE_MOCK_DATA: "true",
      ENABLE_DEMO_ACCOUNTS: "true",
    } as ServerEnv;

    expect(isMockDataEnabled(prodEnv)).toBe(false);
    expect(isDemoAccountsEnabled(prodEnv)).toBe(false);
  });

  it("allows mock data and demo accounts only in non-production when explicitly enabled", () => {
    const devEnv = {
      NODE_ENV: "development",
      ENABLE_MOCK_DATA: "true",
      ENABLE_DEMO_ACCOUNTS: "true",
    } as ServerEnv;

    expect(isMockDataEnabled(devEnv)).toBe(true);
    expect(isDemoAccountsEnabled(devEnv)).toBe(true);
  });

  it("keeps the local demo in auto mode when Supabase credentials are empty", () => {
    const env = {
      NODE_ENV: "development",
      ACCOUNTIO_BACKEND_MODE: "auto",
      ENABLE_MOCK_DATA: "true",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_SECRET_KEY: "",
    } as ServerEnv;

    expect(resolveBackendMode(env)).toBe("demo");
  });

  it("selects Supabase automatically as soon as any Supabase credential is entered", () => {
    const env = {
      NODE_ENV: "development",
      ACCOUNTIO_BACKEND_MODE: "auto",
      ENABLE_MOCK_DATA: "true",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_SECRET_KEY: "",
    } as ServerEnv;

    expect(resolveBackendMode(env)).toBe("supabase");
  });

  it("allows an explicit local demo override and never allows it in production", () => {
    const env = {
      NODE_ENV: "development",
      ACCOUNTIO_BACKEND_MODE: "demo",
      ENABLE_MOCK_DATA: "true",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-example",
      SUPABASE_SECRET_KEY: "secret-example",
    } as ServerEnv;

    expect(resolveBackendMode(env)).toBe("demo");
    expect(resolveBackendMode({ ...env, NODE_ENV: "production" })).toBe("supabase");
  });
});
