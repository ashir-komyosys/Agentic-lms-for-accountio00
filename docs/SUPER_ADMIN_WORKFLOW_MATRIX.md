# Super Admin Workflow Matrix

**Last Updated**: 2026-12-22
**Scope**: Consolidated 6-workspace Super Admin architecture in `D:\NEW_LMS`

| Workspace | Action / Workflow | Frontend Surface | API / RPC | Supabase Mode | Demo Mode | Verification Status |
|---|---|---|---|---|---|---|
| **Shell** | Exactly 6 primary sidebar items | `RoleNav.tsx`, `AppShell.tsx` | N/A | Live | Live | Unit tested (`super-admin-consolidation.test.ts`) + Browser check |
| **Shell** | Global `Ctrl+K` / `Cmd+K` scoped search | `AppShell.tsx` dialog | `GET /api/v1/search` | Live (role-scoped) | Live (role-scoped) | Unit tested (unauth 401, student isolation, owner policy match) |
| **Shell** | Profile menu (profile, settings, password, theme, sign out) | `AppShell.tsx` header | `POST /api/v1/auth/signout` | Live | Live | Typechecked & built |
| **Shell** | Secondary route permission guards | `SECONDARY_ROUTE_PERMISSIONS` | `GET /api/v1/auth/session` | Live | Live | Unit tested |
| **Dashboard** | KPI cards (Students, Orgs, Courses, Approvals) | `/dashboard/super-admin` | Server queries / Demo store | Live counts (`null` -> "Unavailable" on error) | Live | Typechecked & built |
| **Dashboard** | Date-range filter (`7d`/`30d`/`90d`/`all`) | `SuperAdminDashboardClient` | URL `?range=` SSR | Live | Live | Typechecked & built |
| **Dashboard** | Quick actions dropdown (9 actions) | `SuperAdminDashboardClient` | Direct deep-links | Live | Live | Typechecked & built |
| **Dashboard** | Enrollment trend area chart & Academic progress donut | `SuperAdminDashboardClient` | `enrollments`, `course_progress` | Live | Live | Typechecked & built |
| **Dashboard** | Action Center counts & Recent Activity table | `SuperAdminDashboardClient` | `approval_requests`, `audit_logs` | Live | Live | Typechecked & built |
| **Users & Access** | Paginated directory + search + Role/Org/Status filters | `UsersAccessWorkspace` (`All users`) | `GET /api/v1/accounts?list=true` | Live | Live | Integration tested (`organizations.test.ts`, `super-admin-consolidation.test.ts`) |
| **Users & Access** | Add / Invite user modal | `UsersAccessWorkspace` | `POST /api/v1/accounts` (`create_user`) | Staff invite RPC for Admin/Coordinator; honest guidance for Teacher/Student signup | Live | Integration tested (demo) |
| **Users & Access** | Manage dropdown (Profile, Edit, Authorities, Role, Org, Reset password, Temp access, Activity, Progress, Preview, Suspend/Restore, Archive) | `UsersAccessWorkspace` | `GET/POST/PATCH /api/v1/accounts` | Profile edit, recovery, suspend/restore, archive live; role/org reassignment honestly returns `501` until dedicated RPC | Live | Integration tested (owner protection verified) |
| **Users & Access** | Slide-over **Manage authorities** panel (`Allow`/`Deny`/`Inherit`, Expiry, Reason, Preview impact, Save) | `ManageAuthoritiesPanel` | `GET/POST /api/v1/permissions/overrides` | Live (`academic_permissions` 16-key RPC) | Live (`DEMO_PERMISSION_KEYS` + simulator) | Built & browser verified |
| **Users & Access** | Organizations tab (Create, Edit, Suspend, Restore, Archive, Coordinators) | `OrganizationsWorkspace` (embedded) | `/api/v1/organizations`, `/api/v1/organizations/coordinator` | Live | Live | Integration tested (`organizations.test.ts`) |
| **Users & Access** | Roles & permissions tab (System, Custom, Templates, Simulator) | `UsersAccessWorkspace` | `/api/v1/permissions/{custom-roles,templates,simulate,workspace-preview}` | Simulator live; Custom Roles & Templates show honest demo-only notice (`501`) | Live | Unit/integration tested |
| **Users & Access** | Approvals tab (Applications, Quiz Resets, Info Requests) | `ActionCenter` (embedded) | `GET/POST /api/v1/approvals` | Live | Live | Typechecked & built |
| **Academic Mgmt** | `+ Create` dropdown, 3 KPI cards, 7 tabs (`Courses`, `Batches`, `Curriculum`, `Assessments`, `Attendance`, `Timetable`, `Resources`) | `/dashboard/super-admin/academics` | `/api/v1/{courses,batches,enrollments,curriculum,assignments,quizzes,attendance,schedules,resources}` | Live | Live | Built |
| **Academic Mgmt** | Course table + bottom expandable `Modules` inspector | `SuperAdminAcademicsWorkspace` | `GET /api/v1/curriculum?courseId=` | Live | Live | Built |
| **Research & AI** | 5 tabs (`Projects`, `Tasks`, `Contributions`, `Munshi Tutor`, `AI settings`) | `/dashboard/super-admin/research` | `/api/v1/research`, `/api/v1/agents` | Honest `DEMO_ONLY` banner for research tables | Live | Built |
| **Reports & Certs** | 4 tabs (`Reports`, `Student progress`, `Certificates`, `Distribution`) | `/dashboard/super-admin/reports` | `/api/v1/reports`, `/api/v1/certificates` | CSV/XLSX reports live; PDF/ZIP & certificates honestly marked demo-only | Live | Built |
| **Settings & Gov** | 5 tabs (`Policies`, `Permissions history`, `Audit log`, `Security & Profile`, `Workspace preview`) | `/dashboard/super-admin/settings` | `/api/v1/policies`, `audit_logs`, `/api/v1/settings` | Live policies, audit logs, profile settings | Live | Built |
