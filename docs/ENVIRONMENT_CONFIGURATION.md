# Environment Configuration & Production Separation

Copy `.env.example` to `.env.local` for local development. Never commit `.env.local` or real secrets.

`ACCOUNTIO_BACKEND_MODE=auto` is the default. With no Supabase keys, development continues to use the local demo when mock data is enabled. When any Supabase API credential is supplied, the app selects Supabase and fails closed if the required URL or publishable key is incomplete. Use `ACCOUNTIO_BACKEND_MODE=demo` to explicitly keep the local demo while credentials are present. Production always resolves to Supabase and never enables mock authentication or data.

After adding `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and the server-only `SUPABASE_SECRET_KEY`, restart the development server and check `/api/v1/health/supabase`. This checks API reachability and a small set of core tables; it does not apply migrations or verify all LMS workflows.

For local read-only PostgreSQL checks, set `SUPABASE_DB_CA_CERT` to the trusted Supabase CA file path. The checked-in template leaves it blank. Direct database checks must keep certificate verification enabled. `QR_SIGNING_SECRET` also stays blank in the template; generate at least 32 random bytes and place the private value only in ignored `.env.local` or a managed server secret store. The current local ignored file has both the CA path and a 64-character hex QR secret. External AI, transactional email and cron credentials are still missing, so those services are not production ready. Do not copy the local secret to this document.

## Strict Development vs. Production Rules

- In `NODE_ENV=production`, `isMockDataEnabled()` and `isDemoAccountsEnabled()` in `src/lib/env.ts` **unconditionally return `false`**, even if `ENABLE_MOCK_DATA=true` or `ENABLE_DEMO_ACCOUNTS=true` are accidentally set.
- `scripts/seed-development.ts` and `scripts/reset-development.ts` refuse to execute when `NODE_ENV=production`.
- Server-only secrets (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, `DIRECT_URL`, `DIRECT_DATABASE_URL`, `EMAIL_API_KEY`, `AI_API_KEY`, `QR_SIGNING_SECRET`, `CRON_SECRET`) are never prefixed with `NEXT_PUBLIC_` and never bundled into client components. The PostgreSQL URL fields are reserved for database services; the current LMS routes do not yet consume them.
- If required integrations (Supabase, Email, AI) are unconfigured, the system reports an explicit configuration status (`503 SERVICE_UNAVAILABLE` / setup banner) instead of substituting fake behavior.
