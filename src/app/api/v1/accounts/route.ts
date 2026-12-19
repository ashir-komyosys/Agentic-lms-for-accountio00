import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

async function management() {
  const { context } = await loadServerAuthContext();
  if (!context || context.mode !== "supabase" || context.accountStatus !== "ACTIVE" ||
      !context.emailVerified || !["ADMIN", "SUPER_ADMIN"].includes(context.primaryRole)) return null;
  const allowed = ["STUDENT", "TEACHER"].filter(role => authorizeAction(context, role.toLowerCase() + "s.manage").allowed);
  if (context.primaryRole === "SUPER_ADMIN" && authorizeAction(context, "users.manage").allowed)
    allowed.push("ADMIN", "ORGANIZATION_COORDINATOR");
  return allowed.length ? { actor: context.userId, context, allowed, canList: context.primaryRole === "SUPER_ADMIN", db: createSupabaseAdminClient() } : null;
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
    const { data, error } = await manager.db.from("user_profiles")
      .select("id,full_name,email,primary_role_code,account_status")
      .in("primary_role_code", manager.allowed).is("archived_at", null)
      .in("account_status", ["ACTIVE", "SUSPENDED"])
      .order("created_at", { ascending: false }).limit(20);
    if (error) return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
    return NextResponse.json({ accounts: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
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
