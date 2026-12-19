#!/usr/bin/env tsx
/**
 * Create the first platform owner through a Supabase email invitation.
 * No password is generated, stored, or set by this script. Run only after
 * confirming that SUPER_ADMIN_EMAIL is a mailbox you control.
 */
import { inviteStaff } from "../src/lib/auth/invite";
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

  if (new URL(supabaseUrl).hostname !== "vyunvwgtnoluwcygfwua.supabase.co") {
    throw new Error("Owner invitation target does not match the approved Accountio Supabase project.");
  }

  if (ownerName.length < 2) throw new Error("SUPER_ADMIN_NAME must contain at least two characters.");
  if (ownerEmail !== confirmedMailbox) {
    throw new Error("SUPER_ADMIN_EMAIL_CONFIRMATION must exactly match SUPER_ADMIN_EMAIL after you verify mailbox access.");
  }
  if (!ownerEmail.includes("@")) throw new Error("SUPER_ADMIN_EMAIL must be a valid email address.");

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const result = await inviteStaff(supabase, appUrl, {
    actor: null, organization: null, role: "SUPER_ADMIN", email: ownerEmail, name: ownerName,
  });
  if (result === "existing") return console.log("Owner already provisioned. Use the original invitation or password recovery.");
  if (result !== "sent") throw new Error("Owner setup " + result + ". Check the reservation and follow docs/SUPABASE_SETUP.md before retrying.");
  console.log("Owner invitation sent. Follow the email link to set your password.");
}

main().catch((error: unknown) => {
  console.error("[Provision Error]", error instanceof Error ? error.message : "The provisioning operation failed.");
  process.exit(1);
});
