import { NextResponse } from "next/server";
import { checkIntegrationReadiness, resolveBackendMode } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/dashboard";
  return value;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = safeNextPath(requestUrl.searchParams.get("next"));

  const hash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");
  const readiness = checkIntegrationReadiness();
  const configured = resolveBackendMode() === "supabase" && readiness.supabaseConfigured;
  if (configured && hash && (type === "invite" || type === "recovery" || type === "signup")) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: hash });
    if (!error) {
      if (data.user?.id && readiness.supabaseAdminConfigured) {
        await createSupabaseAdminClient().rpc("sync_auth_profile", { actor: data.user.id });
      }
      return NextResponse.redirect(new URL(type === "signup" ? "/auth/status" : "/auth/set-password", requestUrl.origin));
    }
  }
  if (code && configured) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    const destination = new URL(next, requestUrl.origin);
    if (!error && destination.origin === requestUrl.origin) {
      if (data.user?.id && readiness.supabaseAdminConfigured) {
        await createSupabaseAdminClient().rpc("sync_auth_profile", { actor: data.user.id });
      }
      return NextResponse.redirect(destination);
    }
  }

  const signin = new URL("/auth/signin", requestUrl.origin);
  signin.searchParams.set("error", "email_link_invalid");
  return NextResponse.redirect(signin);
}
