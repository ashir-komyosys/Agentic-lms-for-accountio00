import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const inviteSchema = z.object({
  organizationId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(255),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  phone: z.string().trim().min(7).max(40).optional().or(z.literal("")),
});

function authorized(context: Awaited<ReturnType<typeof loadServerAuthContext>>["context"]) {
  return Boolean(
    context && context.primaryRole === "SUPER_ADMIN" &&
    authorizeAction(context, "organizations.manage").allowed
  );
}

export async function POST(request: Request) {
  const { context, errorCode } = await loadServerAuthContext();
  if (errorCode === "NOT_CONFIGURED") return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  if (!context) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!authorized(context)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const parsed = inviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;

  if (context.mode === "demo_mock") {
    const store = getDemoStore();
    const organization = store.organizations.find((item) => item.id === input.organizationId && item.status === "ACTIVE");
    if (!organization) return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });
    if (store.users.some((user) => user.email.toLowerCase() === input.email)) {
      return NextResponse.json({ error: "EMAIL_ALREADY_REGISTERED" }, { status: 409 });
    }

    const userId = crypto.randomUUID();
    store.users.push({
      id: userId,
      email: input.email,
      fullName: input.fullName,
      phone: input.phone || "",
      primaryRole: "ORGANIZATION_COORDINATOR",
      accountStatus: "ACTIVE",
      emailVerified: true,
      organizationId: organization.id,
    });
    appendDemoAuditLog(store, {
      actorUserId: context.userId,
      actorRole: context.primaryRole,
      organizationId: organization.id,
      action: "ORGANIZATION_COORDINATOR_INVITED",
      resourceType: "users",
      resourceId: userId,
      details: { role: "ORGANIZATION_COORDINATOR", simulated: true },
    });
    return NextResponse.json({
      mode: "demo_mock",
      simulated: true,
      invitation: { fullName: input.fullName, email: input.email, organizationName: organization.name },
      message: "The coordinator was added to the persistent development demo data.",
    }, { status: 201 });
  }

  if (!checkIntegrationReadiness().supabaseAdminConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name")
    .eq("id", input.organizationId)
    .eq("status", "ACTIVE")
    .is("archived_at", null)
    .maybeSingle();
  if (organizationError) return NextResponse.json({ error: "ORGANIZATIONS_QUERY_FAILED" }, { status: 503 });
  if (!organization) return NextResponse.json({ error: "ORGANIZATION_NOT_FOUND" }, { status: 404 });

  const env = getServerEnv();
  const redirectTo = new URL("/auth/callback?next=/auth/set-password%3Fnext%3D%2Fdashboard%2Forganization", env.NEXT_PUBLIC_APP_URL).toString();
  const { data: inviteData, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(input.email, {
    data: { full_name: input.fullName, requested_role: "ORGANIZATION_COORDINATOR" },
    redirectTo,
  });
  if (inviteError || !inviteData.user) {
    const isDuplicate = /already|registered|exists/i.test(inviteError?.message ?? "");
    return NextResponse.json({
      error: isDuplicate ? "EMAIL_ALREADY_REGISTERED" : "INVITATION_FAILED",
      message: isDuplicate ? "An account already exists for this email." : "Supabase could not send the invitation. Check the Auth email and redirect URL settings.",
    }, { status: isDuplicate ? 409 : 502 });
  }

  const { error: provisionError } = await supabase.rpc("provision_organization_coordinator", {
    p_actor_user_id: context.userId,
    p_organization_id: organization.id,
    p_user_id: inviteData.user.id,
    p_email: input.email,
    p_full_name: input.fullName,
    p_phone: input.phone || null,
  });

  if (provisionError) {
    const status = provisionError.code === "42501" ? 403 : provisionError.code === "23505" ? 409 : provisionError.code === "P0002" ? 404 : 500;
    return NextResponse.json({
      error: status === 403 ? "FORBIDDEN" : status === 409 ? "EMAIL_ALREADY_REGISTERED" : status === 404 ? "ORGANIZATION_NOT_FOUND" : "COORDINATOR_PROVISION_FAILED",
      message: "Supabase sent the invitation, but the coordinator record was not saved. Do not retry this email until the pending Auth user has been reconciled by an administrator.",
    }, { status });
  }

  return NextResponse.json({
    mode: "supabase",
    simulated: false,
    invitation: { fullName: input.fullName, email: input.email, organizationName: organization.name },
    message: "Coordinator invitation sent. Access becomes available after the recipient accepts and verifies the email.",
  }, { status: 201 });
}
