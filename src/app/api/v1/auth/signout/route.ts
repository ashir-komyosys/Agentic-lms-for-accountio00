import { NextResponse } from "next/server";
import { checkIntegrationReadiness } from "@/lib/env";
import { DEMO_COOKIE_NAME } from "@/lib/auth/session";
import { isDemoModeRuntimeActive } from "@/lib/demo/store";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  if (isDemoModeRuntimeActive()) {
    const response = NextResponse.json({ success: true });
    response.cookies.delete(DEMO_COOKIE_NAME);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (!checkIntegrationReadiness().supabaseConfigured) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE" }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return NextResponse.json({ error: "SIGN_OUT_FAILED" }, { status: 503 });

  const response = NextResponse.json({ success: true });
  response.cookies.delete(DEMO_COOKIE_NAME);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
