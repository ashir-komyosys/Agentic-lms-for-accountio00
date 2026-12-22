# V4 & Student V2 Rollback & Recovery Procedure

## V4 Database Rollback (Migration `025`)
Before applying `supabase/migrations/20261222000025_super_admin_v4_governance.sql` to `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`), capture a verified pre-migration `pg_dump` over verified TLS. If rollback is required after `025`:
1. Export any newly created rows in `public.permission_templates`, `public.permission_template_changes`, and `public.account_deletion_jobs`.
2. Drop added functions `public.super_admin_manage_account`, `public.super_admin_permissions`, and `public.super_admin_permission_templates`.
3. Drop added tables `public.account_deletion_jobs`, `public.permission_template_changes`, and `public.permission_templates` (only if no live template/deletion state must be retained; otherwise restore from the pre-`025` snapshot into an isolated instance first).
4. Restore `public.staff_invitation` from migration `017` (`20261218000017_staff_invitation_hardening.sql`).
5. Revert the Vercel deployment to the prior ready deployment for `agentic-lms-for-accountio00.vercel.app`. Application rollback alone does not revert SQL or Auth configuration.

# Presentation recovery

## V3 rollback

Retain the stabilization release `dpl_FXux5u4a6wBaoittbdZebN5VLB4q` before publishing V3. The first V3 slice uses migrations 001–024. The app rollback consists of restoring the previous approved Vercel deployment to the stable alias. Verify the alias, health, sign-in and Supabase scope afterward. Any hosted data repair is a separate reviewed operation.

## Preserve state

The active stabilization deployment is `dpl_FXux5u4a6wBaoittbdZebN5VLB4q`. The previous verified release `dpl_9r5G8YVxEqbwJ9Hi9oMfgQymZQkt` is the application rollback target. The local checkpoint `checkpoint/pre-presentation-a884728` preserves the earlier Git revision. Preserve the [release snapshots](VERCEL_DEPLOYMENT_PLAN.md) and working tree.

If a later release fails, stop the demonstration, capture the time and failing route without session data, and compare schema and environment compatibility. With release approval, promote the last known compatible ready deployment in the same project. Recheck HTTPS, sign-in, storage access and record counts. For a first-release fault, switch to the isolated rehearsal and prepare a reviewed forward fix. App rollback cannot undo SQL or Auth settings.

Before URL changes the Site URL was http://localhost:3000 with the two local redirects in [setup](SUPABASE_SETUP.md). Only revert those specific fields with explicit approval after reviewing active email links. Never disable verification or push the full local config to the hosted project.

## Database recovery limits

Before 018–024, a PostgreSQL 17 custom dump over verified TLS captured public and supabase_migrations on vyunvwgtnoluwcygfwua. Windows DPAPI CurrentUser protects `.data/backup-017-vyunvwgtnoluwcygfwua.dump.dpapi`. SHA-256 of the encrypted file is `03B1E12E6EE6BFB37A34957426851C9AF8C5D45699F3DC55A8D502E4CDA7530C`. Retain access to the original Windows user profile. Keep this file out of Git and deployment uploads.

The decrypted bytes matched the original. Offline pg_restore listing and SQL rendering verified 1,189 manifest entries, the existing organization and the 017 baseline. A full restore was not attempted. This snapshot excludes managed Auth, Storage policies, bucket metadata, object bytes and subsequent writes. The hosted project listed no backups and PITR was off at preflight. Consult [Supabase backup coverage](https://supabase.com/docs/guides/platform/backups).

For suspected data loss, stop affected writes, preserve logs and collect a fresh approved backup before repair. Verify the hash and decrypt only in a protected recovery environment with the original Windows identity. Restore to a separately approved isolated compatible instance with managed schema dependencies prepared. Reconcile user IDs, ownership, object references, membership, grades and audit history against the current system. Test migrations and targeted forward repair there before requesting any hosted repair. Never reset or restore over the linked database. A managed backup and tested restore of data and files remain launch conditions.

For laptop recovery see [local startup](PRESENTATION_READINESS.md). Do not run simultaneous Next builds against the same .next directory.
