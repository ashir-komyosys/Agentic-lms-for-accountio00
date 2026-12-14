# Development Setup Guide

## Prerequisites
- Node.js 22+ (tested on Node v26.13.0)
- pnpm 12.16.1 (`pnpm install`; the version is pinned in `package.json`)
- Docker Desktop only if you later authorize running a local Supabase stack; it is not required for mock-data development

## Steps
1. Install dependencies: `pnpm install`
2. Configure `.env.local` from `.env.example`
3. Start development server: `pnpm dev`
4. Run typecheck, unit/integration tests, and production build check:
   ```bash
   pnpm typecheck
   pnpm test
   pnpm build
   ```
5. Run the Playwright role-login suite after a Chromium browser is available:
   ```bash
   pnpm test:e2e
   ```
