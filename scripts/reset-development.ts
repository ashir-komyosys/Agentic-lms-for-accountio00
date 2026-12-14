#!/usr/bin/env tsx
/**
 * Accountio Agentic LMS — Development-Only Reset Script
 *
 * Refuses to execute in production environments.
 */
import { createClient } from "@supabase/supabase-js";

function assertDevelopmentOnly() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SECURITY_BLOCK: reset-development refuses to run when NODE_ENV=production.");
  }
  if (process.env.ENABLE_MOCK_DATA !== "true") {
    throw new Error("GUARD_BLOCK: Set ENABLE_MOCK_DATA=true in development .env.local to run reset-development.");
  }
}

async function main() {
  assertDevelopmentOnly();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  }

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Delete demo users created under @demo.accountio.local / @uaf.edu.pk / @gcuf.edu.pk / @nu.edu.pk
  const { data: users } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const demoUsers = (users?.users ?? []).filter((u) =>
    u.user_metadata?.is_development_seed === true
  );

  for (const user of demoUsers) {
    await supabase.auth.admin.deleteUser(user.id);
  }

  console.log(`[Reset] Removed ${demoUsers.length} development-seeded auth users and cascaded records.`);
}

main().catch((err) => {
  console.error("[Reset Error]", err);
  process.exit(1);
});
