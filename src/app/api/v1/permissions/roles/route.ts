import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { PROTECTED_OWNER_PERMISSION_KEYS } from "@/lib/rbac/permissions";

const roleCodes = ["SUPER_ADMIN", "ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT", "CUSTOM"] as const;
const permissionKeySchema = z.string().min(3).max(160).regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
const querySchema = z.object({ roleCode: z.enum(roleCodes), organizationId: z.string().uuid().nullable().optional() });
const updateSchema = querySchema.extend({
  permissionKey: permissionKeySchema,
  effect: z.enum(["ALLOW", "DENY", "INHERIT"]),
  expiresAt: z.string().datetime().nullable().optional(),
  reason: z.string().trim().min(5).max(500),
});

async function requireSuperAdmin() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return { context: null, response: NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 }) };
  if (!context) return { context: null, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  if (context.primaryRole !== "SUPER_ADMIN" || context.accountStatus !== "ACTIVE" || !context.emailVerified) {
    return { context: null, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  return { context, response: null };
}

export async function GET(request: Request) {
  const { context, response } = await requireSuperAdmin();
  if (response || !context) return response;
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: query.error.flatten() }, { status: 400 });

  if (context.mode === "supabase") {
    const { data, error } = await createSupabaseAdminClient().rpc("super_admin_permissions", {
      actor: context.userId,
      payload: {
        action: "list_role",
        roleCode: query.data.roleCode,
        organizationId: query.data.organizationId ?? null,
      },
    });
    if (error) return NextResponse.json({ error: "QUERY_FAILED", message: error.message }, { status: 503 });
    return NextResponse.json({ overrides: data?.overrides ?? [], history: [] });
  }

  const store = getDemoStore();
  if (query.data.organizationId && !store.organizations.some((org) => org.id === query.data.organizationId)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Organization not found." }, { status: 404 });
  }
  return NextResponse.json({
    overrides: store.rolePermissionOverrides.filter((item) => item.roleCode === query.data.roleCode && item.organizationId === (query.data.organizationId ?? null)),
    history: store.rolePermissionHistory.filter((item) => item.roleCode === query.data.roleCode && item.organizationId === (query.data.organizationId ?? null)).slice(0, 100),
  });
}

export async function POST(request: Request) {
  const { context, response } = await requireSuperAdmin();
  if (response || !context) return response;
  const input = updateSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: input.error.flatten() }, { status: 400 });
  if (input.data.roleCode === "SUPER_ADMIN" || PROTECTED_OWNER_PERMISSION_KEYS.has(input.data.permissionKey)) {
    return NextResponse.json({ error: "PROTECTED_OWNER", message: "Platform-owner permissions are protected and cannot be changed through role overrides." }, { status: 403 });
  }

  if (context.mode === "supabase") {
    const { data, error } = await createSupabaseAdminClient().rpc("super_admin_permissions", {
      actor: context.userId,
      payload: {
        action: "save_role_batch",
        roleCode: input.data.roleCode,
        organizationId: input.data.organizationId ?? null,
        reason: input.data.reason,
        changes: [{
          permissionKey: input.data.permissionKey,
          effect: input.data.effect,
          expiresAt: input.data.expiresAt ?? null,
        }],
      },
    });
    if (error) {
      return NextResponse.json(
        { error: "SAVE_FAILED", message: error.message },
        { status: error.code === "42501" ? 403 : 422 }
      );
    }
    return NextResponse.json(data);
  }

  const store = getDemoStore();
  const organizationId = input.data.organizationId ?? null;
  if (organizationId && !store.organizations.some((org) => org.id === organizationId)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Organization not found." }, { status: 404 });
  }
  const expiresAt = input.data.expiresAt ?? null;
  if (expiresAt && (new Date(expiresAt).getTime() <= Date.now() || new Date(expiresAt).getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "INVALID_EXPIRY", message: "Temporary access must expire within the next 30 days." }, { status: 422 });
  }
  const { roleCode, permissionKey, effect, reason } = input.data;
  store.rolePermissionOverrides = store.rolePermissionOverrides.filter((item) =>
    !(item.roleCode === roleCode && item.organizationId === organizationId && item.permissionKey === permissionKey)
  );
  if (effect !== "INHERIT") store.rolePermissionOverrides.push({ roleCode, organizationId, permissionKey, effect, expiresAt });
  const history = {
    id: crypto.randomUUID(), actorUserId: context.userId, roleCode, organizationId,
    permissionKey, effect, reason, createdAt: new Date().toISOString(),
  };
  store.rolePermissionHistory.unshift(history);
  appendDemoAuditLog(store, {
    actorUserId: context.userId, actorRole: context.primaryRole, organizationId,
    action: `ROLE_PERMISSION_${effect}`, resourceType: "role_permission_override", resourceId: roleCode,
    details: { permissionKey, effect, expiresAt, reason },
  });
  return NextResponse.json({
    override: effect === "INHERIT" ? null : { roleCode, organizationId, permissionKey, effect, expiresAt },
    history,
  });
}
