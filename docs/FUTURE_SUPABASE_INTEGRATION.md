# Future Supabase Integration

Credential-driven Supabase selection and a read-only connectivity/core-schema check are prepared. The current application still uses demo services for many academic workflows and must not silently fall back to mock identity or records in production. No live project credentials are configured in this workspace and no project connection or migration has been run.

## Domain ownership map

| Concern | Current demo boundary | Planned Supabase boundary |
| --- | --- | --- |
| Identity and roles | `loadServerAuthContext`, demo session route | Supabase Auth plus `user_profiles`, role grants and organization memberships |
| Courses and curriculum | Demo store and `/api/v1/courses`, `/api/v1/curriculum` | `courses`, `modules`, `lectures`, `batches`, `teacher_assignments`, `enrollments` |
| Progress | Demo progression evaluator | Transaction/RPC over lecture progress, assessments, attendance and effective policy |
| Attendance | `/api/v1/attendance`, `/api/v1/attendance/qr` | `scheduled_classes`, `attendance_sessions`, `attendance_records` with RLS and uniqueness constraints |
| Files and exports | Local demo data URLs and mock records | Private Storage buckets, async export jobs and expiring signed URLs |
| Audit | Demo audit array | Append-only database audit records with restricted writer policy |

## Integration sequence

1. Configure an isolated Supabase development project and verify migrations without touching production.
2. Add repository interfaces only where they remove direct demo-store coupling; keep the existing domain policy and progression engines as the source of decisions.
3. Implement Supabase repositories and transactional operations for enrollment, assessment submission, quiz reset grants, attendance uniqueness, certificate issuance and exports.
4. Add RLS tests for each role and organization boundary. Verify server-side authorization independently of UI filtering.
5. Move file access to private Storage and issue short-lived download URLs only after ownership checks.
6. Keep demo services selectable only through explicit development/test flags and add production isolation regression tests.

Never send a service-role key to a client bundle. Do not connect the real service until explicitly authorized.
