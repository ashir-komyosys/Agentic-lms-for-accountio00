import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { checkIntegrationReadiness } from "@/lib/env";
import { appendDemoAuditLog, buildDemoAuthorizationSubject, DEMO_PERMISSION_KEYS, getDemoStore, getDemoUserOrganizationIds } from "@/lib/demo/store";
import type { DemoCustomRole, DemoCustomRoleAssignment } from "@/lib/demo/types";
import { getSupabaseCustomRoles, postSupabaseCustomRoles } from "@/lib/permissions/custom-roles-supabase";
import { evaluatePermission, type AuthorizationSubject } from "@/lib/rbac/engine";

const baseRoles = ["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"] as const;
const protectedPermissions = new Set(["permissions.manage", "policies.manage", "system.settings.manage"]);
const permissionCatalog = DEMO_PERMISSION_KEYS.filter((key) => key !== "*" && !protectedPermissions.has(key));
const permissionSchema = z.string().min(3).max(160).regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
const roleSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(""),
  baseRole: z.enum(baseRoles),
  permissions: z.array(permissionSchema).max(100),
  deniedPermissions: z.array(permissionSchema).max(100),
}).strict();
const reasonSchema = z.string().trim().min(5).max(500);
const uuidSchema = z.string().uuid();
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), role: roleSchema, reason: reasonSchema }),
  z.object({ action: z.literal("update"), roleId: uuidSchema, role: roleSchema, reason: reasonSchema }),
  z.object({ action: z.literal("duplicate"), roleId: uuidSchema, name: z.string().trim().min(3).max(80), reason: reasonSchema }),
  z.object({ action: z.literal("archive"), roleId: uuidSchema, reason: reasonSchema }),
  z.object({ action: z.literal("restore"), roleId: uuidSchema, reason: reasonSchema }),
  z.object({ action: z.literal("preview"), roleId: uuidSchema.nullable().optional(), role: roleSchema, userId: uuidSchema.optional(), organizationId: uuidSchema.optional(), startsAt: z.string().datetime().optional(), expiresAt: z.string().datetime().nullable().optional() }),
  z.object({ action: z.literal("assign"), roleId: uuidSchema, userId: uuidSchema, organizationId: uuidSchema, startsAt: z.string().datetime(), expiresAt: z.string().datetime().nullable().optional(), reason: reasonSchema }),
  z.object({ action: z.literal("revoke"), assignmentId: uuidSchema, reason: reasonSchema }),
]);

async function requireSuperAdmin() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.primaryRole !== "SUPER_ADMIN" || context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  if (context.mode === "supabase" && !checkIntegrationReadiness().supabaseAdminConfigured) {
    return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  }
  return { context, response: null };
}

function roleById(store: ReturnType<typeof getDemoStore>, roleId: string) {
  return store.customRoles.find((role) => role.id === roleId);
}

function roleInputError(input: z.infer<typeof roleSchema>) {
  const combined = [...input.permissions, ...input.deniedPermissions];
  if (new Set(input.permissions).size !== input.permissions.length || new Set(input.deniedPermissions).size !== input.deniedPermissions.length) {
    return "Permission keys must be unique within each decision list.";
  }
  if (new Set(combined).size !== combined.length) return "A permission cannot be both allowed and denied.";
  const unsupported = combined.filter((key) => !permissionCatalog.includes(key));
  if (unsupported.length) return `Unsupported or protected permission key: ${unsupported.join(", ")}.`;
  if (!combined.length) return "Choose at least one allowed or denied permission.";
  return null;
}

function customRoleCode(name: string, id: string) {
  const slug = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 38) || "ROLE";
  return `CUSTOM_${slug}_${id.slice(0, 8).replaceAll("-", "").toUpperCase()}`;
}

function history(store: ReturnType<typeof getDemoStore>, context: NonNullable<Awaited<ReturnType<typeof loadServerAuthContext>>["context"]>, input: {
  role: DemoCustomRole;
  action: DemoStoreAction;
  reason: string;
  details?: Record<string, unknown>;
  assignment?: DemoCustomRoleAssignment;
}) {
  const createdAt = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    customRoleId: input.role.id,
    assignmentId: input.assignment?.id ?? null,
    actorUserId: context.userId,
    targetUserId: input.assignment?.userId ?? null,
    organizationId: input.assignment?.organizationId ?? null,
    action: input.action,
    reason: input.reason,
    details: input.details ?? {},
    createdAt,
  } as const;
  store.customRoleHistory.unshift(row);
  appendDemoAuditLog(store, {
    actorUserId: context.userId,
    actorRole: context.primaryRole,
    organizationId: row.organizationId,
    action: `CUSTOM_ROLE_${input.action}`,
    resourceType: input.assignment ? "custom_role_assignment" : "custom_role",
    resourceId: input.assignment?.id ?? input.role.id,
    details: { roleId: input.role.id, roleName: input.role.name, reason: input.reason, ...(input.details ?? {}) },
  });
  return row;
}

type DemoStoreAction = "CREATED" | "UPDATED" | "DUPLICATED" | "ARCHIVED" | "RESTORED" | "ASSIGNED" | "REVOKED";

function assignmentIsEffective(assignment: DemoCustomRoleAssignment, now = Date.now()) {
  const startsAt = new Date(assignment.startsAt).getTime();
  const expiresAt = assignment.expiresAt ? new Date(assignment.expiresAt).getTime() : null;
  return !assignment.revokedAt && Number.isFinite(startsAt) && startsAt <= now && (expiresAt === null || (Number.isFinite(expiresAt) && expiresAt > now));
}

function userCanReceiveRole(store: ReturnType<typeof getDemoStore>, role: DemoCustomRole, userId: string, organizationId: string) {
  const user = store.users.find((candidate) => candidate.id === userId);
  const organization = store.organizations.find((candidate) => candidate.id === organizationId && candidate.status === "ACTIVE");
  if (!user || !organization) return { valid: false as const, error: "USER_OR_ORGANIZATION_NOT_FOUND" };
  if (user.primaryRole !== role.baseRole) return { valid: false as const, error: "BASE_ROLE_MISMATCH" };
  if (user.accountStatus !== "ACTIVE" || !user.emailVerified) return { valid: false as const, error: "ACCOUNT_NOT_ACTIVE_AND_VERIFIED" };
  if (!getDemoUserOrganizationIds(store, user).includes(organizationId)) return { valid: false as const, error: "ORGANIZATION_SCOPE_MISMATCH" };
  return { valid: true as const, user, organization };
}

function effectiveKeys(subject: AuthorizationSubject, organizationId: string) {
  return permissionCatalog.filter((key) => evaluatePermission(subject, key, { organizationId }).allowed);
}

function compareAccess(before: AuthorizationSubject, after: AuthorizationSubject, organizationId: string) {
  const beforeKeys = new Set(effectiveKeys(before, organizationId));
  const afterKeys = new Set(effectiveKeys(after, organizationId));
  const changes = permissionCatalog.flatMap((permissionKey) => {
    const wasAllowed = beforeKeys.has(permissionKey);
    const isAllowed = afterKeys.has(permissionKey);
    return wasAllowed === isAllowed ? [] : [{ permissionKey, before: wasAllowed, after: isAllowed }];
  });
  return {
    newlyAllowed: changes.filter((item) => item.after).map((item) => item.permissionKey),
    newlyDenied: changes.filter((item) => !item.after).map((item) => item.permissionKey),
    changes,
  };
}

function withCustomRole(subject: AuthorizationSubject, role: Pick<DemoCustomRole, "id" | "name" | "baseRole" | "permissions" | "deniedPermissions">, organizationId: string) {
  const next: AuthorizationSubject = {
    ...subject,
    roleGrants: subject.roleGrants.filter((grant) => grant.customRoleId !== role.id).map((grant) => ({ ...grant, permissions: [...grant.permissions], deniedPermissions: [...(grant.deniedPermissions ?? [])] })),
    activeOrgMemberships: [...subject.activeOrgMemberships],
    organizationPermissions: subject.organizationPermissions.map((item) => ({ ...item })),
    userOverrides: subject.userOverrides.map((item) => ({ ...item })),
  };
  next.roleGrants.push({ roleCode: role.baseRole, roleName: role.name, customRoleId: role.id, organizationId, permissions: [...role.permissions], deniedPermissions: [...role.deniedPermissions] });
  return next;
}

function validateAssignmentWindow(startsAt: string, expiresAt?: string | null) {
  const start = new Date(startsAt).getTime();
  const end = expiresAt ? new Date(expiresAt).getTime() : null;
  if (!Number.isFinite(start) || start > Date.now() + 365 * 24 * 60 * 60 * 1000) return "Assignment start must be within the next 12 months.";
  if (end !== null && (!Number.isFinite(end) || end <= start || end > Date.now() + 3 * 365 * 24 * 60 * 60 * 1000)) return "Assignment expiry must be after its start and within the next 3 years.";
  return null;
}

export async function GET() {
  const { context, response } = await requireSuperAdmin();
  if (response || !context) return response;
  if (context.mode === "supabase") return getSupabaseCustomRoles();
  const store = getDemoStore();
  const organizations = store.organizations.filter((item) => item.status === "ACTIVE").map(({ id, name, shortCode }) => ({ id, name, shortCode }));
  const users = store.users
    .filter((user) => user.primaryRole !== "SUPER_ADMIN" && user.primaryRole !== "CUSTOM" && user.accountStatus === "ACTIVE" && user.emailVerified)
    .map((user) => ({ id: user.id, fullName: user.fullName, email: user.email, primaryRole: user.primaryRole, organizationIds: getDemoUserOrganizationIds(store, user) }))
    .filter((user) => user.organizationIds.length > 0);
  const assignments = store.customRoleAssignments.map((assignment) => {
    const role = roleById(store, assignment.customRoleId);
    const user = store.users.find((candidate) => candidate.id === assignment.userId);
    const organization = store.organizations.find((candidate) => candidate.id === assignment.organizationId);
    const state = assignment.revokedAt ? "REVOKED" : assignmentIsEffective(assignment) ? "ACTIVE" : new Date(assignment.startsAt).getTime() > Date.now() ? "SCHEDULED" : assignment.expiresAt && new Date(assignment.expiresAt).getTime() <= Date.now() ? "EXPIRED" : "INACTIVE";
    return { ...assignment, roleName: role?.name ?? "Removed custom role", baseRole: role?.baseRole ?? null, userName: user?.fullName ?? "Unknown user", userEmail: user?.email ?? "", organizationName: organization?.name ?? "Unknown organization", state };
  }).sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  const roleSummaries = store.customRoles.map((role) => ({
    ...role,
    assignmentCount: store.customRoleAssignments.filter((assignment) => assignment.customRoleId === role.id && assignmentIsEffective(assignment)).length,
    totalAssignmentCount: store.customRoleAssignments.filter((assignment) => assignment.customRoleId === role.id).length,
  })).sort((a, b) => Number(a.isArchived) - Number(b.isArchived) || a.name.localeCompare(b.name));
  return NextResponse.json({
    roles: roleSummaries,
    assignments,
    users,
    organizations,
    baseRoles,
    permissionCatalog,
    history: store.customRoleHistory.slice(0, 200),
    simulated: true,
  });
}

export async function POST(request: Request) {
  const { context, response } = await requireSuperAdmin();
  if (response || !context) return response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const store = getDemoStore();

  if ("role" in input) {
    const invalid = roleInputError(input.role);
    if (invalid) return NextResponse.json({ error: "INVALID_ROLE_CONFIGURATION", message: invalid }, { status: 422 });
  }
  if (context.mode === "supabase") return postSupabaseCustomRoles(context, input);

  if (input.action === "preview") {
    if (input.userId) {
      if (!input.roleId) return NextResponse.json({ error: "VALIDATION_ERROR", message: "Select an existing role before previewing an assignment." }, { status: 400 });
      const role = roleById(store, input.roleId);
      if (!role || role.isArchived) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
      const targetOrganizationId = input.organizationId;
      if (!targetOrganizationId) return NextResponse.json({ error: "ORGANIZATION_REQUIRED" }, { status: 400 });
      const target = userCanReceiveRole(store, role, input.userId, targetOrganizationId);
      if (!target.valid) return NextResponse.json({ error: target.error }, { status: target.error === "USER_OR_ORGANIZATION_NOT_FOUND" ? 404 : 422 });
      const duplicate = store.customRoleAssignments.some((assignment) => assignment.customRoleId === role.id && assignment.userId === input.userId && assignment.organizationId === targetOrganizationId && !assignment.revokedAt && (!assignment.expiresAt || new Date(assignment.expiresAt).getTime() > Date.now()));
      if (duplicate) return NextResponse.json({ error: "ACTIVE_ASSIGNMENT_EXISTS" }, { status: 409 });
      const windowError = input.startsAt ? validateAssignmentWindow(input.startsAt, input.expiresAt) : null;
      if (windowError) return NextResponse.json({ error: "INVALID_ASSIGNMENT_WINDOW", message: windowError }, { status: 422 });
      const before = buildDemoAuthorizationSubject(store, target.user);
      const after = input.startsAt && new Date(input.startsAt).getTime() <= Date.now()
        ? withCustomRole(before, role, targetOrganizationId)
        : before;
      const diff = compareAccess(before, after, targetOrganizationId);
      return NextResponse.json({
        preview: { kind: "ASSIGNMENT", userId: target.user.id, userName: target.user.fullName, roleName: role.name, organizationId: targetOrganizationId, startsAt: input.startsAt ?? new Date().toISOString(), expiresAt: input.expiresAt ?? null, scheduled: Boolean(input.startsAt && new Date(input.startsAt).getTime() > Date.now()), effectiveBefore: effectiveKeys(before, targetOrganizationId), effectiveAfter: effectiveKeys(after, targetOrganizationId), ...diff },
        simulated: true,
      });
    }

    if (!input.roleId) return NextResponse.json({ preview: { kind: "ROLE_DEFINITION", activeAssignments: 0, affectedUsers: 0, changes: [] }, simulated: true });
    const role = roleById(store, input.roleId);
    if (!role || role.isArchived) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    const activeAssignments = store.customRoleAssignments.filter((assignment) => assignment.customRoleId === role.id && assignmentIsEffective(assignment));
    if (input.role.baseRole !== role.baseRole && store.customRoleAssignments.some((assignment) => assignment.customRoleId === role.id && !assignment.revokedAt)) {
      return NextResponse.json({ error: "BASE_ROLE_IN_USE", message: "Duplicate the role to change its base role while assignments exist." }, { status: 409 });
    }
    const impacts = activeAssignments.flatMap((assignment) => {
      const user = store.users.find((candidate) => candidate.id === assignment.userId);
      if (!user) return [];
      const before = buildDemoAuthorizationSubject(store, user);
      const after = withCustomRole(before, { id: role.id, name: input.role.name, baseRole: input.role.baseRole, permissions: input.role.permissions, deniedPermissions: input.role.deniedPermissions }, assignment.organizationId);
      const diff = compareAccess(before, after, assignment.organizationId);
      return diff.changes.length ? [{ userId: user.id, fullName: user.fullName, organizationId: assignment.organizationId, ...diff }] : [];
    });
    return NextResponse.json({ preview: { kind: "ROLE_UPDATE", activeAssignments: activeAssignments.length, affectedUsers: new Set(impacts.map((item) => item.userId)).size, changedPermissionDecisions: impacts.reduce((count, item) => count + item.changes.length, 0), impacts: impacts.slice(0, 40) }, simulated: true });
  }

  if (input.action === "create") {
    if (store.customRoles.some((role) => !role.isArchived && role.name.toLocaleLowerCase() === input.role.name.toLocaleLowerCase())) return NextResponse.json({ error: "ROLE_NAME_EXISTS" }, { status: 409 });
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const role: DemoCustomRole = { id, code: customRoleCode(input.role.name, id), ...input.role, isArchived: false, archivedAt: null, createdBy: context.userId, createdAt: now, updatedAt: now };
    store.customRoles.unshift(role);
    history(store, context, { role, action: "CREATED", reason: input.reason, details: { baseRole: role.baseRole, permissions: role.permissions, deniedPermissions: role.deniedPermissions } });
    return NextResponse.json({ role, simulated: true }, { status: 201 });
  }

  if (input.action === "update") {
    const role = roleById(store, input.roleId);
    if (!role || role.isArchived) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    if (input.role.baseRole !== role.baseRole && store.customRoleAssignments.some((assignment) => assignment.customRoleId === role.id && !assignment.revokedAt)) return NextResponse.json({ error: "BASE_ROLE_IN_USE", message: "Duplicate the role to change its base role while assignments exist." }, { status: 409 });
    if (store.customRoles.some((other) => other.id !== role.id && !other.isArchived && other.name.toLocaleLowerCase() === input.role.name.toLocaleLowerCase())) return NextResponse.json({ error: "ROLE_NAME_EXISTS" }, { status: 409 });
    const before = { name: role.name, description: role.description, baseRole: role.baseRole, permissions: [...role.permissions], deniedPermissions: [...role.deniedPermissions] };
    Object.assign(role, input.role, { updatedAt: new Date().toISOString() });
    history(store, context, { role, action: "UPDATED", reason: input.reason, details: { before, after: { name: role.name, description: role.description, baseRole: role.baseRole, permissions: role.permissions, deniedPermissions: role.deniedPermissions } } });
    return NextResponse.json({ role, simulated: true });
  }

  if (input.action === "duplicate") {
    const source = roleById(store, input.roleId);
    if (!source || source.isArchived) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    if (store.customRoles.some((role) => !role.isArchived && role.name.toLocaleLowerCase() === input.name.toLocaleLowerCase())) return NextResponse.json({ error: "ROLE_NAME_EXISTS" }, { status: 409 });
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const role: DemoCustomRole = { ...source, id, code: customRoleCode(input.name, id), name: input.name, permissions: [...source.permissions], deniedPermissions: [...source.deniedPermissions], isArchived: false, archivedAt: null, createdBy: context.userId, createdAt: now, updatedAt: now };
    store.customRoles.unshift(role);
    history(store, context, { role, action: "DUPLICATED", reason: input.reason, details: { sourceRoleId: source.id, sourceRoleName: source.name } });
    return NextResponse.json({ role, simulated: true }, { status: 201 });
  }

  if (input.action === "archive" || input.action === "restore") {
    const role = roleById(store, input.roleId);
    if (!role) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    if (input.action === "archive" && role.isArchived) return NextResponse.json({ error: "ROLE_ALREADY_ARCHIVED" }, { status: 409 });
    if (input.action === "restore" && !role.isArchived) return NextResponse.json({ error: "ROLE_NOT_ARCHIVED" }, { status: 409 });
    if (input.action === "restore" && store.customRoles.some((other) => other.id !== role.id && !other.isArchived && other.name.toLocaleLowerCase() === role.name.toLocaleLowerCase())) return NextResponse.json({ error: "ROLE_NAME_EXISTS" }, { status: 409 });
    const now = new Date().toISOString();
    if (input.action === "archive") {
      role.isArchived = true;
      role.archivedAt = now;
      for (const assignment of store.customRoleAssignments.filter((candidate) => candidate.customRoleId === role.id && !candidate.revokedAt)) {
        assignment.revokedAt = now;
        assignment.revokedBy = context.userId;
        assignment.revocationReason = `Role archived: ${input.reason}`;
        history(store, context, { role, assignment, action: "REVOKED", reason: assignment.revocationReason, details: { cause: "ROLE_ARCHIVED" } });
      }
      history(store, context, { role, action: "ARCHIVED", reason: input.reason, details: { revokedAssignments: store.customRoleAssignments.filter((item) => item.customRoleId === role.id && item.revokedAt === now).length } });
    } else {
      role.isArchived = false;
      role.archivedAt = null;
      history(store, context, { role, action: "RESTORED", reason: input.reason, details: { assignmentsRemainRevoked: true } });
    }
    role.updatedAt = now;
    return NextResponse.json({ role, simulated: true });
  }

  if (input.action === "assign") {
    const role = roleById(store, input.roleId);
    if (!role || role.isArchived) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    const target = userCanReceiveRole(store, role, input.userId, input.organizationId);
    if (!target.valid) return NextResponse.json({ error: target.error }, { status: target.error === "USER_OR_ORGANIZATION_NOT_FOUND" ? 404 : 422 });
    const windowError = validateAssignmentWindow(input.startsAt, input.expiresAt);
    if (windowError) return NextResponse.json({ error: "INVALID_ASSIGNMENT_WINDOW", message: windowError }, { status: 422 });
    const duplicate = store.customRoleAssignments.some((assignment) => assignment.customRoleId === role.id && assignment.userId === input.userId && assignment.organizationId === input.organizationId && !assignment.revokedAt && (!assignment.expiresAt || new Date(assignment.expiresAt).getTime() > Date.now()));
    if (duplicate) return NextResponse.json({ error: "ACTIVE_ASSIGNMENT_EXISTS" }, { status: 409 });
    const assignment: DemoCustomRoleAssignment = { id: crypto.randomUUID(), customRoleId: role.id, userId: target.user.id, organizationId: target.organization.id, assignedBy: context.userId, startsAt: input.startsAt, expiresAt: input.expiresAt ?? null, reason: input.reason, assignedAt: new Date().toISOString(), revokedAt: null, revokedBy: null, revocationReason: null };
    store.customRoleAssignments.unshift(assignment);
    history(store, context, { role, assignment, action: "ASSIGNED", reason: input.reason, details: { startsAt: assignment.startsAt, expiresAt: assignment.expiresAt } });
    return NextResponse.json({ assignment, simulated: true }, { status: 201 });
  }

  const assignment = store.customRoleAssignments.find((candidate) => candidate.id === input.assignmentId);
  if (!assignment) return NextResponse.json({ error: "ASSIGNMENT_NOT_FOUND" }, { status: 404 });
  if (assignment.revokedAt) return NextResponse.json({ error: "ASSIGNMENT_ALREADY_REVOKED" }, { status: 409 });
  const role = roleById(store, assignment.customRoleId);
  if (!role) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
  const now = new Date().toISOString();
  assignment.revokedAt = now;
  assignment.revokedBy = context.userId;
  assignment.revocationReason = input.reason;
  history(store, context, { role, assignment, action: "REVOKED", reason: input.reason, details: {} });
  return NextResponse.json({ assignment, simulated: true });
}
