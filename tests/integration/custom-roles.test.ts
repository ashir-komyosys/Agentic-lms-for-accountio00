import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerAuthContext } from "@/lib/auth/session";
import { buildDemoAuthorizationSubject, getDemoAssignedCustomRoles, getDemoStore, resetDemoStore } from "@/lib/demo/store";

const { loadContext } = vi.hoisted(() => ({ loadContext: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, loadServerAuthContext: loadContext };
});

import { GET as customRolesGet, POST as customRolesPost } from "@/app/api/v1/permissions/custom-roles/route";
import { GET as authSessionGet } from "@/app/api/v1/auth/session/route";
import { evaluatePermission } from "@/lib/rbac/engine";

const SUPER_ADMIN_ID = "22222222-2222-4222-8222-222222222201";
const UAF_ID = "11111111-1111-4111-8111-111111111101";

function useDemoContext(userId = SUPER_ADMIN_ID) {
  const store = getDemoStore();
  const user = store.users.find((item) => item.id === userId)!;
  const subject = buildDemoAuthorizationSubject(store, user);
  const context: ServerAuthContext = {
    mode: "demo_mock", userId: user.id, email: user.email, fullName: user.fullName,
    primaryRole: user.primaryRole, accountStatus: subject.accountStatus,
    emailVerified: user.emailVerified, mfaEnabled: false, preferredTheme: "light", preferredLocale: "en",
    assignedRoles: [{ roleCode: user.primaryRole, roleName: user.primaryRole, organizationId: user.organizationId, organizationName: null }, ...getDemoAssignedCustomRoles(store, user)],
    subject,
  };
  loadContext.mockResolvedValue({ context, errorCode: null });
  return store;
}

function request(body: unknown) {
  return new Request("http://localhost/api/v1/permissions/custom-roles", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

async function createStudentRole() {
  const response = await customRolesPost(request({
    action: "create",
    role: { name: "Student Attendance Assistant", description: "Demo scoped role", baseRole: "STUDENT", permissions: ["attendance.start"], deniedPermissions: [] },
    reason: "Create a scoped role for review.",
  }));
  expect(response.status).toBe(201);
  return (await response.json()).role as { id: string; name: string };
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ENABLE_MOCK_DATA", "true");
  resetDemoStore();
  loadContext.mockReset();
});

describe("named custom-role governance", () => {
  it("restricts role management to active verified Super Admin demo sessions", async () => {
    const store = getDemoStore();
    const teacher = store.users.find((user) => user.primaryRole === "TEACHER")!;
    useDemoContext(teacher.id);
    expect((await customRolesGet()).status).toBe(403);
    expect((await customRolesPost(request({ action: "archive", roleId: "33333333-3333-4333-8333-333333330001", reason: "Not authorized." }))).status).toBe(403);
  });

  it("rejects protected primary roles and governance permissions", async () => {
    useDemoContext();
    const protectedRole = await customRolesPost(request({ action: "create", role: { name: "Owner Clone", description: "", baseRole: "SUPER_ADMIN", permissions: ["reports.export"], deniedPermissions: [] }, reason: "Invalid role request." }));
    expect(protectedRole.status).toBe(400);
    const protectedPermission = await customRolesPost(request({ action: "create", role: { name: "Policy Manager", description: "", baseRole: "TEACHER", permissions: ["policies.manage"], deniedPermissions: [] }, reason: "Invalid permission grant." }));
    expect(protectedPermission.status).toBe(422);
  });

  it("creates and assigns a named role within the user's organization and exposes it through effective RBAC", async () => {
    const store = useDemoContext();
    const role = await createStudentRole();
    const student = store.users.find((user) => user.primaryRole === "STUDENT" && user.organizationId === UAF_ID && user.accountStatus === "ACTIVE")!;
    const assignmentResponse = await customRolesPost(request({ action: "assign", roleId: role.id, userId: student.id, organizationId: UAF_ID, startsAt: new Date(Date.now() - 60_000).toISOString(), expiresAt: null, reason: "Enable a scoped pilot capability." }));
    expect(assignmentResponse.status).toBe(201);

    const subject = buildDemoAuthorizationSubject(store, student);
    expect(evaluatePermission(subject, "attendance.start", { organizationId: UAF_ID }).allowed).toBe(true);
    expect(evaluatePermission(subject, "attendance.start", { organizationId: "11111111-1111-4111-8111-111111111102" }).allowed).toBe(false);
    expect(getDemoAssignedCustomRoles(store, student)).toEqual([expect.objectContaining({ roleCode: "STUDENT", roleName: role.name, organizationId: UAF_ID })]);

    useDemoContext(student.id);
    const session = await (await authSessionGet()).json();
    expect(session.user.assignedRoles).toContainEqual(expect.objectContaining({ roleName: role.name, organizationId: UAF_ID }));
    expect(session.effectivePermissions).toContain("attendance.start");
  });

  it("previews updates, applies explicit denials, revokes on archive, and restores without resurrecting assignments", async () => {
    const store = useDemoContext();
    const role = await createStudentRole();
    const student = store.users.find((user) => user.primaryRole === "STUDENT" && user.organizationId === UAF_ID && user.accountStatus === "ACTIVE")!;
    const assigned = await customRolesPost(request({ action: "assign", roleId: role.id, userId: student.id, organizationId: UAF_ID, startsAt: new Date(Date.now() - 60_000).toISOString(), expiresAt: null, reason: "Enable a scoped pilot capability." }));
    const assignment = (await assigned.json()).assignment;

    const revised = { name: role.name, description: "Reviewed role", baseRole: "STUDENT", permissions: ["attendance.start"], deniedPermissions: ["reports.export"] };
    const previewResponse = await customRolesPost(request({ action: "preview", roleId: role.id, role: revised }));
    const preview = (await previewResponse.json()).preview;
    expect(preview.affectedUsers).toBe(1);
    expect(preview.impacts[0].changes).toContainEqual({ permissionKey: "reports.export", before: true, after: false });
    expect(store.customRoles[0].deniedPermissions).toEqual([]);

    const update = await customRolesPost(request({ action: "update", roleId: role.id, role: revised, reason: "Narrow report export during review." }));
    expect(update.status).toBe(200);
    const updatedSubject = buildDemoAuthorizationSubject(store, student);
    expect(evaluatePermission(updatedSubject, "reports.export", { organizationId: UAF_ID }).allowed).toBe(false);

    const archive = await customRolesPost(request({ action: "archive", roleId: role.id, reason: "End the pilot access window." }));
    expect(archive.status).toBe(200);
    expect(store.customRoleAssignments.find((item) => item.id === assignment.id)?.revokedAt).toBeTruthy();
    expect(evaluatePermission(buildDemoAuthorizationSubject(store, student), "attendance.start", { organizationId: UAF_ID }).allowed).toBe(false);
    expect(store.customRoleHistory.some((entry) => entry.action === "REVOKED" && entry.assignmentId === assignment.id)).toBe(true);

    expect((await customRolesPost(request({ action: "restore", roleId: role.id, reason: "Restore the reusable role definition." }))).status).toBe(200);
    expect(evaluatePermission(buildDemoAuthorizationSubject(store, student), "attendance.start", { organizationId: UAF_ID }).allowed).toBe(false);
    expect(store.customRoleHistory.some((entry) => entry.action === "RESTORED" && entry.customRoleId === role.id)).toBe(true);
  });

  it("supports scheduled grants and prevents base-role mismatch, duplicate active grants and cross-organization assignment", async () => {
    const store = useDemoContext();
    const role = await createStudentRole();
    const student = store.users.find((user) => user.primaryRole === "STUDENT" && user.organizationId === UAF_ID && user.accountStatus === "ACTIVE")!;
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const response = await customRolesPost(request({ action: "assign", roleId: role.id, userId: student.id, organizationId: UAF_ID, startsAt: future, expiresAt: null, reason: "Schedule the approved access start." }));
    expect(response.status).toBe(201);
    expect(evaluatePermission(buildDemoAuthorizationSubject(store, student), "attendance.start", { organizationId: UAF_ID }).allowed).toBe(false);
    expect(getDemoAssignedCustomRoles(store, student)).toHaveLength(0);

    expect((await customRolesPost(request({ action: "assign", roleId: role.id, userId: student.id, organizationId: UAF_ID, startsAt: future, expiresAt: null, reason: "Attempt a duplicate grant." }))).status).toBe(409);
    expect((await customRolesPost(request({ action: "assign", roleId: role.id, userId: student.id, organizationId: "11111111-1111-4111-8111-111111111102", startsAt: future, expiresAt: null, reason: "Attempt a cross-tenant grant." }))).status).toBe(422);
    const teacher = store.users.find((user) => user.primaryRole === "TEACHER")!;
    expect((await customRolesPost(request({ action: "assign", roleId: role.id, userId: teacher.id, organizationId: UAF_ID, startsAt: future, expiresAt: null, reason: "Attempt a base-role mismatch." }))).status).toBe(422);

    const scheduledAssignment = (await response.json()).assignment;
    expect((await customRolesPost(request({ action: "revoke", assignmentId: scheduledAssignment.id, reason: "Cancel the scheduled grant." }))).status).toBe(200);
    const expiring = await customRolesPost(request({ action: "assign", roleId: role.id, userId: student.id, organizationId: UAF_ID, startsAt: new Date(Date.now() - 60_000).toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(), reason: "Grant short-lived access." }));
    expect(expiring.status).toBe(201);
    const expiringAssignment = (await expiring.json()).assignment;
    const stored = store.customRoleAssignments.find((item) => item.id === expiringAssignment.id)!;
    stored.expiresAt = new Date(Date.now() - 1_000).toISOString();
    expect(evaluatePermission(buildDemoAuthorizationSubject(store, student), "attendance.start", { organizationId: UAF_ID }).allowed).toBe(false);
    expect(getDemoAssignedCustomRoles(store, student)).toHaveLength(0);
  });

  it("duplicates a definition without carrying its user assignments", async () => {
    useDemoContext();
    const role = await createStudentRole();
    const duplicate = await customRolesPost(request({ action: "duplicate", roleId: role.id, name: "Student Attendance Assistant Copy", reason: "Create a separate reviewed variant." }));
    expect(duplicate.status).toBe(201);
    const result = await duplicate.json();
    expect(result.role.id).not.toBe(role.id);
    expect(result.role.permissions).toEqual(["attendance.start"]);
    expect(result.role.assignmentCount).toBeUndefined();
    expect(getDemoStore().customRoleAssignments).toHaveLength(0);
  });
});
