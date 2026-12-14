# Accountio Agentic LMS

> **Intelligent Learning. Measurable Progress. Real Impact.**
> Owned and operated by [Accountio AI](https://accountio.ai)

Frontend-first development demonstration for a multi-organization, policy-driven learning and research platform, built with **Next.js 15 (TypeScript)** and **Tailwind CSS v4**. The repository includes earlier Supabase schema/API scaffolding, but the current demo runs on local mock data and does not require or connect to Supabase.

## Core Architecture

- **5 Protected Roles + Custom RBAC**: `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_COORDINATOR`, `TEACHER`, `STUDENT`.
- **Dynamic Authorization Engine** (`src/lib/rbac/engine.ts` + PostgreSQL `has_permission()`): Deny-by-default, organization-scoped, explicit `DENY` overrides cannot be bypassed, plus a live **Permission Simulator**.
- **Centralized Versioned Policy Engine** (`src/lib/policy/engine.ts` + `resolve_effective_policy()`): Deterministic resolution across Global, Organization, Course, Batch, Lecture, Assessment, and Individual Exception scopes with unbreakable Security Invariants.
- **Sequential Learning Engine** (`src/lib/progression/engine.ts` + RLS): Enforces lecture prerequisites, mandatory assignment submissions, and quiz passing thresholds (70% default, 10 max attempts, +10 on reset).
- **Live Dynamic QR Attendance** (`src/lib/attendance/qr.ts`): HMAC-SHA256 rotating 30-second QR codes with 10-minute session windows and batch enrollment verification.
- **Development Mock Data**: Versioned records are stored in `.data/demo-store.json` inside the project, ignored by Git, and disabled in production. Frontend mock authorization is for demonstration only and is not production security.

## Quick Start (Development)

```bash
pnpm install
# Create .env.local with the development mock flags shown in docs/DEMO_ACCOUNTS.md
pnpm dev
```

The local demo does not need Supabase credentials. See [docs/DEMO_ACCOUNTS.md](docs/DEMO_ACCOUNTS.md), [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md), and [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) for setup and current scope. The authoritative product documents are [docs/MASTER_DEVELOPMENT_PLAN.md](docs/MASTER_DEVELOPMENT_PLAN.md), [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md), [docs/ROLE_PERMISSION_MATRIX.md](docs/ROLE_PERMISSION_MATRIX.md), and [docs/DATA_MIGRATION_PLAN.md](docs/DATA_MIGRATION_PLAN.md). Project boundaries and continuation workflow are in [AGENTS.md](AGENTS.md).

On Windows, if dependencies are already installed but Corepack cannot download the pinned pnpm version, start the app directly from PowerShell with `& "$PWD/node_modules/.bin/next.cmd" dev`. Keep `ENABLE_MOCK_DATA=true` and `ENABLE_DEMO_ACCOUNTS=true` in `.env.local` for the local demo account flow. Do not add real Supabase credentials to run mock development.
