# Next integration work · 2026-12-21

1. Use [hosted acceptance evidence](LIVE_ACCEPTANCE_RESULTS.md) as the baseline. All 24 migrations are applied. Preserve the existing owner and organization. Never replay the historical migration packet.
2. Obtain four distinct confirmed destinations and explicit approval for tightly scoped test identities and records. Test every role using separate browser sessions. Verify refresh, expiry, account suspension, enrollment revocation and isolation between institutions.
3. Stage the [teaching module](../curriculum/ai-ml/README.md) only after authorization. Use a reviewed, repeatable importer that reconciles stable identifiers and detects edits. The local rehearsal deliberately creates new workshops and must never be used as a hosted importer.
4. Validate actual phone scanning, private transfers, coordinator progress and report content in that scope. Exercise full UI authoring and grading. Continue with the certificate lifecycle, hosted exports, advanced permissions and remaining [demo handlers](API_IMPLEMENTATION_MATRIX.md).

Migration 024 adds owner-controlled academic overrides. Active account checks, scope restrictions, a limited permission catalog, stale-write rejection, audit records and inheritance are exercised locally. Keep its service-only write boundary.

## Historical implementation notes

# Backend completion plan

## Local checkpoint, 2026-12-20

The six pending migrations connect the core academic workflow to PostgreSQL. The V2 pages use existing API handlers. See [operations](API_IMPLEMENTATION_MATRIX.md), [ownership](COURSE_OWNERSHIP.md) and [remaining gaps](PRODUCTION_GAP_ANALYSIS.md).

1. Rehearse the six migrations against an isolated full Supabase stack with synthetic Auth users and private buckets. Verify PostgREST permissions, JWT renewal, multipart transfers and archived and revoked access. Exercise two schools in the same and different cohorts. Reconnect after application and database restarts.
2. The reports route now reads current enrollment-scoped data and streams CSV or XLSX. Add an asynchronous export worker with private downloads and authorized PDF and ZIP generation. Exercise large cohorts and recheck scope at download time.
3. Calculate eligibility from current data, then implement transactional certificate preparation, approval, generation, delivery, corrections and revocation. Use private artifacts and an auditable verification path.
4. Finish scoped account administration, delegated approvals, role, template and exception editing, recovery and policy coverage. Validate all five roles using confirmed mailboxes only after authorization.
5. Connect discussion, group work, portfolios, research and their artifacts. Reconcile file uploads. Add scanning, safe preview, retention, reconciliation and failure handling. Integrate provider-backed assistants and transactional mail behind approved service configuration.
6. Rehearse recovery and tenant isolation. Verify load, monitoring, CI, accessibility, migration reconciliation, staging acceptance and university sign-off before any separate deployment decision.

## Consolidated approval packet for future review

Target only accountio-lms-staging, reference `vyunvwgtnoluwcygfwua`, branch labeled production. No permission to apply is assumed. Record a fresh backup and verify recovery, project link, remote history 001–017, preflight counts, function signatures, legitimate API consumers and the dry-run file list. Stop on drift. Approve only this ordered set after full-stack validation.

| Pending file | Changes, compatibility and recovery |
| --- | --- |
| 20261220000018_academic_ownership_and_operations.sql | Adds nullable owner, source, module archival and quiz batch fields, policy helpers, course and roster indexes, read restrictions, permission seeds, academic RPCs and audit triggers. No inferred owner or batch backfill. Inventory legacy global rows. If access fails, pause mutations and correct grants or scope in a forward fix. |
| 20261220000019_timetable_and_attendance.sql | Adds change requests referencing classes with RLS, a unique pending request and teacher time index. Restricts writes and checks QR scope. Check existing time conflicts and sessions. Preserve sessions and requests when reverting application traffic. |
| 20261220000020_private_learning_resources.sql | Adds course-scoped resource parents, versioned files, unique storage paths, lookup and pending indexes, RLS, restrictive object policy and upload-size default. Requires private lecture-materials. Existing lecture_resources stay separate. Reconcile keys before allowing access. |
| 20261220000021_assignments_and_submissions.sql | Restricts table grants and two private buckets. Adds upload reservations with unique object names, feedback and reference metadata and grader-specific private drafts. Uses existing submission and version uniqueness. No automatic legacy checksum fill. Keep drafts and objects for reconciliation if finalization fails. |
| 20261220000022_quiz_workflow.sql | Adds a checked availability window, review feedback, batch/status and reset scope indexes, private answer projections and service RPC. Existing answers stay intact. Check unscoped quizzes and active attempts before rollout. Preserve grants and scores during recovery. |
| 20261220000023_scoped_academic_reports.sql | Adds a service-only report function using existing enrollment, student, grade, quiz, attendance and certificate relationships. No backfill or table grant changes. Uses existing enrollment and assessment indexes. Test query cost before scale. Disable exports if output or scope is incorrect and preserve audit receipts. |

Each migration is transactional. A failed file leaves earlier committed migrations in place. Inspect history before any retry. Freeze new writes on incompatibility, preserve audit and uploaded objects, and forward-fix the affected RPC or permission after review. Restore a verified backup to an isolated recovery target only under separate approval if data repair is needed. Never reset the linked database or reopen unrestricted grants.

The isolated PostgreSQL chain passed locally. Remaining risks include managed Storage policies, historical null relationships, stale sessions, blocked legacy clients and host upload limits. Do not roll this application against schema 017 alone. The new endpoints intentionally return errors when required RPCs are absent.
