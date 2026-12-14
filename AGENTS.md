# Accountio Agentic LMS project instructions

## Project boundary

- This existing application lives at `D:\NEW_LMS`. Make project changes only inside that directory.
- Preserve the current Next.js, TypeScript, Tailwind, local persistent demo store, and domain services. Inspect before changing; do not restart or rewrite working modules.
- Use the installed Ponytail skill for maintainable code changes. Prefer connected, end-to-end workflows over scaffolding or empty routes.
- Keep the app runnable and update `docs/IMPLEMENTATION_STATUS.md` with verified evidence after each milestone.

## Current integration boundary

- The current development phase uses persistent synthetic/demo data and simulated integrations.
- Do not connect a live Supabase project, import data, send real email, connect an AI provider, or deploy without the user's explicit authorization for that operation.
- Never put real credentials or secrets in source, fixtures, screenshots, or committed documentation. Production must fail closed; mock authentication/data must stay disabled in production.
- Enforce role permissions, tenant scope, ownership, validation, auditability, and academic policy on the server. UI hiding alone is not authorization.

## Authoritative project documents

Read these before planning or extending product behavior:

1. `docs/MASTER_DEVELOPMENT_PLAN.md` — approved product and engineering specification.
2. `docs/PRODUCT_REQUIREMENTS.md` — product vision, roles, workflows, and architecture direction.
3. `docs/IMPLEMENTATION_STATUS.md` — actual implementation, verified checks, blockers, and next milestones.
4. `docs/ROLE_PERMISSION_MATRIX.md` — role scopes and current demo permission baseline.
5. `docs/DATA_MIGRATION_PLAN.md` — future, approval-gated migration approach.

`docs/PRODUCTION_READINESS.md` and `docs/DEPLOYMENT_PLAN.md` record release gates. The master specification is authoritative if a summary is stale; implementation status must still reflect the code and latest verification.

## Verification

- Use project-local tools and dependencies; do not install browsers or other software outside the project without authorization.
- Run focused tests while developing and relevant full checks at coherent milestones: `pnpm typecheck`, ESLint using the repository's compatible config, `pnpm test`, and `pnpm build`.
- Playwright is configured in `playwright.config.ts`; run `pnpm test:e2e` only when an approved local browser is available. Report browser tests as unverified unless executed successfully.
- Keep frontend/mock completion, backend integration, security review, staging, and production readiness as separate measures. A successful build does not mean production-ready.
