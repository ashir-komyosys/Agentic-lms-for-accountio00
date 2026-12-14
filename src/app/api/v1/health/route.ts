import { NextResponse } from "next/server";
import { checkIntegrationReadiness, getServerEnv, isDemoAccountsEnabled, isMockDataEnabled, resolveBackendMode } from "@/lib/env";

export async function GET() {
  const env = getServerEnv();
  const readiness = checkIntegrationReadiness(env);

  return NextResponse.json({
    status: readiness.supabaseConfigured ? "ok" : "degraded",
    service: "accountio-agentic-lms",
    environment: env.NODE_ENV,
    backendMode: resolveBackendMode(env),
    timestamp: new Date().toISOString(),
    flags: {
      mockDataEnabled: isMockDataEnabled(env),
      demoAccountsEnabled: isDemoAccountsEnabled(env),
    },
    integrations: {
      supabaseConfigured: readiness.supabaseConfigured,
      supabaseAdminConfigured: readiness.supabaseAdminConfigured,
      emailConfigured: readiness.emailConfigured,
      aiConfigured: readiness.aiConfigured,
      qrSigningConfigured: readiness.qrSigningConfigured,
      redisConfigured: readiness.redisConfigured,
      missingRequired: readiness.missingRequired,
    },
  });
}
