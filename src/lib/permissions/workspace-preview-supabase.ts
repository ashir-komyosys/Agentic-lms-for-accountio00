import { NextResponse } from "next/server";
import { simulateEffectiveAccess, type AuthorizationSubject } from "@/lib/rbac/engine";
import { ALL_REGISTERED_PERMISSION_KEYS } from "@/lib/rbac/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { AppRoleCode } from "@/types/domain";

export async function postSupabaseWorkspacePreview(userId: string, requestedOrgId: string | null) {
  const supabase = createSupabaseAdminClient();
  const [{ data: profile }, { data: userRoles }, { data: memberships }, { data: overrides }, { data: orgsCount }, { data: coursesCount }, { data: batchesCount }] =
    await Promise.all([
      supabase.from("user_profiles").select("id, full_name, primary_role_code, account_status, email_verified").eq("id", userId).maybeSingle(),
      supabase
        .from("user_roles")
        .select("organization_id, starts_at, expires_at, revoked_at, roles(code, base_role, archived_at, role_permissions(permissions(key)), role_permission_overrides(organization_id, effect, expires_at, permissions(key)))")
        .eq("user_id", userId)
        .eq("is_active", true),
      supabase.from("organization_memberships").select("organization_id, is_primary").eq("user_id", userId).eq("status", "ACTIVE"),
      supabase.from("user_permission_overrides").select("organization_id, effect, expires_at, permissions(key)").eq("user_id", userId),
      supabase.from("organizations").select("id", { count: "exact", head: true }).eq("status", "ACTIVE").is("archived_at", null),
      supabase.from("courses").select("id", { count: "exact", head: true }).eq("status", "PUBLISHED"),
      supabase.from("batches").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    ]);

  if (!profile) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Target user not found." }, { status: 404 });
  }

  const orgId = requestedOrgId ?? memberships?.find((m) => m.is_primary)?.organization_id ?? memberships?.[0]?.organization_id ?? null;
  const { data: org } = orgId
    ? await supabase.from("organizations").select("id, name").eq("id", orgId).maybeSingle()
    : { data: null };
  if (orgId && !org) {
    return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
  }

  const now = Date.now();
  const roleGrants: AuthorizationSubject["roleGrants"] = [];
  for (const ur of userRoles ?? []) {
    const rObj = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
    const startsAt = ur.starts_at ? new Date(ur.starts_at as string).getTime() : 0;
    const expiresAt = ur.expires_at ? new Date(ur.expires_at as string).getTime() : null;
    if (!rObj || rObj.archived_at || ur.revoked_at || startsAt > now || (expiresAt !== null && expiresAt <= now)) continue;
    const perms = (rObj.role_permissions ?? [])
      .map((rp: { permissions: { key: string } | { key: string }[] }) => (Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions)?.key)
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
      roleCode: (rObj.base_role ?? rObj.code) as AppRoleCode,
      organizationId: (ur.organization_id as string | null) ?? null,
      permissions: [...new Set([...perms, ...rOverrides.filter((x) => x.effect === "ALLOW").map((x) => x.key)])],
      deniedPermissions: rOverrides.filter((x) => x.effect === "DENY").map((x) => x.key),
    });
  }

  const subject: AuthorizationSubject = {
    userId: profile.id,
    accountStatus: profile.account_status,
    emailVerified: Boolean(profile.email_verified),
    activeOrgMemberships: (memberships ?? []).map((m) => m.organization_id as string),
    roleGrants,
    organizationPermissions: [],
    userOverrides: (overrides ?? []).flatMap((ov: { organization_id: string | null; effect: string; expires_at: string | null; permissions: { key: string } | { key: string }[] }) => {
      const p = Array.isArray(ov.permissions) ? ov.permissions[0] : ov.permissions;
      if (!p?.key) return [];
      return [{ permissionKey: p.key, organizationId: ov.organization_id, effect: ov.effect as "ALLOW" | "DENY", expiresAt: ov.expires_at }];
    }),
  };

  const access = simulateEffectiveAccess(subject, ALL_REGISTERED_PERMISSION_KEYS, orgId);
  return NextResponse.json({
    mode: "supabase",
    readOnly: true,
    impersonatesAccount: false,
    consequentialActionsEnabled: false,
    account: {
      id: profile.id,
      fullName: profile.full_name,
      roleCode: profile.primary_role_code,
      accountStatus: access.accountStatus,
      organizationName: org?.name ?? null,
    },
    metrics: [
      { label: "Active organizations", value: orgsCount ?? 0 },
      { label: "Published courses", value: coursesCount ?? 0 },
      { label: "Active batches", value: batchesCount ?? 0 },
    ],
    accessiblePages: access.accessiblePages,
  });
}
