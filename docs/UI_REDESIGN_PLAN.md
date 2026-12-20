# Accountio Agentic LMS — UI/UX Modernization Plan

**Plan Date:** 2026-12-20  
**Target Directory:** `D:\NEW_LMS`  
**Design References:** Approved Accountio V2 Desktop/Mobile/Academy/Auth concepts and `public/images/hero-students.jpg`.  

## Architectural Guardrails

- Preserve all Next.js 15 App Router routes, TypeScript strict types, Tailwind v4 setup, Supabase Auth/RLS, RBAC policy engine, audit logging, and API contracts.
- Never expose server secrets, fabricate Supabase data, or weaken production fail-closed boundaries.
- Maintain accessible button/input labels and replace native browser `prompt`/`confirm` dialogs with accessible modals.

## Phased Execution Checklist

- [x] **Phase 01 — Inspection & Baseline**
  - Inspected 95 initial pages (96 after adding dynamic LCD attendance route), 45 API routes, shared workspaces, E2E specs, and 10 V2 visual references.
  - Verified baseline checks: `tsc --noEmit` (0), `next lint` (0), `vitest run` (25 files, 136 tests passed).
  - Copied approved hero photograph to `public/images/hero-students.jpg`.
  - Created `docs/UI_ROUTE_INVENTORY.md` and `docs/UI_REDESIGN_PLAN.md`.
- [x] **Phase 02 — Design Foundation & Reusable UI Library**
  - Semantic CSS tokens, `.dark` theme palette, `tabular-nums`, `.acc-form-field`, motion keyframes, and reduced-motion rules in `src/app/globals.css`.
  - Anti-flash `themeInitScript`, `Source_Serif_4`, `viewport`, and SVG favicon (`src/app/icon.svg`) in `src/app/layout.tsx` and `ThemeProvider.tsx`.
  - Reusable UI primitives, dialogs, accordion/tabs, and Recharts wrappers in `src/components/ui/{primitives,dialog,interactive,charts}.tsx`.
- [x] **Phase 03 — Public Landing & Authentication Experience**
  - Redesigned `/` (`src/app/page.tsx` + `src/components/landing/LandingInteractive.tsx`) with sticky navbar, Pakistani student hero (`hero-students.jpg`), programs, 7-step learning journey, experience tabs, AI Munshi & OfficeSight cards, university benefits, inline certificate verifier, FAQ accordion, and footer.
  - Redesigned `/verify`, `/portfolio/[studentId]`, `/auth/signin`, `/auth/register`, `/auth/set-password`, `/auth/status`, and `AuthSplitShell.tsx`.
- [x] **Phase 04 — Global Application Shell & Navigation**
  - Upgraded `AppShell.tsx`, `RoleNav.tsx`, and `FloatingAgentPanel.tsx` with collapsible desktop sidebar, collapsible groups, `Ctrl+K`/`⌘K` search palette, notifications popover, theme toggle, mobile drawer, and role-specific sticky mobile bottom navigation.
- [x] **Phase 05 — Five Role Dashboards**
  - Upgraded `DemoRoleDashboard.tsx` and all five Supabase server dashboards (`super-admin`, `admin`, `organization`, `teacher`, `student`) while preserving Supabase data queries and honest unavailable states.
- [x] **Phase 06 — Governance & Administration Workspaces**
  - Upgraded `OrganizationsWorkspace`, `ActionCenter`, `AccountAccess`, `PolicyEnginePage`, `PermissionSimulatorPage`, `CustomRolesWorkspace`, and `PermissionTemplatesPage`.
- [x] **Phase 07 — Academic Operations Workspaces**
  - Upgraded `CourseManager`, `CurriculumEditor`, `BatchManager`, `EnrollmentManager`, `ScheduleWorkspace`, `ResourcesWorkspace`, and `LearningPathWorkspace`.
- [x] **Phase 08 — Assessments (Assignments & Quizzes)**
  - Upgraded `TeacherAssignments`, `StudentAssignmentsPage` (removed duplicate block, wired session identity), `TeacherQuizzesPage`, and `StudentQuizzesPage`.
- [x] **Phase 09 — Attendance & Classroom LCD**
  - Upgraded `AttendanceWorkspace`, `AttendancePresentation`, and added missing `/dashboard/teacher/attendance/lcd/[sessionId]/page.tsx`.
- [x] **Phase 10 — Institutional, Research, Certificates & Reports**
  - Upgraded `ResearchWorkspace`, `CertificatesWorkspace`, `ReportsWorkspace`, `DiscussionWorkspace`, `GroupProjectWorkspace`, and `PortfolioWorkspace`.
- [x] **Phase 11 — Supporting Workspaces**
  - Upgraded `AgentWorkspace`, `AnnouncementsWorkspace`, `NotificationsWorkspace`, `SupportWorkspace`, and `UserSettingsWorkspace`.
- [x] **Phase 12 — Verification, Visual Review & Documentation**
  - Verified `pnpm typecheck`, `pnpm lint`, `pnpm test` (25/25 files, 136/136 tests), `pnpm build` (141 static/dynamic entries), and `pnpm test:e2e` (11/11 Edge browser journeys).
  - Captured desktop (`1440px`, `1366px`), tablet (`1024px`, `768px`), and mobile (`390px`, `360px`) screenshots in `docs/ui-screenshots/`.
  - Authored handover documentation across `docs/DESIGN_SYSTEM.md`, `docs/UI_COMPONENT_LIBRARY.md`, `docs/ANIMATION_SYSTEM.md`, `docs/RESPONSIVE_DESIGN.md`, `docs/UI_ACCESSIBILITY.md`, `docs/UI_IMPLEMENTATION_STATUS.md`, `docs/UI_TEST_RESULTS.md`, and updated `docs/IMPLEMENTATION_STATUS.md`.
