# Production Readiness

**Current release posture: local frontend demonstration only. Do not deploy this build for institutional use.** A successful TypeScript check, test run, or production build does not establish operational readiness.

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
