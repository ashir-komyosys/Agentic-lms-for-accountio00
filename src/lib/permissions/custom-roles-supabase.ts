import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ServerAuthContext } from "@/lib/auth/session";
import { evaluatePermission, type AuthorizationSubject } from "@/lib/rbac/engine";
import { ALL_REGISTERED_PERMISSION_KEYS } from "@/lib/rbac/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { AppRoleCode } from "@/types/domain";

const baseRoles = ["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"] as const;
const protectedPermissions = new Set([
  "permissions.manage",
  "policies.manage",
  "settings.manage",
  "system.settings.manage",
]);
const permissionCatalog = ALL_REGISTERED_PERMISSION_KEYS.filter((k) => !protectedPermissions.has(k));

function customRoleCode(name: string, id: string) {
  const slug =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 38) || "ROLE";
  return `CUSTOM_${slug}_${id.slice(0, 8).replaceAll("-", "").toUpperCase()}`;
}

export async function getSupabaseCustomRoles() {
  const supabase = createSupabaseAdminClient();
  const [{ data: rolesData }, { data: assignmentsData }, { data: usersData }, { data: orgsData }, { data: membershipsData }, { data: auditData }] =
    await Promise.all([
      supabase
        .from("roles")
        .select(`
          id, code, name, description, base_role, created_by, created_at, updated_at, archived_at,
          role_permissions ( permissions ( key ) ),
          role_permission_overrides ( effect, permissions ( key ) )
        `)
        .eq("is_system", false)
        .order("name"),
      supabase
        .from("user_roles")
        .select("id, user_id, role_id, organization_id, is_active, assigned_by, assigned_at, starts_at, expires_at, revoked_at, roles!inner(is_system, name, base_role)")
        .eq("roles.is_system", false)
        .order("assigned_at", { ascending: false }),
      supabase
        .from("user_profiles")
        .select("id, full_name, email, primary_role_code, account_status, email_verified")
        .neq("primary_role_code", "SUPER_ADMIN")
        .eq("account_status", "ACTIVE")
        .eq("email_verified", true),
      supabase
        .from("organizations")
        .select("id, name, short_code")
        .eq("status", "ACTIVE")
        .is("archived_at", null)
        .order("name"),
      supabase.from("organization_memberships").select("user_id, organization_id").eq("status", "ACTIVE"),
      supabase
        .from("audit_logs")
        .select("id, actor_user_id, organization_id, action, resource_id, details, created_at")
        .like("action", "CUSTOM_ROLE_%")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

  const now = Date.now();
  const orgMap = new Map((orgsData ?? []).map((o) => [o.id, o]));
  const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));
  const membershipsByUser = new Map<string, string[]>();
  for (const m of membershipsData ?? []) {
    membershipsByUser.set(m.user_id, [...(membershipsByUser.get(m.user_id) ?? []), m.organization_id]);
  }

  const assignmentRows = (assignmentsData ?? []).map((a) => {
    const rObj = Array.isArray(a.roles) ? a.roles[0] : a.roles;
    const u = userMap.get(a.user_id);
    const org = a.organization_id ? orgMap.get(a.organization_id) : null;
    const startsAt = a.starts_at ?? a.assigned_at;
    const expiresAt = a.expires_at ?? null;
    const effective =
      a.is_active &&
      !a.revoked_at &&
      new Date(startsAt).getTime() <= now &&
      (!expiresAt || new Date(expiresAt).getTime() > now);
    const state = a.revoked_at
      ? "REVOKED"
      : effective
      ? "ACTIVE"
      : new Date(startsAt).getTime() > now
      ? "SCHEDULED"
      : expiresAt && new Date(expiresAt).getTime() <= now
      ? "EXPIRED"
      : "INACTIVE";
    return {
      id: a.id,
      customRoleId: a.role_id,
      userId: a.user_id,
      organizationId: a.organization_id ?? "",
      assignedBy: a.assigned_by ?? "",
      startsAt,
      expiresAt,
      reason: "",
      assignedAt: a.assigned_at,
      revokedAt: a.revoked_at,
      revokedBy: null,
      revocationReason: null,
      roleName: rObj?.name ?? "Custom role",
      baseRole: rObj?.base_role ?? null,
      userName: u?.full_name ?? "User",
      userEmail: u?.email ?? "",
      organizationName: org?.name ?? "Organization",
      state,
    };
  });

  const roles = (rolesData ?? []).map((r) => {
    const perms = (r.role_permissions ?? [])
      .map((rp: { permissions: { key: string } | { key: string }[] }) => {
        const p = Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions;
        return p?.key;
      })
      .filter(Boolean) as string[];
    const denied = (r.role_permission_overrides ?? [])
      .filter((ov: { effect: string }) => ov.effect === "DENY")
      .map((ov: { permissions: { key: string } | { key: string }[] }) => {
        const p = Array.isArray(ov.permissions) ? ov.permissions[0] : ov.permissions;
        return p?.key;
      })
      .filter(Boolean) as string[];

    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description ?? "",
      baseRole: r.base_role,
      permissions: perms,
      deniedPermissions: denied,
      isArchived: Boolean(r.archived_at),
      archivedAt: r.archived_at,
      createdBy: r.created_by ?? "",
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      assignmentCount: assignmentRows.filter((a) => a.customRoleId === r.id && a.state === "ACTIVE").length,
      totalAssignmentCount: assignmentRows.filter((a) => a.customRoleId === r.id).length,
    };
  });

  const users = (usersData ?? [])
    .map((u) => ({
      id: u.id,
      fullName: u.full_name,
      email: u.email,
      primaryRole: u.primary_role_code,
      organizationIds: membershipsByUser.get(u.id) ?? [],
    }))
    .filter((u) => u.organizationIds.length > 0);

  const history = (auditData ?? []).map((log) => {
    const d = (log.details ?? {}) as Record<string, unknown>;
    return {
      id: log.id,
      customRoleId: String(d.roleId ?? log.resource_id ?? ""),
      assignmentId: null,
      actorUserId: log.actor_user_id ?? "",
      targetUserId: null,
      organizationId: log.organization_id ?? null,
      action: log.action.replace("CUSTOM_ROLE_", ""),
      reason: String(d.reason ?? ""),
      details: d,
      createdAt: log.created_at,
    };
  });

  return NextResponse.json({
    roles,
    assignments: assignmentRows,
    users,
    organizations: (orgsData ?? []).map((o) => ({ id: o.id, name: o.name, shortCode: o.short_code })),
    baseRoles,
    permissionCatalog,
    history,
    simulated: false,
  });
}

async function syncRolePermissions(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  roleId: string,
  permissions: string[],
  deniedPermissions: string[]
) {
  const allKeys = [...new Set([...permissions, ...deniedPermissions])];
  const { data: permRows } = allKeys.length
    ? await supabase.from("permissions").select("id, key").in("key", allKeys)
    : { data: [] };
  const keyToId = new Map((permRows ?? []).map((p) => [p.key, p.id]));

  await supabase.from("role_permissions").delete().eq("role_id", roleId);
  await supabase.from("role_permission_overrides").delete().eq("role_id", roleId);

  const grantRows = permissions.flatMap((k) => {
    const pid = keyToId.get(k);
    return pid ? [{ role_id: roleId, permission_id: pid }] : [];
  });
  if (grantRows.length) {
    await supabase.from("role_permissions").insert(grantRows);
  }

  const denyRows = deniedPermissions.flatMap((k) => {
    const pid = keyToId.get(k);
    return pid ? [{ role_id: roleId, permission_id: pid, effect: "DENY", organization_id: null }] : [];
  });
  if (denyRows.length) {
    await supabase.from("role_permission_overrides").insert(denyRows);
  }
}

export async function postSupabaseCustomRoles(
  context: ServerAuthContext,
  input:
    | { action: "create"; role: { name: string; description: string; baseRole: AppRoleCode; permissions: string[]; deniedPermissions: string[] }; reason: string }
    | { action: "update"; roleId: string; role: { name: string; description: string; baseRole: AppRoleCode; permissions: string[]; deniedPermissions: string[] }; reason: string }
    | { action: "duplicate"; roleId: string; name: string; reason: string }
    | { action: "archive"; roleId: string; reason: string }
    | { action: "restore"; roleId: string; reason: string }
    | { action: "preview"; roleId?: string | null; role: { name: string; description: string; baseRole: AppRoleCode; permissions: string[]; deniedPermissions: string[] }; userId?: string; organizationId?: string; startsAt?: string; expiresAt?: string | null }
    | { action: "assign"; roleId: string; userId: string; organizationId: string; startsAt: string; expiresAt?: string | null; reason: string }
    | { action: "revoke"; assignmentId: string; reason: string }
) {
  const supabase = createSupabaseAdminClient();
  const now = new Date().toISOString();

  if (input.action === "preview") {
    if (input.userId && input.roleId && input.organizationId) {
      const [{ data: role }, { data: user }] = await Promise.all([
        supabase.from("roles").select("id, name, base_role, archived_at").eq("id", input.roleId).maybeSingle(),
        supabase.from("user_profiles").select("id, full_name, account_status, email_verified").eq("id", input.userId).maybeSingle(),
      ]);
      if (!role || role.archived_at) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
      if (!user) return NextResponse.json({ error: "USER_OR_ORGANIZATION_NOT_FOUND" }, { status: 404 });
      const before: AuthorizationSubject = {
        userId: user.id,
        accountStatus: user.account_status,
        emailVerified: Boolean(user.email_verified),
        activeOrgMemberships: [input.organizationId],
        roleGrants: [],
        organizationPermissions: [],
        userOverrides: [],
      };
      const after: AuthorizationSubject = {
        ...before,
        roleGrants: [
          {
            roleCode: role.base_role as AppRoleCode,
            organizationId: input.organizationId,
            permissions: input.role.permissions,
            deniedPermissions: input.role.deniedPermissions,
          },
        ],
      };
      const changes = permissionCatalog.flatMap((key) => {
        const b = evaluatePermission(before, key, { organizationId: input.organizationId }).allowed;
        const a = evaluatePermission(after, key, { organizationId: input.organizationId }).allowed;
        return b !== a ? [{ permissionKey: key, before: b, after: a }] : [];
      });
      return NextResponse.json({
        preview: {
          kind: "ASSIGNMENT",
          userId: user.id,
          userName: user.full_name,
          roleName: role.name,
          organizationId: input.organizationId,
          startsAt: input.startsAt ?? now,
          expiresAt: input.expiresAt ?? null,
          scheduled: Boolean(input.startsAt && new Date(input.startsAt).getTime() > Date.now()),
          changes,
        },
        simulated: false,
      });
    }
    return NextResponse.json({ preview: { kind: "ROLE_DEFINITION", activeAssignments: 0, affectedUsers: 0, changes: [] }, simulated: false });
  }

  if (input.action === "create") {
    const { data: dup } = await supabase.from("roles").select("id").ilike("name", input.role.name).is("archived_at", null).maybeSingle();
    if (dup) return NextResponse.json({ error: "ROLE_NAME_EXISTS" }, { status: 409 });

    const id = crypto.randomUUID();
    const code = customRoleCode(input.role.name, id);
    const { data: role, error } = await supabase
      .from("roles")
      .insert({
        id,
        code,
        name: input.role.name,
        description: input.role.description,
        base_role: input.role.baseRole,
        is_system: false,
        created_by: context.userId,
      })
      .select("*")
      .single();
    if (error || !role) return NextResponse.json({ error: "CREATE_FAILED", message: error?.message }, { status: 500 });

    await syncRolePermissions(supabase, id, input.role.permissions, input.role.deniedPermissions);
    await supabase.from("audit_logs").insert({
      actor_user_id: context.userId,
      actor_role: context.primaryRole,
      action: "CUSTOM_ROLE_CREATED",
      resource_type: "custom_role",
      resource_id: id,
      outcome: "SUCCESS",
      details: { roleId: id, roleName: input.role.name, reason: input.reason },
    });
    return NextResponse.json({ role: { ...role, ...input.role, isArchived: false }, simulated: false }, { status: 201 });
  }

  if (input.action === "update") {
    const { data: existing } = await supabase.from("roles").select("*").eq("id", input.roleId).eq("is_system", false).maybeSingle();
    if (!existing || existing.archived_at) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });

    const { error } = await supabase
      .from("roles")
      .update({
        name: input.role.name,
        description: input.role.description,
        base_role: input.role.baseRole,
        updated_at: now,
      })
      .eq("id", existing.id);
    if (error) return NextResponse.json({ error: "UPDATE_FAILED", message: error.message }, { status: 500 });

    await syncRolePermissions(supabase, existing.id, input.role.permissions, input.role.deniedPermissions);
    await supabase.from("audit_logs").insert({
      actor_user_id: context.userId,
      actor_role: context.primaryRole,
      action: "CUSTOM_ROLE_UPDATED",
      resource_type: "custom_role",
      resource_id: existing.id,
      outcome: "SUCCESS",
      details: { roleId: existing.id, roleName: input.role.name, reason: input.reason },
    });
    return NextResponse.json({ role: { ...existing, ...input.role, isArchived: false }, simulated: false });
  }

  if (input.action === "duplicate") {
    const { data: source } = await supabase
      .from("roles")
      .select("*, role_permissions(permissions(key)), role_permission_overrides(effect, permissions(key))")
      .eq("id", input.roleId)
      .eq("is_system", false)
      .maybeSingle();
    if (!source || source.archived_at) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });

    const perms = (source.role_permissions ?? [])
      .map((rp: { permissions: { key: string } | { key: string }[] }) => (Array.isArray(rp.permissions) ? rp.permissions[0] : rp.permissions)?.key)
      .filter(Boolean) as string[];
    const denied = (source.role_permission_overrides ?? [])
      .filter((ov: { effect: string }) => ov.effect === "DENY")
      .map((ov: { permissions: { key: string } | { key: string }[] }) => (Array.isArray(ov.permissions) ? ov.permissions[0] : ov.permissions)?.key)
      .filter(Boolean) as string[];

    const id = crypto.randomUUID();
    const { data: copy, error } = await supabase
      .from("roles")
      .insert({
        id,
        code: customRoleCode(input.name, id),
        name: input.name,
        description: source.description,
        base_role: source.base_role,
        is_system: false,
        created_by: context.userId,
      })
      .select("*")
      .single();
    if (error || !copy) return NextResponse.json({ error: "DUPLICATE_FAILED" }, { status: 500 });

    await syncRolePermissions(supabase, id, perms, denied);
    await supabase.from("audit_logs").insert({
      actor_user_id: context.userId,
      actor_role: context.primaryRole,
      action: "CUSTOM_ROLE_DUPLICATED",
      resource_type: "custom_role",
      resource_id: id,
      outcome: "SUCCESS",
      details: { roleId: id, roleName: input.name, sourceRoleId: source.id, reason: input.reason },
    });
    return NextResponse.json({ role: { ...copy, permissions: perms, deniedPermissions: denied, isArchived: false }, simulated: false }, { status: 201 });
  }

  if (input.action === "archive" || input.action === "restore") {
    const { data: role } = await supabase.from("roles").select("*").eq("id", input.roleId).eq("is_system", false).maybeSingle();
    if (!role) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    const archived = input.action === "archive";
    await supabase.from("roles").update({ archived_at: archived ? now : null, updated_at: now }).eq("id", role.id);
    if (archived) {
      await supabase
        .from("user_roles")
        .update({ is_active: false, revoked_at: now })
        .eq("role_id", role.id)
        .is("revoked_at", null);
    }
    await supabase.from("audit_logs").insert({
      actor_user_id: context.userId,
      actor_role: context.primaryRole,
      action: archived ? "CUSTOM_ROLE_ARCHIVED" : "CUSTOM_ROLE_RESTORED",
      resource_type: "custom_role",
      resource_id: role.id,
      outcome: "SUCCESS",
      details: { roleId: role.id, roleName: role.name, reason: input.reason },
    });
    return NextResponse.json({ role: { ...role, isArchived: archived, archivedAt: archived ? now : null }, simulated: false });
  }

  if (input.action === "assign") {
    const [{ data: role }, { data: user }, { data: membership }] = await Promise.all([
      supabase.from("roles").select("id, name, archived_at").eq("id", input.roleId).eq("is_system", false).maybeSingle(),
      supabase.from("user_profiles").select("id, primary_role_code").eq("id", input.userId).maybeSingle(),
      supabase.from("organization_memberships").select("id").eq("user_id", input.userId).eq("organization_id", input.organizationId).eq("status", "ACTIVE").maybeSingle(),
    ]);
    if (!role || role.archived_at) return NextResponse.json({ error: "ROLE_NOT_FOUND" }, { status: 404 });
    if (!user || user.primary_role_code === "SUPER_ADMIN") return NextResponse.json({ error: "USER_OR_ORGANIZATION_NOT_FOUND" }, { status: 404 });
    if (!membership) return NextResponse.json({ error: "ORGANIZATION_SCOPE_MISMATCH" }, { status: 422 });

    const { data: assignment, error } = await supabase
      .from("user_roles")
      .insert({
        user_id: input.userId,
        role_id: input.roleId,
        organization_id: input.organizationId,
        is_active: true,
        assigned_by: context.userId,
        assigned_at: now,
        starts_at: input.startsAt,
        expires_at: input.expiresAt ?? null,
      })
      .select("*")
      .single();
    if (error || !assignment) {
      if (error?.code === "23505") return NextResponse.json({ error: "ACTIVE_ASSIGNMENT_EXISTS" }, { status: 409 });
      return NextResponse.json({ error: "ASSIGN_FAILED", message: error?.message }, { status: 500 });
    }
    await supabase.from("audit_logs").insert({
      actor_user_id: context.userId,
      actor_role: context.primaryRole,
      organization_id: input.organizationId,
      action: "CUSTOM_ROLE_ASSIGNED",
      resource_type: "custom_role_assignment",
      resource_id: assignment.id,
      outcome: "SUCCESS",
      details: { roleId: role.id, roleName: role.name, userId: input.userId, reason: input.reason },
    });
    return NextResponse.json({ assignment, simulated: false }, { status: 201 });
  }

  const { data: assignment } = await supabase.from("user_roles").select("*").eq("id", input.assignmentId).maybeSingle();
  if (!assignment) return NextResponse.json({ error: "ASSIGNMENT_NOT_FOUND" }, { status: 404 });
  if (assignment.revoked_at) return NextResponse.json({ error: "ASSIGNMENT_ALREADY_REVOKED" }, { status: 409 });

  await supabase.from("user_roles").update({ is_active: false, revoked_at: now }).eq("id", assignment.id);
  await supabase.from("audit_logs").insert({
    actor_user_id: context.userId,
    actor_role: context.primaryRole,
    organization_id: assignment.organization_id,
    action: "CUSTOM_ROLE_REVOKED",
    resource_type: "custom_role_assignment",
    resource_id: assignment.id,
    outcome: "SUCCESS",
    details: { roleId: assignment.role_id, reason: input.reason },
  });
  return NextResponse.json({ assignment: { ...assignment, revokedAt: now, is_active: false }, simulated: false });
}
