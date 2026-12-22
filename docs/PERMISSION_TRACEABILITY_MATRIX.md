# Permission Traceability Matrix (58 Registered Permissions)

**Last Updated**: 2026-12-23
**Authoritative Registry**: `src/lib/rbac/permissions.ts` (`REGISTERED_PERMISSIONS`, 58 keys across 20 categories)

Every permission below maps to `evaluatePermission()` (`src/lib/rbac/engine.ts`), `AppShell` navigation/route guards (`RoleNav.tsx`, `SECONDARY_ROUTE_PERMISSIONS`), and server-side API/SQL checks. Explicit `DENY` overrides take absolute precedence over role grants, and `expiresAt <= now` automatically reverts to `INHERIT`.

| Category | Permission Key | Applicable Roles | Scope | Primary Enforcement (API & SQL) | Status |
|---|---|---|---|---|---|
| User management | `users.manage` | `SUPER_ADMIN`, `ADMIN` (delegated) | Global / Org | `/api/v1/accounts`, `/api/v1/search` | Enforced (Live + Demo) |
| User management | `users.approve` | `SUPER_ADMIN`, `ADMIN` | Global / Org | `/api/v1/approvals`, `process_approval_decision()` | Enforced (Live + Demo) |
| User management | `admins.manage` | `SUPER_ADMIN` | Global | `super_admin_manage_account()`, `staff_invitation()` | Enforced (Live + Demo) |
| User management | `students.approve` | `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_COORDINATOR` | Org | `/api/v1/approvals`, `process_approval_decision()` | Enforced (Live + Demo) |
| User management | `students.manage` | `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_COORDINATOR` | Org | `/api/v1/accounts`, `/api/v1/search`, `manage_lms_account()` | Enforced (Live + Demo) |
| Role management | `roles.manage` | `SUPER_ADMIN` | Global / Org | `/api/v1/permissions/custom-roles` | Demo Enforced / `025` Role Overrides |
| Role management | `permissions.simulate` | `SUPER_ADMIN` | Global / Org | `/api/v1/permissions/simulate` | Enforced (Live + Demo) |
| Organization mgmt | `organizations.create` | `SUPER_ADMIN` | Global | `/api/v1/organizations`, `create_organization_for_super_admin()` | Enforced (Live + Demo) |
| Organization mgmt | `organizations.approve` | `SUPER_ADMIN`, `ADMIN` | Global | `/api/v1/approvals` | Enforced (Live + Demo) |
| Organization mgmt | `organizations.manage` | `SUPER_ADMIN`, `ADMIN` | Global / Org | `/api/v1/organizations`, `/api/v1/search`, `readOrganizations()` | Enforced (Live + Demo) |
| Organization mgmt | `organizations.permissions.manage` | `SUPER_ADMIN` | Org | `super_admin_permissions()` | Enforced (Live + Demo) |
| Course management | `courses.read` | `STUDENT` + staff | Global / Course | `/api/v1/learning-path`, `/api/v1/resources`, `/api/v1/search`, `academic_roadmap()` | Enforced (Live + Demo) |
| Course management | `courses.create` | `SUPER_ADMIN`, `ADMIN` | Global / Org | `/api/v1/courses`, `/api/v1/search`, `academic_courses()` | Enforced (Live + Demo) |
| Course management | `courses.publish` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Global / Org | `/api/v1/courses`, `/api/v1/search`, `academic_courses()` | Enforced (Live + Demo) |
| Curriculum mgmt | `curriculum.manage` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Course | `/api/v1/curriculum`, `academic_curriculum()` | Enforced (Live + Demo) |
| Batch management | `batches.manage` | `SUPER_ADMIN`, `ADMIN` | Global / Org | `/api/v1/batches`, `/api/v1/search`, `academic_batches()` | Enforced (Live + Demo) |
| Enrollment mgmt | `enrollments.manage` | `SUPER_ADMIN`, `ADMIN` | Org / Batch | `/api/v1/enrollments`, `academic_enrollments()` | Enforced (Live + Demo) |
| Teacher assignment | `teachers.approve` | `SUPER_ADMIN`, `ADMIN` | Global / Org | `/api/v1/approvals`, `process_approval_decision()` | Enforced (Live + Demo) |
| Teacher assignment | `teachers.manage` | `SUPER_ADMIN`, `ADMIN` | Global / Org | `/api/v1/accounts`, `/api/v1/batches`, `manage_lms_account()` | Enforced (Live + Demo) |
| Assignment mgmt | `assignments.create` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Batch | `/api/v1/assignments`, `academic_assignments()` | Enforced (Live + Demo) |
| Assignment mgmt | `assignments.submit` | `STUDENT` | Batch | `/api/v1/assignments`, `academic_assignments()` | Enforced (Live + Demo) |
| Submission mgmt | `assignments.grade` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Batch | `/api/v1/assignments`, `academic_assignments()` | Enforced (Live + Demo) |
| Submission mgmt | `submissions.download` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Batch | `/api/v1/assignments?file=`, `academic_assignments()` | Enforced (Live + Demo) |
| Quiz management | `quizzes.create` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Course / Batch | `/api/v1/quizzes`, `academic_quizzes()` | Enforced (Live + Demo) |
| Quiz management | `quizzes.grade` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Course / Batch | `/api/v1/quizzes`, `academic_quizzes()` | Enforced (Live + Demo) |
| Quiz management | `quizzes.reset.approve` | `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_COORDINATOR` | Org / Course | `/api/v1/approvals`, `academic_quizzes()` | Enforced (Live + Demo) |
| Attendance mgmt | `attendance.start` | `TEACHER` | Batch | `/api/v1/attendance`, `/api/v1/schedules`, `academic_attendance()` | Enforced (Live + Demo) |
| Attendance mgmt | `attendance.correct` | `SUPER_ADMIN`, `ADMIN` | Org / Batch | `/api/v1/attendance`, `academic_attendance()` | Enforced (Live + Demo) |
| Timetable mgmt | `schedules.manage` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Batch | `/api/v1/schedules`, `academic_schedules()` | Enforced (Live + Demo) |
| Learning resources | `resources.manage` | `SUPER_ADMIN`, `ADMIN`, `TEACHER` | Course | `/api/v1/resources`, `academic_resources()` | Enforced (Live + Demo) |
| Research mgmt | `research.manage`, `recommend`, `review`, `approve`, `usage.authorize`, `contribute`, `portfolios.review`, `group_projects.view/manage/grade` (10 keys) | Role-scoped | Org / Project | `/api/v1/research`, `/api/v1/portfolio`, `/api/v1/group-projects` + RLS in `009`/`013`/`015` | Demo Enforced (Supabase tables in `009`–`015`, API `501` in Supabase) |
| AI management | `agents.execute`, `agents.configure` (2 keys) | All / `SUPER_ADMIN` | User / Global | `/api/v1/agents` + RLS in `009` | Enforced (`agents.execute`); `agents.configure` owner-only |
| Reports & exports | `reports.export`, `reports.export.platform` (2 keys) | All / `SUPER_ADMIN` | Org / Global | `/api/v1/reports`, `academic_reports()` | Enforced (CSV/XLSX live; PDF/ZIP demo) |
| Certificate mgmt | `certificates.recommend`, `prepare`, `issue`, `distribute` (4 keys) | Role-scoped | Org / Batch | `/api/v1/certificates` | Demo Enforced (`501` in Supabase) |
| Announcements & support | `announcements.manage`, `support.manage`, `discussions.view`, `discussions.moderate` (4 keys) | Role-scoped | Org / Course | `/api/v1/announcements`, `/api/v1/support`, `/api/v1/discussions` | Enforced (`support`/`announcements` live RPC; `discussions` demo) |
| Policies & governance | `permissions.manage`, `policies.manage`, `settings.manage` (3 owner-only), `policies.exception.grant`, `progression.override`, `audit_logs.view` (3 keys) | `SUPER_ADMIN` | Global / Scoped | `/api/v1/policies`, `/api/v1/permissions/*`, `super_admin_permissions()` | Enforced (`permissions.manage`/`policies.manage`/`settings.manage` owner-protected) |
