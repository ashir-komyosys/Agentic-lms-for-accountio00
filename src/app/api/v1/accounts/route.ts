import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";
import { recordAuditEvent } from "@/lib/audit/logger";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

async function management() {
  const { context } = await loadServerAuthContext();
  if (!context || context.mode !== "supabase" || context.accountStatus !== "ACTIVE" ||
      !context.emailVerified || !["ADMIN", "SUPER_ADMIN"].includes(context.primaryRole)) return null;
  const canList = context.primaryRole === "SUPER_ADMIN" || context.assignedRoles.some(role =>
    role.roleCode === "ADMIN" && role.organizationId === null && !role.customRoleId
  );
  const allowed = ["STUDENT", "TEACHER"].filter(role => authorizeAction(context, role.toLowerCase() + "s.manage").allowed);
  if (context.primaryRole === "SUPER_ADMIN" && authorizeAction(context, "users.manage").allowed)
    allowed.push("ADMIN", "ORGANIZATION_COORDINATOR");
  return allowed.length ? { actor: context.userId, context, allowed, canList, db: createSupabaseAdminClient() } : null;
}

const forbidden = () => NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

async function canAccessTarget(manager: NonNullable<Awaited<ReturnType<typeof management>>>, targetId: string, role: string) {
  if (manager.context.primaryRole === "SUPER_ADMIN") return true;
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
  if (params.get("list") === "true") {
    if (!manager.canList) return forbidden();
    const role = params.get("role");
    if (role && !manager.allowed.includes(role)) return forbidden();
    const status = params.get("status");
    if (status && !["ACTIVE", "SUSPENDED"].includes(status)) return NextResponse.json({ error: "INVALID_STATUS" }, { status: 400 });
    const filters = z.object({
      q: z.string().trim().max(100),
      offset: z.coerce.number().int().min(0).max(1_000_000).multipleOf(20),
      verified: z.enum(["", "true", "false"]),
    }).safeParse({ q: params.get("q") ?? "", offset: params.get("offset") ?? 0, verified: params.get("verified") ?? "" });
    if (!filters.success) return NextResponse.json({ error: "INVALID_FILTERS" }, { status: 400 });
    const { q, offset, verified } = filters.data;
    const pageSize = 20;
    let query = manager.db.from("user_profiles")
      .select("id,full_name,email,primary_role_code,account_status,email_verified")
      .in("primary_role_code", role ? [role] : manager.allowed).is("archived_at", null)
      .in("account_status", status ? [status] : ["ACTIVE", "SUSPENDED"])
      .order("created_at", { ascending: false }).order("id");
    if (q) query = query.ilike(q.includes("@") ? "email" : "full_name", "%" + q.replace(/[\\%_*]/g, "\\$&") + "%");
    if (verified) query = query.eq("email_verified", verified === "true");
    const { data, error } = await query.range(offset, offset + pageSize);
    if (error || !data) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
    const page = data.slice(0, pageSize);
    let visible = page;
    if (manager.context.primaryRole !== "SUPER_ADMIN" && page.length) {
      const { data: memberships, error: membershipError } = await manager.db.from("organization_memberships")
        .select("user_id,organization_id").in("user_id", page.map(account => account.id)).eq("status", "ACTIVE")
        .limit(1000);
      if (membershipError || !memberships || memberships.length === 1000) {
        return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
      }
      visible = page.filter(account => memberships.every(membership => membership.user_id !== account.id ||
        authorizeAction(manager.context, account.primary_role_code.toLowerCase() + "s.manage", {
          organizationId: membership.organization_id,
        }).allowed));
    }
    return NextResponse.json({
      accounts: visible,
      manageableRoles: manager.allowed,
      nextOffset: data.length > pageSize ? offset + pageSize : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const email = params.get("email")?.trim().toLowerCase();
  if (!email || !z.string().email().safeParse(email).success)
    return NextResponse.json({ error: "INVALID_EMAIL" }, { status: 400 });
  const { data, error } = await manager.db.from("user_profiles").select("id,full_name,email,primary_role_code,account_status")
    .eq("email", email).in("primary_role_code", manager.allowed).is("archived_at", null)
    .in("account_status", ["ACTIVE", "SUSPENDED"]).maybeSingle();
  if (error) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  const account = data && await canAccessTarget(manager, data.id, data.primary_role_code) ? data : null;
  return NextResponse.json({ account }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const manager = await management();
  if (!manager) return forbidden();
  const input = z.object({
    target: z.string().uuid(),
    reason: z.string().trim().min(5).max(500),
  }).strict().safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });

  const { target, reason } = input.data;
  if (target === manager.actor) return forbidden();
  const { data: account, error } = await manager.db.from("user_profiles")
    .select("email,primary_role_code").eq("id", target).eq("account_status", "ACTIVE")
    .eq("email_verified", true).is("archived_at", null).maybeSingle();
  if (error || !account || !manager.allowed.includes(account.primary_role_code) ||
      !await canAccessTarget(manager, target, account.primary_role_code)) return forbidden();

  const owner = await manager.db.from("user_roles").select("roles!inner(code)")
    .eq("user_id", target).eq("roles.code", "SUPER_ADMIN").limit(1);
  if (owner.error || !owner.data || owner.data.length) return forbidden();

  const { data: authData, error: authError } = await manager.db.auth.admin.getUserById(target);
  if (authError || !authData.user?.email_confirmed_at ||
      authData.user.email?.toLowerCase() !== account.email.toLowerCase()) return forbidden();

  const recorded = await recordAuditEvent({
    actorUserId: manager.actor, actorRole: manager.context.primaryRole, action: "PASSWORD_RECOVERY_REQUESTED",
    resourceType: "user_profiles", resourceId: target, details: { reason },
  });
  if (!recorded) return NextResponse.json({ error: "RECOVERY_UNAVAILABLE" }, { status: 503 });

  const env = getServerEnv();
  // The request is initiated by staff. The recipient needs a link they can open on their own device.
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
  const input = z.object({ target: z.string().uuid(), suspend: z.boolean(), reason: z.string().trim().min(5).max(500) })
    .strict().safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const { data: target, error } = await manager.db.from("user_profiles").select("primary_role_code")
    .eq("id", input.data.target).maybeSingle();
  if (error || !target || !manager.allowed.includes(target.primary_role_code)) return forbidden();
  if (!await canAccessTarget(manager, input.data.target, target.primary_role_code)) return forbidden();
  const result = await manager.db.rpc("manage_lms_account", { actor: manager.actor, ...input.data });
  if (result.error) return NextResponse.json({ error: "CHANGE_FAILED" },
    { status: result.error.code === "42501" ? 403 : result.error.code === "P0002" ? 409 : 503 });
  return NextResponse.json({ updated: true });
}
