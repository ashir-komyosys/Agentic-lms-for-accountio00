import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { recordAuditEvent } from "@/lib/audit/logger";
import { inviteStaff } from "@/lib/auth/invite";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { AppRoleCode } from "@/types/domain";

const noStore = { "Cache-Control": "private, no-store" };

async function management() {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED" || !context || context.accountStatus !== "ACTIVE" ||
      !context.emailVerified || !["ADMIN", "SUPER_ADMIN"].includes(context.primaryRole)) return null;
  const canList = context.primaryRole === "SUPER_ADMIN" || context.assignedRoles.some(role =>
    role.roleCode === "ADMIN" && role.organizationId === null && !role.customRoleId
  );
  const allowed = ["STUDENT", "TEACHER"].filter(role => authorizeAction(context, role.toLowerCase() + "s.manage").allowed);
  if (context.primaryRole === "SUPER_ADMIN" || authorizeAction(context, "admins.manage").allowed) {
    if (authorizeAction(context, "users.manage").allowed || authorizeAction(context, "admins.manage").allowed) {
      allowed.push("ADMIN");
    }
  }
  if (authorizeAction(context, "users.manage").allowed) {
    allowed.push("ORGANIZATION_COORDINATOR");
  }
  if (!allowed.length) return null;
  return {
    actor: context.userId,
    context,
    allowed,
    canList,
    db: context.mode === "supabase" ? createSupabaseAdminClient() : null,
  };
}

const forbidden = () => NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

async function canAccessTarget(manager: NonNullable<Awaited<ReturnType<typeof management>>>, targetId: string, role: string) {
  if (manager.context.primaryRole === "SUPER_ADMIN") return true;
  if (!manager.db) return false;
  const permission = `${role.toLowerCase()}s.manage`;
  const { data, error } = await manager.db.from("organization_memberships")
    .select("organization_id").eq("user_id", targetId).eq("status", "ACTIVE");
  if (error) return false;
  return (data ?? []).every(item => authorizeAction(manager.context, permission, { organizationId: item.organization_id }).allowed);
}

export async function GET(request: Request) {
  const manager = await management();
  if (!manager) return forbidden();
  const params = new URL(request.url).searchParams;

  // Permanent deletion dependency preview (Super Admin or delegated users.delete)
  const deletePreviewId = params.get("deletePreview");
  if (deletePreviewId) {
    if (manager.context.primaryRole !== "SUPER_ADMIN" && !authorizeAction(manager.context, "users.delete").allowed) return forbidden();
    if (!z.string().uuid().safeParse(deletePreviewId).success) {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    if (manager.context.mode === "demo_mock") {
      const store = getDemoStore();
      const target = store.users.find((u) => u.id === deletePreviewId);
      if (!target) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      if (target.primaryRole === "SUPER_ADMIN") return forbidden();
      const enrollments = store.enrollments.filter((e) => e.studentId === target.id).length;
      const submissions = store.submissions.filter((s) => s.studentId === target.id).length;
      const gradesIssued = store.submissions.filter((s) => s.gradedBy === target.id).length;
      const attendanceRecords = store.attendanceRecords.filter((a) => a.studentId === target.id).length;
      const researchContributions = store.researchContributions.filter((r) => r.contributorId === target.id).length;
      const certificates = store.certificates.filter((c) => c.studentId === target.id).length;
      const auditRecords = store.auditLogs.filter((l) => l.actorUserId === target.id).length;
      const organizationMemberships = target.organizationId ? 1 : 0;
      return NextResponse.json({
        userId: target.id,
        email: target.email,
        fullName: target.fullName,
        role: target.primaryRole,
        dependencies: {
          enrollments,
          submissions,
          gradesIssued,
          attendanceRecords,
          researchContributions,
          certificates,
          organizationMemberships,
          auditRecords,
        },
        hasRetainedAcademicHistory:
          enrollments + submissions + gradesIssued + attendanceRecords + researchContributions + certificates + auditRecords > 0,
      }, { headers: noStore });
    }

    const { data, error } = await manager.db!.rpc("super_admin_manage_account", {
      actor: manager.actor,
      payload: { action: "delete_preview", target: deletePreviewId },
    });
    if (error) {
      return NextResponse.json(
        { error: "PREVIEW_FAILED", message: "Could not inspect account dependencies." },
        { status: error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 503 }
      );
    }
    return NextResponse.json(data, { headers: noStore });
  }

  // User profile, activity & academic progress detail view
  const detailId = params.get("detail");
  if (detailId) {
    if (!z.string().uuid().safeParse(detailId).success) {
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    }
    if (manager.context.mode === "demo_mock") {
      const store = getDemoStore();
      const target = store.users.find((u) => u.id === detailId);
      if (!target) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      if (manager.context.primaryRole !== "SUPER_ADMIN" && target.primaryRole === "SUPER_ADMIN") return forbidden();
      const org = target.organizationId ? store.organizations.find((o) => o.id === target.organizationId) : null;
      const activity = store.auditLogs
        .filter((log) => log.actorUserId === target.id || log.resourceId === target.id)
        .slice(0, 20)
        .map((log) => ({ id: log.id, action: log.action, resourceType: log.resourceType, outcome: log.outcome, createdAt: log.createdAt }));
      const enrollments = store.enrollments
        .filter((e) => e.studentId === target.id)
        .map((e) => ({
          id: e.id,
          courseTitle: store.courses.find((c) => c.id === e.courseId)?.title ?? "Course",
          batchName: store.batches.find((b) => b.id === e.batchId)?.name ?? "Batch",
          status: e.status,
          enrolledAt: new Date().toISOString(),
        }));
      return NextResponse.json({
        user: {
          id: target.id,
          full_name: target.fullName,
          email: target.email,
          phone: target.phone,
          primary_role_code: target.primaryRole,
          account_status: target.accountStatus,
          email_verified: target.emailVerified,
          organization_id: target.organizationId,
          organization_name: org?.name ?? "Accountio (Platform)",
        },
        activity,
        enrollments,
      }, { headers: noStore });
    }

    const db = manager.db!;
    const { data: profile, error: profErr } = await db
      .from("user_profiles")
      .select("id, full_name, email, phone, primary_role_code, account_status, email_verified, created_at")
      .eq("id", detailId)
      .maybeSingle();
    if (profErr) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
    if (!profile) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (manager.context.primaryRole !== "SUPER_ADMIN" &&
      (!manager.allowed.includes(profile.primary_role_code) || !await canAccessTarget(manager, profile.id, profile.primary_role_code))) {
      return forbidden();
    }

    const [{ data: memberships }, { data: audits }, { data: enrollments }] = await Promise.all([
      db.from("organization_memberships").select("organization_id, membership_role, is_primary, organizations(name)").eq("user_id", detailId).eq("status", "ACTIVE").limit(10),
      db.from("audit_logs").select("id, action, resource_type, outcome, created_at").or(`actor_user_id.eq.${detailId},resource_id.eq.${detailId}`).order("created_at", { ascending: false }).limit(15),
      db.from("enrollments").select("id, status, enrolled_at, courses(title), batches(name)").eq("student_id", detailId).limit(20),
    ]);
    const primaryMem = (memberships ?? []).find((m) => m.is_primary) ?? memberships?.[0] as { organization_id?: string; organizations?: { name?: string } | Array<{ name?: string }> } | undefined;
    const orgRel = primaryMem?.organizations;
    const orgName = Array.isArray(orgRel) ? orgRel[0]?.name : orgRel?.name;

    return NextResponse.json({
      user: {
        ...profile,
        organization_id: primaryMem?.organization_id ?? null,
        organization_name: orgName ?? "Accountio (Platform)",
      },
      memberships: (memberships ?? []).map((m: Record<string, unknown>) => {
        const rel = Array.isArray(m.organizations) ? m.organizations[0] : m.organizations;
        return {
          organizationId: String(m.organization_id),
          organizationName: String((rel as { name?: string } | null)?.name ?? "Institution"),
          membershipRole: String(m.membership_role ?? ""),
          isPrimary: Boolean(m.is_primary),
        };
      }),
      activity: (audits ?? []).map((a) => ({
        id: a.id,
        action: a.action,
        resourceType: a.resource_type,
        outcome: a.outcome,
        createdAt: a.created_at,
      })),
      enrollments: (enrollments ?? []).map((e: Record<string, unknown>) => {
        const crs = Array.isArray(e.courses) ? e.courses[0] : e.courses;
        const bch = Array.isArray(e.batches) ? e.batches[0] : e.batches;
        return {
          id: String(e.id),
          courseTitle: String((crs as { title?: string } | null)?.title ?? "Course"),
          batchName: String((bch as { name?: string } | null)?.name ?? "Batch"),
          status: String(e.status),
          enrolledAt: String(e.enrolled_at),
        };
      }),
    }, { headers: noStore });
  }

  if (params.get("list") === "true") {
    if (!manager.canList) return forbidden();
    const role = params.get("role");
    const allowSuperInFilter = manager.context.primaryRole === "SUPER_ADMIN" && role === "SUPER_ADMIN";
    if (role && !manager.allowed.includes(role) && !allowSuperInFilter) return forbidden();
    const status = params.get("status");
    const allowedStatuses = (manager.context.primaryRole === "SUPER_ADMIN" || authorizeAction(manager.context, "users.manage").allowed)
      ? ["ACTIVE", "SUSPENDED", "ARCHIVED"]
      : ["ACTIVE", "SUSPENDED"];
    if (status && !allowedStatuses.includes(status)) return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400 });

    const limitParam = Number(params.get("limit") ?? 20);
    const pageSize = limitParam === 10 ? 10 : limitParam === 25 ? 25 : limitParam === 50 ? 50 : 20;
    const filters = z.object({
      q: z.string().trim().max(100),
      offset: z.coerce.number().int().min(0).max(1_000_000).multipleOf(pageSize),
      verified: z.enum(["", "true", "false"]),
      organizationId: z.string().uuid().optional().or(z.literal("")),
    }).safeParse({
      q: params.get("q") ?? "",
      offset: params.get("offset") ?? 0,
      verified: params.get("verified") ?? "",
      organizationId: params.get("organizationId") ?? "",
    });
    if (!filters.success) return NextResponse.json({ error: "INVALID_FILTERS" }, { status: 400 });
    const { q, offset, verified, organizationId } = filters.data;

    if (manager.context.mode === "demo_mock") {
      const store = getDemoStore();
      const orgMap = new Map(store.organizations.map((o) => [o.id, o.name]));
      const rolesFilter = role
        ? [role]
        : manager.context.primaryRole === "SUPER_ADMIN"
        ? ["SUPER_ADMIN", ...manager.allowed]
        : manager.allowed;
      const needle = q.toLowerCase();
      const allMatches = store.users
        .filter((u) => rolesFilter.includes(u.primaryRole))
        .filter((u) => (status ? u.accountStatus === status : u.accountStatus !== "ARCHIVED"))
        .filter((u) => !verified || String(u.emailVerified) === verified)
        .filter((u) => !organizationId || u.organizationId === organizationId)
        .filter((u) => !needle || u.fullName.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle));
      const slice = allMatches.slice(offset, offset + pageSize).map((u) => ({
        id: u.id,
        full_name: u.fullName,
        email: u.email,
        primary_role_code: u.primaryRole,
        account_status: u.accountStatus,
        email_verified: u.emailVerified,
        organization_id: u.organizationId,
        organization_name: u.organizationId ? orgMap.get(u.organizationId) ?? "Institution" : "Accountio (Platform)",
      }));
      return NextResponse.json({
        accounts: slice,
        totalCount: allMatches.length,
        manageableRoles: manager.allowed,
        nextOffset: allMatches.length > offset + pageSize ? offset + pageSize : null,
      }, { headers: noStore });
    }

    const db = manager.db!;
    let orgMemberIds: string[] | null = null;
    if (organizationId) {
      const { data: orgMem, error: orgMemErr } = await db
        .from("organization_memberships")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("status", "ACTIVE")
        .limit(1000);
      if (orgMemErr) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
      orgMemberIds = (orgMem ?? []).map((m) => m.user_id);
      if (!orgMemberIds.length) {
        return NextResponse.json({ accounts: [], totalCount: 0, manageableRoles: manager.allowed, nextOffset: null }, { headers: noStore });
      }
    }

    const rolesQuery = role ? [role] : manager.allowed;

    let query = db.from("user_profiles")
      .select("id,full_name,email,primary_role_code,account_status,email_verified,created_at", { count: "exact" })
      .in("primary_role_code", rolesQuery);

    if (status === "ARCHIVED") {
      query = query.not("archived_at", "is", null);
    } else {
      query = query.is("archived_at", null).in("account_status", status ? [status] : ["ACTIVE", "SUSPENDED"]);
    }
    if (orgMemberIds) query = query.in("id", orgMemberIds);
    if (q) query = query.ilike(q.includes("@") ? "email" : "full_name", "%" + q.replace(/[\\%_*]/g, "\\$&") + "%");
    if (verified) query = query.eq("email_verified", verified === "true");
    query = query.order("created_at", { ascending: false }).order("id");

    const { data, count, error } = await query.range(offset, offset + pageSize);
    if (error || !data) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
    const page = data.slice(0, pageSize);

    const userIds = page.map((account) => account.id);
    const { data: memberships, error: membershipError } = userIds.length
      ? await db.from("organization_memberships")
          .select("user_id,organization_id,organizations(name)")
          .in("user_id", userIds)
          .eq("status", "ACTIVE")
          .limit(1000)
      : { data: [], error: null };

    if (membershipError || !memberships || memberships.length === 1000) {
      return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
    }

    let visible = page;
    if (manager.context.primaryRole !== "SUPER_ADMIN" && page.length) {
      visible = page.filter(account => memberships.every(membership => membership.user_id !== account.id ||
        authorizeAction(manager.context, account.primary_role_code.toLowerCase() + "s.manage", {
          organizationId: membership.organization_id,
        }).allowed));
    }

    const memByUser = new Map<string, { id: string; name: string }>();
    for (const m of memberships as Array<{ user_id: string; organization_id: string; organizations?: { name?: string } | Array<{ name?: string }> }>) {
      if (!memByUser.has(m.user_id)) {
        const orgRel = m.organizations;
        const orgName = Array.isArray(orgRel) ? orgRel[0]?.name : orgRel?.name;
        memByUser.set(m.user_id, { id: m.organization_id, name: orgName ?? "Institution" });
      }
    }

    return NextResponse.json({
      accounts: visible.map((u) => {
        const org = memByUser.get(u.id);
        return {
          ...u,
          organization_id: org?.id ?? null,
          organization_name: org?.name ?? "Accountio (Platform)",
        };
      }),
      totalCount: count ?? visible.length,
      manageableRoles: manager.allowed,
      nextOffset: data.length > pageSize ? offset + pageSize : null,
    }, { headers: noStore });
  }

  const email = params.get("email")?.trim().toLowerCase();
  if (!email || !z.string().email().safeParse(email).success)
    return NextResponse.json({ error: "INVALID_EMAIL" }, { status: 400 });

  if (manager.context.mode === "demo_mock") {
    const store = getDemoStore();
    const u = store.users.find((candidate) => candidate.email.toLowerCase() === email && candidate.accountStatus !== "ARCHIVED" && manager.allowed.includes(candidate.primaryRole));
    return NextResponse.json({
      account: u ? {
        id: u.id, full_name: u.fullName, email: u.email, primary_role_code: u.primaryRole, account_status: u.accountStatus,
      } : null,
    }, { headers: noStore });
  }

  const { data, error } = await manager.db!.from("user_profiles").select("id,full_name,email,primary_role_code,account_status")
    .eq("email", email).in("primary_role_code", manager.allowed).is("archived_at", null)
    .in("account_status", ["ACTIVE", "SUSPENDED"]).maybeSingle();
  if (error) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  const account = data && await canAccessTarget(manager, data.id, data.primary_role_code) ? data : null;
  return NextResponse.json({ account }, { headers: noStore });
}

export async function POST(request: Request) {
  const manager = await management();
  if (!manager) return forbidden();
  const body = await request.json().catch(() => null);

  if (body && typeof body === "object" && body.action === "create_user") {
    const canInviteUsers = manager.context.primaryRole === "SUPER_ADMIN" || authorizeAction(manager.context, "users.manage").allowed;
    if (!canInviteUsers) return forbidden();
    const createUserSchema = z.object({
      action: z.literal("create_user"),
      fullName: z.string().trim().min(2).max(255),
      email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
      role: z.enum(["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"]),
      organizationId: z.string().uuid().nullable().optional(),
      phone: z.string().trim().max(40).optional().default(""),
    }).strict();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
    const input = parsed.data;
    if (input.role === "ADMIN" && manager.context.primaryRole !== "SUPER_ADMIN" && !authorizeAction(manager.context, "admins.manage").allowed) {
      return forbidden();
    }

    if (manager.context.mode === "demo_mock") {
      const store = getDemoStore();
      if (store.users.some((u) => u.email.toLowerCase() === input.email)) {
        return NextResponse.json({ error: "EMAIL_EXISTS", message: "An account with that email already exists." }, { status: 409 });
      }
      if (input.organizationId && !store.organizations.some((o) => o.id === input.organizationId && o.status === "ACTIVE")) {
        return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND", message: "Choose an active organization." }, { status: 404 });
      }
      if (input.role === "ORGANIZATION_COORDINATOR" && !input.organizationId) {
        return NextResponse.json({ error: "ORGANIZATION_REQUIRED", message: "Organization Coordinators must be assigned to an active organization." }, { status: 400 });
      }
      const userId = crypto.randomUUID();
      store.users.unshift({
        id: userId,
        email: input.email,
        fullName: input.fullName,
        phone: input.phone || "",
        primaryRole: input.role,
        accountStatus: "ACTIVE",
        emailVerified: true,
        organizationId: input.organizationId ?? null,
      });
      appendDemoAuditLog(store, {
        actorUserId: manager.actor,
        actorRole: manager.context.primaryRole,
        organizationId: input.organizationId ?? null,
        action: "USER_PROVISIONED",
        resourceType: "users",
        resourceId: userId,
        details: { role: input.role, email: input.email, simulated: true },
      });
      return NextResponse.json({ message: `${input.fullName} added to the workspace.`, userId }, { status: 201 });
    }

    if (input.role === "ORGANIZATION_COORDINATOR" && !input.organizationId) {
      return NextResponse.json({ error: "ORGANIZATION_REQUIRED", message: "Select an active organization for Organization Coordinator invites." }, { status: 400 });
    }
    const result = await inviteStaff(manager.db!, getServerEnv().NEXT_PUBLIC_APP_URL, {
      actor: manager.actor,
      organization: input.role === "ADMIN" ? null : (input.organizationId ?? null),
      role: input.role,
      email: input.email,
      name: input.fullName,
      phone: input.phone || undefined,
    });
    if (result === "sent") return NextResponse.json({ message: `Secure invitation email sent to ${input.email}.` }, { status: 201 });
    if (result === "existing") return NextResponse.json({ message: "This account is already provisioned." }, { status: 200 });
    return NextResponse.json(
      { error: "INVITE_FAILED", message: `Account invitation ${result}. Check the details or email configuration before retrying.` },
      { status: result === "conflict" ? 409 : 503 }
    );
  }

  // Password recovery action
  const input = z.object({
    target: z.string().uuid(),
    reason: z.string().trim().min(5).max(500),
  }).strict().safeParse(body);
  if (!input.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });

  const { target, reason } = input.data;
  if (target === manager.actor) return forbidden();

  if (manager.context.mode === "demo_mock") {
    const store = getDemoStore();
    const user = store.users.find((u) => u.id === target && u.accountStatus !== "ARCHIVED");
    if (!user || user.primaryRole === "SUPER_ADMIN") return forbidden();
    appendDemoAuditLog(store, {
      actorUserId: manager.actor,
      actorRole: manager.context.primaryRole,
      organizationId: user.organizationId,
      action: "PASSWORD_RECOVERY_REQUESTED",
      resourceType: "user_profiles",
      resourceId: target,
      details: { reason, simulated: true },
    });
    return NextResponse.json({ message: `Demo mode: audited password recovery trigger for ${user.email}. No live email sent.` });
  }

  const db = manager.db!;
  const { data: account, error } = await db.from("user_profiles")
    .select("email,primary_role_code").eq("id", target).eq("account_status", "ACTIVE")
    .eq("email_verified", true).is("archived_at", null).maybeSingle();
  if (error || !account || !manager.allowed.includes(account.primary_role_code) ||
      !await canAccessTarget(manager, target, account.primary_role_code)) return forbidden();

  const owner = await db.from("user_roles").select("roles!inner(code)")
    .eq("user_id", target).eq("roles.code", "SUPER_ADMIN").limit(1);
  if (owner.error || !owner.data || owner.data.length) return forbidden();

  const { data: authData, error: authError } = await db.auth.admin.getUserById(target);
  if (authError || !authData.user?.email_confirmed_at ||
      authData.user.email?.toLowerCase() !== account.email.toLowerCase()) return forbidden();

  const recorded = await recordAuditEvent({
    actorUserId: manager.actor, actorRole: manager.context.primaryRole, action: "PASSWORD_RECOVERY_REQUESTED",
    resourceType: "user_profiles", resourceId: target, details: { reason },
  });
  if (!recorded) return NextResponse.json({ error: "RECOVERY_UNAVAILABLE" }, { status: 503 });

  const env = getServerEnv();
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: recoveryError } = await client.auth.resetPasswordForEmail(account.email, {
    redirectTo: new URL("/auth/set-password", env.NEXT_PUBLIC_APP_URL).toString(),
  });
  if (recoveryError) return NextResponse.json({ error: "RECOVERY_UNAVAILABLE", message: "Recovery could not be requested. Check email configuration and retry later." }, { status: 503 });
  return NextResponse.json({ message: "Recovery requested. Ask the account holder to check their email." });
}

export async function PATCH(request: Request) {
  const manager = await management();
  if (!manager) return forbidden();
  const raw = await request.json().catch(() => null);

  if (raw && typeof raw === "object" && "action" in raw) {
    const extSchema = z.discriminatedUnion("action", [
      z.object({ action: z.literal("edit_profile"), target: z.string().uuid(), fullName: z.string().trim().min(2).max(255), phone: z.string().trim().max(40).default(""), reason: z.string().trim().min(5).max(500) }),
      z.object({ action: z.literal("change_role"), target: z.string().uuid(), role: z.enum(["ADMIN", "ORGANIZATION_COORDINATOR", "TEACHER", "STUDENT"]), organizationId: z.string().uuid().nullable().optional(), reason: z.string().trim().min(5).max(500) }),
      z.object({ action: z.literal("change_organization"), target: z.string().uuid(), organizationId: z.string().uuid().nullable(), reason: z.string().trim().min(5).max(500) }),
      z.object({ action: z.literal("add_membership"), target: z.string().uuid(), organizationId: z.string().uuid(), reason: z.string().trim().min(5).max(500) }),
      z.object({ action: z.literal("remove_membership"), target: z.string().uuid(), organizationId: z.string().uuid(), reason: z.string().trim().min(5).max(500) }),
      z.object({ action: z.literal("archive"), target: z.string().uuid(), reason: z.string().trim().min(5).max(500) }),
      z.object({ action: z.literal("restore_archived"), target: z.string().uuid(), reason: z.string().trim().min(5).max(500) }),
    ]);
    const parsed = extSchema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", issues: parsed.error.flatten() }, { status: 400 });
    const data = parsed.data;
    const canManageExt = manager.context.primaryRole === "SUPER_ADMIN" || authorizeAction(manager.context, "users.manage").allowed;
    if (!canManageExt || data.target === manager.actor) return forbidden();

    if (manager.context.mode === "demo_mock") {
      const store = getDemoStore();
      const user = store.users.find((u) => u.id === data.target);
      if (!user) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      if (user.primaryRole === "SUPER_ADMIN") {
        return NextResponse.json({ error: "PROTECTED_OWNER", message: "The Super Admin owner account cannot be modified or archived." }, { status: 403 });
      }
      if (data.action === "edit_profile") {
        user.fullName = data.fullName;
        user.phone = data.phone;
      } else if (data.action === "change_role") {
        if (data.role === "ORGANIZATION_COORDINATOR" && !user.organizationId && !data.organizationId) {
          return NextResponse.json({ error: "ORGANIZATION_REQUIRED", message: "Select an organization for Organization Coordinator." }, { status: 400 });
        }
        user.primaryRole = data.role as AppRoleCode;
        if (data.organizationId) user.organizationId = data.organizationId;
      } else if (data.action === "change_organization" || data.action === "add_membership") {
        if (data.organizationId && !store.organizations.some((o) => o.id === data.organizationId)) {
          return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
        }
        user.organizationId = data.organizationId;
      } else if (data.action === "remove_membership") {
        if (user.organizationId === data.organizationId) user.organizationId = null;
      } else if (data.action === "archive") {
        user.accountStatus = "ARCHIVED";
      } else if (data.action === "restore_archived") {
        user.accountStatus = "ACTIVE";
      }
      appendDemoAuditLog(store, {
        actorUserId: manager.actor,
        actorRole: manager.context.primaryRole,
        organizationId: user.organizationId,
        action: `ACCOUNT_${data.action.toUpperCase()}`,
        resourceType: "user_profiles",
        resourceId: user.id,
        details: { reason: data.reason, simulated: true },
      });
      return NextResponse.json({ updated: true });
    }

    const { data: rpcData, error: rpcErr } = await manager.db!.rpc("super_admin_manage_account", {
      actor: manager.actor,
      payload: data,
    });
    if (rpcErr) {
      return NextResponse.json(
        { error: "ACCOUNT_MUTATION_FAILED", message: rpcErr.message || "Could not update account." },
        { status: rpcErr.code === "42501" ? 403 : rpcErr.code === "P0002" ? 404 : 422 }
      );
    }
    return NextResponse.json(rpcData ?? { updated: true });
  }

  // Suspend / restore active/suspended accounts
  const input = z.object({ target: z.string().uuid(), suspend: z.boolean(), reason: z.string().trim().min(5).max(500) })
    .strict().safeParse(raw);
  if (!input.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });

  if (manager.context.mode === "demo_mock") {
    const store = getDemoStore();
    const user = store.users.find((u) => u.id === input.data.target && u.accountStatus !== "ARCHIVED");
    if (!user || user.primaryRole === "SUPER_ADMIN" || !manager.allowed.includes(user.primaryRole)) return forbidden();
    user.accountStatus = input.data.suspend ? "SUSPENDED" : "ACTIVE";
    appendDemoAuditLog(store, {
      actorUserId: manager.actor,
      actorRole: manager.context.primaryRole,
      organizationId: user.organizationId,
      action: input.data.suspend ? "ACCOUNT_SUSPENDED" : "ACCOUNT_RESTORED",
      resourceType: "user_profiles",
      resourceId: user.id,
      details: { reason: input.data.reason, simulated: true },
    });
    return NextResponse.json({ updated: true });
  }

  const db = manager.db!;
  const { data: target, error } = await db.from("user_profiles").select("primary_role_code")
    .eq("id", input.data.target).maybeSingle();
  if (error || !target || !manager.allowed.includes(target.primary_role_code)) return forbidden();
  if (!await canAccessTarget(manager, input.data.target, target.primary_role_code)) return forbidden();
  const result = await db.rpc("manage_lms_account", { actor: manager.actor, ...input.data });
  if (result.error) return NextResponse.json({ error: "CHANGE_FAILED" },
    { status: result.error.code === "42501" ? 403 : result.error.code === "P0002" ? 409 : 503 });
  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const manager = await management();
  const canDeleteUsers = manager && (manager.context.primaryRole === "SUPER_ADMIN" || authorizeAction(manager.context, "users.delete").allowed);
  if (!canDeleteUsers) return forbidden();

  const parsed = z.object({
    target: z.string().uuid(),
    confirmEmail: z.string().trim().email(),
    reauthPassword: z.string().min(8).max(200),
    reason: z.string().trim().min(5).max(500),
  }).strict().safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Provide target, matching confirmation email, your current password, and a reason.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const { target, confirmEmail, reauthPassword, reason } = parsed.data;
  if (target === manager.actor) return forbidden();

  if (manager.context.mode === "demo_mock") {
    const expectedDemoPassword = process.env.DEV_DEMO_PASSWORD || "AccountioDev#2026!";
    if (reauthPassword !== expectedDemoPassword) {
      return NextResponse.json(
        { error: "REAUTH_REQUIRED", message: "Recent reauthentication failed. Enter your current demo password." },
        { status: 401 }
      );
    }

    const store = getDemoStore();
    const idx = store.users.findIndex((u) => u.id === target);
    if (idx === -1) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const user = store.users[idx];
    if (user.primaryRole === "SUPER_ADMIN") {
      return NextResponse.json({ error: "PROTECTED_OWNER", message: "The Super Admin owner account cannot be deleted." }, { status: 403 });
    }
    if (user.email.toLowerCase() !== confirmEmail.toLowerCase()) {
      return NextResponse.json({ error: "CONFIRMATION_MISMATCH", message: "Confirmation email does not match target account." }, { status: 422 });
    }
    const hasHistory =
      store.enrollments.some((e) => e.studentId === target) ||
      store.submissions.some((s) => s.studentId === target || s.gradedBy === target) ||
      store.attendanceRecords.some((a) => a.studentId === target) ||
      store.researchContributions.some((r) => r.contributorId === target) ||
      store.certificates.some((c) => c.studentId === target);

    appendDemoAuditLog(store, {
      actorUserId: manager.actor,
      actorRole: manager.context.primaryRole,
      organizationId: user.organizationId,
      action: "ACCOUNT_PERMANENTLY_DELETED",
      resourceType: "user_profiles",
      resourceId: target,
      details: { retainedAcademicHistory: hasHistory, reason, simulated: true },
    });

    store.userPermissionOverrides = store.userPermissionOverrides.filter((o) => o.userId !== target);
    if (hasHistory) {
      user.fullName = "Deleted Account";
      user.email = `deleted-${target.slice(0, 8)}@deleted.invalid`;
      user.phone = "";
      user.accountStatus = "ARCHIVED";
      user.emailVerified = false;
    } else {
      store.users.splice(idx, 1);
    }
    return NextResponse.json({ deleted: true, anonymizedHistory: hasHistory, state: "COMPLETED" });
  }

  // Live Supabase: verify actor's current password via non-persisting Auth client
  const env = getServerEnv();
  const reauthClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: reauthErr } = await reauthClient.auth.signInWithPassword({
    email: manager.context.email,
    password: reauthPassword,
  });
  if (reauthErr) {
    await recordAuditEvent({
      actorUserId: manager.actor,
      actorRole: manager.context.primaryRole,
      action: "ACCOUNT_DELETE_REAUTH_FAILED",
      resourceType: "user_profiles",
      resourceId: target,
      outcome: "DENIED",
      details: { reason: "Invalid reauthentication credential" },
    });
    return NextResponse.json(
      { error: "REAUTH_REQUIRED", message: "Recent reauthentication failed. Verify your Super Admin password and retry." },
      { status: 401 }
    );
  }

  const { data: rpcData, error: rpcErr } = await manager.db!.rpc("super_admin_manage_account", {
    actor: manager.actor,
    payload: { action: "delete_account", target, confirmEmail, reason },
  });
  if (rpcErr) {
    return NextResponse.json(
      { error: "DELETE_FAILED", message: rpcErr.message || "Could not delete account." },
      { status: rpcErr.code === "42501" ? 403 : rpcErr.code === "P0002" ? 404 : 422 }
    );
  }

  // Remove or permanently lock Supabase Auth identity so sessions & credentials are revoked.
  // When academic/audit history is retained, user_profiles remains anonymized; deleting auth.users
  // would cascade-delete user_profiles and collide with audit_append_only, so we ban & anonymize Auth instead.
  const anonymized = Boolean(rpcData?.anonymizedHistory);
  const { error: authDelErr } = anonymized
    ? await manager.db!.auth.admin.updateUserById(target, {
        email: `deleted-${target.replace(/-/g, "")}@deleted.invalid`,
        password: crypto.randomBytes(32).toString("hex"),
        ban_duration: "876000h",
        user_metadata: { deleted: true, full_name: "Deleted Account" },
      })
    : await manager.db!.auth.admin.deleteUser(target);
  if (authDelErr) {
    await manager.db!.rpc("super_admin_manage_account", {
      actor: manager.actor,
      payload: { action: "delete_mark_state", target, state: "FAILED", lastError: authDelErr.message },
    });
    await recordAuditEvent({
      actorUserId: manager.actor,
      actorRole: manager.context.primaryRole,
      action: "AUTH_DELETE_CLEANUP_PENDING",
      resourceType: "auth.users",
      resourceId: target,
      outcome: "ERROR",
      details: { message: authDelErr.message },
    });
    return NextResponse.json(
      { error: "PARTIAL_DELETE", message: "Database access was revoked, but Auth cleanup failed and was recorded for retry.", state: "FAILED" },
      { status: 503 }
    );
  }

  await manager.db!.rpc("super_admin_manage_account", {
    actor: manager.actor,
    payload: { action: "delete_mark_state", target, state: "COMPLETED", lastError: "" },
  });

  return NextResponse.json({ ...(rpcData ?? {}), deleted: true, state: "COMPLETED" });
}
