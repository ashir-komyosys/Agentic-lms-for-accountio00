## Local authorization changes, 2026-12-20

018–023 use the session-derived actor through server-only academic RPCs. The private accountio_academic schema is inaccessible to browser roles. Raw academic permissions are reduced, including replacement of permissive course, lesson and enrollment policies. A service role can bypass RLS, so every operation needs its own scope check. The synthetic harness checks direct table denials, role lifecycle, mixed-campus filtering, rollback when audit persistence fails and duplicate requests.

Storage has restrictive object policies for lecture-materials, assignments and submissions. The service first authorizes the requested record and then loads the checked path. No permanent public link is returned. Review the impact on any existing direct consumers before approval. Local storage tables are substitutes for managed Storage. Confirm actual object policies, limits, scanning, upload cleanup and JWT behavior separately. See [controls and limits](PRODUCTION_GAP_ANALYSIS.md).

## Owner invitation state — 2026-12-18

The invited Auth user, application profile and system Super Admin role are linked. Before accepting the invitation, `email_confirmed_at` is null, profile `email_verified` is false and `active_lms_role` returns false. Live action-level checks await acceptance. No additional role assignments or invites were made.

## Verified TLS and owner preflight — 2026-12-18

Using Supabase's root CA, the live read-only PostgreSQL checks passed with certificate verification enabled. Initial owner reservation, pending invitation and active owner counts are all zero. Protected-owner and organization creation checks passed against the isolated local database. Real owner session and live RLS checks await invitation acceptance.

## Live verification — 2026-12-18

Remote history records migration 017. Read-only checks confirmed organization directory column grants and denied access to `contact_email` through the public API. Runtime roles have no effective UPDATE, DELETE or TRUNCATE privileges on audit logs, and the append-only trigger exists. Browser roles cannot execute `staff_invitation` or `manage_lms_account`; service role can. These checks did not execute live destructive statements or verify every RLS policy with real user sessions. The PostgreSQL pooler check used encrypted TLS without certificate verification because its chain was untrusted locally.

## Migration 017 security review — 2026-12-18

The public organization directory grants SELECT only on id, name, slug, short_code, organization_type and city for active non-archived records. Internal organization fields remain unavailable to browser roles. Privileged RPCs require service role and validate the acting user against current Auth, profile, role, membership and permission state. Audit tables have runtime UPDATE, DELETE and TRUNCATE revoked plus a trigger that rejects those operations. The local test checks effective privileges, including column privileges, and cross-organization support access. Live Supabase policy checks are still pending.

# Row Level Security (RLS) Policies

All domain tables in `public` have RLS enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).

## Core Security Guarantees

1. **Deny by Default**: No anonymous reads on student records, submissions, grades, audit logs, or private storage buckets.
2. **Organization Isolation**: `is_org_coordinator(org_id)` restricts Organization Coordinators strictly to students, enrollments, attendance, submissions, and certificates belonging to their active organization membership.
3. **Teacher Batch Scoping**: `is_teacher_for_batch(batch_id)` limits teachers to assigned batches.
4. **Sequential Learning Lock Enforcement**: `lecture_resources_sequential_lock` checks `is_lecture_unlocked_for_student(lecture_id)` at the database layer so direct API/storage requests cannot bypass prerequisite locks.
5. **Quiz Answer Protection**: `questions_staff_and_teachers_only` ensures students cannot read `correct_answer_payload` directly.
6. **Private Storage**: All 7 buckets (`lecture-materials`, `assignments`, `submissions`, `certificates`, `research`, `exports`, `documents`) are private (`public = false`) and accessed via authorized signed URLs.
