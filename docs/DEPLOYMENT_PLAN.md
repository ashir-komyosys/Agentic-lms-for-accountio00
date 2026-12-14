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
