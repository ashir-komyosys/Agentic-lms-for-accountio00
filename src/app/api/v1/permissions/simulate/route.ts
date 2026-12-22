import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { simulateEffectiveAccess, type AuthorizationSubject } from "@/lib/rbac/engine";
import { buildDemoAuthorizationSubject, getDemoStore } from "@/lib/demo/store";

const proposedOverrideSchema = z.object({
  permissionKey: z.string().min(3).max(160),
  organizationId: z.string().uuid().nullable().optional(),
  effect: z.enum(["ALLOW", "DENY", "INHERIT"]),
  expiresAt: z.string().datetime().nullable().optional(),
});

const simulatorSchema = z.object({
  userId: z.string().uuid(),
  organizationId: z.string().uuid().nullable().optional(),
  proposedOverrides: z.array(proposedOverrideSchema).max(60).optional(),
});

function applyProposedOverrides(
  subject: AuthorizationSubject,
  proposed: Array<z.infer<typeof proposedOverrideSchema>>
): AuthorizationSubject {
  let overrides = [...subject.userOverrides];
  for (const item of proposed) {
    const orgId = item.organizationId ?? null;
    overrides = overrides.filter(
      (o) => !(o.permissionKey === item.permissionKey && (o.organizationId ?? null) === orgId)
    );
    if (item.effect !== "INHERIT") {
      overrides.push({
        permissionKey: item.permissionKey,
        organizationId: orgId,
        effect: item.effect,
        expiresAt: item.expiresAt ?? null,
      });
    }
  }
  return { ...subject, userOverrides: overrides };
}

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
  const proposed = parsed.data.proposedOverrides ?? [];

  let subject: AuthorizationSubject;
  let allKeys: string[];
  let scopeOrg: string | null = orgId;

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const target = store.users.find((user) => user.id === targetUserId);
    if (!target) return NextResponse.json({ error: "NOT_FOUND", message: "Target user not found." }, { status: 404 });
    subject = buildDemoAuthorizationSubject(store, target);
    const allPermissionKeys = new Set<string>();
    for (const user of store.users) {
      const authorizationSubject = buildDemoAuthorizationSubject(store, user);
      authorizationSubject.roleGrants.forEach((grant) => grant.permissions.forEach((key) => allPermissionKeys.add(key)));
      authorizationSubject.organizationPermissions.forEach((permission) => allPermissionKeys.add(permission.permissionKey));
      authorizationSubject.userOverrides.forEach((permission) => allPermissionKeys.add(permission.permissionKey));
    }
    allKeys = [...allPermissionKeys].filter((key) => key !== "*");
    scopeOrg = orgId ?? target.organizationId;
  } else {
    const admin = createSupabaseAdminClient();
    const [{ data: profile }, { data: allPerms }, { data: userRoles }, { data: memberships }, { data: orgPerms }, { data: overrides }] =
      await Promise.all([
        admin.from("user_profiles").select("id, account_status, email_verified").eq("id", targetUserId).single(),
        admin.from("permissions").select("key").order("key"),
        admin
          .from("user_roles")
          .select(`
            organization_id,
            starts_at,
            expires_at,
            revoked_at,
            roles (
              code,
              base_role,
              archived_at,
              role_permissions ( permissions ( key ) ),
              role_permission_overrides ( organization_id, effect, expires_at, permissions ( key ) )
            )
          `)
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

    const now = Date.now();
    const roleGrants: AuthorizationSubject["roleGrants"] = [];
    for (const ur of userRoles ?? []) {
      const rObj = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
      const startsAt = ur.starts_at ? new Date(ur.starts_at as string).getTime() : 0;
      const expiresAt = ur.expires_at ? new Date(ur.expires_at as string).getTime() : null;
      if (!rObj || rObj.archived_at || ur.revoked_at || startsAt > now || (expiresAt !== null && expiresAt <= now)) continue;
      const perms = (rObj.role_permissions ?? [])
        .map((rp: { permissions: { key: string } | { key: string }[] }) => {
          const p = Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions;
          return p?.key;
        })
        .filter(Boolean) as string[];
      const rOverrides = (rObj.role_permission_overrides ?? []).flatMap(
        (ov: { organization_id: string | null; effect: string; expires_at: string | null; permissions: { key: string } | { key: string }[] }) => {
          const p = Array.isArray(ov.permissions) ? ov.permissions[0] : ov.permissions;
          const ovExp = ov.expires_at ? new Date(ov.expires_at).getTime() : null;
          if (!p?.key || (ovExp !== null && ovExp <= now)) return [];
          if (ov.organization_id !== null && orgId !== null && ov.organization_id !== orgId) return [];
          return [{ key: p.key, effect: ov.effect as "ALLOW" | "DENY" }];
        }
      );
      roleGrants.push({
        roleCode: (rObj.base_role ?? rObj.code) as import("@/types/domain").AppRoleCode,
        organizationId: (ur.organization_id as string | null) ?? null,
        permissions: [...new Set([...perms, ...rOverrides.filter((x) => x.effect === "ALLOW").map((x) => x.key)])],
        deniedPermissions: rOverrides.filter((x) => x.effect === "DENY").map((x) => x.key),
      });
    }

    subject = {
      userId: profile.id,
      accountStatus: profile.account_status,
      emailVerified: Boolean(profile.email_verified),
      activeOrgMemberships: (memberships ?? []).map((m) => m.organization_id as string),
      roleGrants,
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
    };
    allKeys = (allPerms ?? []).map((p) => p.key as string);
  }

  const simulation = simulateEffectiveAccess(subject, allKeys, scopeOrg);

  if (!proposed.length) {
    return NextResponse.json({ simulation });
  }

  const proposedSubject = applyProposedOverrides(subject, proposed);
  const proposedSimulation = simulateEffectiveAccess(proposedSubject, allKeys, scopeOrg);
  const beforeMap = new Map(simulation.effectivePermissions.map((p) => [p.key, p.allowed]));
  const newlyGranted = proposedSimulation.effectivePermissions
    .filter((p) => p.allowed && beforeMap.get(p.key) === false)
    .map((p) => p.key);
  const newlyRevoked = proposedSimulation.effectivePermissions
    .filter((p) => !p.allowed && beforeMap.get(p.key) === true)
    .map((p) => p.key);

  return NextResponse.json({
    simulation,
    impactPreview: {
      newlyGranted,
      newlyRevoked,
      proposedAccessiblePages: proposedSimulation.accessiblePages,
    },
  });
}
