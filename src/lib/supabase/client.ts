import { createBrowserClient } from "@supabase/ssr";
import { getServerEnv } from "@/lib/env";

export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase public client is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }

  return createBrowserClient(url, key, { cookieOptions: { secure: process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"), sameSite: "lax" } });
}

export function isSupabaseBrowserConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
}

export function getPublicAppMeta() {
  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME ?? "Accountio Agentic LMS",
    companyUrl: process.env.NEXT_PUBLIC_COMPANY_URL ?? "https://accountio.ai",
  };
}

export type _UnusedServerEnv = ReturnType<typeof getServerEnv>;
