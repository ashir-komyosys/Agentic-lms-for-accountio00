import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  ACCOUNTIO_BACKEND_MODE: z.enum(["auto", "demo", "supabase"]).default("auto"),
  NEXT_PUBLIC_APP_NAME: z.string().default("Accountio Agentic LMS"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_COMPANY_URL: z.string().url().default("https://accountio.ai"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional().default(""),
  SUPABASE_SECRET_KEY: z.string().optional().default(""),
  DATABASE_URL: z.string().optional().default(""),
  DIRECT_URL: z.string().optional().default(""),
  DIRECT_DATABASE_URL: z.string().optional().default(""),
  ENABLE_MOCK_DATA: z.string().optional().default("false"),
  ENABLE_DEMO_ACCOUNTS: z.string().optional().default("false"),
  EMAIL_PROVIDER: z.string().optional().default(""),
  EMAIL_API_KEY: z.string().optional().default(""),
  EMAIL_FROM_ADDRESS: z.string().optional().default(""),
  EMAIL_FROM_NAME: z.string().optional().default("Accountio AI Academy"),
  AI_PROVIDER: z.string().optional().default(""),
  AI_API_KEY: z.string().optional().default(""),
  GEMINI_API_KEY: z.string().optional().default(""),
  AI_MODEL: z.string().optional().default(""),
  AI_BASE_URL: z.string().optional().default(""),
  QR_SIGNING_SECRET: z.string().optional().default(""),
  CRON_SECRET: z.string().optional().default(""),
  SUPABASE_LECTURE_BUCKET: z.string().default("lecture-materials"),
  SUPABASE_ASSIGNMENT_BUCKET: z.string().default("assignments"),
  SUPABASE_SUBMISSION_BUCKET: z.string().default("submissions"),
  SUPABASE_CERTIFICATE_BUCKET: z.string().default("certificates"),
  SUPABASE_RESEARCH_BUCKET: z.string().default("research"),
  SUPABASE_EXPORT_BUCKET: z.string().default("exports"),
  SUPABASE_DOCUMENT_BUCKET: z.string().default("documents"),
  REDIS_URL: z.string().optional().default(""),
  SENTRY_DSN: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type ResolvedBackendMode = "demo" | "supabase";

export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse(process.env);
}

/**
 * Production safeguard: mock data and demo accounts are NEVER permitted
 * when NODE_ENV === 'production', even if flags are accidentally enabled.
 */
export function isMockDataEnabled(env: ServerEnv = getServerEnv()): boolean {
  if (env.NODE_ENV === "production") {
    return false;
  }
  return env.ENABLE_MOCK_DATA === "true";
}

export function isDemoAccountsEnabled(env: ServerEnv = getServerEnv()): boolean {
  if (env.NODE_ENV === "production") {
    return false;
  }
  return env.ENABLE_DEMO_ACCOUNTS === "true";
}

/**
 * Resolves which identity/data backend the app should select.
 * Production is always Supabase. In development, auto mode prefers any
 * supplied Supabase credential and otherwise keeps an explicitly enabled
 * local demo. A partial Supabase configuration therefore fails closed.
 */
export function resolveBackendMode(env: ServerEnv = getServerEnv()): ResolvedBackendMode {
  if (env.NODE_ENV === "production" || env.ACCOUNTIO_BACKEND_MODE === "supabase") {
    return "supabase";
  }
  if (env.ACCOUNTIO_BACKEND_MODE === "demo") {
    return "demo";
  }

  const hasSupabaseConfiguration = Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL ||
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      env.SUPABASE_SECRET_KEY
  );
  if (hasSupabaseConfiguration) return "supabase";

  return isMockDataEnabled(env) ? "demo" : "supabase";
}

export interface IntegrationReadiness {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  emailConfigured: boolean;
  aiConfigured: boolean;
  qrSigningConfigured: boolean;
  redisConfigured: boolean;
  missingRequired: string[];
}

export function resolveAiConfig(env: ServerEnv = getServerEnv()): {
  provider: string;
  apiKey: string;
  model: string;
  baseUrl: string;
  configured: boolean;
} {
  const provider = (env.AI_PROVIDER || (env.GEMINI_API_KEY ? "gemini" : "")).trim().toLowerCase();
  const apiKey = (env.AI_API_KEY || (provider === "gemini" ? env.GEMINI_API_KEY : "")).trim();
  const model = (
    env.AI_MODEL ||
    (provider === "gemini"
      ? "gemini-2.5-flash"
      : provider === "openai"
      ? "gpt-4o-mini"
      : provider === "anthropic"
      ? "claude-3-5-sonnet-latest"
      : "")
  ).trim();
  const baseUrl = env.AI_BASE_URL.trim();
  return {
    provider,
    apiKey,
    model,
    baseUrl,
    configured: Boolean(provider && apiKey && model),
  };
}

export function checkIntegrationReadiness(env: ServerEnv = getServerEnv()): IntegrationReadiness {
  const supabaseConfigured = Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const supabaseAdminConfigured = Boolean(supabaseConfigured && env.SUPABASE_SECRET_KEY);
  const emailConfigured = Boolean(env.EMAIL_PROVIDER && env.EMAIL_API_KEY && env.EMAIL_FROM_ADDRESS);
  const aiConfigured = resolveAiConfig(env).configured;
  const qrSigningConfigured = Boolean(env.QR_SIGNING_SECRET && env.QR_SIGNING_SECRET.length >= 32);
  const redisConfigured = Boolean(env.REDIS_URL);

  const missingRequired: string[] = [];
  if (!env.NEXT_PUBLIC_SUPABASE_URL) missingRequired.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) missingRequired.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!env.SUPABASE_SECRET_KEY) missingRequired.push("SUPABASE_SECRET_KEY");
  if (!qrSigningConfigured) missingRequired.push("QR_SIGNING_SECRET");

  return {
    supabaseConfigured,
    supabaseAdminConfigured,
    emailConfigured,
    aiConfigured,
    qrSigningConfigured,
    redisConfigured,
    missingRequired,
  };
}
