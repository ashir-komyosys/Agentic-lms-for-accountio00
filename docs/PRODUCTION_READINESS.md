# V4 & Student V2 Final Stabilization Gate · 2026-12-23

Local stabilization is verified (`pnpm typecheck`, `pnpm lint`, `pnpm test` 172/172 across 32 files, `node scripts/check-postgres.cjs` 001–025 in isolated PostgreSQL 17, `pnpm build` 150 routes, and 13/13 Chrome Playwright journeys across the main run + 3-spec cold-start rerun in development demo mode). See `docs/PERMISSION_TRACEABILITY_MATRIX.md` for the 58-permission audit.

**Hosted rollout remains approval-gated** on:
1. Reviewing and applying migration `20261222000025_super_admin_v4_governance.sql` to `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`) — rollback plan: drop added functions `super_admin_manage_account`, `super_admin_permissions`, `super_admin_permission_templates`, drop `account_deletion_jobs` / `permission_templates` / `permission_template_changes` (if no live template data needs retention, or export first), and restore `staff_invitation` from `017`.
2. Setting `QR_SIGNING_SECRET` (64-char random hex) and confirming `NEXT_PUBLIC_APP_URL=https://agentic-lms-for-accountio00.vercel.app` in Vercel Environment Variables (currently `/api/v1/health` reports `missingRequired: ["QR_SIGNING_SECRET"]`).
3. Confirming Supabase Auth Site URL & Redirect URLs (`https://agentic-lms-for-accountio00.vercel.app/auth/callback`, `https://agentic-lms-for-accountio00.vercel.app/auth/set-password`) and SMTP (`emailConfigured: false`).
4. Executing live 5-role hosted acceptance after deployment.

# V3 release gate

The verified hosted deployment is still the stabilization release `dpl_FXux5u4a6wBaoittbdZebN5VLB4q`. All 24 applied migrations and existing live grants passed a read-only check. V3 is being verified locally. It uses the same schema and needs a preview and publishing approval. Hosted role acceptance, a real Tutor provider and institutional readiness remain open. [V3 release notes](V3_RELEASE_NOTES.md).

# Stabilization release gate · 2026-12-21

The approved stabilization release is live at https://accountio-lms-presentation.vercel.app. Deployment `dpl_FXux5u4a6wBaoittbdZebN5VLB4q` is ready on the stable alias. Public pages passed in Edge at desktop and mobile widths. Read-only checks confirmed Supabase mode, disabled demos, migration history 001–024, owner state, restricted functions, audit protection, private buckets and 11 owner-scoped data reads.

The stabilization release uses the applied schema. It adds institution lifecycle controls, authorized Admin listing, account recovery, explicit theme selection and scoped dashboard counts. Retain deployment `dpl_9r5G8YVxEqbwJ9Hi9oMfgQymZQkt` as the application rollback target.

Institutional readiness remains partial. Verify hosted mail and four remaining roles with approved identities and records, test cross-tenant revocation and phone attendance, and complete certificate and research workflows, full recovery and operational readiness.

## Previous deployment

# Presentation release · 2026-12-21

**PARTIAL.** [The public site](https://accountio-lms-presentation.vercel.app) is deployed. HTTPS, public routes, logged-out restrictions and hosted schema checks passed. The five-role academic flow passed against isolated Supabase with synthetic identities. See [current acceptance evidence](LIVE_ACCEPTANCE_RESULTS.md).

Institutional launch remains blocked by hosted five-role and tenant acceptance, real mail and recovery testing, phone QR, storage and workload testing, privileged MFA confirmation, independent security review, backups with a complete restore drill, monitoring, provider setup and university sign-off. Keep the dedicated presentation project separate from institutional production.

## Historical checks below describe earlier releases

## Local integration gate, 2026-12-20

Release blocked. The application now depends on six unapplied migrations. Do not pair this revision with the hosted 017 schema. Read the [migration packet](BACKEND_COMPLETION_PLAN.md), [measured gaps](PRODUCTION_GAP_ANALYSIS.md) and [verification record](IMPLEMENTATION_STATUS.md). The earlier entries below describe earlier revisions. Current limits include incomplete provider-backed authentication acceptance, real Storage, export jobs, certificates, institutional isolation testing on hosted services, monitoring, MFA and recovery rehearsal.

## Current verification boundary — 2026-12-20

Release remains **blocked**. The UI/UX modernization checkpoint completed across all 96 frontend routes (7 public/auth, `/dashboard` redirect, and 88 role/sub-route pages) without altering fail-closed Supabase/production boundaries. Following the final code edit, `pnpm typecheck`, `pnpm lint`, `pnpm test` (25 files, 136/136 tests), `pnpm build` (141 route entries), and `ACCOUNTIO_PLAYWRIGHT_CHANNEL=msedge pnpm test:e2e` (11/11 demo-mode Edge journeys) all pass; responsive screenshot checks across `360px`–`1440px` show `0px` horizontal overflow and zero uncaught page errors (see [UI Test Results](UI_TEST_RESULTS.md)). All live Supabase backend gaps, private Storage, live email/AI integrations, five-role remote acceptance, MFA, formal WCAG `@axe-core` audit, monitoring, backup/restore, and deployment gates recorded below remain open and unverified.

## Current verification boundary — 2026-12-19

Release remains **blocked**. The local suite passes 129/129 Vitest tests, TypeScript, compatibility-mode ESLint and a Next.js production build. The complete Edge suite passes 11/11 against the final lockfile. The production and full dependency audits report no known findings after replacing the vulnerable `xlsx` dependency and updating Zod, Vitest and PostCSS. All 17 migrations pass in an isolated PostgreSQL cluster. Read-only, verified-TLS remote checks confirm 17 applied migrations, the active owner, selected table/function grants, audit append-only protection, Auth health and directory confidentiality. The 64-character QR signing secret and trusted CA path are configured in ignored `.env.local`; `.env.example` contains no signing secret value. No remote database mutation, additional invitation or deployment was performed in this checkpoint.

The live application still lacks a complete five-role acceptance run. Schedules, attendance session management, assignments, quizzes, certificates, reports, portfolios, discussions, group projects and research remain demo-only or incomplete in Supabase mode. The QR endpoint has stronger local authorization checks but no connected production classroom journey or atomic audit transaction. Private Storage and file access, tenant isolation with real users from separate organizations, MFA, real AI/email providers, monitoring, backup and restore, and deployment acceptance remain open. Use [Workflow Implementation Matrix](WORKFLOW_IMPLEMENTATION_MATRIX.md) as the current per-workflow record. Historical sections below are retained as dated observations and contain now-obsolete pending/missing statements.

The user has one accessible owner mailbox. A separate, non-account test message to the proposed `+admin` alias was sent with approval and had not arrived when checked. No remote test accounts were created. The domain uses Cloudflare mail routing, whose plus-address setting may be enabled separately; delivery must be proven before using aliases. Docker Desktop's engine is not currently running, so full local Supabase Auth/Storage acceptance is blocked; isolated PostgreSQL and synthetic demo identity tests continue without modifying the remote project.

Final local production-mode smoke reports `backendMode=supabase`, mock/demo disabled, QR signing configured and the demo session list empty. The QR secret does not appear in generated client assets. Email and AI remain unconfigured. The temporary localhost server was stopped; no port 3000 or 3100 listener remains.

## Prior production boundary — 2026-12-19

The real owner login and one approved organization create/list/persist journey work against the dedicated Supabase project. Verified TLS confirmed exactly one `ALMSTEST26` row and one owner-attributed creation audit event. All 17 migrations and read-only schema/grant/Auth checks pass. An isolated PostgreSQL test covers duplicate validation, coordinator denial and cross-organization scope. This is a limited live slice, not a production release: other roles have no live acceptance accounts, most academic and file workflows remain demo-backed or unconnected, and full RLS, MFA, storage, email, AI, backup/recovery and deployment verification are open. No additional live writes, invitations or deployment were made.

The local Supabase server disables mock data and demo accounts. TypeScript, ESLint and 119 Vitest tests pass after account-scope hardening. The full Edge run passed 9/11; both failures passed on focused rerun after fixing a stale certificate assertion, while a local connection reset did not recur. The final production build passed with 141 app paths. The final health response still lists `QR_SIGNING_SECRET` as missing. Historical sections below preserve earlier gates and should not be read as the current migration or owner state.

## Historical production boundary — 2026-12-18

The initial owner account is active in the approved Supabase project. A real authenticated session and Super Admin dashboard response were observed locally, and the owner confirmed the dashboard opens. Demo login returns 403. Live organization workflow, full RLS and five-role testing, MFA, storage, email, AI, backups and deployment remain open. No deployment or further invitation occurred. Earlier checkpoints below are historical.

Browser sign-in later encountered a transient Supabase Auth fetch failure despite an auth cookie being present. A bounded retry and session-preserving sign-in behavior were added; 116 automated tests and TypeScript pass. This network path requires fresh browser acceptance before it can be called stable.
The owner subsequently confirmed a fresh real sign-in reaches the Super Admin dashboard, including in an InPrivate browser window without the extension overlay. A live read-only preflight confirmed the owner's organization-management permission. Live organization creation remains pending the user's approval of the proposed test record.

## Historical owner activation checkpoint — 2026-12-18

One approved owner invitation was sent and database linkage verified. The owner has not yet confirmed the email or signed in. Live dashboard access, MFA, role checks and organization creation are pending. The default email template is used because hosted custom templates require a paid plan or custom SMTP. No deployment occurred.

## Owner milestone blocker — 2026-12-18

Verified TLS and live schema checks pass. The real owner invitation has not been sent because required `.env.local` mailbox settings are absent. Supabase Auth Site URL, redirect allow list, Invite template and email delivery remain to be verified. No real login or live organization operation has been performed. The running local app is not a deployment.

## Current verification boundary — 2026-12-18

Migration 017 is applied and the live schema, selected grants, audit guard, Auth health and public directory passed read-only checks. Real owner provisioning, live five-role authorization, storage, email delivery, AI, security acceptance, backups and deployment remain pending. No owner invitation or deployment occurred.

## Current gate — 2026-12-18

Production readiness is not established. Migration 017 is local only. Local PostgreSQL checks do not establish parity with the linked Supabase project. Owner account provisioning, live authentication, target RLS, private storage, real email and AI, full browser journeys, backup and recovery tests, staging acceptance and deployment approval remain open. Do not enable production traffic on the basis of the local build.

# Production Readiness

**Current release posture: local development with a limited live Supabase slice. Do not deploy this build for institutional use.** A successful TypeScript check, test run, or production build does not establish operational readiness. The older evidence list below is a historical 2026-12-14 snapshot; use the current boundary at the top for the latest state.

## Current evidence

- Persistent demo records are stored in a local JSON store under `.data/` during development.
- Demo authentication is intentionally disabled when `NODE_ENV=production`. Supabase API credentials and PostgreSQL URLs are configured in ignored `.env.local`; values are not recorded in this document. `ACCOUNTIO_BACKEND_MODE=auto` selects Supabase for this local app.
- Attendance demo workflows enforce roles, enrollment, organization scope, session expiry and duplicate prevention in the server routes.
- Demo attendance uses an in-code HMAC key and simulated check-in records. It cannot prove physical presence.
- Current local checks (2026-12-14): TypeScript and compatibility-mode ESLint passed, all 115 unit/integration tests passed across 22 files, and the Next.js 15 production build generated 138 routes. The previous ten-journey Edge suite passed; a focused notification inbox journey passed in this milestone and the settings journey passed in a prior targeted run. The latest expanded announcement/support rerun reached the support queue but did not complete because that list remained loading. The reported development CSS hot-reload error was not reproduced in the latest production build or settings journey. See `IMPLEMENTATION_STATUS.md` for details.
- `ACCOUNTIO_BACKEND_MODE=auto` retains the persistent demo when Supabase API credentials are blank and selects Supabase mode when any Supabase API credential is present. `/api/v1/health/supabase` provides a read-only development connectivity/schema check. A first Auth/organization service slice is wired locally, but backend-mode settings and the health route do not prove that the remote workflow works or connect the remaining LMS modules.
- A user-run `supabase db push --remote` targeted project `accountio-lms-staging`, branch `production`; the user reports and supplied CLI output confirms migrations 001–016 applied. This agent's read-only linked-project dry run showed only local migration 017 pending. Applying 017 was rejected by automatic review because the target is labeled `production` and the migration adds SQL grants and security-definer authorization paths. Migration 017 remains unapplied, so the new owner/organization workflow is not active against the remote project.
- A local Supabase integration slice now includes Auth session/callback/set-password/signout and Super Admin organization/coordinator routes. The coordinator invitation path relies on Supabase Auth email delivery. The initial Super Admin provisioning script has a mailbox-confirmation guard and has not been run; no owner invitation has been sent. Most LMS domain APIs still use the local demo service.
- Notifications now use a local Supabase GET/PATCH repository path when Supabase mode is selected. Mocked-client tests verify recipient filtering, preference behavior, safe action links and owner-only read updates. This path requires migration 017's service-role grants and has not been exercised against the remote database; announcement creation and delivery still use the local demo service.
- The offline v17 demo-data migration dry run is `READY_FOR_TARGET_REVIEW`, with zero failures across 77 relationship rules and seven domain-check categories, zero missing file references and three duplicate-file hash groups flagged. This utility does not validate SQL or import data.
- Browser execution is available through installed Edge. The ten passing journeys do not constitute full product browser acceptance; role governance, registration, broader academic operations, quiz recovery, attendance, reports, research and other workflows remain to be covered.
- The repository contains 17 ordered SQL migrations; only 001–016 are reported applied remotely. Live authentication, RLS and tenant isolation, private storage, email delivery, monitoring, backups, staging acceptance and deployment remain unverified. Do not deploy this build for institutional use.

## Release gates still required

1. Complete connected workflows and role journeys listed in `IMPLEMENTATION_STATUS.md`.
2. Confirm whether the linked project `accountio-lms-staging` on the branch labeled `production` is the intended target. Review and authorize migration 017 before applying it; then independently verify the grants, RPC restrictions, schema and RLS behavior.
3. Verify production auth, RLS, tenant isolation, service-role key handling, private storage and signed downloads.
4. Replace demo QR signing with a managed server secret, replay protection, authenticated check-in and database uniqueness enforcement.
5. Expand browser E2E to cover the approved product journeys; complete dependency/security review, observability, backups and restore drills.
6. Verify staging acceptance scenarios before any production authorization.

Do not report production readiness until each gate has evidence from the target environment.
