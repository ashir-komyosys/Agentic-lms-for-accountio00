import { academicRequest } from "@/lib/supabase/academic";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { PROTECTED_OWNER_PERMISSION_KEYS } from "@/lib/rbac/permissions";

const permissionKeySchema = z.string().min(3).max(160).regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
const updateSchema = z.object({
  userId: z.string().uuid(),
  permissionKey: permissionKeySchema,
  organizationId: z.string().uuid().nullable().optional(),
  effect: z.enum(["ALLOW", "DENY", "INHERIT"]),
  expiresAt: z.string().datetime().nullable().optional(),
  reason: z.string().trim().min(5).max(500),
});

const batchSchema = z.object({
  action: z.literal("save_user_batch"),
  userId: z.string().uuid(),
  organizationId: z.string().uuid().nullable().optional(),
  previousVersion: z.string().nullable().optional(),
  reason: z.string().trim().min(5).max(500),
  changes: z.array(
    z.object({
      permissionKey: permissionKeySchema,
      effect: z.enum(["ALLOW", "DENY", "INHERIT"]),
      expiresAt: z.string().datetime().nullable().optional(),
    })
  ).min(1).max(60),
});

async function loadSuperAdmin() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.primaryRole !== "SUPER_ADMIN" || context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  return { context, response: null };
}

export async function GET(request: Request) {
  const { context, response } = await loadSuperAdmin();
  if (response || !context) return response;
  const params = new URL(request.url).searchParams;
  const targetId = params.get("userId");
  const mode = params.get("mode");

  if (context.mode === "supabase") {
    if (mode === "all" && targetId) {
      if (!z.string().uuid().safeParse(targetId).success) {
        return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
      }
      const orgId = params.get("organizationId") || null;
      const { data, error } = await createSupabaseAdminClient().rpc("super_admin_permissions", {
        actor: context.userId,
        payload: { action: "list_user", userId: targetId, organizationId: orgId },
      });
      if (error) {
        return NextResponse.json(
          { error: "PERMISSIONS_UNAVAILABLE", message: error.message },
          { status: error.code === "42501" ? 403 : 503 }
        );
      }
      return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
    }

    if (!targetId) return academicRequest(context, "academic_permissions", { action: "list" });
    const parsed = updateSchema.pick({ userId: true, organizationId: true, permissionKey: true }).safeParse({
      userId: targetId, organizationId: params.get("organizationId"), permissionKey: params.get("permissionKey"),
    });
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    return academicRequest(context, "academic_permissions", { action: "inspect", ...parsed.data });
  }

  const store = getDemoStore();
  const target = store.users.find((user) => user.id === targetId);
  if (!target) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({
    overrides: store.userPermissionOverrides.filter((item) => item.userId === target.id),
    history: store.permissionHistory.filter((item) => item.targetUserId === target.id).slice(0, 100),
  });
}

export async function POST(request: Request) {
  const { context, response } = await loadSuperAdmin();
  if (response || !context) return response;
  const raw = await request.json().catch(() => null);

  // Batch save across all registered permissions
  if (raw && typeof raw === "object" && raw.action === "save_user_batch") {
    const parsed = batchSchema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
    for (const c of parsed.data.changes) {
      if (PROTECTED_OWNER_PERMISSION_KEYS.has(c.permissionKey)) {
        return NextResponse.json({ error: "PROTECTED_PERMISSION", message: `${c.permissionKey} is a protected owner authority.` }, { status: 403 });
      }
    }

    if (context.mode === "supabase") {
      const { data, error } = await createSupabaseAdminClient().rpc("super_admin_permissions", {
        actor: context.userId,
        payload: parsed.data,
      });
      if (error) {
        return NextResponse.json(
          { error: error.code === "40001" ? "CONFLICT" : "SAVE_FAILED", message: error.message || "Could not save permissions." },
          { status: error.code === "42501" ? 403 : error.code === "40001" ? 409 : 422 }
        );
      }
      return NextResponse.json(data);
    }

    const store = getDemoStore();
    const target = store.users.find((u) => u.id === parsed.data.userId);
    if (!target) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (target.primaryRole === "SUPER_ADMIN") return NextResponse.json({ error: "PROTECTED_OWNER" }, { status: 403 });
    const organizationId = parsed.data.organizationId ?? null;

    for (const c of parsed.data.changes) {
      const expiresAt = c.expiresAt ?? null;
      if (expiresAt && (new Date(expiresAt).getTime() <= Date.now() || new Date(expiresAt).getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000)) {
        return NextResponse.json({ error: "INVALID_EXPIRY", message: "Temporary access must expire within 30 days." }, { status: 422 });
      }
      store.userPermissionOverrides = store.userPermissionOverrides.filter(
        (item) => !(item.userId === target.id && item.permissionKey === c.permissionKey && item.organizationId === organizationId)
      );
      if (c.effect !== "INHERIT") {
        store.userPermissionOverrides.push({
          userId: target.id,
          permissionKey: c.permissionKey,
          organizationId,
          effect: c.effect,
          expiresAt,
        });
      }
      store.permissionHistory.unshift({
        id: crypto.randomUUID(),
        actorUserId: context.userId,
        targetUserId: target.id,
        permissionKey: c.permissionKey,
        organizationId,
        effect: c.effect,
        expiresAt,
        reason: parsed.data.reason,
        createdAt: new Date().toISOString(),
      });
      appendDemoAuditLog(store, {
        actorUserId: context.userId,
        actorRole: context.primaryRole,
        organizationId,
        action: `PERMISSION_${c.effect}`,
        resourceType: "user_permission_override",
        resourceId: target.id,
        details: { permissionKey: c.permissionKey, effect: c.effect, expiresAt, reason: parsed.data.reason },
      });
    }
    return NextResponse.json({ saved: true });
  }

  // Legacy single-key mutation contract preserved for compatibility
  const schema = context.mode === "supabase" ? updateSchema.extend({ previousVersion: z.string().datetime({ offset: true }).nullable() }) : updateSchema;
  const input = schema.safeParse(raw);
  if (!input.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: input.error.flatten() }, { status: 400 });

  if (context.mode === "supabase") return academicRequest(context, "academic_permissions", { ...input.data, action: "change" });
  const store = getDemoStore();
  const target = store.users.find((user) => user.id === input.data.userId);
  if (!target) return NextResponse.json({ error: "NOT_FOUND", message: "Target user not found." }, { status: 404 });
  if (target.primaryRole === "SUPER_ADMIN") {
    return NextResponse.json({ error: "PROTECTED_OWNER", message: "Super Admin owner accounts cannot receive permission overrides." }, { status: 403 });
  }

  const organizationId = input.data.organizationId ?? null;
  if (organizationId && target.organizationId !== organizationId) {
    return NextResponse.json({ error: "SCOPE_MISMATCH", message: "The target user is not a member of that organization." }, { status: 422 });
  }
  const expiresAt = input.data.expiresAt ?? null;
  if (expiresAt && (new Date(expiresAt).getTime() <= Date.now() || new Date(expiresAt).getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "INVALID_EXPIRY", message: "Temporary access must expire within the next 30 days." }, { status: 422 });
  }

  const { userId, permissionKey, effect, reason } = input.data;
  const matches = (item: { userId: string; permissionKey: string; organizationId: string | null }) =>
    item.userId === userId && item.permissionKey === permissionKey && item.organizationId === organizationId;
  store.userPermissionOverrides = store.userPermissionOverrides.filter((item) => !matches(item));
  if (effect !== "INHERIT") {
    store.userPermissionOverrides.push({ userId, permissionKey, organizationId, effect, expiresAt });
  }
  const history = {
    id: crypto.randomUUID(), actorUserId: context.userId, targetUserId: userId,
    permissionKey, organizationId, effect, expiresAt, reason, createdAt: new Date().toISOString(),
  };
  store.permissionHistory.unshift(history);
  appendDemoAuditLog(store, {
    actorUserId: context.userId, actorRole: context.primaryRole, organizationId,
    action: `PERMISSION_${effect}`, resourceType: "user_permission_override", resourceId: userId,
    details: { permissionKey, effect, expiresAt, reason },
  });
  return NextResponse.json({ override: effect === "INHERIT" ? null : { userId, permissionKey, organizationId, effect, expiresAt }, history }, { status: 200 });
}
