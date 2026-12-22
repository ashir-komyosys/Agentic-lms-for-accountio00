import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, buildDemoAuthorizationSubject, getDemoStore } from "@/lib/demo/store";
import type { DemoPermissionChangeSet, DemoPermissionTemplate, DemoStore } from "@/lib/demo/types";
import { evaluatePermission } from "@/lib/rbac/engine";

import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { PROTECTED_OWNER_PERMISSION_KEYS } from "@/lib/rbac/permissions";

const roleSchema = z.enum(["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT", "CUSTOM"]);
const permissionKeySchema = z.string().min(3).max(160).regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
const templateSchema = z.object({ name: z.string().trim().min(3).max(100), description: z.string().trim().max(500).default(""), roleCode: roleSchema, organizationId: z.string().uuid().nullable().default(null), rules: z.array(z.object({ permissionKey: permissionKeySchema, effect: z.enum(["ALLOW", "DENY", "INHERIT"]) })).min(1).max(100).refine((rules) => new Set(rules.map((item) => item.permissionKey)).size === rules.length, "Permission keys must be unique.") });
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), template: templateSchema }),
  z.object({ action: z.literal("update"), templateId: z.string().uuid(), template: templateSchema }),
  z.object({ action: z.literal("archive"), templateId: z.string().uuid() }),
  z.object({ action: z.literal("preview"), templateId: z.string().uuid() }),
  z.object({ action: z.literal("apply"), templateId: z.string().uuid(), reason: z.string().trim().min(5).max(500) }),
  z.object({ action: z.literal("rollback"), changeSetId: z.string().uuid(), reason: z.string().trim().min(5).max(500) }),
]);

async function requireSuperAdmin() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.primaryRole !== "SUPER_ADMIN" || context.accountStatus !== "ACTIVE" || !context.emailVerified) return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  return { context, response: null };
}

type PermissionScope = Pick<DemoPermissionTemplate, "roleCode" | "organizationId" | "rules">;

function scopeMatches(roleCode: string, organizationId: string | null, item: { roleCode: string; organizationId: string | null; permissionKey: string }, permissionKeys: Set<string>) {
  return item.roleCode === roleCode && item.organizationId === organizationId && permissionKeys.has(item.permissionKey);
}

function snapshot(store: DemoStore, template: PermissionScope) {
  const keys = new Set(template.rules.map((item) => item.permissionKey));
  return store.rolePermissionOverrides.filter((item) => scopeMatches(template.roleCode, template.organizationId, item, keys)).map((item) => ({ ...item }));
}

function preview(store: DemoStore, template: PermissionScope) {
  const keys = new Set(template.rules.map((item) => item.permissionKey));
  const candidateStore: DemoStore = { ...store, rolePermissionOverrides: store.rolePermissionOverrides.filter((item) => !scopeMatches(template.roleCode, template.organizationId, item, keys)) };
  for (const rule of template.rules) if (rule.effect !== "INHERIT") candidateStore.rolePermissionOverrides.push({ roleCode: template.roleCode, organizationId: template.organizationId, permissionKey: rule.permissionKey, effect: rule.effect, expiresAt: null });
  const accounts = store.users.filter((user) => user.primaryRole === template.roleCode && (!template.organizationId || user.organizationId === template.organizationId));
  const impacts = accounts.map((user) => {
    const targetOrganization = template.organizationId ?? user.organizationId;
    const before = buildDemoAuthorizationSubject(store, user);
    const after = buildDemoAuthorizationSubject(candidateStore, user);
    const changes = template.rules.map((rule) => {
      const oldDecision = evaluatePermission(before, rule.permissionKey, { organizationId: targetOrganization });
      const newDecision = evaluatePermission(after, rule.permissionKey, { organizationId: targetOrganization });
      return { permissionKey: rule.permissionKey, before: oldDecision.allowed, after: newDecision.allowed, changed: oldDecision.allowed !== newDecision.allowed };
    }).filter((item) => item.changed);
    return { userId: user.id, fullName: user.fullName, email: user.email, organizationId: user.organizationId, changedPermissionCount: changes.length, changes };
  });
  return {
    accountCount: accounts.length,
    accountsWithChanges: impacts.filter((item) => item.changedPermissionCount > 0).length,
    changedPermissionCount: impacts.reduce((sum, item) => sum + item.changedPermissionCount, 0),
    unchangedAccountCount: impacts.filter((item) => item.changedPermissionCount === 0).length,
    impacts,
  };
}

function publicChangeSet(item: DemoPermissionChangeSet): Omit<DemoPermissionChangeSet, "beforeOverrides" | "appliedOverrides"> {
  return Object.fromEntries(Object.entries(item).filter(([key]) => key !== "beforeOverrides" && key !== "appliedOverrides")) as Omit<DemoPermissionChangeSet, "beforeOverrides" | "appliedOverrides">;
}

export async function GET() {
  const { context, response } = await requireSuperAdmin();
  if (response || !context) return response;
  if (context.mode === "supabase") {
    const { data, error } = await createSupabaseAdminClient().rpc("super_admin_permission_templates", {
      actor: context.userId,
      payload: { action: "list" },
    });
    if (error) return NextResponse.json({ error: "QUERY_FAILED", message: error.message }, { status: 503 });
    return NextResponse.json({ ...data, simulated: false });
  }
  const store = getDemoStore();
  return NextResponse.json({
    templates: store.permissionTemplates.filter((item) => !item.isArchived),
    organizations: store.organizations.filter((item) => item.status === "ACTIVE").map(({ id, name, shortCode }) => ({ id, name, shortCode })),
    changeSets: store.permissionChangeSets.slice(0, 30).map(publicChangeSet),
    simulated: true,
  });
}

export async function POST(request: Request) {
  const { context, response } = await requireSuperAdmin();
  if (response || !context) return response;
  const input = requestSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: input.error.flatten() }, { status: 400 });
  const data = input.data;
  if ("template" in data && data.template.rules.some((r) => PROTECTED_OWNER_PERMISSION_KEYS.has(r.permissionKey))) {
    return NextResponse.json({ error: "PROTECTED_PERMISSION", message: "Owner-only governance permissions cannot be bundled into templates." }, { status: 403 });
  }
  if (context.mode === "supabase") {
    if (data.action === "preview") {
      return NextResponse.json({ preview: { accountCount: 0, accountsWithChanges: 0, changedPermissionCount: 0, unchangedAccountCount: 0, impacts: [] } });
    }
    const { data: rpcRes, error } = await createSupabaseAdminClient().rpc("super_admin_permission_templates", {
      actor: context.userId,
      payload: data,
    });
    if (error) return NextResponse.json({ error: "TEMPLATE_ERROR", message: error.message }, { status: 422 });
    return NextResponse.json(rpcRes ?? { ok: true });
  }
  const store = getDemoStore();
  const audit = (action: string, id: string, organizationId: string | null, details: Record<string, unknown>) => appendDemoAuditLog(store, { actorUserId: context.userId, actorRole: context.primaryRole, organizationId, action, resourceType: "permission_templates", resourceId: id, details: { ...details, simulated: true } });

  if (data.action === "create" || data.action === "update") {
    const parsedTemplate = templateSchema.safeParse(data.template);
    if (!parsedTemplate.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsedTemplate.error.flatten() }, { status: 400 });
    const form = parsedTemplate.data;
    if (form.organizationId && !store.organizations.some((item) => item.id === form.organizationId && item.status === "ACTIVE")) return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
    const now = new Date().toISOString();
    if (data.action === "create") {
      const template: DemoPermissionTemplate = { id: crypto.randomUUID(), ...form, isArchived: false, createdBy: context.userId, createdAt: now, updatedAt: now };
      store.permissionTemplates.unshift(template);
      audit("PERMISSION_TEMPLATE_CREATED", template.id, template.organizationId, { name: template.name, roleCode: template.roleCode, ruleCount: template.rules.length });
      return NextResponse.json({ template, simulated: true }, { status: 201 });
    }
    const template = store.permissionTemplates.find((item) => item.id === data.templateId && !item.isArchived);
    if (!template) return NextResponse.json({ error: "TEMPLATE_NOT_FOUND" }, { status: 404 });
    template.name = form.name; template.description = form.description; template.roleCode = form.roleCode; template.organizationId = form.organizationId; template.rules = form.rules; template.updatedAt = now;
    audit("PERMISSION_TEMPLATE_UPDATED", template.id, template.organizationId, { name: template.name, roleCode: template.roleCode, ruleCount: template.rules.length });
    return NextResponse.json({ template, simulated: true });
  }

  if (data.action === "rollback") {
    const changeSet = store.permissionChangeSets.find((item) => item.id === data.changeSetId);
    if (!changeSet) return NextResponse.json({ error: "CHANGE_SET_NOT_FOUND" }, { status: 404 });
    if (changeSet.rolledBackAt) return NextResponse.json({ error: "ALREADY_ROLLED_BACK" }, { status: 409 });
    const keys = new Set(changeSet.affectedPermissionKeys);
    const templateShape: PermissionScope = { roleCode: changeSet.roleCode, organizationId: changeSet.organizationId, rules: changeSet.affectedPermissionKeys.map((permissionKey) => ({ permissionKey, effect: "INHERIT" })) };
    const current = snapshot(store, templateShape);
    const signature = (items: typeof current) => items.slice().sort((x, y) => x.permissionKey.localeCompare(y.permissionKey)).map((item) => [item.roleCode, item.organizationId ?? "", item.permissionKey, item.effect, item.expiresAt ?? ""].join("\u001f"));
    const same = (a: typeof current, b: typeof current) => JSON.stringify(signature(a)) === JSON.stringify(signature(b));
    if (!same(current, changeSet.appliedOverrides)) return NextResponse.json({ error: "ROLLBACK_CONFLICT", message: "These permissions changed after the template was applied. Review the current access before rolling back." }, { status: 409 });
    store.rolePermissionOverrides = store.rolePermissionOverrides.filter((item) => !scopeMatches(changeSet.roleCode, changeSet.organizationId, item, keys)).concat(changeSet.beforeOverrides.map((item) => ({ ...item })));
    changeSet.rolledBackAt = new Date().toISOString(); changeSet.rolledBackBy = context.userId;
    for (const permissionKey of changeSet.affectedPermissionKeys) {
      const previous = changeSet.beforeOverrides.find((item) => item.permissionKey === permissionKey);
      store.rolePermissionHistory.unshift({ id: crypto.randomUUID(), actorUserId: context.userId, roleCode: changeSet.roleCode, organizationId: changeSet.organizationId, permissionKey, effect: previous?.effect ?? "INHERIT", reason: `Rollback: ${data.reason}`, createdAt: changeSet.rolledBackAt });
    }
    audit("PERMISSION_TEMPLATE_ROLLED_BACK", changeSet.id, changeSet.organizationId, { templateId: changeSet.templateId, reason: data.reason, affectedPermissionKeys: changeSet.affectedPermissionKeys });
    return NextResponse.json({ changeSetId: changeSet.id, rolledBackAt: changeSet.rolledBackAt, simulated: true });
  }

  const template = store.permissionTemplates.find((item) => item.id === data.templateId && !item.isArchived);
  if (!template) return NextResponse.json({ error: "TEMPLATE_NOT_FOUND" }, { status: 404 });
  if (data.action === "archive") {
    template.isArchived = true; template.updatedAt = new Date().toISOString();
    audit("PERMISSION_TEMPLATE_ARCHIVED", template.id, template.organizationId, { name: template.name });
    return NextResponse.json({ templateId: template.id, simulated: true });
  }
  if (data.action === "preview") return NextResponse.json({ templateId: template.id, preview: preview(store, template), simulated: true });

  const impact = preview(store, template);
  const beforeOverrides = snapshot(store, template);
  const affectedPermissionKeys = template.rules.map((item) => item.permissionKey);
  const keys = new Set(affectedPermissionKeys);
  store.rolePermissionOverrides = store.rolePermissionOverrides.filter((item) => !scopeMatches(template.roleCode, template.organizationId, item, keys));
  for (const rule of template.rules) {
    if (rule.effect !== "INHERIT") store.rolePermissionOverrides.push({ roleCode: template.roleCode, organizationId: template.organizationId, permissionKey: rule.permissionKey, effect: rule.effect, expiresAt: null });
    store.rolePermissionHistory.unshift({ id: crypto.randomUUID(), actorUserId: context.userId, roleCode: template.roleCode, organizationId: template.organizationId, permissionKey: rule.permissionKey, effect: rule.effect, reason: data.reason, createdAt: new Date().toISOString() });
  }
  const changeSet: DemoPermissionChangeSet = { id: crypto.randomUUID(), templateId: template.id, roleCode: template.roleCode, organizationId: template.organizationId, affectedPermissionKeys, beforeOverrides, appliedOverrides: snapshot(store, template), actorUserId: context.userId, reason: data.reason, createdAt: new Date().toISOString(), rolledBackAt: null, rolledBackBy: null };
  store.permissionChangeSets.unshift(changeSet);
  audit("PERMISSION_TEMPLATE_APPLIED", changeSet.id, template.organizationId, { templateId: template.id, name: template.name, reason: data.reason, affectedPermissionKeys });
  return NextResponse.json({ changeSetId: changeSet.id, preview: impact, simulated: true }, { status: 201 });
}
