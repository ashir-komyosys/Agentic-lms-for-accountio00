import { beforeEach, describe, expect, it, vi } from "vitest";
import { SUPER_ADMIN_NAV, SECONDARY_ROUTE_PERMISSIONS } from "@/components/layout/RoleNav";
import { buildDemoAuthorizationSubject, getDemoStore, resetDemoStore } from "@/lib/demo/store";
import type { ServerAuthContext } from "@/lib/auth/session";

let activeContext: ServerAuthContext | null = null;

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...original,
    loadServerAuthContext: vi.fn(async () => ({
      context: activeContext,
      errorCode: activeContext ? undefined : "UNAUTHENTICATED",
    })),
  };
});

import { GET as searchGet } from "@/app/api/v1/search/route";
import { GET as accountsGet, PATCH as accountsPatch, POST as accountsPost } from "@/app/api/v1/accounts/route";

function useDemoUser(role: "SUPER_ADMIN" | "ADMIN" | "STUDENT") {
  const store = getDemoStore();
  const user = store.users.find((u) => u.primaryRole === role && u.accountStatus === "ACTIVE")!;
  activeContext = {
    mode: "demo_mock",
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    primaryRole: user.primaryRole,
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerified,
    mfaEnabled: false,
    preferredTheme: "light",
    preferredLocale: "en",
    assignedRoles: user.organizationId
      ? [{
          roleCode: user.primaryRole,
          roleName: user.primaryRole,
          organizationId: user.organizationId,
          organizationName: store.organizations.find((o) => o.id === user.organizationId)?.name ?? null,
        }]
      : [],
    subject: buildDemoAuthorizationSubject(store, user),
  };
  return user;
}

describe("Super Admin consolidation & API contracts", () => {
  beforeEach(() => {
    resetDemoStore();
    activeContext = null;
  });

  it("keeps SUPER_ADMIN_NAV strictly at 6 primary workspaces with secondary route guards preserved", () => {
    const items = SUPER_ADMIN_NAV.flatMap((g) => g.items);
    expect(items).toHaveLength(6);
    expect(items.map((i) => i.label)).toEqual([
      "Dashboard",
      "Users & Access",
      "Academic Management",
      "Research & AI",
      "Reports & Certificates",
      "Settings & Governance",
    ]);
    expect(SECONDARY_ROUTE_PERMISSIONS["/dashboard/super-admin/organizations"]).toBe("organizations.manage");
    expect(SECONDARY_ROUTE_PERMISSIONS["/dashboard/super-admin/policies"]).toBe("policies.manage");
    expect(SECONDARY_ROUTE_PERMISSIONS["/dashboard/super-admin/permissions"]).toBe("permissions.manage");
  });

  it("enforces auth and role scoping on /api/v1/search", async () => {
    const unauth = await searchGet(new Request("http://localhost/api/v1/search?q=uaf"));
    expect(unauth.status).toBe(401);

    useDemoUser("SUPER_ADMIN");
    const ownerRes = await searchGet(new Request("http://localhost/api/v1/search?q=quiz"));
    expect(ownerRes.status).toBe(200);
    const ownerData = await ownerRes.json();
    expect(ownerData.results.some((r: { category: string }) => r.category === "Policy")).toBe(true);

    useDemoUser("STUDENT");
    const studentRes = await searchGet(new Request("http://localhost/api/v1/search?q="));
    expect(studentRes.status).toBe(200);
    const studentData = await studentRes.json();
    expect(studentData.results.some((r: { category: string }) => r.category === "User")).toBe(false);
    expect(studentData.results.some((r: { category: string }) => r.category === "Policy")).toBe(false);
    expect(studentData.results.some((r: { category: string }) => r.category === "Organization")).toBe(false);
  });

  it("supports paginated directory, detail lookup, user creation, editing, archival, and owner protection in demo mode", async () => {
    const owner = useDemoUser("SUPER_ADMIN");

    const listRes = await accountsGet(new Request("http://localhost/api/v1/accounts?list=true&limit=10&offset=0"));
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.accounts.length).toBeLessThanOrEqual(10);
    expect(listData.totalCount).toBeGreaterThan(0);

    // Owner cannot be archived
    const ownerArchive = await accountsPatch(new Request("http://localhost/api/v1/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "archive", target: owner.id, reason: "Attempt owner removal" }),
    }));
    expect(ownerArchive.status).toBe(403);

    // Create a new user
    const createRes = await accountsPost(new Request("http://localhost/api/v1/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_user",
        fullName: "Dr. Test Faculty",
        email: "faculty.test@accountio.ai",
        role: "TEACHER",
        organizationId: getDemoStore().organizations[0].id,
      }),
    }));
    expect(createRes.status).toBe(201);
    const { userId } = await createRes.json();

    // Detail lookup works
    const detailRes = await accountsGet(new Request(`http://localhost/api/v1/accounts?detail=${userId}`));
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.user.email).toBe("faculty.test@accountio.ai");

    // Edit profile works
    const editRes = await accountsPatch(new Request("http://localhost/api/v1/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "edit_profile",
        target: userId,
        fullName: "Dr. Updated Faculty",
        phone: "+923001234567",
        reason: "Correction of faculty name",
      }),
    }));
    expect(editRes.status).toBe(200);

    // Archive works and hides from default active/suspended list
    const archiveRes = await accountsPatch(new Request("http://localhost/api/v1/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "archive", target: userId, reason: "Contract ended cleanly" }),
    }));
    expect(archiveRes.status).toBe(200);
    expect(getDemoStore().users.find((u) => u.id === userId)?.accountStatus).toBe("ARCHIVED");
  });
});
