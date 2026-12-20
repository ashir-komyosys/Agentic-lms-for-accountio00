## Offline reconciliation, 2026-12-20

The existing `pnpm migration:dry-run` utility inspected local store v17 only. It counted 414 records including 3 organizations, 92 users, 2 courses, 6 modules, 48 lectures, 76 enrollments, 4 submissions, 12 attempts and 2 certificates. It found zero relationship errors and zero missing file references. Of 179 files found in the scanned directories, zero were matched by stored references and one duplicate hash group was reported. Treat all as unverified. Do not delete, upload or infer ownership. Inspect the private local report and manifest under `.data/migration`. No remote connection, import or upload occurred.

For an approved future migration, keep synthetic users, enrollments, scores and certificates out of production. Obtain provenance for institutions, legitimate content, learners and research rights separately. Maintain a reviewed source ID to target UUID crosswalk for each entity and tenant. Match institutional identifiers and verified account IDs before inserting. Resolve conflicts manually, compare content hashes on rerun and record each batch and failure. Import only validated entities in dependency order. Match each private file against its parent, size, checksum and approval. Require an independent count and access comparison before cutover. Rehearse recovery on a separate target. The present utility generates evidence only.

For failed uploads, reconcile learning_resource_files where resource_id is null and coursework_uploads where finalized_at is null, aged over an hour, against private bucket and object name. Retry through a fresh authorized reservation. Review retained objects with a privileged operator before any cleanup. No automatic deletion or orphan adoption is enabled.

## Migration checkpoint — 2026-12-18

Migration 017 schema changes are applied. No demonstration records were imported and no existing records were overwritten. Data migration still requires a reviewed dry run and separate approval.

## Backend transition status — 2026-12-18

The existing demonstration store remains local to explicit development demo mode. No demonstration records have been written to Supabase. Migration 017 prepares auth, application, settings, announcement and support persistence, but the approved data importer and mapping remain outstanding. Inspect duplicate users, role scopes and organization identifiers in a dry run before any approved staging import.

# Demonstration data migration plan

**Status: OFFLINE DRY RUN READY FOR TARGET REVIEW — no SQL execution or data import has been run.** The v17 source store passed local relationship, group-project invariant and file-reference checks. This does not validate PostgreSQL SQL or authorize connecting a live Supabase project or importing records.

## Source and target

- Current development source: version 17 local JSON demo store under ignored `.data/`, learning files/artifacts under project-local `.data/` subfolders, and versioned metadata records. The additive v15-to-v16 migration created settings for 92 existing users; v16-to-v17 added certificate correction and reissue-link fields without resetting their data.
- Future target: an explicitly approved isolated Supabase development or staging project, PostgreSQL schema, Supabase Auth, and private Storage.
- The local store remains limited to isolated development and tests. Once an approved production cutover is complete, Supabase is the sole source of truth; do not implement production dual writes or fallback to mock records.

## Data handling rules

- Treat current users, grades, attendance, certificates, notifications, and research records as synthetic demonstration data unless verified otherwise.
- Never migrate demo passwords, development secrets, or QR signing secrets.
- Never mix fictional learners, grades, or sample certificates with actual operational records. Import only into an isolated environment or approved demonstration organization, clearly labeled as synthetic.
- Preserve relationships, stable source IDs or explicit ID maps, timestamps, original audit provenance, file checksums, and current resource version metadata.
- Account for the current demo entities: named custom-role definitions, organization-scoped assignments with starts/expiry/revocation and role history; research tasks and contributor/reviewer assignments; versioned contributions and artifacts; technical reviews; independently recorded and revocable research-use authorizations; AI sessions/messages and draft-preview records; resource type and URL/note content; and scheduled classes displayed in Asia/Karachi time. Never import demo assistant messages as production decisions or treat a preview as an executed tool.
- Announcement records carry audience scope, organization/course/batch targets, publication status and optional schedule time. Notification records carry recipient, action URL, read flag and read timestamp. Support tickets carry requester, organization, assignment, priority/status and an ordered message thread. Preserve the tenant and source-user references, but decide production notification idempotency/outbox delivery separately; the demo-generated notices are not evidence of email or realtime delivery.
- Uploaded files must land in private buckets with authorized, scoped downloads; do not translate local paths into public URLs.
- Current dry-run evidence (2026-12-13): `pnpm.cmd exec tsx scripts/dry-run-demo-migration.ts` reported `READY_FOR_TARGET_REVIEW`, source store v17, zero failures across 77 relationship rules and seven domain-check categories, 92 files, and zero missing references. The report and manifest include the certificate correction collection, certificate-to-certificate reissue links, and certificate/user references. The source currently has zero correction records. It wrote `.data/migration/dry-run-report.json` and `.data/migration/migration-manifest.json`; no sanitized snapshot was requested or created, and no database/import/storage operation occurred. Three duplicate SHA-256 file groups are flagged for review. The report warns that learning-resource NOTE/URL/version parity, Auth identity provisioning and production delivery services remain unresolved.

## Required migration sequence

1. Obtain approval for the target environment and synthetic-data scope.
2. Freeze/snapshot the local demo store and inventory every entity, relationship, and file.
3. Validate the source schema and record integrity; create deterministic ID mapping and an idempotent import manifest.
4. Review/apply versioned schema migrations, constraints, indexes, and RLS in the isolated target.
5. Provision only approved test identities through Supabase Auth; no password reuse or password import.
6. Dry-run and import organizations, memberships, roles/permissions, policies, academic structure, batches/enrollments, schedules/resources, assessments/submissions, quizzes/attempts, attendance, certificates, research tasks/contributions/reviews/authorizations, approved notifications, and permitted audit history.
7. Transfer approved files to private storage; compare file count, byte size, checksum, ownership, metadata, and relationships.
8. Produce a validation report covering counts, FK integrity, scope isolation, file access, and all five role journeys.
9. Test repeat import/idempotency and restore/cutover rollback in isolation.
10. Only after explicit approval, switch application repositories to the approved Supabase source and disable ordinary mock writes for that environment.

## Current source-to-target gaps

- The persistent demo store is currently version 17. The dry-run manifest includes stable source IDs and an explicit mapping of user settings to `user_profiles`, `user_preferences` and `user_notification_preferences`; certificate correction records map to `certificate_corrections`, and `reissuedFromId` maps to `certificates.reissued_from_id`. Passwords, signing keys and secrets remain excluded. A sanitized snapshot must be deliberately requested only after a source-freeze decision.
- Learning resources now have FILE/URL/NOTE types, version history, and course/module/week/lecture/assignment attachment in the local model. Production `lecture_resources` is lecture-centric and lacks the same note content, unified versioning and scope. Do not map URL/note records into file paths or silently omit versions; design an explicit schema migration and validation manifest.
- SQL migration 009 adds research tasks, task assignments, contribution versions and scoped policies. It is preparation only and has not been applied. Validate foreign keys, RLS and private object storage paths before including research artifacts in any dry run.
- Custom-role definitions map to `roles` with a non-system `base_role`; assignments map to organization-scoped `user_roles` with start, expiry, and revocation fields; role ALLOW/DENY overrides map to migration 010's `role_permission_overrides`; and history maps to immutable `audit_logs`. This mapping is prepared only, and must be validated in a clean database. Async export jobs, simulated AI records and local private artifact paths also require explicit mapping before an import manifest can be considered complete.
- Support conversation messages and scoped ticket RLS are prepared in migration 011; announcements with drafts/schedules and audience RLS are prepared in migration 012. The user-run remote push reported both applied; their live RLS behavior remains unverified. Review existing announcement rows against the new scope-shape constraint and confirm production delivery/outbox semantics before planning a data import.
- Migration 005 already defines `certificate_corrections` and `certificates.reissued_from_id`, matching the new local correction/reissue records at the field level. This is a code-to-SQL inspection only: SQL syntax, constraints, triggers and RLS have not been run against PostgreSQL.
- Migrations 013–016 prepare portfolio artifacts, moderated discussions, group-learning projects, and self-service preferences respectively. The user-run CLI output confirms migrations 001–016 were applied to the linked remote project accountio-lms-staging, branch production. The local dry run checks demo-data integrity only and cannot validate PostgreSQL syntax, constraints, triggers or RLS behavior.

## Exit gate

Migration may be marked complete only with an approved target, reviewed SQL/RLS, dry-run report, successful idempotent import, validated files and relationships, cross-tenant authorization tests, backup/rollback evidence, and verified Supabase-backed application journeys. None of these live-target gates is claimed as complete today.
