import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { simulateEffectiveAccess } from "@/lib/rbac/engine";
import { buildDemoAuthorizationSubject, getDemoStore } from "@/lib/demo/store";

const simulatorSchema = z.object({
  userId: z.string().uuid(),
  organizationId: z.string().uuid().nullable().optional(),
});

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }
  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const decision = authorizeAction(context, "permissions.simulate");
  if (!decision.allowed) {
    return NextResponse.json({ error: "FORBIDDEN", message: decision.reason }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = simulatorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  }

  const targetUserId = parsed.data.userId;
  const orgId = parsed.data.organizationId ?? null;
  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const target = store.users.find((user) => user.id === targetUserId);
    if (!target) return NextResponse.json({ error: "NOT_FOUND", message: "Target user not found." }, { status: 404 });
    const subject = buildDemoAuthorizationSubject(store, target);
    const allPermissionKeys = new Set<string>();
    for (const user of store.users) {
      const authorizationSubject = buildDemoAuthorizationSubject(store, user);
      authorizationSubject.roleGrants.forEach((grant) => grant.permissions.forEach((key) => allPermissionKeys.add(key)));
      authorizationSubject.organizationPermissions.forEach((permission) => allPermissionKeys.add(permission.permissionKey));
      authorizationSubject.userOverrides.forEach((permission) => allPermissionKeys.add(permission.permissionKey));
    }
    const simulation = simulateEffectiveAccess(subject, [...allPermissionKeys].filter((key) => key !== "*"), orgId ?? target.organizationId);
    return NextResponse.json({ simulation });
  }

  const admin = createSupabaseAdminClient();

  const [{ data: profile }, { data: allPerms }, { data: userRoles }, { data: memberships }, { data: orgPerms }, { data: overrides }] =
    await Promise.all([
      admin.from("user_profiles").select("id, account_status, email_verified").eq("id", targetUserId).single(),
      admin.from("permissions").select("key").order("key"),
      admin
        .from("user_roles")
        .select("organization_id, roles(code, base_role, role_permissions(permissions(key)))")
        .eq("user_id", targetUserId)
        .eq("is_active", true),
      admin.from("organization_memberships").select("organization_id").eq("user_id", targetUserId).eq("status", "ACTIVE"),
      orgId
        ? admin.from("organization_permissions").select("organization_id, effect, permissions(key)").eq("organization_id", orgId)
        : Promise.resolve({ data: [] }),
      admin.from("user_permission_overrides").select("organization_id, effect, expires_at, permissions(key)").eq("user_id", targetUserId),
    ]);

  if (!profile) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Target user not found." }, { status: 404 });
  }

  const simulation = simulateEffectiveAccess(
    {
      userId: profile.id,
      accountStatus: profile.account_status,
      emailVerified: Boolean(profile.email_verified),
      activeOrgMemberships: (memberships ?? []).map((m) => m.organization_id as string),
      roleGrants: (userRoles ?? []).map((ur) => {
        const rObj = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
        const perms = (rObj?.role_permissions ?? [])
          .map((rp: { permissions: { key: string } | { key: string }[] }) => {
            const p = Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions;
            return p?.key;
          })
          .filter(Boolean) as string[];
        return {
          roleCode: (rObj?.base_role ?? rObj?.code) as import("@/types/domain").AppRoleCode,
          organizationId: (ur.organization_id as string | null) ?? null,
          permissions: perms,
        };
      }),
      organizationPermissions: (orgPerms ?? [])
        .map((op: { organization_id: string; effect: string; permissions: { key: string } | { key: string }[] }) => {
          const p = Array.isArray(op.permissions) ? op.permissions[0] : op.permissions;
          return p?.key
            ? { permissionKey: p.key, organizationId: op.organization_id, effect: op.effect as "ALLOW" | "DENY" }
            : null;
        })
        .filter((v): v is NonNullable<typeof v> => v !== null),
      userOverrides: (overrides ?? [])
        .map((uo: { organization_id: string | null; effect: string; expires_at: string | null; permissions: { key: string } | { key: string }[] }) => {
          const p = Array.isArray(uo.permissions) ? uo.permissions[0] : uo.permissions;
          return p?.key
            ? {
                permissionKey: p.key,
                organizationId: uo.organization_id,
                effect: uo.effect as "ALLOW" | "DENY",
                expiresAt: uo.expires_at,
              }
            : null;
        })
        .filter((v): v is NonNullable<typeof v> => v !== null),
    },
    (allPerms ?? []).map((p) => p.key as string),
    orgId
  );

  return NextResponse.json({ simulation });
}
