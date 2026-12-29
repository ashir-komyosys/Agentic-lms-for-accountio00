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
import { GET as accountsGet, PATCH as accountsPatch, POST as accountsPost, DELETE as accountsDelete } from "@/app/api/v1/accounts/route";
import { POST as overridesPost } from "@/app/api/v1/permissions/overrides/route";
import { POST as simulatePost } from "@/app/api/v1/permissions/simulate/route";
import { evaluatePermission } from "@/lib/rbac/engine";

function useDemoUser(role: "SUPER_ADMIN" | "ADMIN" | "ORGANIZATION_COORDINATOR" | "STUDENT", orgIndex = 0) {
  const store = getDemoStore();
  const candidates = store.users.filter((u) => u.primaryRole === role && u.accountStatus === "ACTIVE");
  const user = candidates[orgIndex] ?? candidates[0]!;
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

  it("organizes SUPER_ADMIN_NAV into grouped 1-click destinations with secondary route guards preserved", () => {
    const items = SUPER_ADMIN_NAV.flatMap((g) => g.items);
    expect(SUPER_ADMIN_NAV.map((g) => g.title)).toEqual([
      "",
      "People & Access",
      "Academics",
      "Credentials & AI",
      "Governance",
    ]);
    expect(items.map((i) => i.label)).toEqual([
      "Dashboard",
      "Users",
      "Approvals",
      "Organizations",
      "Roles & Permissions",
      "Courses & Curriculum",
      "Timetable & Schedules",
      "Attendance",
      "Resources",
      "Certificates & Letters",
      "Research & AI",
      "Reports",
      "Announcements & Alerts",
      "Policies & Audit",
      "Support",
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

    // Restore archived account works
    const restoreRes = await accountsPatch(new Request("http://localhost/api/v1/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore_archived", target: userId, reason: "Re-hired for Spring term" }),
    }));
    expect(restoreRes.status).toBe(200);
    expect(getDemoStore().users.find((u) => u.id === userId)?.accountStatus).toBe("ACTIVE");

    // Permanent deletion preview + mismatch rejection + clean deletion
    const previewRes = await accountsGet(new Request(`http://localhost/api/v1/accounts?deletePreview=${userId}`));
    expect(previewRes.status).toBe(200);
    const previewJson = await previewRes.json();
    expect(previewJson.hasRetainedAcademicHistory).toBe(false);

    const badReauth = await accountsDelete(new Request("http://localhost/api/v1/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: userId, confirmEmail: "faculty.test@accountio.ai", reauthPassword: "WrongPassword123", reason: "Clean up test" }),
    }));
    expect(badReauth.status).toBe(401);

    const badDelete = await accountsDelete(new Request("http://localhost/api/v1/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: userId, confirmEmail: "wrong@accountio.ai", reauthPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!", reason: "Clean up test" }),
    }));
    expect(badDelete.status).toBe(422);

    const okDelete = await accountsDelete(new Request("http://localhost/api/v1/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target: userId, confirmEmail: "faculty.test@accountio.ai", reauthPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!", reason: "Clean up test account" }),
    }));
    expect(okDelete.status).toBe(200);
    expect(getDemoStore().users.some((u) => u.id === userId)).toBe(false);
  });

  it("computes backend dry-run impactPreview and expires temporary permissions automatically", async () => {
    const store = getDemoStore();
    useDemoUser("SUPER_ADMIN");
    const adminUser = store.users.find((u) => u.primaryRole === "ADMIN" && u.accountStatus === "ACTIVE")!;

    const simRes = await simulatePost(new Request("http://localhost/api/v1/permissions/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: adminUser.id,
        organizationId: null,
        proposedOverrides: [{ permissionKey: "courses.publish", organizationId: null, effect: "DENY" }],
      }),
    }));
    expect(simRes.status).toBe(200);
    const simJson = await simRes.json();
    expect(simJson.impactPreview.newlyRevoked).toContain("courses.publish");

    // Expired temporary ALLOW does not grant access
    store.userPermissionOverrides.push({
      userId: adminUser.id,
      permissionKey: "certificates.issue",
      organizationId: null,
      effect: "ALLOW",
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const subject = buildDemoAuthorizationSubject(store, adminUser);
    expect(evaluatePermission(subject, "certificates.issue").allowed).toBe(false);
  });

  it("enforces cross-organization isolation in search and batch permission overrides with explicit DENY precedence", async () => {
    const store = getDemoStore();
    const coordUaf = useDemoUser("ORGANIZATION_COORDINATOR", 0);
    const gcufStudent = store.users.find((u) => u.primaryRole === "STUDENT" && u.organizationId !== coordUaf.organizationId)!;

    // Coordinator search must never return students from another organization
    const coordSearch = await searchGet(new Request(`http://localhost/api/v1/search?q=${encodeURIComponent(gcufStudent.email)}`));
    expect(coordSearch.status).toBe(200);
    expect((await coordSearch.json()).results.some((r: { category: string; title: string }) => r.category === "User" && r.title === gcufStudent.fullName)).toBe(false);

    // Super Admin batch authority save protects owner-only keys & enforces explicit DENY
    useDemoUser("SUPER_ADMIN");
    const adminUser = store.users.find((u) => u.primaryRole === "ADMIN" && u.accountStatus === "ACTIVE")!;

    const protectedAttempt = await overridesPost(new Request("http://localhost/api/v1/permissions/overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_user_batch",
        userId: adminUser.id,
        organizationId: null,
        reason: "Should fail protected permission check",
        changes: [{ permissionKey: "permissions.manage", effect: "ALLOW" }],
      }),
    }));
    expect(protectedAttempt.status).toBe(403);

    const denyBatch = await overridesPost(new Request("http://localhost/api/v1/permissions/overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_user_batch",
        userId: adminUser.id,
        organizationId: null,
        reason: "Restrict course publishing for audit review",
        changes: [{ permissionKey: "courses.publish", effect: "DENY" }],
      }),
    }));
    expect(denyBatch.status).toBe(200);

    const subject = buildDemoAuthorizationSubject(store, adminUser);
    expect(evaluatePermission(subject, "courses.publish").allowed).toBe(false);
    expect(evaluatePermission(subject, "courses.publish").matchedRule).toBe("USER_EXPLICIT_DENY");
  });
});
