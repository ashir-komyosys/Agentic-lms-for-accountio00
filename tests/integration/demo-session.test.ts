import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/v1/demo/session/route";
import { flushDemoStorePersistence, getDemoStore, resetDemoStore } from "@/lib/demo/store";
import { DEMO_ACCOUNT_CREDENTIALS } from "@/lib/demo/accounts";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  vi.stubEnv("ENABLE_DEMO_ACCOUNTS", "true");
  resetDemoStore();
});

describe("development demo sessions", () => {
  it("lists selectable accounts for all five roles only when both demo modes are enabled", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.enabled).toBe(true);
    expect(body.mockModeActive).toBe(true);
    expect(new Set(body.accounts.map((account: { role: string }) => account.role))).toEqual(
      new Set(["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"])
    );
  });

  it("creates an HTTP-only role session and rejects demo access in production", async () => {
    const response = await POST(new Request("http://localhost/api/v1/demo/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "superadmin@demo.accountio.test", password: "SuperAdmin@Demo2026!", role: "SUPER_ADMIN" }),
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.redirectTo).toBe("/dashboard/super-admin");
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");

    vi.stubEnv("NODE_ENV", "production");
    const blocked = await POST(new Request("http://localhost/api/v1/demo/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "superadmin@demo.accountio.test", password: "SuperAdmin@Demo2026!", role: "SUPER_ADMIN" }),
    }));
    expect(blocked.status).toBe(403);
  });

  it("authenticates every documented demo account with its assigned role and password", async () => {
    const listing = await GET();
    const { accounts } = await listing.json();

    for (const credential of DEMO_ACCOUNT_CREDENTIALS) {
      expect(accounts.some((account: { email: string }) => account.email === credential.email)).toBe(true);
      const response = await POST(new Request("http://localhost/api/v1/demo/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credential),
      }));
      expect(response.status, credential.email).toBe(200);
      expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    }

    const wrongPassword = await POST(new Request("http://localhost/api/v1/demo/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "superadmin@demo.accountio.test", password: "incorrect", role: "SUPER_ADMIN" }),
    }));
    expect(wrongPassword.status).toBe(401);
  });

  it("keeps demo records after store reinitialization and a separate process restart", () => {
    const store = getDemoStore();
    store.organizations[0].name = "Persisted Test Organization";
    flushDemoStorePersistence();
    (globalThis as typeof globalThis & { __accountioDemoStore?: unknown }).__accountioDemoStore = undefined;

    expect(getDemoStore().organizations[0].name).toBe("Persisted Test Organization");
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: "test",
      ENABLE_MOCK_DATA: "true",
      ENABLE_DEMO_ACCOUNTS: "true",
      ACCOUNTIO_DEMO_DATA_TEST: "true",
      ACCOUNTIO_DEMO_TEST_STORE_KEY: String(process.pid),
    };
    const childResult = execFileSync(process.execPath, [
      "node_modules/tsx/dist/cli.mjs", "--eval",
      "import { getDemoStore } from './src/lib/demo/store.ts'; console.log(getDemoStore().organizations[0].name);",
    ], { cwd: process.cwd(), env: childEnv, encoding: "utf8" });
    expect(childResult.trim()).toBe("Persisted Test Organization");
    resetDemoStore();
  });

  it("migrates version 1 local data while preserving existing records", () => {
    const store = getDemoStore();
    store.organizations[0].name = "Legacy Organization Record";
    flushDemoStorePersistence();
    const filePath = path.join(process.cwd(), ".data", `demo-store.test-${process.pid}.json`);
    const legacy = JSON.parse(readFileSync(filePath, "utf8")) as { version: number; store: Record<string, unknown> };
    legacy.version = 1;
    delete legacy.store.permissionHistory;
    delete legacy.store.customRoles;
    delete legacy.store.customRoleAssignments;
    delete legacy.store.customRoleHistory;
    delete legacy.store.supportTicketMessages;
    delete legacy.store.announcements;
    for (const ticket of legacy.store.supportTickets as Array<Record<string, unknown>>) { delete ticket.priority; delete ticket.assignedTo; delete ticket.updatedAt; }
    legacy.store.learningResources = [{ resourceType: undefined, resourceUrl: undefined, noteContent: undefined }];
    legacy.store.aiToolExecutions = [{ status: "EXECUTED", resultSummary: { draftOnly: true } }];
    for (const override of legacy.store.userPermissionOverrides as Array<Record<string, unknown>>) delete override.expiresAt;
    writeFileSync(filePath, JSON.stringify(legacy), "utf8");
    (globalThis as typeof globalThis & { __accountioDemoStore?: unknown }).__accountioDemoStore = undefined;

    const migrated = getDemoStore();
    const migratedFile = JSON.parse(readFileSync(filePath, "utf8")) as { version: number; store: { permissionHistory?: unknown[]; permissionTemplates?: unknown[]; permissionChangeSets?: unknown[]; customRoles?: unknown[]; customRoleAssignments?: unknown[]; customRoleHistory?: unknown[]; supportTicketMessages?: unknown[]; announcements?: unknown[]; certificateCorrections?: unknown[]; certificates: Array<Record<string, unknown>>; supportTickets: Array<Record<string, unknown>>; learningResources: Array<Record<string, unknown>>; aiToolExecutions: Array<Record<string, unknown>> } };
    expect(migrated.organizations[0].name).toBe("Legacy Organization Record");
    expect(migrated.permissionHistory).toEqual([]);
    expect(migratedFile.version).toBe(17);
    expect(migratedFile.store.permissionHistory).toEqual([]);
    expect(migratedFile.store.permissionTemplates).toEqual([]);
    expect(migratedFile.store.permissionChangeSets).toEqual([]);
    expect(migratedFile.store.customRoles).toEqual([]);
    expect(migratedFile.store.customRoleAssignments).toEqual([]);
    expect(migratedFile.store.customRoleHistory).toEqual([]);
    expect(migratedFile.store.supportTicketMessages).toEqual([]);
    expect(migratedFile.store.announcements).toEqual([]);
    expect(migratedFile.store.certificateCorrections).toEqual([]);
    expect(migratedFile.store.certificates.every((item) => item.reissuedFromId === null)).toBe(true);
    expect(migratedFile.store.supportTickets[0]).toMatchObject({ priority: "NORMAL", assignedTo: null });
    expect(migratedFile.store.learningResources[0]).toMatchObject({ resourceType: "FILE", resourceUrl: null, noteContent: null });
    expect(migratedFile.store.aiToolExecutions[0].status).toBe("DRAFT_SAVED");
    resetDemoStore();
  });
});
