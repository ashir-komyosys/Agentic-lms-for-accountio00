# Accountio Agentic LMS — UI Route Inventory

V3 adds guarded `/dashboard/super-admin/users` and `/dashboard/admin/users` directories. The five existing `/ai` role routes are the dedicated Munshi Tutor pages. The owner retains Super Admin navigation on `/dashboard/admin`. The layout at `src/app/dashboard/loading.tsx` supplies pending feedback for workspace navigation. The counts below document the earlier V2 inspection.

**Baseline inspected:** 2026-12-20  
**Repository:** `D:\NEW_LMS`  
**Stack:** Next.js 15.3.1 (App Router), React 19.1.0, TypeScript 5.8.3, Tailwind CSS v4.1.4, Lucide React 0.503.0, Recharts 2.15.3, TanStack React Query 5.74.3, Vitest 4.1.12, Playwright 1.65.2.  
**Total App Pages (`page.tsx`):** 96  
**Total API Routes (`route.ts`):** 45  

## 1. Public & Authentication Routes (7 Pages + 1 Callback Route)

| Route | File | Mode / Backend | Redesign Scope |
| --- | --- | --- | --- |
| `/` | `src/app/page.tsx` | Static / Public | Complete Accountio AI Academy V2 landing page (10 sections, Pakistani students hero, programs, how learning works, experience preview, AI Munshi & OfficeSight, universities, inline certificate verification, FAQ accordion, footer) |
| `/verify` | `src/app/verify/page.tsx` | API `/api/v1/certificates/verify` | Certificate verification page with clean card layout, authentic/revoked/invalid states, tabular metadata |
| `/portfolio/[studentId]` | `src/app/portfolio/[studentId]/page.tsx` | Demo-gated SSR | Public verified student portfolio view with Accountio V2 branding |
| `/auth/signin` | `src/app/auth/signin/page.tsx` | Demo + Supabase Auth | V2 split-screen dark-charcoal/orange-wave layout, 5-role selector, password visibility toggle, remember me, forgot password, demo quick-signin |
| `/auth/register` | `src/app/auth/register/page.tsx` | API `/api/v1/auth/register` | V2 split-screen registration for Student & Teacher only, progressive grouped fields, organization selector |
| `/auth/set-password` | `src/app/auth/set-password/page.tsx` | Supabase Auth | Split/centered V2 password setup & recovery flow with password visibility & strength guidance |
| `/auth/status` | `src/app/auth/status/page.tsx` | Server session check | V2 visual approval pipeline stepper (Email verification → Application review → Active workspace) |
| `/auth/callback` | `src/app/auth/callback/route.ts` | Supabase Auth callback | Preserved unchanged |

## 2. Dashboard Entry & Role Workspaces (87 Pages)

### Shared Shell & Redirect
- `/dashboard` (`src/app/dashboard/page.tsx`) — Server redirect to active role home.
- `src/components/layout/AppShell.tsx` — Unified Light/Dark Accountio V2 shell, collapsible desktop sidebar, mobile drawer + mobile bottom navigation bar, global search / command palette (`Ctrl+K` / `⌘K`), notifications popover, theme switcher, profile menu, demo banner.
- `src/components/layout/RoleNav.tsx` — Permission-aware grouped navigation with consistent top-level items and collapsible secondary tools.
- `src/components/agents/FloatingAgentPanel.tsx` — Contextual Ask AI Munshi floating panel & header trigger integration.

### Role 1: Super Admin (`/dashboard/super-admin/*` — 20 Pages)
1. `/dashboard/super-admin` — Platform Overview (Demo + Supabase)
2. `/dashboard/super-admin/organizations` — Organizations & Coordinator Invitations (`OrganizationsWorkspace`)
3. `/dashboard/super-admin/permissions` — Roles, Overrides, Simulator & Read-Only Workspace Preview
4. `/dashboard/super-admin/permissions/roles` — Custom Roles & Scoped Assignments (`CustomRolesWorkspace`)
5. `/dashboard/super-admin/permissions/templates` — Permission Templates, Impact Preview & Rollback
6. `/dashboard/super-admin/policies` — Centralized Policy Engine & Version History
7. `/dashboard/super-admin/attendance` — Attendance Overview (`RoleAttendancePage`)
8. `/dashboard/super-admin/certificates` — Certificate Center (`RoleCertificatesPage`)
9. `/dashboard/super-admin/reports` — Reports & Exports (`RoleReportsPage`)
10. `/dashboard/super-admin/schedules` — Academic Calendar (`RoleSchedulePage`)
11. `/dashboard/super-admin/resources` — Resource Library (`RoleResourcesPage`)
12. `/dashboard/super-admin/research` — Research Workspace (`RoleResearchPage`)
13. `/dashboard/super-admin/ai` — Platform AI Assistant (`RoleAgentPage`)
14. `/dashboard/super-admin/announcements` — Announcements (`RoleAnnouncementsPage`)
15. `/dashboard/super-admin/notifications` — Notifications (`RoleNotificationsPage`)
16. `/dashboard/super-admin/support` — Support Inbox (`RoleSupportPage`)
17. `/dashboard/super-admin/portfolio` — Student Portfolios (`RolePortfolioPage`)
18. `/dashboard/super-admin/discussions` — Course Discussions (`RoleDiscussionPage`)
19. `/dashboard/super-admin/group-projects` — Group Projects (`RoleGroupProjectPage`)
20. `/dashboard/super-admin/settings` — Profile & Settings (`RoleSettingsPage`)

### Role 2: Accountio Admin (`/dashboard/admin/*` — 16 Pages)
1. `/dashboard/admin` — Operations Overview, Course/Batch/Enrollment Managers (Demo + Supabase)
2. `/dashboard/admin/action-center` — Centralized Action Center & Account Access (`ActionCenter`, `AccountAccess`)
3. `/dashboard/admin/attendance` — Attendance & Corrections (`RoleAttendancePage`)
4. `/dashboard/admin/certificates` — Certificate Preparation (`RoleCertificatesPage`)
5. `/dashboard/admin/reports` — Reports & Bulk Exports (`RoleReportsPage`)
6. `/dashboard/admin/schedules` — Timetable & Schedules (`RoleSchedulePage`)
7. `/dashboard/admin/resources` — Resource Library (`RoleResourcesPage`)
8. `/dashboard/admin/research` — Research Workspace (`RoleResearchPage`)
9. `/dashboard/admin/ai` — AI Operations Assistant (`RoleAgentPage`)
10. `/dashboard/admin/announcements` — Announcements (`RoleAnnouncementsPage`)
11. `/dashboard/admin/notifications` — Notifications (`RoleNotificationsPage`)
12. `/dashboard/admin/support` — Support Inbox (`RoleSupportPage`)
13. `/dashboard/admin/portfolio` — Student Portfolios (`RolePortfolioPage`)
14. `/dashboard/admin/discussions` — Course Discussions (`RoleDiscussionPage`)
15. `/dashboard/admin/group-projects` — Group Projects (`RoleGroupProjectPage`)
16. `/dashboard/admin/settings` — Profile & Settings (`RoleSettingsPage`)

### Role 3: Organization Coordinator (`/dashboard/organization/*` — 15 Pages)
1. `/dashboard/organization` — Institution Overview (Demo + Supabase)
2. `/dashboard/organization/attendance` — Attendance & Progress (`RoleAttendancePage`)
3. `/dashboard/organization/certificates` — Certificate Center & Distribution (`RoleCertificatesPage`)
4. `/dashboard/organization/reports` — Reports & Downloads (`RoleReportsPage`)
5. `/dashboard/organization/schedules` — Academic Calendar (`RoleSchedulePage`)
6. `/dashboard/organization/resources` — Learning Resources (`RoleResourcesPage`)
7. `/dashboard/organization/research` — Research Projects (`RoleResearchPage`)
8. `/dashboard/organization/ai` — AI Institution Assistant (`RoleAgentPage`)
9. `/dashboard/organization/announcements` — Announcements (`RoleAnnouncementsPage`)
10. `/dashboard/organization/notifications` — Notifications (`RoleNotificationsPage`)
11. `/dashboard/organization/support` — Support Requests (`RoleSupportPage`)
12. `/dashboard/organization/portfolio` — Student Portfolios (`RolePortfolioPage`)
13. `/dashboard/organization/discussions` — Course Discussions (`RoleDiscussionPage`)
14. `/dashboard/organization/group-projects` — Group Projects (`RoleGroupProjectPage`)
15. `/dashboard/organization/settings` — Profile & Settings (`RoleSettingsPage`)

### Role 4: Teacher (`/dashboard/teacher/*` — 19 Pages)
1. `/dashboard/teacher` — Teacher Dashboard (Demo + Supabase)
2. `/dashboard/teacher/assignments` — Assignments & Grading (`TeacherAssignments`)
3. `/dashboard/teacher/quizzes` — Question Bank, Quiz Builder & Written Grading
4. `/dashboard/teacher/attendance` — Live QR Attendance & Session Management (`RoleAttendancePage`)
5. `/dashboard/teacher/attendance/lcd` — Classroom LCD Display (`?sessionId=...`)
6. `/dashboard/teacher/attendance/lcd/[sessionId]` — **New dynamic route** fixing broken `/lcd/${session.id}` link in `AttendanceWorkspace`
7. `/dashboard/teacher/certificates` — Certificate Recommendations (`RoleCertificatesPage`)
8. `/dashboard/teacher/reports` — Reports & Exports (`RoleReportsPage`)
9. `/dashboard/teacher/schedules` — My Timetable (`RoleSchedulePage`)
10. `/dashboard/teacher/resources` — Resource Library (`RoleResourcesPage`)
11. `/dashboard/teacher/research` — Research Review Queue (`RoleResearchPage`)
12. `/dashboard/teacher/ai` — AI Teaching Assistant (`RoleAgentPage`)
13. `/dashboard/teacher/announcements` — Announcements (`RoleAnnouncementsPage`)
14. `/dashboard/teacher/notifications` — Notifications (`RoleNotificationsPage`)
15. `/dashboard/teacher/support` — Support Center (`RoleSupportPage`)
16. `/dashboard/teacher/portfolio` — Student Portfolios (`RolePortfolioPage`)
17. `/dashboard/teacher/discussions` — Course Discussions (`RoleDiscussionPage`)
18. `/dashboard/teacher/group-projects` — Group Projects (`RoleGroupProjectPage`)
19. `/dashboard/teacher/settings` — Profile & Settings (`RoleSettingsPage`)

### Role 5: Student (`/dashboard/student/*` — 18 Pages)
1. `/dashboard/student` — Student Learning Dashboard (Demo + Supabase)
2. `/dashboard/student/learning-path` — Sequential Learning Roadmap & Lecture Reader (`LearningPathWorkspace`)
3. `/dashboard/student/assignments` — Assignment List, Submission Upload & Feedback
4. `/dashboard/student/quizzes` — Quizzes, Distraction-Free Attempt Player, Results & Reset Request
5. `/dashboard/student/attendance` — QR Scanner, Session Code Check-in & History (`RoleAttendancePage`)
6. `/dashboard/student/certificates` — Certificates, Eligibility & Correction Requests (`RoleCertificatesPage`)
7. `/dashboard/student/reports` — Personal Learning Reports (`RoleReportsPage`)
8. `/dashboard/student/schedules` — My Timetable (`RoleSchedulePage`)
9. `/dashboard/student/resources` — Learning Resources (`RoleResourcesPage`)
10. `/dashboard/student/research` — Research Contributions (`RoleResearchPage`)
11. `/dashboard/student/ai` — AI Learning Tutor (`RoleAgentPage`)
12. `/dashboard/student/announcements` — Announcements (`RoleAnnouncementsPage`)
13. `/dashboard/student/notifications` — Notifications (`RoleNotificationsPage`)
14. `/dashboard/student/support` — Support Center (`RoleSupportPage`)
15. `/dashboard/student/portfolio` — My Portfolio (`RolePortfolioPage`)
16. `/dashboard/student/discussions` — Course Discussions (`RoleDiscussionPage`)
17. `/dashboard/student/group-projects` — Group Projects (`RoleGroupProjectPage`)
18. `/dashboard/student/settings` — Profile & Settings (`RoleSettingsPage`)

## 3. Baseline Findings & Defects Identified

1. **Broken LCD Attendance Link**: `AttendanceWorkspace` linked to `/dashboard/teacher/attendance/lcd/${session.id}` while only `/dashboard/teacher/attendance/lcd?sessionId=...` existed.
2. **Duplicate Block**: `src/app/dashboard/student/assignments/page.tsx` rendered the "Learning resources" section twice.
3. **Hardcoded Placeholder Identity on Client Pages**: `StudentAssignmentsPage`, `StudentQuizzesPage`, and `TeacherQuizzesPage` hardcoded `"Student"` / `"Teacher"` in `AppShell` instead of displaying the active session identity.
4. **Incomplete Dark Mode & Raw Color Tokens**: Many workspace cards, tables, modals, and notification menus used hardcoded `bg-white`, `bg-slate-50`, and `text-slate-900`, breaking dark mode legibility and causing pre-hydration theme flashing.
5. **Non-Functional Global Search**: Header search input and `⌘K` hint had no command palette or search filtering.
6. **Missing Mobile Bottom Navigation**: Mobile layout lacked role-specific quick-access bottom navigation bar (`Home`, primary 2–3 role tools, `All tools`).
7. **Native Browser Dialogs**: `window.prompt` / `window.confirm` used in multiple workspaces instead of accessible, styled modal dialogs with inline validation.
8. **Missing Visual Data Hierarchy**: Dashboards lacked consistent V2 Recharts visualizations (`Enrollment trend`, `Participation by week`), progress rings, "Needs attention" cards, and tabular numerals.
9. **Landing Page & Auth Parity**: Public landing page lacked the Accountio AI Academy V2 layout, Pakistani students hero photography, program cards, AI Munshi & OfficeSight project showcases, university partnership section, inline certificate verification, and FAQ accordion. Auth pages needed the V2 dark-charcoal/orange-wave split-screen layout.
