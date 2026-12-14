#!/usr/bin/env tsx
/**
 * Create the first platform owner through a Supabase email invitation.
 * No password is generated, stored, or set by this script. Run only after
 * confirming that SUPER_ADMIN_EMAIL is a mailbox you control.
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function main() {
  const supabaseUrl = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const secretKey = requireEnv("SUPABASE_SECRET_KEY");
  const ownerName = requireEnv("SUPER_ADMIN_NAME");
  const ownerEmail = requireEnv("SUPER_ADMIN_EMAIL").toLowerCase();
  const confirmedMailbox = requireEnv("SUPER_ADMIN_EMAIL_CONFIRMATION").toLowerCase();
  const appUrl = requireEnv("NEXT_PUBLIC_APP_URL");

  if (ownerName.length < 2) throw new Error("SUPER_ADMIN_NAME must contain at least two characters.");
  if (ownerEmail !== confirmedMailbox) {
    throw new Error("SUPER_ADMIN_EMAIL_CONFIRMATION must exactly match SUPER_ADMIN_EMAIL after you verify mailbox access.");
  }
  if (!ownerEmail.includes("@")) throw new Error("SUPER_ADMIN_EMAIL must be a valid email address.");

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: existingAdmins, error: queryError } = await supabase
    .from("user_roles")
    .select("id, roles!inner(code), user_profiles!inner(account_status)")
    .eq("is_active", true)
    .eq("roles.code", "SUPER_ADMIN")
    .eq("user_profiles.account_status", "ACTIVE")
    .limit(1);
  if (queryError) throw new Error("Could not verify that this Supabase project has no active Super Admin. Apply the approved API-grants migration first.");
  if (existingAdmins?.length) throw new Error("An active Super Admin already exists; initial-owner provisioning is disabled.");

  const redirectTo = new URL("/auth/callback?next=/auth/set-password%3Fnext%3D%2Fdashboard%2Fsuper-admin", appUrl).toString();
  const { data: invitation, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(ownerEmail, {
    data: { full_name: ownerName, requested_role: "SUPER_ADMIN" },
    redirectTo,
  });
  if (inviteError || !invitation.user) {
    throw new Error("Supabase could not create the owner invitation. Check the Auth email provider and allowed redirect URLs.");
  }

  const { error: provisionError } = await supabase.rpc("bootstrap_initial_super_admin", {
    p_user_id: invitation.user.id,
    p_email: ownerEmail,
    p_full_name: ownerName,
  });

  if (provisionError) {
    if (provisionError.code === "23505") throw new Error("An active Super Admin already exists. The pending Auth invitation requires administrator reconciliation.");
    throw new Error("The Super Admin database record could not be created. The pending Auth invitation requires administrator reconciliation.");
  }

  console.log("[Provision] Initial Super Admin invitation created. Use the verified email link to set the account password.");
}

main().catch((error: unknown) => {
  console.error("[Provision Error]", error instanceof Error ? error.message : "The provisioning operation failed.");
  process.exit(1);
});
