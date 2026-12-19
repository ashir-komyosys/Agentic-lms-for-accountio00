# Accountio Agentic LMS

> **Intelligent Learning. Measurable Progress. Real Impact.**
> Owned and operated by [Accountio AI](https://accountio.ai)

An existing multi-organization learning and research application built with **Next.js 15 (TypeScript)**, **Tailwind CSS v4** and Supabase. The real Super Admin login and organization workflow are connected to the approved Supabase project. Many academic and research workflows still run only in explicit development demo mode; see [the workflow matrix](docs/WORKFLOW_IMPLEMENTATION_MATRIX.md) before using a feature with real users.

## Core Architecture

- **5 Protected Roles + Custom RBAC**: `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_COORDINATOR`, `TEACHER`, `STUDENT`.
- **Dynamic Authorization Engine** (`src/lib/rbac/engine.ts` + PostgreSQL `has_permission()`): Explicit denials, organization scope and a development permission simulator. Live governance workflows still need acceptance.
- **Centralized Versioned Policy Engine** (`src/lib/policy/engine.ts` + `resolve_effective_policy()`): Scoped policy resolution and protected defaults. Full production policy acceptance remains open.
- **Sequential Learning Engine** (`src/lib/progression/engine.ts`): Enforces prerequisites, mandatory work and configured quiz thresholds in the development workflow; the live academic repository is still pending.
- **QR Attendance Preparation** (`src/lib/attendance/qr.ts`): Server-signed rotating tokens and scoped check-in logic. The full Supabase attendance session workspace is still pending.
- **Development Mock Data**: Versioned records are stored in `.data/demo-store.json` inside the project, ignored by Git, and disabled in production. Frontend mock authorization is for demonstration only and is not production security.

## Quick Start (Development)

```powershell
pnpm install --frozen-lockfile
# Configure .env.local for the approved Supabase project; never commit it.
pnpm dev
```

Use one server on port 3000. The local server is stopped until you start it. In Supabase mode set `ACCOUNTIO_BACKEND_MODE=supabase`, `ENABLE_MOCK_DATA=false`, and `ENABLE_DEMO_ACCOUNTS=false`. The separate synthetic demo requires explicit demo mode and never writes to Supabase. See [Supabase setup](docs/SUPABASE_SETUP.md), [demo setup](docs/DEMO_ACCOUNTS.md), [implementation status](docs/IMPLEMENTATION_STATUS.md), and [deployment plan](docs/DEPLOYMENT_PLAN.md). Do not run provisioning or database push commands without reviewing the target and the required approval.
