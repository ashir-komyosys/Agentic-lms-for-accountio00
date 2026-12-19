import { inviteStaff } from "@/lib/auth/invite";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { authorizeAction, loadServerAuthContext } from "@/lib/auth/session";
import { appendDemoAuditLog, getDemoStore } from "@/lib/demo/store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const inviteSchema = z.object({
  organizationId: z.string().uuid().optional(),
  internalAdmin: z.boolean().default(false),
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

  if (input.internalAdmin) {
    if (context.mode !== "supabase" || input.organizationId || !checkIntegrationReadiness().supabaseAdminConfigured) {
      return NextResponse.json({ error: "INVALID_ADMIN_INVITE" }, { status: 400 });
    }
    const result = await inviteStaff(createSupabaseAdminClient(), getServerEnv().NEXT_PUBLIC_APP_URL, {
      actor: context.userId, organization: null, role: "ADMIN", email: input.email, name: input.fullName, phone: input.phone,
    });
    if (result === "sent" || result === "existing") return NextResponse.json({ message: result === "sent" ? "Admin invitation sent." : "Admin already provisioned." });
    return NextResponse.json({ message: "Admin invitation " + result + ". Check the account before retrying." }, { status: result === "conflict" ? 409 : 503 });
  }
  if (!input.organizationId) return NextResponse.json({ error: "ORGANIZATION_REQUIRED" }, { status: 400 });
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

  const result = await inviteStaff(supabase, getServerEnv().NEXT_PUBLIC_APP_URL, {
    actor: context.userId, organization: organization.id, role: "ORGANIZATION_COORDINATOR",
    email: input.email, name: input.fullName, phone: input.phone,
  });
  if (result !== "sent" && result !== "existing") {
    return NextResponse.json({
      error: "INVITATION_" + result.toUpperCase(),
      message: result === "pending" ? "Invitation pending. Retry these exact details in five minutes to resume setup." : "Check the account and organization before retrying.",
    }, { status: result === "conflict" ? 409 : result === "forbidden" ? 403 : 503 });
  }
  return NextResponse.json({
    mode: "supabase", simulated: false,
    invitation: { fullName: input.fullName, email: input.email, organizationName: organization.name },
    message: result === "sent" ? "Coordinator invitation sent." : "Coordinator already provisioned. Use the original email or password recovery.",
  }, { status: result === "sent" ? 201 : 200 });
}
