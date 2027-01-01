import { beforeEach, describe, expect, it, vi } from "vitest";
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

import { POST as accountsPost, PATCH as accountsPatch, DELETE as accountsDelete } from "@/app/api/v1/accounts/route";
import { POST as bulkDeletePost } from "@/app/api/v1/accounts/bulk-delete/route";
import { POST as orgsPost, PATCH as orgsPatch, DELETE as orgsDelete } from "@/app/api/v1/organizations/route";
import { POST as overridesPost } from "@/app/api/v1/permissions/overrides/route";
import { POST as roleOverridesPost } from "@/app/api/v1/permissions/roles/route";

function useDemoUser(role: "SUPER_ADMIN" | "ADMIN") {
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
    assignedRoles: [{
      roleCode: user.primaryRole,
      roleName: user.primaryRole,
      organizationId: null,
      organizationName: null,
    }],
    subject: buildDemoAuthorizationSubject(store, user),
  };
  return user;
}

describe("Super Admin -> Admin delegated authorities", () => {
  beforeEach(() => {
    resetDemoStore();
    activeContext = null;
  });

  it("blocks standard Admin from user delete, bulk delete, org delete, and permission changes", async () => {
    const store = getDemoStore();
    const student = store.users.find((u) => u.primaryRole === "STUDENT")!;
    useDemoUser("ADMIN");

    const delUserRes = await accountsDelete(new Request("http://localhost/api/v1/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: student.id,
        confirmEmail: student.email,
        reauthPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!",
        reason: "Unauthorized delete test",
      }),
    }));
    expect(delUserRes.status).toBe(403);

    const bulkRes = await bulkDeletePost(new Request("http://localhost/api/v1/accounts/bulk-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targets: [student.id],
        confirmPhrase: "DELETE 1 USER",
        reauthPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!",
        reason: "Unauthorized bulk delete test",
      }),
    }));
    expect(bulkRes.status).toBe(403);

    const orgDelRes = await orgsDelete(new Request("http://localhost/api/v1/organizations", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: store.organizations[0]!.id }),
    }));
    expect(orgDelRes.status).toBe(403);

    const selfGrantRes = await roleOverridesPost(new Request("http://localhost/api/v1/permissions/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roleCode: "ADMIN",
        organizationId: null,
        permissionKey: "users.delete",
        effect: "ALLOW",
        reason: "Admin trying to escalate itself",
      }),
    }));
    expect(selfGrantRes.status).toBe(403);
  });

  it("allows Admin to exercise delegated user/org authorities while blocking self-escalation and SUPER_ADMIN targets", async () => {
    const store = getDemoStore();
    const superAdmin = useDemoUser("SUPER_ADMIN");
    const admin = store.users.find((u) => u.primaryRole === "ADMIN")!;

    // Super Admin grants users.manage, users.delete, organizations.create, organizations.manage, organizations.delete to Admin
    const grantRes = await overridesPost(new Request("http://localhost/api/v1/permissions/overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_user_batch",
        userId: admin.id,
        organizationId: null,
        previousVersion: null,
        reason: "Delegate full operational authorities to Admin",
        changes: [
          { permissionKey: "users.manage", effect: "ALLOW" },
          { permissionKey: "users.delete", effect: "ALLOW" },
          { permissionKey: "organizations.create", effect: "ALLOW" },
          { permissionKey: "organizations.manage", effect: "ALLOW" },
          { permissionKey: "organizations.delete", effect: "ALLOW" },
        ],
      }),
    }));
    expect(grantRes.status).toBe(200);

    // Switch to Admin with refreshed subject
    useDemoUser("ADMIN");

    // 1. Admin still cannot change authorities or touch Super Admin
    const selfOverrideRes = await overridesPost(new Request("http://localhost/api/v1/permissions/overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_user_batch",
        userId: admin.id,
        organizationId: null,
        previousVersion: null,
        reason: "Admin cannot edit overrides",
        changes: [{ permissionKey: "admins.manage", effect: "ALLOW" }],
      }),
    }));
    expect(selfOverrideRes.status).toBe(403);

    const deleteOwnerRes = await accountsDelete(new Request("http://localhost/api/v1/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: superAdmin.id,
        confirmEmail: superAdmin.email,
        reauthPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!",
        reason: "Attempt to delete Super Admin",
      }),
    }));
    expect(deleteOwnerRes.status).toBe(403);

    // 2. Admin can create, archive, and permanently delete a non-owner user
    const createUserRes = await accountsPost(new Request("http://localhost/api/v1/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_user",
        fullName: "Delegated Teacher",
        email: "delegated.teacher@example.com",
        role: "TEACHER",
      }),
    }));
    expect(createUserRes.status).toBe(201);
    const createdUser = await createUserRes.json();

    const archiveRes = await accountsPatch(new Request("http://localhost/api/v1/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "archive",
        target: createdUser.userId,
        reason: "Testing delegated archive",
      }),
    }));
    expect(archiveRes.status).toBe(200);

    const delUserRes = await accountsDelete(new Request("http://localhost/api/v1/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: createdUser.userId,
        confirmEmail: "delegated.teacher@example.com",
        reauthPassword: process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!",
        reason: "Testing delegated delete",
      }),
    }));
    expect(delUserRes.status).toBe(200);

    // 3. Admin can create, archive, and permanently delete an unused organization
    const createOrgRes = await orgsPost(new Request("http://localhost/api/v1/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Delegated Test Institute",
        shortCode: "DTI",
        organizationType: "INSTITUTE",
        city: "Lahore",
      }),
    }));
    expect(createOrgRes.status).toBe(201);
    const { organization } = await createOrgRes.json();

    const archiveOrgRes = await orgsPatch(new Request("http://localhost/api/v1/organizations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: organization.id, status: "ARCHIVED" }),
    }));
    expect(archiveOrgRes.status).toBe(200);

    const delOrgRes = await orgsDelete(new Request("http://localhost/api/v1/organizations", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: organization.id }),
    }));
    expect(delOrgRes.status).toBe(200);
  });
});
