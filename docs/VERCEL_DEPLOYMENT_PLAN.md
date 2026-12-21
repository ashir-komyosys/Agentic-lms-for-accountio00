# Accountio presentation deployment

## Deployed release · 2026-12-21 verification

[Public site](https://accountio-lms-presentation.vercel.app) · [Vercel build](https://vercel.com/ashir-rehmans-projects/accountio-lms-presentation/9r5G8YVxEqbwJ9Hi9oMfgQymZQkt) · [GitHub base](https://github.com/ashir-komyosys/Agentic-lms-for-accountio00/commit/a884728ab341d944bce196742f2d148c83c96fe1)

- Team `ashir-rehmans-projects`, project `accountio-lms-presentation`, Production environment. CLI deployment `dpl_9r5G8YVxEqbwJ9Hi9oMfgQymZQkt` reached READY and the stable alias served HTTPS. This project has no Git link. No push or automatic builds were enabled.
- The source was the reviewed working tree on a884728 plus local fixes. The 238-file snapshot is in ignored `.data/release-a884728-v2`. SHA-256 of the sorted manifest of uppercase hashes and Windows relative paths, UTF-8 joined with LF, is `7C4815DEE279FB2D297964214E8112101E374133979D4838C4C265A63C0C66B8`. The GitHub commit alone does not reproduce this deployment.
- Next.js 15.5.29 App Router on Node 26.x. Next.js preset at snapshot root with the existing lockfile, packageManager pnpm 12.16.1 and Corepack. Standard install and package build. No custom routing file or permanent runtime filesystem. Private files use Supabase Storage. Dynamic API routes check sessions and scope. Public settings compile into the client. Secure cookies are enabled for HTTPS.
- Uploaded application source, static assets and build manifests only. Environment files, local databases, scripts, SQL, test artifacts and course answer keys were excluded. Four private values checked against source and generated client bundles had no matches.

## Repeat only with release approval

1. Check Git status and intended revision, unlinked project, team, alias and [environment](VERCEL_ENVIRONMENT_CHECKLIST.md). Verify the database target and migration compatibility. Prepare a fresh allowlisted source snapshot and confirm its hash.
2. Run tests, lint, typecheck and build. Rehearse role access in isolation. Review any change to API contracts or file sizes. Get approval for that release.
3. Scope Vercel CLI to the verified project and team using project and organization IDs. Deploy from the clean root with Production selected. Never upload the workspace root containing backups. Monitor build completion and verify the stable alias.
4. Repeat [acceptance checks](LIVE_ACCEPTANCE_RESULTS.md), including a fresh authenticated session. Use [recovery steps](DEPLOYMENT_ROLLBACK.md) on failure. Keep a separate project and separate data for institutional launch.
