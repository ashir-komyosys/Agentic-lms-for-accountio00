import { NextResponse } from "next/server";
import { checkIntegrationReadiness, getServerEnv } from "@/lib/env";
import { buildPasswordSetEmailContent, sendTransactionalEmail } from "@/lib/email/send";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  const readiness = checkIntegrationReadiness();
  if (!readiness.supabaseConfigured || !readiness.supabaseAdminConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData.user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("complete_invited_setup", {
    actor: authData.user.id,
  });
  if (error || !data) {
    return NextResponse.json(
      { error: "SETUP_FAILED", message: "Could not activate your account." },
      { status: error?.code === "42501" ? 403 : 500 }
    );
  }

  const email = String(data.email ?? authData.user.email ?? "").trim();
  const fullName = String(data.fullName ?? authData.user.user_metadata?.full_name ?? "User").trim();
  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

  let emailSent = false;
  if (email) {
    const content = buildPasswordSetEmailContent({
      fullName,
      loginUrl: `${appUrl}/auth/signin`,
    });
    const mail = await sendTransactionalEmail({ to: email, ...content });
    emailSent = mail.sent;
  }

  return NextResponse.json({ activated: true, emailSent });
}
