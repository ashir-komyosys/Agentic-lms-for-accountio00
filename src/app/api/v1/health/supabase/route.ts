import { NextResponse } from "next/server";
import { checkIntegrationReadiness, getServerEnv, resolveBackendMode } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const coreTables = ["user_profiles", "roles", "organizations", "permissions"] as const;

export async function GET() {
  const env = getServerEnv();
  const readiness = checkIntegrationReadiness(env);
  const backendMode = resolveBackendMode(env);

  if (env.NODE_ENV === "production") return NextResponse.json({ error: "NOT_AVAILABLE" }, { status: 404 });

  if (!readiness.supabaseConfigured) {
    return NextResponse.json({
      backendMode,
      status: "credentials_missing",
      configured: false,
      apiReachable: false,
      coreSchema: "not_checked",
      missing: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].filter((key) =>
        key === "NEXT_PUBLIC_SUPABASE_URL" ? !env.NEXT_PUBLIC_SUPABASE_URL : !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      ),
      note: "No Supabase credentials are configured in this process, so the endpoint did not attempt a network request.",
    });
  }

  let authReachable = false;
  let authStatus: number | null = null;
  try {
    const baseUrl = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "");
    // Supabase intentionally restricts its OpenAPI root to privileged API keys.
    // Use the public Auth health endpoint to verify the publishable key instead.
    const response = await fetch(`${baseUrl}/auth/v1/health`, {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    authReachable = response.ok;
    authStatus = response.status;
    await response.body?.cancel().catch(() => undefined);
  } catch {
    return NextResponse.json({
      backendMode, status: "api_unreachable", configured: true, apiReachable: false,
      coreSchema: "not_checked",
      note: "The Supabase Auth API could not be reached. Check the project URL, network, and project status.",
    }, { status: 503 });
  }

  if (!authReachable) {
    return NextResponse.json({
      backendMode, status: authStatus === 401 || authStatus === 403 ? "api_rejected_credentials" : "api_unreachable",
      configured: true, apiReachable: false, apiStatus: authStatus, coreSchema: "not_checked",
      note: "Supabase Auth did not accept the health request. Recheck the project URL and publishable key.",
    }, { status: 503 });
  }

  if (!readiness.supabaseAdminConfigured) {
    return NextResponse.json({
      backendMode, status: "api_connected_schema_not_checked", configured: true,
      apiReachable: true, coreSchema: "not_checked", missing: ["SUPABASE_SECRET_KEY"],
      note: "Supabase Auth is reachable. Add the server-only secret key to verify table access.",
    });
  }

  const supabase = createSupabaseAdminClient();
  const checks = await Promise.all(coreTables.map(async (table) => {
    const { error } = await supabase.from(table).select("id", { head: true }).limit(0);
    return { table, errorCode: error?.code ?? null };
  }));
  const missingTables = checks.filter((item) => item.errorCode === "PGRST205" || item.errorCode === "42P01").map((item) => item.table);
  const privilegeErrors = checks.filter((item) => item.errorCode === "42501").map((item) => item.table);
  const failedChecks = checks.filter((item) => item.errorCode && !missingTables.includes(item.table) && !privilegeErrors.includes(item.table));

  if (missingTables.length || privilegeErrors.length || failedChecks.length) {
    const status = missingTables.length ? "core_schema_incomplete" : privilegeErrors.length ? "database_privileges_missing" : "schema_check_failed";
    return NextResponse.json({
      backendMode, status, configured: true, apiReachable: true,
      coreSchema: missingTables.length ? "incomplete" : "unreachable",
      ...(missingTables.length ? { missingTables } : {}),
      ...(privilegeErrors.length ? { privilegeErrors } : {}),
      ...(failedChecks.length ? { failedTableChecks: failedChecks.map((item) => item.table) } : {}),
      note: privilegeErrors.length
        ? "The tables exist, but the server API role lacks SQL grants. Apply the next approved API-grants migration before using authenticated workflows."
        : "The core schema check does not apply migrations. Review and apply the approved migrations to your development project, then check again.",
    }, { status: 503 });
  }

  return NextResponse.json({
    backendMode, status: "core_schema_ready", configured: true, apiReachable: true,
    coreSchema: "ready", checkedTables: [...coreTables],
    note: "Core tables are reachable. This check does not verify every LMS workflow, RLS policy behavior, Storage, or production readiness.",
  });
}
