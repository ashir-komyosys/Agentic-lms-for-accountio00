import { cache } from "react";
import { cookies } from "next/headers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { checkIntegrationReadiness } from "@/lib/env";
import {
  buildDemoAuthorizationSubject,
  getOrCreateDemoUserSettings,
  getDemoAssignedCustomRoles,
  getDemoStore,
  isDemoModeRuntimeActive,
} from "@/lib/demo/store";
import {
  evaluatePermission,
  type AuthorizationSubject,
  type AuthorizationTarget,
  type PermissionOverride,
  type RoleGrant,
} from "@/lib/rbac/engine";
import type { AccountStatus, AppRoleCode } from "@/types/domain";

export const DEMO_COOKIE_NAME = "accountio_demo_user_id";

export interface ServerAuthContext {
  mode: "supabase" | "demo_mock";
  userId: string;
  email: string;
  fullName: string;
  primaryRole: AppRoleCode;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  preferredTheme: "light" | "dark" | "system";
  preferredLocale: string;
  assignedRoles: Array<{
    roleCode: AppRoleCode;
    roleName: string;
    organizationId: string | null;
    organizationName: string | null;
    customRoleId?: string;
  }>;
  subject: AuthorizationSubject;
}

const withRequestCache =
  typeof cache === "function"
    ? cache
    : <T extends (...args: never[]) => unknown>(fn: T): T => fn;

export const loadServerAuthContext = withRequestCache(async function loadServerAuthContext(): Promise<{
  context: ServerAuthContext | null;
  errorCode: "NOT_CONFIGURED" | "UNAUTHENTICATED" | "PROFILE_MISSING" | null;
}> {
  const readiness = checkIntegrationReadiness();

  // Mode A: Explicit development mock mode takes precedence over configured Supabase.
  // The env helper unconditionally disables this path in production.
  if (isDemoModeRuntimeActive()) {
    const cookieStore = await cookies();
    const demoUserId = cookieStore.get(DEMO_COOKIE_NAME)?.value;
    if (!demoUserId) {
      return { context: null, errorCode: "UNAUTHENTICATED" };
    }

    const store = getDemoStore();
    const user = store.users.find((u) => u.id === demoUserId);
    if (!user) {
      return { context: null, errorCode: "UNAUTHENTICATED" };
    }

    const org = user.organizationId
      ? store.organizations.find((o) => o.id === user.organizationId)
      : null;
    const settings = getOrCreateDemoUserSettings(store, user.id);
    const subject = buildDemoAuthorizationSubject(store, user);

    return {
      context: {
        mode: "demo_mock",
        userId: user.id,
        email: user.email,
        fullName: settings?.displayName || user.fullName,
        primaryRole: user.primaryRole,
        accountStatus: subject.accountStatus,
        emailVerified: user.emailVerified,
        mfaEnabled: false,
        preferredTheme: settings?.theme ?? "light",
        preferredLocale: settings?.preferredLocale ?? "en",
        assignedRoles: [
          {
            roleCode: user.primaryRole,
            roleName: user.primaryRole,
            organizationId: user.organizationId,
            organizationName: org?.name ?? null,
          },
          ...getDemoAssignedCustomRoles(store, user),
        ],
        subject,
      },
      errorCode: null,
    };
  }

  // Mode B: Live Supabase Mode
  if (!readiness.supabaseConfigured || !readiness.supabaseAdminConfigured) {
    return { context: null, errorCode: "NOT_CONFIGURED" };
  }

  const supabase = await createSupabaseServerClient();
  let authResult = await supabase.auth.getUser();
  if (authResult.error?.name === "AuthRetryableFetchError") {
    await new Promise((resolve) => setTimeout(resolve, 400));
    authResult = await supabase.auth.getUser();
  }
  const { user } = authResult.data;
  const authError = authResult.error;

  if (authError || !user) {
    return { context: null, errorCode: "UNAUTHENTICATED" };
  }

  const db = createSupabaseAdminClient();

  const { data: loadedProfile, error: profileError } = await db
    .from("user_profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profileError || !loadedProfile || loadedProfile.archived_at || loadedProfile.account_status === "SUSPENDED") {
    return { context: null, errorCode: "PROFILE_MISSING" };
  }

  // Supabase Auth is authoritative for email verification. Keep the application
  // profile in sync so invited accounts can become usable after accepting their link.
  let profile = loadedProfile;
  const authEmail = user.email?.trim().toLowerCase();
  const emailVerified = Boolean(user.email_confirmed_at);
  if (profile.email_verified !== emailVerified || (authEmail && String(profile.email).toLowerCase() !== authEmail)
      || (emailVerified && profile.account_status === "PENDING_EMAIL")) {
    const { error } = await db.rpc("sync_auth_profile", { actor: user.id });
    if (error) return { context: null, errorCode: "PROFILE_MISSING" };
    const { data } = await db.from("user_profiles").select("*").eq("id", user.id).single();
    if (!data || data.archived_at || data.account_status === "SUSPENDED" || data.email_verified !== emailVerified)
      return { context: null, errorCode: "PROFILE_MISSING" };
    profile = data;
  }

  const [
    { data: userRoles, error: rolesError },
    { data: memberships, error: membershipError },
    { data: userOverrides, error: overrideError },
  ] = await Promise.all([
    db
        .from("user_roles")
        .select(
          `
          organization_id,
          starts_at,
          expires_at,
          revoked_at,
          roles!inner (
            id,
            code,
            name,
            base_role,
            is_system,
            archived_at,
            role_permissions (
              permissions ( key )
            ),
            role_permission_overrides (
              organization_id,
              effect,
              expires_at,
              permissions ( key )
            )
          ),
          organizations ( name, status, archived_at )
        `
        )
        .eq("user_id", user.id)
        .eq("is_active", true),
    db
        .from("organization_memberships")
        .select("organization_id,membership_role,organizations!inner(status,archived_at)")
        .eq("organizations.status","ACTIVE").is("organizations.archived_at",null)
        .eq("user_id", user.id)
        .eq("status", "ACTIVE"),
    db
        .from("user_permission_overrides")
        .select("organization_id, effect, expires_at, permissions ( key )")
        .eq("user_id", user.id),
  ]);

  const activeOrgMemberships = (memberships ?? []).map((m) => m.organization_id as string);

  const { data: orgPerms, error: orgError } = activeOrgMemberships.length
    ? await db
        .from("organization_permissions")
        .select("organization_id, effect, permissions ( key )")
        .in("organization_id", activeOrgMemberships)
    : { data: [], error: null };

  if (rolesError || membershipError || orgError || overrideError) return { context: null, errorCode: "NOT_CONFIGURED" };
  const roleGrants: RoleGrant[] = [];
  const assignedRoles: ServerAuthContext["assignedRoles"] = [];
  const now = Date.now();

  for (const ur of userRoles ?? []) {
    const roleObj = Array.isArray(ur.roles) ? ur.roles[0] : ur.roles;
    const orgObj = Array.isArray(ur.organizations) ? ur.organizations[0] : ur.organizations;
    const startsAt = new Date(ur.starts_at as string).getTime();
    const expiresAt = ur.expires_at ? new Date(ur.expires_at as string).getTime() : null;
    if (!roleObj || roleObj.archived_at || ur.revoked_at || !Number.isFinite(startsAt) || startsAt > now || (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now))) continue;

    const perms: string[] = [];
    for (const rp of roleObj.role_permissions ?? []) {
      const pObj = Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions;
      if (pObj?.key) perms.push(pObj.key);
    }

    const activeOverrides = (roleObj.role_permission_overrides ?? []).flatMap((override) => {
      const permissionObj = Array.isArray(override.permissions) ? override.permissions[0] : override.permissions;
      const overrideExpiry = override.expires_at ? new Date(override.expires_at as string).getTime() : null;
      const overrideOrganizationId = (override.organization_id as string | null) ?? null;
      const assignmentOrganizationId = (ur.organization_id as string | null) ?? null;
      const scopeMatches = overrideOrganizationId === null || assignmentOrganizationId === null || overrideOrganizationId === assignmentOrganizationId;
      if (!permissionObj?.key || !scopeMatches || (overrideExpiry !== null && (!Number.isFinite(overrideExpiry) || overrideExpiry <= now))) return [];
      return [{ permissionKey: permissionObj.key as string, organizationId: overrideOrganizationId, effect: override.effect as "ALLOW" | "DENY" }];
    });
    const globalRoleOverrides = activeOverrides.filter((item) => item.organizationId === null);
    const globalAllows = globalRoleOverrides.filter((item) => item.effect === "ALLOW").map((item) => item.permissionKey);
    const globalDenies = globalRoleOverrides.filter((item) => item.effect === "DENY").map((item) => item.permissionKey);
    const roleCode = (roleObj.base_role ?? roleObj.code) as AppRoleCode;
    const organizationId = (ur.organization_id as string | null) ?? null;
    if (organizationId && (!orgObj || orgObj.status !== "ACTIVE" || orgObj.archived_at || !activeOrgMemberships.includes(organizationId))) continue;
    if (organizationId && roleCode === "ADMIN" && !memberships?.some(m => m.organization_id === organizationId && m.membership_role === "STAFF")) continue;
    if (organizationId && roleObj.is_system && (roleCode === "TEACHER" || roleCode === "STUDENT")
      && !memberships?.some(m => m.organization_id === organizationId && m.membership_role === roleCode)) continue;
    if (roleCode === "ORGANIZATION_COORDINATOR" && (!organizationId || !memberships?.some(m => m.organization_id === organizationId && m.membership_role === "COORDINATOR"))) continue;
    if (roleCode === "SUPER_ADMIN" && (!roleObj.is_system || organizationId)) continue;
    const customRoleId = roleObj.is_system ? undefined : roleObj.id as string;
    roleGrants.push({
      roleCode,
      roleName: roleObj.name as string,
      customRoleId,
      organizationId,
      permissions: [...new Set([...perms, ...globalAllows])],
      deniedPermissions: globalDenies,
    });
    assignedRoles.push({
      roleCode,
      roleName: roleObj.name as string,
      customRoleId,
      organizationId,
      organizationName: (orgObj?.name as string | null) ?? null,
    });
    for (const overrideOrganizationId of new Set(activeOverrides.filter((item) => item.organizationId !== null).map((item) => item.organizationId))) {
      const scoped = activeOverrides.filter((item) => item.organizationId === overrideOrganizationId);
      roleGrants.push({
        roleCode,
        roleName: roleObj.name as string,
        customRoleId,
        organizationId: overrideOrganizationId,
        permissions: scoped.filter((item) => item.effect === "ALLOW").map((item) => item.permissionKey),
        deniedPermissions: scoped.filter((item) => item.effect === "DENY").map((item) => item.permissionKey),
      });
    }
  }

  const organizationPermissions: PermissionOverride[] = (orgPerms ?? [])
    .map((op): PermissionOverride | null => {
      const pObj = Array.isArray(op.permissions) ? op.permissions[0] : op.permissions;
      return pObj?.key
        ? {
            permissionKey: pObj.key as string,
            organizationId: op.organization_id as string,
            effect: op.effect as "ALLOW" | "DENY",
          }
        : null;
    })
    .filter((v): v is PermissionOverride => v !== null);

  const mappedOverrides: PermissionOverride[] = (userOverrides ?? [])
    .map((uo): PermissionOverride | null => {
      const pObj = Array.isArray(uo.permissions) ? uo.permissions[0] : uo.permissions;
      return pObj?.key
        ? {
            permissionKey: pObj.key as string,
            organizationId: (uo.organization_id as string | null) ?? null,
            effect: uo.effect as "ALLOW" | "DENY",
            expiresAt: (uo.expires_at as string | null) ?? null,
          }
        : null;
    })
    .filter((v): v is PermissionOverride => v !== null);

  if (profile.account_status === "ACTIVE" && (!emailVerified || !assignedRoles.some(r => !r.customRoleId && r.roleCode === profile.primary_role_code))) {
    return { context: null, errorCode: "UNAUTHENTICATED" };
  }
  const subject: AuthorizationSubject = {
    userId: profile.id as string,
    accountStatus: profile.account_status as AccountStatus,
    emailVerified: Boolean(profile.email_verified),
    roleGrants,
    activeOrgMemberships,
    organizationPermissions,
    userOverrides: mappedOverrides,
  };

  return {
    context: {
      mode: "supabase",
      userId: profile.id as string,
      email: profile.email as string,
      fullName: profile.full_name as string,
      primaryRole: profile.primary_role_code as AppRoleCode,
      accountStatus: profile.account_status as AccountStatus,
      emailVerified: Boolean(profile.email_verified),
      mfaEnabled: Boolean(profile.mfa_enabled),
      preferredTheme: (profile.preferred_theme as "light" | "dark" | "system") ?? "system",
      preferredLocale: (profile.preferred_locale as string) ?? "en",
      assignedRoles,
      subject,
    },
    errorCode: null,
  };
});

export function authorizeAction(
  ctx: ServerAuthContext,
  permissionKey: string,
  target: AuthorizationTarget = {}
) {
  return evaluatePermission(ctx.subject, permissionKey, target);
}

export function getRoleDashboardPath(role: AppRoleCode): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "/dashboard/super-admin";
    case "ADMIN":
      return "/dashboard/admin";
    case "ORGANIZATION_COORDINATOR":
      return "/dashboard/organization";
    case "TEACHER":
      return "/dashboard/teacher";
    case "STUDENT":
    default:
      return "/dashboard/student";
  }
}
