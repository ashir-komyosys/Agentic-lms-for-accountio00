# Student V3: Current Project Audit

**Audit Date:** 2026-12-31  
**Baseline Commit:** `190bdb1` (`main` branch, clean working tree)  
**Verified Baseline Checks:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (`33` files / `175` tests), `pnpm build`

---

## 1. Current Student Navigation & Route Inventory

- **Sidebar (`src/components/layout/RoleNav.tsx`):** Currently defines 5 student items (`Dashboard`, `My Learning`, `Assessments`, `Schedule & Attendance`, `My Progress`).
- **Missing Primary Destination:** `My Projects` does not exist as a top-level item; `research` and `group-projects` are nested inside `StudentLearningHub.tsx`.
- **Existing Student Routes (`src/app/dashboard/student/`):**
  - `/dashboard/student` (`StudentDashboardView`)
  - `/dashboard/student/learning-path` (`StudentLearningHub` → `LearningPathWorkspace`)
  - `/dashboard/student/assessments` (`StudentAssessmentsHub`)
  - `/dashboard/student/schedule-attendance` (`StudentScheduleAttendanceHub`)
  - `/dashboard/student/progress` (`StudentProgressHub`)
  - Legacy/deep-link routes: `/assignments`, `/quizzes`, `/attendance`, `/schedules`, `/resources`, `/research`, `/group-projects`, `/discussions`, `/certificates`, `/portfolio`, `/reports`, `/ai`, `/announcements`, `/notifications`, `/settings`, `/support`.

---

## 2. Confirmed Problems & Root Causes

| Area | Current Behavior | Root Cause | Impact |
|---|---|---|---|
| **Coordinator Quiz-Reset** | `GET /api/v1/approvals` lists `QUIZ_RESET` for Coordinators, but `POST` returns `404 NOT_FOUND`. | `src/app/api/v1/approvals/route.ts` line 288 filters `POST` lookup by `.eq("request_type", "STUDENT_APPLICATION")` for `ORGANIZATION_COORDINATOR`. | Authorized Coordinators cannot approve or reject quiz resets. |
| **Certificate Eligibility** | `review_request` issues certificates/internship letters without re-verifying server-side eligibility; uses `durationWeeks * 10` instead of `courses.training_hours`. | `src/lib/certificates/supabase.ts` (`postSupabaseCertificateAction`) trusts request existence and skips eligibility re-evaluation before insert. | Ineligible students could be issued credentials if requested early or via direct API call. |
| **Research Task Assignment** | Every `OPEN` task is visible to all students in `task.organization_id`. | `src/lib/research/supabase.ts` (`canViewTask`) checks `activeOrgMemberships` instead of `research_task_assignments` (`CONTRIBUTOR` / `REVIEWER`) when scoped. | Confidential company tasks cannot be restricted to specific assigned students/teams. |
| **Research Usage Auth** | `authorizeSupabaseResearchUsage` ignores Supabase `.update()` error. | `src/lib/research/supabase.ts` lines 644-662 do not inspect `{ error }` before writing `audit_logs` and returning `200`. | A failed DB update could record a false-positive audit event and UI success. |
| **My Learning Readability** | Double header (`My Learning` + `Learning Roadmap`), `0.9fr/1.1fr` split, raw `whitespace-pre-wrap` text for notes/materials, no 3-region outline/reader/completion panel. | `StudentLearningHub.tsx` + `LearningPathWorkspace.tsx` render redundant headers and unformatted text without a dedicated Markdown renderer or completion panel. | Students see cramped raw walls of text and unclear lesson requirements. |
| **Quiz Focus Monitoring** | `blur`, `visibilitychange`, and `fullscreenchange` can all increment violations up to 3 and trigger `submitAttempt()` without an in-flight submission lock. | `StudentAssessmentsHub.tsx` lines 340-377; `submitAttempt` can also race with timer expiry (`remaining === 0`). | Risk of accidental auto-submit or duplicate submission calls. |
| **My Projects Discoverability** | Group projects and AI Munshi / OfficeSight research tasks are hidden inside `My Learning → Projects`. | `RoleNav.tsx` has 5 student items instead of 6. | Core Accountio industry-project experience is hard to find. |

---

## 3. Files Affected & Migration Requirements

- **Backend / Business Logic:**
  - `src/app/api/v1/approvals/route.ts` (allow `QUIZ_RESET` in Coordinator `POST` lookup)
  - `src/lib/certificates/supabase.ts` (enforce server-side eligibility before issuance + use `courses.training_hours`)
  - `src/lib/research/supabase.ts` (support `CONTRIBUTOR` task assignment scoping + check `.update()` errors before audit/response)
- **Navigation & Routing:**
  - `src/components/layout/RoleNav.tsx` (6 Student nav items + `STUDENT_ROUTE_GROUPS` for `/dashboard/student/projects`)
  - `src/app/dashboard/student/projects/page.tsx` (new dedicated `My Projects` page)
  - `src/components/dashboard/student/StudentProjectsHub.tsx` (new unified `My tasks` / `Team projects` / `Contributions & reviews` hub)
- **Student Workspaces (UI/UX Redesign):**
  - `src/app/dashboard/student/learning-path/LearningPathWorkspace.tsx` + `StudentLearningHub.tsx`
  - `src/components/dashboard/student/StudentDashboardView.tsx` + `src/app/dashboard/student/page.tsx`
  - `src/components/dashboard/student/StudentAssessmentsHub.tsx`
  - `src/components/dashboard/student/StudentScheduleAttendanceHub.tsx`
  - `src/components/dashboard/student/StudentProgressHub.tsx`
- **Database Migrations:**
  - No breaking schema changes required for Phase 2 fixes (`research_task_assignments` already exists in Supabase; we only use `assignment_role = 'CONTRIBUTOR'` alongside `'REVIEWER'` cleanly in application logic, or verify constraint allows `'CONTRIBUTOR'`).

---

## 4. Risks & Verification Strategy

- **Risks:** Breaking existing deep links (`/research`, `/group-projects`, `/assignments`, `/quizzes`, `/certificates`), breaking Coordinator/Teacher/Admin/Super Admin shared workspaces, or introducing unrendered Markdown XSS.
- **Mitigations:** Keep all legacy routes working via `STUDENT_ROUTE_GROUPS` and redirects/wrappers; use a safe React Markdown renderer (no `dangerouslySetInnerHTML`); keep shared staff workspaces intact.
- **Verification:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, plus targeted unit/integration tests for Coordinator quiz reset, Certificate eligibility rejection, and Research usage error handling.
