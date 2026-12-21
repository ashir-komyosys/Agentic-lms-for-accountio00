# Active presentation configuration · 2026-12-21

**VERIFIED LIVE** on `accountio-lms-staging`, ref `vyunvwgtnoluwcygfwua`, production branch. History matches 001–024. No pending migration. Never reset or replay the historical steps. The Vercel runtime uses the [environment checklist](VERCEL_ENVIRONMENT_CHECKLIST.md).

After the public site passed HTTPS checks, a limited config diff and push updated only the two approved Auth URL fields. Readback showed no remaining declared difference. Email confirmation remains enabled. Nine undeclared settings were left alone. In Authentication → URL Configuration the Site URL is https://accountio-lms-presentation.vercel.app and the allowlist includes these five exact values.

- https://accountio-lms-presentation.vercel.app/auth/set-password
- https://accountio-lms-presentation.vercel.app/auth/callback
- https://accountio-lms-presentation.vercel.app/auth/callback?next=/auth/status
- http://localhost:3000/auth/set-password
- http://localhost:3000/auth/callback

Invitations and recovery lead to password setup. Registration requests the status callback. The callback validates an exchange or token hash and limits destinations to this origin. The invalid external destination test returned to sign-in. Real delivery, recovery and link-expiry checks remain open. Never copy invite tokens or passwords into reports.

Use `node scripts/verify-supabase-security.cjs` for the targeted read-only check with verified TLS and the prepared local pg tooling. Use [isolated rehearsal instructions](PRESENTATION_READINESS.md) for mutations. The local CLI config is not a hosted deployment manifest.

## Historical setup notes

## Local upgrade sequence, 2026-12-20

The hosted baseline remains 017. Use [the ordered migration packet](BACKEND_COMPLETION_PLAN.md) before any approved hosted change. Existing server-only Supabase credentials and verified TLS are required. No additional secret or public database credential was introduced. Do not use the academic routes against the older schema or enable demo mode as a workaround.

On this Windows test host, `node scripts/check-postgres.cjs` uses the prepared local pg and embedded PostgreSQL 17 packages in `.data/pgcheck`. It initializes a new loopback cluster with synthetic Auth and Storage tables, runs every migration in order, checks permissions and academic behavior, restarts the disposable cluster and stops it. It does not use the linked project. Docker was unavailable. Still validate actual Auth, API and Storage in a dedicated isolated Supabase stack, with separate local configuration and captured mail, before staging.

## Current integration boundary — 2026-12-19

The dedicated `accountio-lms-staging` project (`vyunvwgtnoluwcygfwua`) has migrations 001–017 applied. The real owner login and one approved organization creation have been verified. A verified-TLS read-only check confirms the owner account, selected grants, audit protection and directory confidentiality. This is a limited connected slice: most academic and file workflows remain unavailable in Supabase mode. See [Workflow Implementation Matrix](WORKFLOW_IMPLEMENTATION_MATRIX.md) and [Production Readiness](PRODUCTION_READINESS.md) before adding users or hosting the application. Keep `SUPABASE_DB_CA_CERT` set to the trusted CA file for direct PostgreSQL checks; never disable certificate verification. Generate `QR_SIGNING_SECRET` privately with at least 32 random bytes; keep it only in ignored local or managed server environment variables.

## Prior live test setup — 2026-12-19

The linked project is `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`, branch labeled `production`) with migrations 001–017 applied. The initial owner has accepted the invitation and signed in as Super Admin. One authorized test organization, `ALMSTEST26`, was created via the app and remains available after a local server restart. Verified-TLS checks confirmed its row and creation audit event. Do not rerun the owner invitation or create another test organization. No coordinator invitation has been sent.

Use one `pnpm dev` process on port 3000. `ACCOUNTIO_BACKEND_MODE=supabase`, `ENABLE_MOCK_DATA=false` and `ENABLE_DEMO_ACCOUNTS=false` isolate this local live mode. Keep the Supabase URL, publishable key, server secret, owner mailbox and `SUPABASE_DB_CA_CERT` path in ignored `.env.local` or local environment; never commit them. The CA file at `.data/certs/prod-ca-2021.crt` is used for verified database TLS by the read-only security script. The browser sign-in uses the owner-chosen password. The Supabase Auth allowlist includes local `/auth/set-password` and `/auth/callback`. No hosting deployment has occurred. Sections below document earlier checkpoints and may contain superseded setup instructions.

After the final restart, `/api/v1/health` reported `backendMode=supabase`, both demo flags `false`, and a missing `QR_SIGNING_SECRET`. The public organization directory returned the approved record with no contact email; the demo-session endpoint reported `enabled=false` and no accounts. The production build passed locally. Configure a server-only QR signing secret before testing live attendance or preparing a release.

## Historical owner login — 2026-12-18

The invited owner has accepted the link and the verified-TLS database check confirms an active Super Admin role. The local application has served an authenticated Super Admin dashboard. Sign in at `http://localhost:3000/auth/signin` with the owner email configured in `.env.local`, the password chosen by the owner and the **Super Admin** role. The app is running in Supabase mode. The default Invite link targets `/auth/set-password`; the `/dashboard` entry now redirects by role. Never rerun the initial provisioning command to send a duplicate invitation. The app has not been deployed. Earlier checkpoints below are historical.

Use one `pnpm dev` process for this folder. A second process on port 3001 shares `.next` with the port-3000 server and caused missing generated files. If the server is already running at `http://localhost:3000`, open that URL without starting another process. A local server restart does not change the Supabase owner record.

## Historical initial invitation — 2026-12-18

`SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, matching `SUPER_ADMIN_EMAIL_CONFIRMATION` and `NEXT_PUBLIC_APP_URL=http://localhost:3000` are configured privately in `.env.local`. The verified-TLS preflight found no existing Auth user or owner reservation for that mailbox. A single approved `pnpm provision:super-admin` run succeeded. Live read-only checks found one sent invitation linked to one Auth user, profile and Super Admin role. The account has not yet accepted the invite or signed in. The hosted Free-tier project rejected custom Invite template editing, so the default Supabase invitation template remains. The app now directs the default invite link to `/auth/set-password`, where its browser client consumes the Auth URL fragment before setting a user-chosen password. Hosted Auth redirect allowlist includes `http://localhost:3000/auth/set-password` and `http://localhost:3000/auth/callback`; a follow-up config diff found no declared changes. The app runs locally at `http://localhost:3000` in Supabase mode. Only the invited owner should open the email, set a password of at least 12 characters and then sign in as Super Admin. Do not run the provisioning script again to send another invitation.

## Owner provisioning preflight — 2026-12-18

The approved project is `vyunvwgtnoluwcygfwua`, with migrations 001–017 applied. The Supabase root CA is stored locally at ignored `.data/certs/prod-ca-2021.crt`. Run a read-only verified-TLS check with `SUPABASE_DB_CA_CERT` set to that file before provisioning. The verified-TLS check passed and found zero initial-owner reservations, zero pending owner invitations and zero active owners. `.env.local` currently lacks `NEXT_PUBLIC_APP_URL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_EMAIL_CONFIRMATION` and `QR_SIGNING_SECRET`. The mailbox confirmation therefore fails and the approved invitation has not been sent. The local app is running on port 3101 in Supabase mode. Before an invitation, set the app origin and configure Supabase Auth URL Configuration and the Invite email template for that same origin. The callback handles invitation `token_hash` and password setup. Remote Auth URL and template settings have not yet been confirmed. Do not use a hardcoded password.

## Applied migration and owner setup — 2026-12-18

Migration 017 is applied and the read-only security check is `node scripts/verify-supabase-security.cjs`. The previous certificate-chain issue is resolved with the Supabase root CA in ignored `.data/certs/prod-ca-2021.crt`. The verification script requires certificate verification. Set `SUPABASE_DB_CA_CERT` to that CA file before rerunning it. The provision script verifies the project hostname and requires `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_APP_URL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, and matching `SUPER_ADMIN_EMAIL_CONFIRMATION`. The last four are not currently configured in `.env.local`. Do not run `pnpm provision:super-admin` until the owner mailbox, Auth URL settings and invitation have separate approval. Set Supabase Auth Site URL to the application origin. Allow the `/auth/callback` redirect for that origin. Configure the Invite email template action link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite`, and configure email delivery. For local testing use `http://localhost:3000` as the application origin. Use a real authorized origin for hosted use. Password recovery also uses the callback route.

## Migration 017 review and invitation setup — 2026-12-18

The linked project is `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`) and its branch is labeled `production`. Read-only migration listing showed versions 001–016 applied and 017 pending. The prepared 017 must receive final user approval before `npx supabase db push --remote`. Set the Supabase Auth Site URL to the application URL and the Invite email template action link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite`. Password recovery must use the callback route as well. After migration and template approval, provision the owner using `pnpm provision:super-admin` with an accessible email. Invitations reserve the email and role, use a five-minute pending lease and allow an exact-details retry after interrupted delivery. Do not automatically remove existing Auth accounts.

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
