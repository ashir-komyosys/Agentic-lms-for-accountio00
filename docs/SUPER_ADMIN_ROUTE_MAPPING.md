# Super Admin Route & Capability Mapping

**Last Updated**: 2026-12-22
**Objective**: Consolidate the 21+ link Super Admin sidebar into **exactly six primary workspaces** while preserving 100% of routes, deep links, security boundaries, and workflows.

---

## 1. Consolidated 6-Item Sidebar Architecture

| # | Sidebar Label | Primary Route | Reference Spec | Consolidated Capabilities |
|---|---|---|---|---|
| 1 | **Dashboard** | `/dashboard/super-admin` | `Dashboard` | Dynamic greeting, date-range selector (`7d`/`30d`/`90d`/`All`), Quick actions dropdown, 4 clickable KPIs, Student enrollment trend chart, Academic progress donut chart, Action Center breakdown, Recent audited activity table |
| 2 | **Users & Access** | `/dashboard/super-admin/users` | `Users & Access` | Tabs: `All users` (search/role/org/status filters, pagination, `+ Add user` modal, CSV export, per-row `Manage` dropdown + right-side **Manage authorities** slide-over drawer with `Allow`/`Deny`/`Inherit`, expiry, reason, `Preview impact`, `Save changes`), `Organizations` (create/edit/suspend/restore/archive/coordinators), `Roles & permissions` (system/custom roles, templates, overrides, simulator), `Approvals` (Action Center queue, user/quiz reset decisions) |
| 3 | **Academic Management** | `/dashboard/super-admin/academics` | `Academic Management` | Header `+ Create` menu; 3 live KPIs (`Active Courses`, `Enrolled Students`, `Upcoming Classes`); 7 primary tabs: `Courses` (searchable course list + expandable selected course `Modules` panel), `Batches` (batch + cohort allocation + enrollments), `Curriculum` (modules, sequential lectures, publish), `Assessments` (assignments & quizzes oversight), `Attendance` (QR session monitoring & corrections), `Timetable` (class schedules), `Resources` (learning materials); plus contextual drawer/sub-view for Course Discussions & Group Projects |
| 4 | **Research & AI** | `/dashboard/super-admin/research` | `Research & AI` | 5 tabs: `Projects` (`AI Munshi` & `OfficeSight` overview cards, progress, `Manage project` drawer + sortable `Project Tasks` table with `+ Assign task` & `Review`), `Tasks`, `Contributions` (technical review, artifacts, usage authorization, student portfolios), `Munshi Tutor` (`AgentWorkspace` with honest AI provider/history boundary), `AI settings` (AI governance policy summary & safety boundaries) |
| 5 | **Reports & Certificates** | `/dashboard/super-admin/reports` | `Reports & Certificates` | 4 tabs: `Reports` (date range & org filters, PDF/Excel/CSV/ZIP format toggles, `Generate report`, progress summary cards, course completion horizontal chart, certificates summary + recent exports), `Student progress` (report table preview & cohort progress), `Certificates` (eligibility, preparation, issuance, revocation, correction requests), `Distribution` (allocation, institutional delivery, verification registry) |
| 6 | **Settings & Governance** | `/dashboard/super-admin/settings` | `Settings & Governance` | 5 primary tabs: `Policies` (scope selector, grouped policy cards, sticky `Discard changes`/`Preview impact`/`Save changes`, right status sidebar), `Permissions history` (override & role audit history + template rollback preview), `Audit log` (searchable/filterable platform audit trail), `Security` (protected owner invariants, session recovery notice, profile & accessibility preferences, announcements & support inbox drawer/sub-view), `Workspace preview` (read-only role/user workspace simulation) |

---

## 2. Legacy Route & Deep-Link Compatibility Matrix

Every existing Super Admin route remains functional (no broken bookmarks, E2E links, or cross-workspace links):

| Legacy Route | Backend Source (Supabase vs Demo) | New Consolidated Destination | Compatibility Handling |
|---|---|---|---|
| `/dashboard/super-admin` | Supabase (`organizations`, `user_profiles`, `courses`, `batches`, `enrollments`, `approval_requests`, `audit_logs`) & Demo store | `/dashboard/super-admin` | Upgraded directly |
| `/dashboard/super-admin/users` | Supabase (`/api/v1/accounts`, `manage_lms_account`, `academic_permissions`, `/api/v1/organizations/coordinator`) & Demo store | `/dashboard/super-admin/users` (`All users` tab) | Upgraded consolidated workspace with `?tab=users|orgs|roles|approvals` & `?role=`/`?q=`/`?action=` |
| `/dashboard/super-admin/organizations` | Supabase (`/api/v1/organizations` RPCs) & Demo store | `/dashboard/super-admin/users?tab=orgs` | Redirect or compatibility render preserving deep links & `/api/v1/organizations` |
| `/dashboard/admin/action-center` | Supabase (`/api/v1/approvals`) & Demo store | Shared `/dashboard/admin/action-center` + embedded in `Users & Access -> Approvals` | Preserved for Admin/Org Coordinator + deep-linked from Super Admin Approvals |
| `/dashboard/super-admin/permissions` | Supabase (`academic_permissions`, `/api/v1/permissions/simulate`) & Demo store | `/dashboard/super-admin/users?tab=roles` & `Manage authorities` panel | Compatibility page preserved + accessible inside `Users & Access` |
| `/dashboard/super-admin/permissions/roles` | Demo-only (`501 DEMO_ONLY` in Supabase mode) | `/dashboard/super-admin/users?tab=roles&sub=custom` | Compatibility page preserved + embedded |
| `/dashboard/super-admin/permissions/templates` | Demo-only (`501 DEMO_ONLY` in Supabase mode) | `/dashboard/super-admin/users?tab=roles&sub=templates` | Compatibility page preserved + embedded |
| `/dashboard/super-admin/policies` | Supabase (`policies`, `policy_versions`, `/api/v1/policies`) & Demo store | `/dashboard/super-admin/settings?tab=policies` | Compatibility route preserved + upgraded grouped UI |
| `/dashboard/admin#courses`, `#batches`, `#enrollments` | Supabase (`academic_courses`, `academic_batches`, `academic_enrollments`) & Demo store | `/dashboard/super-admin/academics` | Consolidated into `Academic Management` (`Courses` & `Batches` tabs); Admin dashboard kept intact |
| `/dashboard/super-admin/schedules` | Supabase (`academic_schedules`) & Demo store | `/dashboard/super-admin/academics?tab=timetable` | Legacy route preserved + embedded in `Timetable` tab |
| `/dashboard/super-admin/resources` | Supabase (`academic_resources` + private storage) & Demo store | `/dashboard/super-admin/academics?tab=resources` | Legacy route preserved + embedded in `Resources` tab |
| `/dashboard/super-admin/attendance` | Supabase (`academic_attendance`) & Demo store | `/dashboard/super-admin/academics?tab=attendance` | Legacy route preserved + embedded in `Attendance` tab |
| `/dashboard/super-admin/discussions` | Demo store (`501 DEMO_ONLY` / Supabase schema check) | `/dashboard/super-admin/academics?tab=courses&view=discussions` | Legacy route preserved + linked drawer/sub-section |
| `/dashboard/super-admin/group-projects` | Demo store | `/dashboard/super-admin/academics?tab=batches&view=groups` | Legacy route preserved + linked drawer/sub-section |
| `/dashboard/super-admin/research` | Demo store (with explicit honest indicator in Supabase mode where tables/APIs are demo-only) | `/dashboard/super-admin/research` | Upgraded 5-tab workspace (`Projects`, `Tasks`, `Contributions`, `Munshi Tutor`, `AI settings`) |
| `/dashboard/super-admin/ai` | Supabase (`agents` tables / unconfigured provider notice) & Demo store | `/dashboard/super-admin/research?tab=tutor` | Preserved for floating `Ask Munshi Tutor` link + embedded in `Munshi Tutor` tab |
| `/dashboard/super-admin/portfolio` | Demo store | `/dashboard/super-admin/research?tab=contributions` | Legacy route preserved + linked from Contributions |
| `/dashboard/super-admin/reports` | Supabase (`academic_reports`) & Demo store | `/dashboard/super-admin/reports` (`Reports` & `Student progress` tabs) | Upgraded workspace |
| `/dashboard/super-admin/certificates` | Demo certificate issuance (`501` in Supabase mode, `/api/v1/certificates`) | `/dashboard/super-admin/reports?tab=certificates` & `distribution` | Legacy route preserved + consolidated |
| `/dashboard/super-admin/settings` | Supabase (`workspace_settings`) & Demo store | `/dashboard/super-admin/settings?tab=security&section=profile` | Upgraded Governance & Account Settings hub |
| `/dashboard/super-admin/announcements` | Demo store + Supabase announcements API | Header Notifications + `Settings & Governance -> Announcements` | Legacy route preserved + linked |
| `/dashboard/super-admin/notifications` | Supabase (`workspace_notifications`) & Demo store | Header Notifications dropdown + `/dashboard/super-admin/notifications` | Preserved & linked from header bell |
| `/dashboard/super-admin/support` | Supabase (`support` tickets) & Demo store | Header Support shortcut + `Settings & Governance -> Support` | Legacy route preserved + linked |

---

## 3. Role-Boundary & Security Guarantees Preserved

1. **System Roles**: Strictly preserve `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_COORDINATOR`, `TEACHER`, `STUDENT`, and custom roles via `CUSTOM`. Do NOT invent non-existent roles from illustrative mockup labels ("Dean", "Faculty", "Registrar", "IT Manager").
2. **Other 4 Role Workspaces**: `ADMIN_NAV`, `ORG_NAV`, `TEACHER_NAV`, `STUDENT_NAV` and their pages remain untouched in behavior and scope.
3. **Authorization Guards**: `AppShell` continues enforcing permission checks for both the 6 sidebar routes and any preserved secondary Super Admin routes via a centralized route permission map (independent of visible sidebar items!).
4. **Honest Backend Separation**: Live Supabase data is never fabricated or replaced by mock records. Any capability currently backed only by `demo_mock` (e.g., `/api/v1/certificates`, `/api/v1/research`, `/api/v1/permissions/roles`, `/api/v1/permissions/templates`, `/api/v1/permissions/workspace-preview`) renders an explicit, honest status banner in `supabase` mode while remaining 100% interactive in `demo_mock`.
