# V4 Super Admin Dynamic Authorities · 2026-12-22

- **Central Permission Catalog**: `src/lib/rbac/permissions.ts` registers 58 granular permissions organized across 20 expandable categories (`User management` through `Policies and system governance`).
- **Protected Owner Invariants**: `permissions.manage`, `policies.manage`, `settings.manage`, and `system.settings.manage` remain owner-only and cannot be delegated via user/role batch overrides or templates.
- **Global Search Authorization**: `/api/v1/search` now enforces role, permission, active organization membership, course enrollment, and batch teaching scope across both `demo_mock` and `supabase` modes.
- **Supabase Persistence**: Migration `025` (`20261222000025_super_admin_v4_governance.sql`) provides transactional `super_admin_permissions` and `super_admin_permission_templates` RPCs; it awaits approval before hosted deployment.

# V3 navigation and access

The shared academic overview displays the signed-in role. Policy Engine requires the owner role and policies.manage. Tutor requires agents.execute at the server. Its page and floating link use the authenticated workspace. The Users directory accepts owner and global system Admin access according to existing manageable roles. The Admin listing batches membership reads and applies target organization denials before returning account rows. Direct APIs continue to enforce access independently.

# Stabilization permissions · 2026-12-21

| Role | Organization directory | User operations | Academic boundary |
| --- | --- | --- | --- |
| Super Admin | Read and manage with organizations.manage. List archived, edit details, suspend, reactivate, archive and restore. | Browse permitted Admins, Coordinators, Teachers and Students. Suspend, restore or request recovery within authorization. Owner account excluded from these controls. | Platform scope. Protected owner invariants continue to apply. |
| Accountio Admin | Read the institutions allowed by organizations.manage. Row-level denial applies to global grants. Creation and lifecycle writes use the owner workflow. | Global system Admin with relevant management permission can browse scoped teacher and student results. Target organization checks also apply to exact lookup, mutation and recovery. | Configured permissions and academic scope. |
| Organization Coordinator | Assigned institution workspace. Private administrative directory denied. | Review eligible student applications through scoped approval. | Own organization and eligible students. |
| Teacher | Public active institution fields only. | Own profile and approvals for login. | Assigned course and batch, effective permissions. |
| Student | Public active institution fields only. | Own profile and recovery. | Enrolled and unlocked records, own attempts and files. |

Administrative recovery takes a target ID, verifies the stored profile and Auth email match, rejects the protected owner and inactive or unverified targets, and records the requesting actor and reason. Supabase handles delivery and token verification. Broader production role templates, course and batch permission authoring, role assignment and full recovery lifecycle remain pending.

## Historical evidence

## Current authorization evidence — 2026-12-19

Local tests now cover restricted QR issuance and check-in: student role, active enrollment, signed batch/session match, assigned teacher issuance, expiry and duplicate denial. The Supabase QR endpoint is still an isolated route because the main live attendance/session workspace is unavailable. Isolated PostgreSQL checks of all 17 migrations and verified-TLS remote grant/audit/directory checks pass. These checks do not prove multi-organization RLS or all five live roles; only the owner has a real accepted account. See [Workflow Implementation Matrix](WORKFLOW_IMPLEMENTATION_MATRIX.md) for exact boundaries.

## Prior authorization checkpoint — 2026-12-19

The real Super Admin has `organizations.manage` and created the one approved institution. The protected owner is excluded from the new account directory, which is available only to a signed-in Super Admin with effective management authority; Accountio Admin can use exact-email lookup, with a server-side check of each target active organization before identity disclosure or suspend/restore. A focused integration test verifies explicit organization denial. No other live user has been provisioned for role acceptance. The live public organization directory exposes only its approved fields, while anonymous private listing is denied. Duplicate organization-code rejection, unauthorized coordinator creation and assigned-organization scope passed in isolated PostgreSQL; live multi-user and full RLS tests remain open. No coordinator invitation was sent.

## Historical live authorization check — 2026-12-18

Browser roles cannot execute the privileged invitation or account-management functions. Service role has execution grants. Local PostgreSQL tests cover revoked, expired, future and suspended accounts. Live role-session tests remain pending until approved owner provisioning.

## Applied scope in local Supabase integration — 2026-12-18

The initial owner may provision internal admins and organization coordinators. Internal admin invitations are owner only. An organization coordinator can review student applications for their active institution. Accountio admins can suspend or restore active student and teacher accounts if granted the respective manage permission. The protected owner cannot be suspended through the account management RPC. Announcement and support RPCs check role, organization and course/batch scope. These checks have local database coverage and await validation against the linked project after migration approval.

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
