# Student V3: Staged Implementation & Workflow Plan

## Stage 1 — Audit & Architecture Alignment (Complete)
- Document current state, gaps, and route mapping in `docs/STUDENT_V3_CURRENT_AUDIT.md` and `docs/STUDENT_V3_WORKFLOW_PLAN.md`.

## Stage 2 — Business Logic & Security Fixes (Phase 2)
1. **Coordinator Quiz-Reset (`src/app/api/v1/approvals/route.ts`):**
   - Allow `ORGANIZATION_COORDINATOR` `POST` decisions on `["STUDENT_APPLICATION", "QUIZ_RESET"]` within `activeOrgMemberships` when `quizzes.reset.approve` is permitted.
2. **Certificate & Internship Letter Eligibility (`src/lib/certificates/supabase.ts`):**
   - Re-evaluate student enrollment, attendance/completion/assessment eligibility on the server before approving/issuing a certificate or internship letter.
   - Read `training_hours` from `courses` rather than hardcoding `duration_weeks * 10`.
3. **Research Task Assignment & Usage Authorization (`src/lib/research/supabase.ts`):**
   - Respect explicit `CONTRIBUTOR` assignments in `research_task_assignments` when present (if a task has `CONTRIBUTOR` rows, only assigned students see it; otherwise fall back to org-scoped open eligibility).
   - Check `{ error }` on `research_contributions.update(...)` in `authorizeSupabaseResearchUsage` and return `500` without writing a false audit log on failure.
4. **Quiz Focus & Idempotency (`src/components/dashboard/student/StudentAssessmentsHub.tsx`):**
   - Add an in-flight `submittingRef` guard so simultaneous timer expiry and focus warnings cannot trigger duplicate submissions.
   - Ignore transient focus loss from assistive/window chrome when document remains visible unless explicitly leaving exam context, and show clear recovery messaging.

## Stage 3 — Student Information Architecture (Phase 3)
- Update `STUDENT_NAV` in `src/components/layout/RoleNav.tsx` to 6 primary destinations:
  1. `Dashboard` (`/dashboard/student`)
  2. `My Learning` (`/dashboard/student/learning-path`)
  3. `Assessments` (`/dashboard/student/assessments`)
  4. `Schedule & Attendance` (`/dashboard/student/schedule-attendance`)
  5. `My Projects` (`/dashboard/student/projects`)
  6. `My Progress` (`/dashboard/student/progress`)
- Create `/dashboard/student/projects/page.tsx` and `StudentProjectsHub.tsx` (`My tasks`, `Team projects`, `Contributions & reviews`), and preserve `/research` & `/group-projects` compatibility.

## Stage 4 — Redesign My Learning (Phase 5.12)
- Remove duplicate `Learning Roadmap` header inside `StudentLearningHub`.
- Implement clean 3-region desktop layout (collapsible Course Outline ~24%, wide Lesson Reader ~52%, Complete This Lesson panel ~24%) with responsive mobile drawers.
- Add a safe React Markdown formatter (headings, lists, code blocks, tables, inline formatting) — no `dangerouslySetInnerHTML`.
- Separate Lesson / Materials / Discussion contextual views and distinct File / Link / Reading Note cards.

## Stage 5 — Redesign Remaining 5 Student Workspaces (Phase 5.11, 5.13–5.16)
- **Dashboard:** Today's priorities, Continue learning, Next class / Scan QR (only when live), 4 summary cards, Course progress, Announcements.
- **Assessments:** Clean Assignments / Quizzes / Grades & Feedback tabs with rubric, drag-and-drop upload, quiz instructions, and focused exam view.
- **Schedule & Attendance:** Live class banner + Scan QR, Weekly Timetable (desktop) / Agenda (mobile), Attendance donut & threshold, Recent history.
- **My Projects:** AI Munshi / OfficeSight / active course tasks, dataset version, acceptance criteria, upload controls, separate Technical review & Company usage authorization statuses.
- **My Progress:** Overview donut & milestones, Academic results, Certificates & Letters eligibility/requests, Portfolio.

## Stage 6 — Verification & Release Readiness
- Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and update `docs/IMPLEMENTATION_STATUS.md`.
