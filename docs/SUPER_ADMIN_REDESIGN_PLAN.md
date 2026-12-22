# Super Admin Workspace Redesign & Functional Consolidation Plan

**Created**: 2026-12-22
**Target Directory**: `D:\NEW_LMS`
**Skill Discipline**: Ponytail (reuse existing components, minimal clean abstractions), UI/UX Pro Max + Reference Screenshots (visual spec authority), Composition Patterns, React Best Practices, Supabase/Postgres Best Practices, Web Design Guidelines.

---

## Phase Overview

1. **Phase 1 — Audit & Route Mapping** *(Completed)*
   - Audited all 23 files in `src/app/dashboard/super-admin/`, shared workspaces in `src/app/dashboard/shared/`, shell (`AppShell.tsx`, `RoleNav.tsx`), API routes (`/api/v1/*`), and Supabase RPCs (`academic_dashboard`, `academic_permissions`, `academic_courses`, `academic_batches`, `academic_reports`, `organizations`).
   - Verified baseline (`pnpm typecheck` + `pnpm test`: 30 files, 165 tests passing).
   - Recorded route mapping in `docs/SUPER_ADMIN_ROUTE_MAPPING.md`.

2. **Phase 2 — Global Application Shell, Design Tokens & Scoped Search**
   - Refine `globals.css` / semantic typography helpers only where needed for high-contrast enterprise clarity (`#1A0D00` heading/primary text alignment where helpful without breaking dark mode).
   - Consolidate `SUPER_ADMIN_NAV` in `RoleNav.tsx` to **exactly 6 items** (`Dashboard`, `Users & Access`, `Academic Management`, `Research & AI`, `Reports & Certificates`, `Settings & Governance`) with active orange background (`#FFF0E6` / `var(--primary-subtle)`) and `#EA5003` active icon.
   - Maintain a dedicated secondary route-permission table so `AppShell` continues blocking unauthorized deep-linked sub-routes even after removing extra sidebar links.
   - Upgrade `AppShell` top bar:
     - Top-right user initials avatar + **Profile Dropdown** (`My profile`, `Account settings`, `Change password`, `Theme preferences`, `Sign out`) displaying real authenticated user details (`context.fullName`, `context.email`).
     - Ensure fixed full-height desktop sidebar with independent scroll and persistent collapsed state; keep light theme default without auto-dark switching.
     - Add `/api/v1/search` (`GET ?q=...`) returning scoped, permission-checked quick-jump matches across authorized users, organizations, courses, batches, policies, and research items in `Ctrl+K` / `Cmd+K` dialog alongside quick navigation actions.

3. **Phase 3 — Workspace 1: Dashboard (`/dashboard/super-admin`)**
   - Build a unified `SuperAdminDashboardClient` fed by real server-fetched Supabase metrics (or real Demo store data in `demo_mock`).
   - Match the Dashboard reference:
     - Dynamic time-of-day greeting (`Good morning, <FirstName>`) + `Dashboard` heading + working Date range selector (`Last 7 days`, `Last 30 days`, `Last 90 days`, `All time`) + `Quick actions` dropdown (Add user, Create organization, Create course, Create batch, Review applications, Review quiz resets, Assign research task, Generate report, Review certificate eligibility).
     - 4 clickable KPI cards (`Students`, `Organizations`, `Active courses`, `Pending approvals`) with truthful database-backed numbers & period deltas (or honest "Unavailable" if a query errors—never fake growth percentages).
     - 3-column analytics row: `Student enrollment` area chart, `Academic progress` donut chart (`Completed` / `In progress` / `Not started` + real completion %), and `Action center` pending breakdown card (clickable links into Approvals filters).
     - `Recent activity` table showing activity icon/type, details, responsible user, formatted timestamp, and status pill from real `audit_logs` / `demoStore.auditLogs`.

4. **Phase 4 — Workspace 2: Users & Access (`/dashboard/super-admin/users`)**
   - Consolidate Users, Organizations, Roles & Permissions, and Approvals under 4 crisp tabs matching the `Users & Access` reference.
   - Enhance `/api/v1/accounts` (preserving existing contracts & pagination/filters) with `organizationId` filtering, staff invitation support (`ADMIN` and `ORGANIZATION_COORDINATOR` via existing `/api/v1/organizations/coordinator` / `inviteStaff`), and safe profile/role updates where supported (`demo_mock` + honest boundaries in `supabase`), protecting the final `SUPER_ADMIN`.
   - Build the right-hand slide-over **Manage authorities** panel:
     - User summary card, Organization scope dropdown, expandable Permission groups backed by real permission keys (`academic_permissions` 16-key contract in Supabase + `DEMO_PERMISSION_KEYS` in demo mode), `Allow`/`Deny`/`Inherit` segmented toggle buttons, optional Expiry, required Reason with live char counter, `Preview impact` dry-run summary, and transactional `Save changes` with optimistic concurrency & audit history refresh.
   - Support full `Manage` row menu actions (`View profile`, `Edit account`, `Manage authorities`, `Change role`, `Change organization`, `Reset password`, `Temporary access`, `View activity`, `View academic progress`, `Workspace preview`, `Suspend`, `Restore`, `Archive`).
   - Embed `OrganizationsWorkspace`, `Roles & permissions` (System roles, Custom roles, Templates, Simulator), and `ActionCenter` (`Approvals`) seamlessly in tabs.

5. **Phase 5 — Workspace 3: Academic Management (`/dashboard/super-admin/academics`)**
   - New unified route `/dashboard/super-admin/academics` matching the `Academic Management` reference:
     - Header `+ Create` dropdown menu (Course, Batch, Module, Lecture, Assignment, Quiz, Class session, Resource).
     - 3 KPI cards (`Active Courses`, `Enrolled Students`, `Upcoming Classes`).
     - 7 horizontal tabs (`Courses`, `Batches`, `Curriculum`, `Assessments`, `Attendance`, `Timetable`, `Resources`) reusing existing `CourseManager`, `BatchManager`, `EnrollmentManager`, `CurriculumEditor`, `AttendanceWorkspace`, `ScheduleWorkspace`, `ResourcesWorkspace`, and adding clean oversight views for Assessments (assignments/quizzes) + Discussions / Group Projects drawer.
     - Structured Course table (`Course name`, `Institution`, `Students`, `Progress`, `Status`, `...` menu) + expandable bottom Course Modules panel (`Modules` accordion with lecture counts & `Manage Modules` toggle).

6. **Phase 6 — Workspace 4: Research & AI (`/dashboard/super-admin/research`)**
   - Upgrade Super Admin `Research & AI` workspace into 5 tabs (`Projects`, `Tasks`, `Contributions`, `Munshi Tutor`, `AI settings`) matching the `Research & AI` reference.
   - Feature `AI Munshi` and `OfficeSight` cards with custom clean vector/SVG + existing visual badges (no distorted external mock images), real task completion bars, `Manage project` detail drawer, sortable `Project Tasks` table with `+ Assign task` and `Review`, integrated `AgentWorkspace` under `Munshi Tutor`, and AI governance view under `AI settings` (plus transparent demo-only note in Supabase mode).

7. **Phase 7 — Workspace 5: Reports & Certificates (`/dashboard/super-admin/reports`)**
   - Upgrade Super Admin `Reports & Certificates` into 4 tabs (`Reports`, `Student progress`, `Certificates`, `Distribution`) matching the `Reports & Certificates` reference.
   - Top filter bar with Date range, Organization selector, `PDF`/`Excel`/`CSV`/`ZIP` format pills, and `Generate report` trigger connected to `/api/v1/reports`.
   - 3-column summary row (`Progress summary` metrics, `Course completion by course` horizontal orange bars, `Certificates` summary + `Review eligibility ->` switch) + `Recent Reports` table with instant download buttons + integrated `CertificatesWorkspace` & distribution table.

8. **Phase 8 — Workspace 6: Settings & Governance (`/dashboard/super-admin/settings`)**
   - Upgrade Super Admin `Settings & Governance` into 5 tabs (`Policies`, `Permissions history`, `Audit log`, `Security`, `Workspace preview`) matching the `Settings & Governance` reference.
   - Grouped policy cards (`Learning progression`, `Quiz policy`, `Attendance policy`, `Submission & certification`, `Account security` — honest display for non-active MFA), right status sidebar (`Policy version`, `Protected owner`, `Audit safeguards`), sticky action bar (`Discard changes`, `Preview impact`, `Save changes`), searchable `Audit log` table, `Permissions history`, `Security` (including Super Admin profile/accessibility preferences + Announcements & Support access drawer), and read-only `Workspace preview`.

9. **Phase 9 & 10 — QA, Browser/DevTools Audit, Performance & Docs**
   - Add targeted unit/integration tests (`tests/unit/` and `tests/integration/`) and Playwright browser checks covering every Super Admin workspace, responsive viewports (`360px`–`1920px`), light/dark mode, global search, Manage authorities side panel, permission revocation propagation, and zero console/network errors.
   - Measure LCP/CLS/INP via Chrome DevTools Protocol in Playwright, capture after screenshots, and update `docs/SUPER_ADMIN_WORKFLOW_MATRIX.md`, `docs/SUPER_ADMIN_UI_TEST_RESULTS.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/PRODUCTION_READINESS.md`, and `docs/ROLE_PERMISSION_MATRIX.md`.
