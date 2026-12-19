## Current release decision — 2026-12-19

No hosting or public release is authorized. Local typecheck, lint, 129 Vitest tests, production build, a clean dependency audit, 11/11 Edge demo journeys, isolated PostgreSQL migration checks and verified-TLS read-only checks of the named Supabase project pass. The complete five-role live application, tenant/RLS acceptance, private Storage, email, AI, operations and recovery are still open. See [Workflow Implementation Matrix](WORKFLOW_IMPLEMENTATION_MATRIX.md). Keep one local server only when explicitly testing; no server should be left running after verification. Before any public deployment, prepare a concrete target, environment variable inventory without values, migration delta, test evidence, rollback and recovery plan, then request one explicit approval.

## Prior local origin — 2026-12-18

The local app is running at `http://localhost:3000` in Supabase mode, matching `NEXT_PUBLIC_APP_URL`. Hosted Auth redirect allowlist includes the callback and password setup paths. One approved owner invitation was sent. No application deployment or additional database migration was performed.

## Local Supabase mode — 2026-12-18

The application was started locally at `http://127.0.0.1:3101` with `ACCOUNTIO_BACKEND_MODE=supabase`, mock data and demo accounts disabled. Health and core schema checks passed, and demo sign-in returned 403. No hosting deployment or additional database migration occurred.

## Database checkpoint — 2026-12-18

Approved migration 017 was applied to the named Accountio project. No application deployment, owner invitation or further production database change was performed. Live acceptance and a separate deployment approval remain required.

## Release gate — 2026-12-18

The linked Supabase branch is labeled production even though the project name says staging. Migration 017 requires a separate explicit approval and must be applied only to confirmed project `vyunvwgtnoluwcygfwua`. Provision the owner and complete live authorization, storage, security and browser checks before deployment. No remote database mutation, invite, deployment or GitHub push was performed in this milestone.

# Deployment Plan

Deployment is not authorized or prepared by the current frontend-only task. This plan records future gates; it is not a deployment claim.

## Environments

1. **Local demo** — explicit mock flags, persistent `.data/` store, simulated AI/attendance, no real institutional records.
2. **Development backend** — isolated Supabase project, migrations, test-only accounts and private storage validation.
3. **Staging** — production-like configuration, real auth and RLS, backups/monitoring enabled, acceptance scenarios completed.
4. **Production** — only after written authorization, security review, operational ownership and rollback plan.

## Before staging

- Validate environment variables and fail closed when required services are absent.
- Apply and review migrations in a clean development project.
- Verify RLS, private buckets, email configuration, QR token handling and export authorization.
- Configure CI for typecheck, lint, unit/integration tests, browser E2E and build.
- Configure error monitoring, audit retention, backup schedule and restore procedure.

## Before production

- Pass attendance, progression, export, certificate and organization-isolation acceptance journeys.
- Verify restore from backup and rollback procedure.
- Complete privacy, accessibility, security and legal review for institutional use.
- Use staged rollout and an owner-approved rollback threshold.
- Keep demo sign-in, seed/reset controls and demo data inaccessible in production.

No hosting provider or live external service is configured for this phase.
