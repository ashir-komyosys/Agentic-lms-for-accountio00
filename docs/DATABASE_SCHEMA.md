## Schema delta, local only, 2026-12-22 (V4)

Migration `20261222000025_super_admin_v4_governance.sql` is authored locally and verified against isolated PostgreSQL 17 (`node scripts/check-postgres.cjs` passed). It has **not** been applied to the hosted Supabase project (`accountio-lms-staging`).

- Seeds the remaining registered permission keys (`curriculum.manage`, `resources.manage`, `assignments.submit`, `quizzes.grade`, `research.*`, `portfolios.review`, `group_projects.*`, `discussions.*`, `announcements.manage`, `support.manage`) non-destructively via `ON CONFLICT (key) DO NOTHING`.
- Extends `staff_invitations` and `public.staff_invitation(...)` so Super Admin can securely invite `TEACHER` and `STUDENT` accounts via Supabase Auth without plaintext passwords.
- Adds `public.permission_templates` and `public.permission_template_changes` tables with owner-only RLS and `service_role` execution grants.
- Adds `public.super_admin_manage_account(actor, payload)` (`edit_profile`, `change_role`, `change_organization`, `add_membership`, `remove_membership`, `archive`, `restore_archived`, `delete_preview`, `delete_account` preserving academic history by anonymizing PII or deleting clean profiles while protecting `SUPER_ADMIN`).
- Adds `public.super_admin_permissions(actor, payload)` (`list_user`, `save_user_batch` with optimistic concurrency, `list_role`, `save_role_batch`) and `public.super_admin_permission_templates(actor, payload)` (`list`, `create`, `update`, `archive`, `apply`, `rollback`).

## Schema delta, local only, 2026-12-20

Latest confirmed hosted history ends at 017. The six new migrations and per-file recovery notes are listed in [the approval packet](BACKEND_COMPLETION_PLAN.md). [Course ownership](COURSE_OWNERSHIP.md) defines platform masters, institutional copies and mixed deliveries.

018 adds course owner and source keys, module archival, quiz batch reference, scoped academic functions and audit triggers. 019 adds schedule change requests and attendance operations. 020 adds learning_resources and versioned learning_resource_files. 021 adds coursework_uploads, private grade drafts keyed by grader and submission, checksums and revision feedback. 022 connects quiz versions, options, attempts, answers, reset decisions and grants with a checked availability window. 023 reads filtered enrollment relationships, computes current progress and records report export authorizations. These are local migrations only. Preserve existing null relationships until reconciled. Generated Supabase types still need validation against a complete isolated service stack.

## Live migration status — 2026-12-18

Remote history confirms migrations 001–017 applied on project `vyunvwgtnoluwcygfwua`. Read-only SQL found `staff_invitations`, organizations, audit logs, approvals, support tickets, announcements and user preferences. Existing data was not reset or overwritten. The prior preparation notes below predate the migration application.

## Prepared migration 017 — 2026-12-18

The local migration adds `public.staff_invitations`, restricted registration and approval RPCs, active role checks, an organization directory, application settings, support, announcement and account lifecycle RPCs. Existing migrations 001–016 are unchanged. Local PostgreSQL 17 loaded all migrations. The linked Supabase project has not received 017, so the live schema and existing-data compatibility still require verification after approval.

# Database Schema Documentation

Accountio Agentic LMS uses a normalized PostgreSQL schema managed through versioned SQL migrations in `supabase/migrations/`.

## Migration Order

1. `20261210000001_core_identity_rbac_orgs.sql` — Identity (`user_profiles`), Dynamic RBAC (`roles`, `permissions`, `role_permissions`, `user_roles`, `user_permission_overrides`), Multi-tenant Organizations (`organizations`, `organization_memberships`, `organization_permissions`), Applications, and Centralized Action Center (`approval_requests`, `approval_history`), plus `protect_final_super_admin()` trigger.
2. `20261210000002_policy_engine.sql` — Centralized Policy Engine (`policies`, `policy_versions`, `policy_assignments`, `policy_exceptions`), `guard_security_invariant_policies()`, and `resolve_effective_policy()`.
3. `20261210000003_academic_curriculum_batches.sql` — Master courses, versions, modules, lectures, resources, multi-organization batches, teacher assignments, enrollments, and scheduled classes.
4. `20261210000004_attendance_assignments_quizzes_progression.sql` — Live dynamic QR attendance sessions/records/corrections, assignments & deliverables, submissions & rubric grades, question banks & quiz engine (with attempt grants & reset requests), sequential lecture progression, recovery plans, skill assessments, and atomic `process_approval_decision()`.
5. `20261210000005_research_certificates_exports_ai_audit.sql` — Accountio Research Workspace (`AI Munshi`, `OfficeSight`), official certificate issuance & university distribution, async export jobs, notifications, email logs, support tickets, portfolios, optional financial records, Agentic AI orchestration logs, and immutable audit logs.
6. `20261210000006_rls_policies_and_storage.sql` — Row Level Security helper functions, per-table tenant isolation & sequential lock policies, and 7 private Supabase Storage buckets.
7. `20261210000007_system_roles_permissions_policies_seed.sql` — Immutable system roles, granular permission keys, default role-permission matrix, and initial global policy definitions (70% quiz passing, 10 attempts, +10 reset, 30s QR rotation, 10m window, security invariants).
8. `20261211000008_batch_creation_rpc.sql` — Atomic batch creation with organization allocations, teacher assignments, published course validation, and date validation.
9. `20261212000009_research_workflow_completion.sql` — Research tasks, task assignments, contribution versions and artifact versions; explicit research permission grants; tenant scoped RLS for research records, private artifacts, and AI sessions/messages/tool/usage records. It preserves the distinction between technical review and research-use authorization and accepts the `DRAFT_SAVED` simulated assistant status.
10. `20261212000010_custom_role_lifecycle.sql` — Custom role archival, scheduled/expiring/revocable organization-scoped assignments, role-level scoped `ALLOW`/`DENY` overrides, custom-role assignment checks against active account and organization scope, strict organization-scoped permission evaluation, and final-owner/system-role protections. The application records role changes in its audit history; the SQL migration prepares the production tables and enforcement functions.
11. `20261212000011_support_conversations_and_rls.sql` — Support permissions and ticket statuses, message-thread persistence, and requester/assignee/authorized-staff RLS for support tickets and replies.
12. `20261212000012_announcements_and_audience_rls.sql` — Scoped platform/organization/course/batch announcements with drafts, schedules, status history, organization/course/batch audience checks, assigned-teacher publishing, and manager RLS.
13. `20261213000013_student_portfolios_and_private_artifacts.sql` — Portfolio draft/review/visibility state, owner/reviewer authorization, private artifact metadata and storage bucket safeguards.
14. `20261213000014_course_discussions_and_moderation.sql` — Organization/course/batch-scoped topics and replies, reporting, moderation and role-scoped RLS.
15. `20261213000015_group_learning_projects.sql` — Group projects, membership, tasks, resources, contributions, submissions and individual scores with enrollment/scope guards and RLS.
16. `20261213000016_user_preferences_and_notification_settings.sql` — Self-service display metadata, owner-only appearance/accessibility preferences and optional notification settings; authenticated users cannot self-edit verified identity or account authority fields.

## Migration and schema status

There are sixteen ordered SQL files. The user-run CLI push completed successfully and applied migrations 001–016 to project accountio-lms-staging, branch production. This confirms migration execution only; schema objects, RLS behavior and application integration have not been independently verified. The offline demo data dry run checks source relationships and files; it does not validate SQL. `psql` is unavailable and Docker's engine is unavailable, so a clean local PostgreSQL reset has not been run. See [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) for the exact verification record.

Known local-to-production gaps found in the repository audit:

- The local `learning_resources` model supports versioned `FILE`, `URL` and `NOTE` records attached across course/module/week/lecture/assignment scopes. The existing `lecture_resources` table is lecture-centric and does not provide equivalent note content, unified version history or the same attachment scope. Design and validate a production resource migration before connecting this workflow.
- Named custom roles are implemented in the local development UI and store as organization-scoped permission overlays on a user's unchanged primary role. Migration 010 adds the corresponding production assignment lifecycle and permission override table; Supabase role CRUD/session integration and SQL/RLS verification remain unimplemented. The current workspace exposes only operations already gated by the selected primary role, so full action-by-action permission synchronization remains a product gap.
- Local research and assistant behaviors rely on the versioned `.data/` demonstration store and project-local artifact files. Migration 009 was reported applied in the remote push; its runtime parity and RLS have not been tested.
- The local announcement workflow adds scheduling/status fields to the existing SQL announcement shape and creates local notification records when publishing. Migration 012 was reported applied and prepares audience RLS, but SQL notifications are not produced by a transactional outbox and scheduled sends have no production worker. Do not treat in-app demo notifications as email/realtime delivery.
- The local support workflow stores threaded ticket messages and scope checks in demo JSON. Migration 011 was reported applied and prepares message storage/RLS; database-level ticket transition/audit workflow parity and transaction tests remain unverified.
- Migration 016 stores profile display metadata in `user_profiles` and maps the local user preference object to `user_preferences` and `user_notification_preferences`. This mapping has not been tested against PostgreSQL. The demo notification filter keeps account-security notices visible, regardless of optional preferences.
- Persistent demo exports, provider-backed AI, transactional email, realtime services and background jobs do not yet have complete production repositories/workers.
