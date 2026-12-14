# Role and permission matrix

This document summarizes the approved role model and the current development demo permission baseline. The master plan remains authoritative. Effective access is dynamic; this table is not a substitute for API or database authorization.

## Role scope

| Role | Default scope | Provisioning | Product responsibility |
| --- | --- | --- | --- |
| Super Admin | Platform-wide | Secure internal provisioning only | Platform governance, organization/user management, permission and policy configuration, oversight, issuance approval, security and audit |
| Accountio Admin | Platform or organization scope explicitly granted | Created internally by an authorized Super Admin | Operational organization, teacher/student, course, batch, schedule, attendance, assessment, report, and certificate preparation work within granted permissions |
| Organization Coordinator | Assigned organization(s) only | Created internally by authorized Accountio personnel | Own-organization student operations, approvals, attendance/report access, and certificate distribution when granted |
| Teacher | Assigned courses and batches | Public application followed by verification and Accountio approval | Teaching, assigned-class attendance, learning resources, assignments, quizzes, grading, progress, and recommendations |
| Student | Own active enrollments and records | Public application followed by verification and the correct organization/Accountio approval | Learning, submissions, quizzes, own attendance, progression, reports, and released certificates |

All five roles can sign in. Only Teachers and Students may publicly self-register. Organization, Accountio Admin, and Super Admin accounts are internally provisioned. Registration requests do not grant access before the required verification and approval.

## Current development default grants

These are copied from `ROLE_DEFAULT_PERMS` in `src/lib/demo/store.ts`; Super Admin also has a protected owner path. Per-user and organization overrides can narrow or extend access. Explicit deny wins over broader grants, inactive/unverified users are denied, and tenant/resource scope is enforced separately.
Slash-separated entries below abbreviate multiple individual keys; for example `group_projects.view/manage/grade` means `group_projects.view`, `group_projects.manage`, and `group_projects.grade`.

| Role | Current default permission keys |
| --- | --- |
| Super Admin | `*` (owner protections and security invariants still apply) |
| Admin | `organizations.approve`, `organizations.manage`, `users.approve`, `teachers.approve`, `teachers.manage`, `students.approve`, `students.manage`, `courses.create`, `courses.publish`, `batches.manage`, `enrollments.manage`, `schedules.manage`, `resources.manage`, `attendance.correct`, `assignments.create`, `assignments.grade`, `submissions.download`, `quizzes.create`, `quizzes.grade`, `quizzes.reset.approve`, `reports.export`, `certificates.prepare`, `certificates.recommend`, `research.manage`, `research.review`, `research.usage.authorize`, `portfolios.review`, `group_projects.view/manage/grade`, `discussions.view/create/reply/moderate/report`, `support.manage`, `announcements.manage`, `agents.execute` |
| Organization Coordinator | `students.approve`, `students.manage`, `reports.export`, `certificates.distribute`, `portfolios.review`, `group_projects.view`, `discussions.view/create/reply/moderate/report`, `research.manage`, `research.review`, `support.manage`, `announcements.manage`, `agents.execute` |
| Teacher | `courses.publish`, `schedules.manage`, `resources.manage`, `attendance.start`, `assignments.create`, `assignments.grade`, `submissions.download`, `quizzes.create`, `quizzes.grade`, `reports.export`, `certificates.recommend`, `research.recommend`, `research.review`, `portfolios.review`, `group_projects.view/manage/grade`, `discussions.view/create/reply/moderate/report`, `agents.execute` |
| Student | `courses.read`, `reports.export`, `research.contribute`, `portfolios.manage`, `group_projects.view/contribute`, `discussions.view/create/reply/report`, `agents.execute` |
| Custom | No standalone primary-role grants. A named role is an organization-scoped overlay on an existing Admin, Organization Coordinator, Teacher, or Student primary role. Super Admin assigns it; it never creates Super Admin access or changes dashboard identity. |

## Non-bypassable boundaries

- Server authorization is required for every protected operation and file download.
- Self-service settings are keyed to the signed-in user ID; changing profile preferences does not grant a workflow permission or allow editing verified role, email, activation, or verification state.
- Organization Coordinators see only students and records in their active organization scope, including mixed-organization batches.
- Teachers are limited to assigned courses/batches; Students to their own active enrollments and unlocked/published content.
- Explicit permission denial, inactive account, unverified email, protected owner safeguards, and academic sequencing cannot be overridden by hiding/showing UI controls.
- Super Admin permission changes must preserve audit history; no role may retrieve an existing password or erase audit history.
- Production Supabase RLS and equivalent server-side checks must be separately tested before any production-readiness claim.

## Current governance evidence and remaining work

- **Implemented in local demo:** named role create/edit/duplicate/archive/restore; primary-role compatibility; permission allow/deny/inherit editing; role-change and assignment impact previews; organization-scoped assignments; scheduled starts and automatic expiry in permission evaluation; immediate revoke; audit/history; and session projection of the role name while preserving the account's primary role.
- **Boundary:** custom-role assignments require an active organization already in the user's scope. Teacher batch assignment and Student enrollment checks continue to apply. Role DENY overrides broader role ALLOW within the assigned organization. A primary role's route and data guards still restrict which workflows it can operate; broad action-by-action UI synchronization remains.
- **UI/session behavior:** `/api/v1/auth/session` returns effective permission keys and `AppShell` filters assigned navigation items, fails closed if its permission request fails, and redirects from protected routes when their navigation item declares a missing permission. A Playwright Edge journey applies an explicit Student `courses.read` denial, verifies the Roadmap link is hidden, and confirms direct route access returns to the dashboard; it also denies a Teacher's `attendance.start` permission and verifies the per-class action is hidden while schedule management remains available. Protected APIs continue to enforce permissions independently. Dashboard cards and every individual form/button are not yet consistently hidden/disabled by effective action permissions; broader control-by-control acceptance remains.
- **Partial:** temporary individual and system-role overrides retain the existing 30-day limit and expiry evaluation. Dedicated notification and scheduled-access reporting remain unimplemented.
- **Production gate:** migration 010 prepares role archival, effective assignment dates, scoped role permission overrides, and tenant checks; migrations 013–016 add portfolio, collaboration and preference permission/data tables. Supabase CRUD/session wiring and RLS policy enforcement behavior are not verified. This matrix describes demo behavior, not a production grant guarantee.

See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) for test evidence and per-module remaining work.
