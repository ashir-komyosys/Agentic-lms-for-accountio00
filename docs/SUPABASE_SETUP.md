# Supabase Setup and Integration Status

## Current local configuration

`D:\NEW_LMS\.env.local` contains the Supabase project URL, publishable key, server secret, and PostgreSQL connection URL values. It is ignored by Git. Do not copy these values into chat, screenshots, source, or committed documentation.

```dotenv
ACCOUNTIO_BACKEND_MODE=auto
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=YOUR_SERVER_SECRET_KEY
DATABASE_URL="postgresql://..."
DIRECT_URL="postgresql://..."
```

- `ACCOUNTIO_BACKEND_MODE=auto` selects Supabase in development when Supabase API credentials are present. Set it to `demo` only when intentionally using the local demo store. Production always uses Supabase and rejects mock authentication/data.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are used by the browser Auth client and REST connectivity check.
- `SUPABASE_SECRET_KEY` is server-only. It must never be placed in a `NEXT_PUBLIC_*` variable or client code.
- `DATABASE_URL` and `DIRECT_URL` are server-only PostgreSQL pooler strings. The current application routes do not connect to Postgres with these URLs; Supabase CLI migrations use the linked project.
- The Postgres URI previously labeled `SUPABASE_JWKS_URL` is not a JWKS URL and this repository does not use that variable.

Restart the application after changing `.env.local`:

```powershell
pnpm dev
```

The read-only development check is `http://localhost:3000/api/v1/health/supabase`. It checks REST reachability and four core tables without returning credentials or records and performs no writes. A successful health check does not prove RLS, Auth invitation delivery, or an LMS workflow.

## Remote migration status

The user reports that migrations 001–016 were applied to project `accountio-lms-staging`, on a linked branch labeled `production`. A current linked-project dry run showed migration 017 as the only pending migration. No migration 017 changes were applied by this agent.

Migration 017 is a security-sensitive change. It grants Supabase API roles the necessary SQL access (including service-role privileges on current and future tables/sequences) and adds four service-role-only RPCs for organization create/update, initial Super Admin bootstrap, and coordinator provisioning. The RPCs enforce application-actor checks. Automatic review rejected the attempted remote apply because the branch is labeled `production` and the migration changes grants and authorization boundaries. Confirm the target and approve this exact migration before applying it. Do not reset the remote database or reapply migrations 001–016.

The Supabase CLI commands below are for after that target review and approval:

```powershell
npx supabase migration list --remote
npx supabase db push --dry-run --remote
npx supabase db push --remote
```

The CLI requires its own Supabase access token and may request the database password. The browser publishable key is not a migration credential. Review the target displayed by the CLI before any push.

## First connected workflow implemented locally

The current local code includes Supabase Auth session loading, sign-in, callback, password setup and signout, plus a Super Admin organization workflow:

1. Sign in using Supabase Auth.
2. Load the verified profile and role from Supabase.
3. List, create, and update organizations through guarded API routes/RPCs.
4. Invite an organization coordinator by email and create its organization-scoped role and membership records.

This workflow has not been exercised end to end against the linked project. It depends on migration 017 and Supabase Auth email settings. The notifications API now has local Supabase GET/PATCH logic with recipient filters, but it also depends on migration 017 service-role grants and has only been tested with a mocked database client. Most academic, attendance, quiz, certificate, research, report, and file-storage routes still use demo services or are not connected.

## Auth redirects and initial owner

Set `NEXT_PUBLIC_APP_URL` in `.env.local` to the application origin. Add the matching callback URL to Supabase Auth's allowed redirect URLs, including `http://localhost:3000/auth/callback` for local development and the actual application-origin callback for hosted use. Configure and test the Supabase Auth email provider before sending invitations.

The initial owner script sends an invitation; it does not set or print a password. It requires `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, and `SUPER_ADMIN_EMAIL_CONFIRMATION` in the local environment. The confirmation value must exactly match an email address whose mailbox you can access. No owner invitation has been sent. After migration 017 is approved and applied, and mailbox access is confirmed, run:

```powershell
pnpm provision:super-admin
```

The invitation link lets the owner set a password and enter the Super Admin dashboard. If invitation delivery or database provisioning partially fails, reconcile the pending Auth user before retrying the same address.

## Local Supabase stack

For a local Supabase stack, start Docker Desktop and use the reset command only when you intend to recreate the local database from repository migrations and seed configuration:

```powershell
npx supabase start
npx supabase db reset
```
