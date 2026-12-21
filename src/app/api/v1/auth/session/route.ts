import { NextResponse } from "next/server";
import { loadServerAuthContext } from "@/lib/auth/session";
import { evaluatePermission } from "@/lib/rbac/engine";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { DEMO_PERMISSION_KEYS } from "@/lib/demo/store";

export async function GET() {
  const { context, errorCode } = await loadServerAuthContext();

  if (errorCode === "NOT_CONFIGURED") {
    return NextResponse.json(
      {
        error: "SERVICE_UNAVAILABLE",
        message: "Supabase authentication is not configured.",
      },
      { status: 503 }
    );
  }

  if (errorCode === "UNAUTHENTICATED" || !context) {
    return NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Authentication required." },
      { status: 401 }
    );
  }

  // Owner access is implicit in the policy engine. It has no role_permission rows to enumerate.
  let catalog: readonly string[] = [];
  if (context.mode === "demo_mock") catalog = DEMO_PERMISSION_KEYS;
  else if (context.primaryRole === "SUPER_ADMIN") {
    const { data, error } = await createSupabaseAdminClient().from("permissions").select("key");
    if (error || !data) return NextResponse.json({ error: "PERMISSIONS_UNAVAILABLE" }, { status: 503 });
    catalog = data.map(row => row.key);
  }
  const knownPermissionKeys = new Set([
    ...catalog,
    ...context.subject.roleGrants.flatMap((grant) => grant.permissions),
    ...context.subject.roleGrants.flatMap((grant) => grant.deniedPermissions ?? []),
    ...context.subject.organizationPermissions.map((permission) => permission.permissionKey),
    ...context.subject.userOverrides.map((permission) => permission.permissionKey),
  ]);
  const organizationScopes = [...new Set(context.assignedRoles.map((role) => role.organizationId))];
  if (!organizationScopes.length) organizationScopes.push(null);
  const effectivePermissions = [...knownPermissionKeys]
    .filter((key) => key !== "*")
    .filter((key) => organizationScopes.some((organizationId) => evaluatePermission(context.subject, key, { organizationId }).allowed));

  return NextResponse.json({
    mode: context.mode,
    user: {
      userId: context.userId,
      email: context.email,
      fullName: context.fullName,
      primaryRole: context.primaryRole,
      accountStatus: context.accountStatus,
      emailVerified: context.emailVerified,
      mfaEnabled: context.mfaEnabled,
      preferredTheme: context.preferredTheme,
      preferredLocale: context.preferredLocale,
      assignedRoles: context.assignedRoles,
    },
    effectivePermissions,
  });
}
