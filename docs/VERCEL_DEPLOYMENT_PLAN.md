# Accountio presentation deployment

## Stabilization deployment

- GitHub main is at `161daa1592d7be01888f56e101ca6e8bea6a7def`. The candidate includes a local recovery fix in `src/app/auth/set-password/page.tsx` that verifies a supplied PKCE code even when the browser has an existing session.
- Deploy only the ignored `.data/release-161daa1-recovery` source snapshot. It contains 240 application and build files. The SHA-256 manifest fingerprint is `1C62BEF608F59C7DABB5BB271A4EE4D6559EEBE1A86C542437B9DA333D9D9573`. The private value scan passed.
- The target is Production in `ashir-rehmans-projects/accountio-lms-presentation` with the same public URL and the existing `accountio-lms-staging` project. Migrations 001–024 match. The candidate uses the applied schema and existing Auth redirects.
- The user approved the snapshot. The upload and ready alias were verified for `dpl_FXux5u4a6wBaoittbdZebN5VLB4q`. The public landing, sign-in, registration, desktop and mobile layouts, limited institution directory, logged-out restrictions and health passed. The post-release runtime query returned zero error records. The project remains unlinked and uses the existing ten production variables.
- Confirm owner dashboard access with a fresh authenticated session. The previous ready deployment `dpl_9r5G8YVxEqbwJ9Hi9oMfgQymZQkt` is the application rollback target. [Deployment log](https://vercel.com/ashir-rehmans-projects/accountio-lms-presentation/FXux5u4a6wBaoittbdZebN5VLB4q).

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
