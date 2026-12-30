# Production Completion: QR Attendance, Exam Lock, Profile Avatars & Live Supabase Modules · 2026-12-28

- **Manageable Curriculum Tree, Inline Materials & Downloadable Toggle (`20261230000039_allow_download_and_inline_lecture_files.sql`)**:
  - Redesigned `CurriculumEditor.tsx` into collapsible Module Accordion cards with nested Lectures, clean Add/Edit Module & Lecture modals, and an inline **Materials** modal per lecture (upload `.pptx`/`.pdf`/`.mp4`/`.ipynb`, add web/YouTube links, or add text notes).
  - Added `learning_resources.allow_download` (`allowDownload`, default `TRUE`) enforced in `academic_resources` and `/api/v1/resources` so Super Admin/authorized staff can mark files as **Downloadable** or **View-only** (`403 DOWNLOAD_DISABLED` on `?download=` for students while `?preview=` still works).
  - Updated `LearningPathWorkspace.tsx` to play uploaded `.mp4`/`.webm` lecture videos inline and provide **Read in web** (`?preview=`) + conditional **Download** (`?download=`) buttons right inside each lecture.
- **Phase 1 Security, Correctness & CI Hardening (`20261230000037_phase1_security_and_roadmap_scope.sql`)**:
  - `src/lib/rbac/engine.ts`: Enforced `teacherBatchAssigned` and `studentEnrolled` resource-scope checks on `USER_EXPLICIT_ALLOW` and `ORG_EXPLICIT_ALLOW` grants.
  - `supabase/migrations/20261230000037_phase1_security_and_roadmap_scope.sql`: Scoped `academic_roadmap` inline `lec_resources` to general lecture materials (`assignment_id IS NULL`) or assignments published for the student's batch.
  - `src/app/api/v1/approvals/route.ts`: Enabled `ORGANIZATION_COORDINATOR` to view delegated `QUIZ_RESET` requests alongside `STUDENT_APPLICATION` (gated by `authorizeAction`).
  - `src/components/dashboard/student/StudentAssessmentsHub.tsx`: Added 1500ms violation deduplication (`lastViolationAtRef`) so simultaneous `blur`/`visibilitychange`/`fullscreenchange` events from one action count as 1 warning.
  - `src/app/api/v1/agents/route.ts`: Filtered Munshi Tutor student course context to unlocked lectures only via `academic_roadmap`.
  - `.github/workflows/ci-vercel.yml`: Added production `pnpm build` verification step.
- **Full-Proof Teacher Attendance Start & Live LCD Flow (`AttendanceWorkspace.tsx`, `ScheduleWorkspace.tsx`, `lcd/[sessionId]/page.tsx`)**:
  - Added smart class window labeling (`[LIVE NOW]`, `[UPCOMING]`, `[ENDED]`) with auto-selection of live classes and next-class/Timetable guidance when no class is currently live.
  - Added **Start & Open LCD** (auto-navigating directly to `/dashboard/teacher/attendance/lcd/[sessionId]`), **Start only**, 1-second live session countdowns, 10-second live check-in polling while sessions are active, direct `Open classroom LCD →` launch from Timetable, and LCD access for `TEACHER`, `ADMIN`, and `SUPER_ADMIN`.
- **Phase C Admin Navigation & Teacher Read-Only Clarity (`RoleNav.tsx`, `CourseManager.tsx`)**:
  - Reorganized `ADMIN_NAV` into collapsible grouped 1-click sections (`People & Orgs`, `Academics`, `Credentials & AI`, `Communication`) pointing directly to existing Admin routes (`Users & Approvals`, `Organizations`, `Courses & Batches`, `Grading & Quizzes`, `Schedules & Attendance`, `Resources`, `Certificates`, `Reports`, `Research & Collaboration`, `Announcements & Alerts`).
  - Added a clear read-only info banner in `CourseManager.tsx` when `!canCreate` so read-only Teachers immediately understand their view-only curriculum scope.
- **Phase B Onboarding & Batch Enrollment (`EnrollmentManager.tsx`, `UsersAccessWorkspace.tsx`)**:
  - Added multi-select eligible student enrollment (with search filter and `Select all` / `Clear all`) to `EnrollmentManager.tsx`, preserving single-student enrollment and duplicate-skip handling.
  - Added the **Bulk CSV user invite** modal (`+ Bulk CSV invite`) to `UsersAccessWorkspace.tsx`, supporting CSV file upload or pasted rows (`Full Name, email, phone`) up to 100 accounts per batch via `/api/v1/accounts` (`create_user`).
- **Course Cover Images, Lecture Videos & Inline Student Lecture Materials (`20261230000035_course_covers_and_lecture_media.sql`)**:
  - Added `/api/v1/courses/cover` (`POST`, 5 MB `PNG`/`JPG`/`WEBP` upload to `course-covers` bucket + URL support) and `coverImageUrl` persistence in `CourseManager.tsx` and `academic_courses`.
  - Added `lectures.video_url` (`videoUrl`) in `CurriculumEditor.tsx`, `/api/v1/curriculum`, `academic_curriculum`, and `academic_roadmap`.
  - Updated `LearningPathWorkspace.tsx` to display the course cover thumbnail, inline YouTube/Vimeo/MP4 video player, and attached lecture `resources` (slides/notes/links) directly inside the student's lecture reader, and cleaned up stale `"development demo mode only"` fallback strings across 6 workspace components.
- **Super Admin UI/UX Redesign (`RoleNav.tsx`, `AppShell.tsx`, `SuperAdminDashboardClient.tsx`, `UsersAccessWorkspace.tsx`, `SuperAdminAcademicsWorkspace.tsx`, `SuperAdminReportsWorkspace.tsx`, `SuperAdminSettingsWorkspace.tsx`)**:
  - Reorganized `SUPER_ADMIN_NAV` into collapsible grouped 1-click sections (`People & Access`, `Academics`, `Credentials & AI`, `Governance`) with separate `Users`, `Approvals`, `Organizations`, `Roles & Permissions`, `Courses & Curriculum`, `Timetable & Schedules`, `Attendance`, `Resources`, `Certificates & Letters`, `Research & AI`, `Reports`, `Announcements & Alerts`, `Policies & Audit`, and `Support` destinations, query-aware active highlighting, and live pending `Approvals` badge in `AppShell.tsx`.
  - Redesigned `SuperAdminDashboardClient.tsx` with an actionable 2-column command grid (`Action center & live queue` + `Broadcast announcement or one-time floating alert` card + `Platform snapshot` / `Quick workspace launchpad`), removing empty placeholder boxes and truncated labels.
  - De-cluttered `UsersAccessWorkspace.tsx` (`All users` + `Approvals` primary tabs, single-row filter grid, `SkeletonBlock` loading rows, and a full-height `540px` slide-over `Manage authorities` drawer so the Users table never squishes horizontally), `SuperAdminAcademicsWorkspace.tsx` (`Courses`, `Batches`, `Curriculum`, `Assessments` primary tabs + single `+ Create` CTA), and `/dashboard/super-admin/permissions` (`Role Matrix & Templates` default tab + `User Override & Simulator` tab). Removed stale demo copy in `SuperAdminReportsWorkspace.tsx` and converted `SuperAdminSettingsWorkspace.tsx` policy groups into collapsible accordion cards.
- **Coordinator Student Attendance Progress (`20261228000034_coordinator_attendance_progress.sql`)**:
  - Updated `academic_attendance` (`op = 'list'`) and `/api/v1/attendance` (`demo_mock` + `supabase`) to return `minimumAttendancePercent` (resolved from `certification.min_attendance_percentage`), `canExport`, and `courseName` / `batchName` on org-scoped `roster` items.
  - Added the **Student Attendance Progress** panel to `src/app/dashboard/shared/AttendanceWorkspace.tsx` for `ORGANIZATION_COORDINATOR`, `TEACHER`, `ADMIN`, and `SUPER_ADMIN` — computing per-student `Present`, `Late`, `Manual Present`, `Absent` (including missed sessions with no check-in record), `Attendance %`, and policy threshold status (`On Track` vs `Below Threshold`) with search, batch/status filters, and CSV export (`reports.export`).

- **QR Attendance & Manual Roster (`20261228000028_qr_attendance_full_proof.sql`)**:
  - URL-encoded LCD QR (`${origin}/attendance/scan?t=<token>`) with pre-login `httpOnly` challenge cookie (`acc_qr_challenge`) and server-timestamped confirmation (`/attendance/scan` + `/api/v1/attendance/qr/exchange`), plus `jsqr` cross-browser scanner fallback and `device_digest` same-device proxy protection.
  - Added `attendance.duration.customize` permission, teacher custom session duration with hard cutoff at `expires_at`, Super Admin `+10m` extend, and full enrolled batch roster table with bulk manual marking (defaulting to `LATE`).
- **Private Profile Photo Upload (`20261228000029_profile_avatar_storage.sql`)**:
  - Enabled `/api/v1/settings/avatar` (`GET`, `POST`, `DELETE`) and private `avatars` storage bucket for all 5 roles (`PNG`, `JPG`, `WEBP` up to 2 MB).
- **Locked Quiz Exam Mode & Per-Quiz Settings (`20261228000030_quiz_exam_lock_and_settings.sql`)**:
  - Fullscreen exam overlay with `visibilitychange`, `blur`, and `fullscreenchange` focus proctoring (3 warnings -> auto-submit), copy/paste disable, UI + server-side Munshi Tutor lock (`423 QUIZ_IN_PROGRESS`), per-quiz `timeLimitMinutes` / `passingPercentage` / `maxAttempts` (`quizzes.settings.manage`), direct staff resets (`quizzes.reset.approve`), and Admin `Quizzes & Resets` tab.
- **Remaining Demo-Only Modules Connected to Live Supabase (`20261228000031_group_projects_create_rpc.sql`)**:
  - **Course Discussions** (`src/lib/discussions/supabase.ts`, `/api/v1/discussions`).
  - **Group Projects & Capstone Teams** (`src/lib/group-projects/supabase.ts`, `/api/v1/group-projects`, `create_group_project_with_teams` RPC).
  - **Student Portfolios & Private Artifacts** (`src/lib/portfolio/supabase.ts`, `/api/v1/portfolio`, `/api/v1/portfolio/artifacts/**`).
  - **Custom Roles & Workspace Preview** (`src/lib/permissions/custom-roles-supabase.ts`, `src/lib/permissions/workspace-preview-supabase.ts`, `/api/v1/permissions/custom-roles`, `/api/v1/permissions/workspace-preview`).
  - Cleaned up stale `"Simulated"` / `"501 DEMO_ONLY"` UI copy in `FloatingAgentPanel.tsx` and `SuperAdminResearchWorkspace.tsx`.

# Governance, Read-Only Teacher & Live Research Pipeline (Phases 1–4) · 2026-12-28

- **Phase 1 — Read-Only Teacher Defaults & Super Admin -> Admin Delegation**:
  - `supabase/migrations/20261228000026_readonly_teacher_and_admin_delegation.sql` (applied via Supabase Dashboard): Removed `courses.publish`, `resources.manage`, and `assignments.create` from default `TEACHER` role grants (while preserving Super Admin toggleability), updated `academic_curriculum` (`op='list'`) to allow `can_read(actor, c)` for read-only assigned Teachers, and updated `create_organization_for_super_admin` / `update_organization_for_super_admin` to allow delegated `ADMIN` users with `organizations.create` / `organizations.manage`.
  - `src/lib/rbac/permissions.ts`: Registered `announcements.publish` (`Publish batch announcements`) in `REGISTERED_PERMISSIONS` so Super Admin can toggle Teacher batch-notification rights.
  - `src/app/api/v1/curriculum/route.ts`, `src/components/dashboard/CourseManager.tsx`, `src/components/dashboard/CurriculumEditor.tsx`: Exposed read-only curriculum drawer (`"View curriculum"` + `"Read-only"` badge) for assigned Teachers without edit rights.
  - `src/app/api/v1/organizations/route.ts`, `src/app/api/v1/accounts/route.ts`, `src/components/dashboard/admin/AdminAcademicsHub.tsx`: Enabled delegated `ADMIN` organization/user management within non-owner bounds and added the `Submissions & Grading` tab (`TeacherAssignments`).
- **Phase 2 — Assignments, Grading Identity & Deliverable Presets**:
  - `supabase/migrations/20261228000027_assignments_student_identity_and_can_create.sql` (applied via Supabase Dashboard) & `src/app/api/v1/assignments/route.ts`: Exposed `canCreate` in `academic_assignments` (`op='list'`) and enriched `submissions` with `studentName`, `studentEmail`, and `assignmentTitle`.
  - `src/app/dashboard/teacher/assignments/TeacherAssignments.tsx`: Hid assignment creation form for read-only Teachers (`canCreate === false`), added 1-click deliverable format presets (`+ Annotation JSON/CSV`, `+ Notebook (.ipynb)`, `+ Slide Deck (.pptx/.pdf)`, `+ Code Archive (.zip)`), and added submission status filters (`All`, `Awaiting review`, `Graded`, `Revision`) with student/assignment identity.
- **Phase 3 — Live Supabase Research & Intern Annotation Pipeline**:
  - `src/lib/research/supabase.ts`, `src/app/api/v1/research/route.ts`, `src/app/api/v1/research/artifacts/[artifactId]/route.ts`: Implemented live Supabase persistence and storage (`research` bucket with SHA-256 checksums and version history) for projects, organization-scoped annotation/model-training tasks, intern/student dataset & artifact submissions, technical reviews, and separate Super Admin / authorized Admin usage-authorization gates (`503 SERVICE_UNAVAILABLE` when unconfigured).
- **Verified Checks (after final edits)**:
  - `pnpm.cmd typecheck`: PASS (`0` errors).
  - `pnpm.cmd lint`: PASS (`No ESLint warnings or errors`).
  - `pnpm.cmd test`: PASS (**33 files / 174 tests**).
  - `pnpm.cmd build`: PASS (**153 routes** compiled cleanly).

# Final Production Stabilization & QA · 2026-12-23

- **Baseline & Performance Fixes (on top of `dd6a722`)**:
  - `src/app/dashboard/student/learning-path/LearningPathWorkspace.tsx`: Initialized `selectedLectureId` from `?lectureId=` query parameter so `Resume learning` deep-links preselect the target unlocked lecture.
  - `src/components/dashboard/student/StudentAssessmentsHub.tsx`: Removed `activeAttempt` from `loadAll` dependencies via `activeAttemptRef` to eliminate duplicate `GET /api/v1/assignments` and `GET /api/v1/quizzes` roundtrips on quiz start/submit.
  - `src/components/dashboard/student/StudentProgressHub.tsx`: Lazy-loaded `loadOverview()` only when the `Overview` tab is active, avoiding 4 unnecessary API calls when deep-linking directly to `Academic Results`, `Certificates`, or `Portfolio`.
- **Verified Checks (after final edits)**:
  - `pnpm typecheck`: PASS (`0` errors).
  - `pnpm lint`: PASS (`No ESLint warnings or errors`).
  - `pnpm test`: PASS (**32 files / 172 tests**).
  - `node scripts/check-postgres.cjs`: PASS (all **25** migrations `001`–`025`, populated `017` upgrade, 14 protected academic functions, isolated PostgreSQL 17 restart persistence).
  - `pnpm build`: PASS (**150/150 routes** compiled cleanly).
  - `ACCOUNTIO_PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`: **13 / 13 Chrome Playwright specs PASS** across the main run (`10/13`, 3 `next dev` cold-start timeouts) and targeted rerun (`3/3` PASS), in development demo mode.
- **Hosted Status (Read-Only Check)**:
  - `https://agentic-lms-for-accountio00.vercel.app/api/v1/health` reports `backendMode: "supabase"`, `mockDataEnabled: false`, `demoAccountsEnabled: false`, `supabaseConfigured: true`, `supabaseAdminConfigured: true`, `emailConfigured: false`, `aiConfigured: false`, `qrSigningConfigured: false`, `missingRequired: ["QR_SIGNING_SECRET"]`.
  - Hosted migration `025`, Vercel env vars (`QR_SIGNING_SECRET`, `NEXT_PUBLIC_APP_URL`), Supabase Auth redirect URLs, Vercel deployment, and live 5-role hosted acceptance remain **approval-gated**.

# Student Workspace V2 Consolidation & UI/UX Modernization · 2026-12-23

- **5-Item Student Navigation (`src/components/layout/RoleNav.tsx` + `AppShell.tsx`)**: Consolidated the 18-item student sidebar into 5 primary workspaces (`Dashboard`, `My Learning`, `Assessments`, `Schedule & Attendance`, `My Progress`) with matching 5-tab mobile bottom navigation, `STUDENT_ROUTE_GROUPS` active-parent highlighting for legacy deep links, and `Notification preferences` + `Help & support` inside the profile menu.
- **Five Consolidated Student Workspaces**:
  - `Dashboard` ([page.tsx](src/app/dashboard/student/page.tsx), [DemoRoleDashboard.tsx](src/components/dashboard/DemoRoleDashboard.tsx), [StudentDashboardView.tsx](src/components/dashboard/student/StudentDashboardView.tsx)): Greeting, `Continue learning` hero card with real completion progress, `Next Class` / live QR status card, 4 clickable KPI cards, `Upcoming tasks`, and tabbed `Announcements` (detail modal) / `Upcoming classes`.
  - `My Learning` ([StudentLearningHub.tsx](src/components/dashboard/student/StudentLearningHub.tsx)): Consolidates `Lectures` (`LearningPathWorkspace`), `Resources` (`ResourcesWorkspace`), `Projects` (`GroupProjectWorkspace` + `ResearchWorkspace`), and `Discussions` (`DiscussionWorkspace`) behind permission-checked tabs.
  - `Assessments` ([StudentAssessmentsHub.tsx](src/components/dashboard/student/StudentAssessmentsHub.tsx)): Consolidates `Assignments` (split table + rubric + drag-and-drop file upload), `Quizzes` (timed quiz engine + reset requests), and `Grades & Feedback` with clickable `Pending` / `Completed` / `Average Grade` KPI cards.
  - `Schedule & Attendance` ([StudentScheduleAttendanceHub.tsx](src/components/dashboard/student/StudentScheduleAttendanceHub.tsx)): Consolidates `Timetable` (`ScheduleWorkspace` + `Attendance Summary` ring + `Recent Attendance`) and `Attendance` (`AttendanceWorkspace` QR scanner + history).
  - `My Progress` ([StudentProgressHub.tsx](src/components/dashboard/student/StudentProgressHub.tsx)): Consolidates `Overview` (course completion, attendance, average grade, module milestones, academic performance bars, certificate eligibility), `Academic Results` (`ReportsWorkspace`), `Certificates` (`CertificatesWorkspace`), and `Portfolio` (`PortfolioWorkspace`).
- **Backward Compatibility**: Preserved all existing `/dashboard/student/*` routes, APIs, and RLS/permission guards.
- **Verified Checks**: `pnpm typecheck` (0 errors), `pnpm lint` (0 warnings/errors), `pnpm test` (**32 files / 172 tests PASS**, including `student-consolidation.test.ts`), `pnpm build` (**150 routes**), and Chrome Playwright E2E journeys (demo mode).

# V4 Super Admin Stabilization & Dynamic Authorities · 2026-12-22

- **Consolidated 6-Item Super Admin Architecture**: Preserved exact 6 primary sidebar workspaces (`Dashboard`, `Users & Access`, `Academic Management`, `Research & AI`, `Reports & Certificates`, `Settings & Governance`) with `SECONDARY_ROUTE_PERMISSIONS` protecting legacy deep links.
- **Global Search Authorization (`/api/v1/search`)**: Enforced per-role, per-permission, active organization membership, course enrollment, and batch teaching scope across both `demo_mock` and `supabase` modes.
- **Complete Account Lifecycle (`src/app/api/v1/accounts/route.ts` + `UsersAccessWorkspace.tsx` + Migration `025`)**: Added `create_user` (supporting `ADMIN`, `ORGANIZATION_COORDINATOR`, `TEACHER`, `STUDENT` via secure `inviteStaff` without plaintext passwords), `edit_profile`, `change_role`, `change_organization`, `add_membership`, `remove_membership`, `archive`, `restore_archived`, `deletePreview`, and `delete_account` (requiring `confirmEmail`, `reason`, and real password `reauthPassword` verified against Supabase Auth `signInWithPassword` in `supabase` mode, with `account_deletion_jobs` durable state tracking `DB_CLEANED` -> `AUTH_DELETED` -> `COMPLETED`/`FAILED` and PII anonymization when academic history exists). Final `SUPER_ADMIN` remains protected.
- **Comprehensive Dynamic Authorities (`src/lib/rbac/permissions.ts` + `ManageAuthoritiesPanel.tsx` + `/api/v1/permissions/{overrides,roles,templates,simulate}`)**:
  - Centralized 58 registered permissions across 20 expandable categories (`User management` through `Policies and system governance`), documented in `docs/PERMISSION_TRACEABILITY_MATRIX.md`.
  - Transactional `save_user_batch` and `save_role_batch` RPCs (`super_admin_permissions`) and Supabase-persisted `permission_templates` / `permission_template_changes` (`super_admin_permission_templates`) with rollback support.
  - Updated `POST /api/v1/permissions/simulate` to evaluate `role_permission_overrides` alongside `role_permissions` in `supabase` mode and return backend-computed `impactPreview` (`newlyGranted`, `newlyRevoked`, `proposedAccessiblePages`) for `ManageAuthoritiesPanel.tsx` dry-run previews.
  - Protected owner invariants (`permissions.manage`, `policies.manage`, `settings.manage`, `system.settings.manage`) cannot be delegated or bundled into templates.
- **Verified Checks (after final edits)**:
  - `pnpm typecheck`: PASS (0 errors).
  - `pnpm lint`: PASS (`No ESLint warnings or errors`).
  - `pnpm test`: **31 files / 170 tests PASS** (includes `super-admin-consolidation.test.ts` covering search cross-org isolation, batch permission `DENY` precedence, protected owner checks, archive/restore, `reauthPassword` enforcement, `impactPreview` dry-run, and expired temporary permission rejection).
  - `pnpm build`: PASS (147 routes compiled cleanly).
  - `node scripts/check-postgres.cjs`: PASS across all 25 migrations (`001`–`025`) in isolated PostgreSQL 17, including restart persistence.
  - `ACCOUNTIO_PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`: **12 / 12 Playwright journeys PASS** in 5.9m (development demo mode).
- **Pending Hosted Operations (Approval-Gated)**:
  - Hosted deployment (`https://agentic-lms-for-accountio00.vercel.app/api/v1/health`) currently reports `backendMode: "supabase"`, `supabaseConfigured: true`, `supabaseAdminConfigured: true`, `mockDataEnabled: false`, `demoAccountsEnabled: false`, and `missingRequired: ["QR_SIGNING_SECRET"]` (alongside `emailConfigured: false`, `aiConfigured: false`).
  - Migration `025` (`supabase/migrations/20261222000025_super_admin_v4_governance.sql`) has NOT been applied remotely; hosted DB migration, Vercel `QR_SIGNING_SECRET` / `NEXT_PUBLIC_APP_URL` updates, Supabase Auth redirect URL updates for `https://agentic-lms-for-accountio00.vercel.app/`, and live 5-role hosted acceptance require explicit authorization.

# V3 preview recovery · 2026-12-22

The first protected Vercel preview, `dpl_34YVf7B8eGfqqFNtGGc5iKmyAYcR`, failed in the Next.js Google font loader. The corrected working tree on `eb950f5` adds `public/fonts/` and `src/app/fonts.css` and updates `src/app/layout.tsx`. The app now serves all 19 previously generated font subsets locally with their OFL notices, the existing fallback metrics and Latin preloads.

- TypeScript, ESLint and 165 Vitest tests across 30 files passed. An isolated production-mode build without hosted credentials generated 145 routes.
- Edge loaded the local fonts on the landing, sign-in and registration pages at 390 and 1366 px with no page errors or horizontal overflow. The credential-free build showed the configuration guard on the owner dashboard and the account directory stayed inaccessible. The accounts and demo APIs returned 403.
- The earlier five-role isolated Supabase rehearsal passed. All 12 V3 demo Edge journeys passed across the original run and focused reruns. The announcement-to-support workflow passed on the corrected build's source in 60 seconds after the earlier timeout.
- The corrected 268-file source snapshot is `346FE59FBF9431EEFBA7BBB38BDE778DEDFA4C8B9C26AD23E07BAAB4432BA96B`. The preview project uses Vercel Authentication and has no hosted database credentials in Preview. The public alias still serves the stabilization deployment. [V3 release notes](V3_RELEASE_NOTES.md).

The approved replacement preview reached READY in Vercel with no hosted Supabase credentials. Six anonymous HTTPS checks redirected to Vercel sign-in. The public alias still serves stabilization and its health endpoint returned ok. [Protected preview](https://accountio-lms-presentation-iwqmz8qvm-ashir-rehmans-projects.vercel.app) · [Deployment](https://vercel.com/ashir-rehmans-projects/accountio-lms-presentation/BZNCLHBikQ46Q6Fz5bfkBGreEyRp)

Next unfinished task is signed-in visual review in the protected preview. The five-role rehearsal used isolated Supabase. Hosted role acceptance and production rollout remain separate.

### Sign-in on the protected preview

The protected V3 preview has no Accountio database connection. Once Vercel grants access to the preview, its pages can be reviewed. Real sign-in and password reset use the [public LMS](https://accountio-lms-presentation.vercel.app/auth/signin), which returned HTTP 200 and reported Supabase configured.

The next V3 build includes a notice in place of the email, password and recovery controls when a hosted deployment lacks the public Supabase configuration. TypeScript and ESLint passed. Edge verified the notice and absence of those controls in an isolated unconfigured copy. The existing hosted preview still runs its approved snapshot.


### Real Supabase preview

The approved [V3 preview](https://accountio-lms-presentation-bzlq46bs0-ashir-rehmans-projects.vercel.app/auth/signin) reached READY as `dpl_BpqonTVX1qEtEMHH7azm86D65yF2`. The allowlisted source manifest is `D6349C9C0AC5E4B2B339746165D3FDB2D856E0772AC118AA65BD842410D441C3`. It differs from the previous preview only in the missing-configuration notice on the sign-in page.

The deployment uses the existing `accountio-lms-staging` Supabase project and Vercel Preview variables. The server keys use Vercel Secret storage. The health response, reached with an existing Vercel session, reported Supabase and its server key configured, no missing required settings, and demo accounts and mock data disabled. The signed-out LMS dashboard redirected to the real sign-in form. Anonymous requests to sign-in, the owner dashboard and health redirected to Vercel sign-in. The public stabilization release and its health check were verified separately.

Existing users can sign in on this preview. It accesses real LMS records. Owner password entry and authenticated dashboard acceptance are pending. Password recovery should use the [public LMS](https://accountio-lms-presentation.vercel.app/auth/signin) because the Supabase email redirect settings were left as configured.


# Stabilization release · 2026-12-21

GitHub main is at `161daa1592d7be01888f56e101ca6e8bea6a7def`. The approved release incorporates a local recovery fix on top of that commit. The 240-file snapshot, manifest and production rollback target are recorded in the [deployment plan](VERCEL_DEPLOYMENT_PLAN.md).

| Area | Evidence | Open work |
| --- | --- | --- |
| UI and institution workflow | Super Admin create, edit, archive and restore passed in Edge. The Admin count and directory reflected the same rows and registration showed the restored institution. Light remained the default under a dark OS preference. Explicit theme persisted. Public and Admin layouts passed at 390 px. | Broader Admin write delegation, coordinator replacement and institution reporting. |
| Account management | Scoped directory, suspension and restoration passed. The reset mail reached the isolated mail catcher and the teacher signed in with the new password. An invalid link was rejected even with an active session. | Hosted delivery, privileged session management and full profile and membership CRUD. |
| Supabase persistence | Migrations 001–024 confirmed. Local five-role rehearsal passed for enrollment, coursework, private file transfers, grading, quiz progression, attendance tokens and XLSX. Hosted 11 owner-scoped reads passed. | Hosted writes by the four remaining roles and a physical QR scan. |
| Permissions and security | Isolated PostgreSQL 17 verified grants, RLS scope, audit immutability, transactional rollback and restart persistence. Owner course denial and restoration passed. Production dependency audit found no known vulnerabilities in the attached checkpoint. | Full action coverage, permission templates, account-role lifecycle and institutional security sign-off. |
| Verification | Final TypeScript and ESLint passed. Vitest 164/164 across 30 files. Isolated production-mode build generated 143 routes, then passed the five-role Edge rehearsal. The attached checkpoint recorded 12/12 demo Edge journeys before the final recovery guard. | Fresh authenticated browser acceptance on the public release. |
| Deployment | Approved Vercel deployment `dpl_FXux5u4a6wBaoittbdZebN5VLB4q` is ready at the stable HTTPS alias. Public Edge checks passed at 1366 and 390 px. Production is in Supabase mode with demos disabled. The logged-out guards and limited institution directory passed. The runtime query returned zero errors in the post-release window. | Confirm a fresh authenticated owner session and authorized hosted writes. |

The important causes were an owner-only organization directory, no corresponding Admin count, stale UI after mutations, OS-driven legacy theme selection and recovery logic that could accept a pre-existing session while a supplied PKCE code remained unverified. The connected UI reuses existing database contracts. Other institutional features remain incomplete. [Per-role and workflow evidence](WORKFLOW_IMPLEMENTATION_MATRIX.md).

The latest local changes are in `src/app/auth/set-password/page.tsx`, `scripts/rehearse-local.cjs`, `scripts/rehearse-local.ps1` and the release documents. Earlier stabilization code is already in GitHub main. Use the [presentation walkthrough](PRESENTATION_READINESS.md) for the live and isolated demonstrations.

## Previous presentation release · 2026-12-21

This entry supersedes the earlier local-only and pending-migration checkpoints below. [Live application](https://accountio-lms-presentation.vercel.app) · [Acceptance log](LIVE_ACCEPTANCE_RESULTS.md) · [Walkthrough](PRESENTATION_SCRIPT.md) · [Local fallback](PRESENTATION_READINESS.md)

| Area | Status and evidence |
| --- | --- |
| Deployment | VERIFIED LIVE. First Vercel production release dpl_9r5G8YVxEqbwJ9Hi9oMfgQymZQkt. Base a884728ab341d944bce196742f2d148c83c96fe1 plus local application changes, [snapshot 7C4815DEE279](VERCEL_DEPLOYMENT_PLAN.md). No GitHub push or Vercel Git integration. |
| Supabase | VERIFIED LIVE. On accountio-lms-staging, production branch, the encrypted 017 recovery copy was checked first. Only 018–024 applied. All 24 versions match, none pending. Directory restrictions, selected grants and RLS, append-only audit, seven private buckets and eleven owner-scoped reads passed. [Recovery scope](DEPLOYMENT_ROLLBACK.md) excludes managed schemas and objects. |
| Auth and site | VERIFIED LIVE for public pages at 390 and 1366 px, health, disabled demos and unauthenticated rejection. The approved Site URL and five exact redirects were confirmed after publication. Email verification remains on. Active owner and existing organization retained. A fresh owner browser session on the deployed alias still requires confirmation. |
| Five roles | VERIFIED LOCALLY. Separate authenticated Edge sessions exercised permission denial and restore, onboarding, teaching, enrollment, private files, submission, grading, quiz unlock after refresh, QR token, duplicate prevention, coordinator XLSX content and sign-out. This combines UI and API checks. Phone scan and hosted role writes remain untested. |
| Quality | 162/162 Vitest tests in 30 files, TypeScript, lint, PostgreSQL and Next production builds passed. 142 generated entries. All 12 development Edge journeys passed across runs after selector, timing and network issues. See [test details](LIVE_ACCEPTANCE_RESULTS.md). |
| Teaching pack | Eight authored lessons, starter, CSV, assignment, rubric, quiz and a 48-session [course outline](../curriculum/ai-ml/README.md). Later lessons are outlines. No remote curriculum import. |
| Institutional launch | BLOCKED. See [gaps](PRODUCTION_GAP_ANALYSIS.md). No new hosted test accounts, teaching records, invitations or paid service purchases. |

## Changed files in this release

- `supabase/migrations/20261220000024_owner_academic_permissions.sql`, `scripts/check-postgres.cjs` and `scripts/verify-supabase-security.cjs` cover academic overrides, upgrade checks and hosted read-only verification.
- Under `src/app/api/v1` the auth/session, permissions/overrides, assignments and resources route files use verified permissions and hosted upload bounds. See [API matrix](API_IMPLEMENTATION_MATRIX.md).
- Under `src/app/dashboard` the super-admin permissions page and AcademicPermissions, teacher assignments page and TeacherAssignments, student assignments page and shared ResourcesWorkspace preserve the existing interface and use the connected paths.
- `src/lib/env.ts`, `src/lib/supabase/{academic,client,server}.ts`, `src/lib/upload-limits.ts`, `src/middleware.ts`, `next.config.ts`, `.gitignore` and `.vercelignore` handle hosted settings, cookie behavior, limits and release exclusions.
- `scripts/rehearse-local.{ps1,cjs}`, `curriculum/ai-ml/`, `tests/integration/presentation-supabase.test.ts` and the assignment-workflow, discussions and portfolio-review Edge tests provide reproduction and regressions. Local rehearsal scripts, tests, curriculum and docs are outside the deployment snapshot.
- Updated this log, [production readiness](PRODUCTION_READINESS.md), [backend plan](BACKEND_COMPLETION_PLAN.md), [Supabase setup](SUPABASE_SETUP.md) and [Vercel checklist](VERCEL_ENVIRONMENT_CHECKLIST.md) alongside the guides above.

## Resume here

Verify the owner in a private browser on the stable HTTPS alias, refresh and open Organizations. Next obtain four confirmed inboxes and specific approval for hosted identities and teaching records. Continue from the [backend plan](BACKEND_COMPLETION_PLAN.md). Do not repeat migrations or owner provisioning. Docker rehearsal data remains on the laptop. The temporary rehearsal Next server was stopped.

---

## Historical evidence

# Local academic backend checkpoint · 2026-12-20

The branch began clean on main at 8993cae1e866b2a0894d6279b16883fecb9f6894, matching origin/main when inspected. The Accountio V2 layout and 96 page files are preserved. There are now 46 API and callback handlers, up from 45. [API matrix](API_IMPLEMENTATION_MATRIX.md) records the operation-level split. [Gap analysis](PRODUCTION_GAP_ANALYSIS.md) counts database behaviors separately from hosted acceptance.

**Release blocked.** Hosted history was previously confirmed through migration 017. Six additional local migrations, 018–023, are required for this code. No new hosted migration, invitation, account, email, owner change, import, deployment or push was performed. Do not run this academic revision against the hosted 017 schema expecting the new routes to work. Missing functions fail closed.

## What changed

The previous version relied on demo storage for primary learning, schedules, attendance management, files, coursework, quizzes and reports. Course assignment and course ownership also needed separate rules. The updated handlers use the existing server session and scoped PostgreSQL functions. Demo mode stays separate.

- Added institution ownership, independent copies, authorization checks, instructor boundaries, publication snapshots, search, archive, restore, curriculum updates, roster changes and dashboard scope. Added an applicant reply flow and a server-side denied-roadmap redirect.
- Connected recurring classes and change review, QR sessions, attendance corrections, enrollment-specific roadmap access and prerequisites. Added private learning resources, upload reservations, version metadata and access-checked downloads.
- Connected assignment drafts, publication, rubric grading, private draft grades, revisions, versioned submissions, review notifications and archival. Added a competing-submission check with two connections.
- Connected question banks, quiz drafts, availability, publication, archive, timers, autosave, grading, attempt limits, reset approval and progression. A mandatory quiz in one batch leaves another cohort's roadmap unaffected.
- Added enrollment-scoped report previews, options and CSV/XLSX downloads. The UI shows authorization history, which records permission to export. It cannot confirm a file was saved. Active enrollment reports are limited to 100 preview rows and 5,000 exported rows. No job queue or persistent export objects yet.
- Added transactional academic audit events and rollback tests. See [course ownership](COURSE_OWNERSHIP.md) and [migration review, risks and recovery](BACKEND_COMPLETION_PLAN.md).

## Verification

| Check | Result |
| --- | --- |
| Before edits | 136 Vitest tests across 25 files |
| Local unit, demo integration and mocked contracts | 156/156 Vitest tests across 29 files including resource, assignment, quiz and report API contracts. The mocked clients do not verify hosted services. |
| TypeScript, Next lint, production build | Passed with local binaries. No lint warnings or errors. Next completed 142/142 generation steps. |
| Isolated PostgreSQL 17 | All 23 migrations loaded from scratch with synthetic Auth and Storage tables. Role isolation, published teacher content, approval replay, denial expiry, concurrent submissions, deadlines, grade visibility, manual review, scoped totals, audit rollback, restart and reconnect passed. |
| Edge development demo | First full run 8/12. Protected route redirect, portfolio, quiz and role login failed during that run. Added a server-side route guard. The timed-out journeys passed on focused retries. The quiz progression journey passed again after the final UI changes. All 12 distinct journeys passed across runs, including the new course journey. A single clean 12/12 run after all changes remains outstanding. |
| Local Supabase | Docker daemon unavailable. Actual GoTrue, PostgREST, Storage, captured mail and connected browser acceptance were not run. |
| Hosted | No new hosted verification. Prior owner sign-in and organization creation are the live baseline. |
| Dry run | 414 local records, 179 scanned files, zero relationship errors and zero missing references. None of the scanned files matched store references. Reconcile before migration. No data uploaded. |

## Resume here

Start with certificate eligibility in `src/app/api/v1/certificates/route.ts` and `src/lib/certificates/eligibility.ts`. Calculate completion from current enrollment, published coursework, grades, policy thresholds, quiz results and attendance. Validate in the isolated two-school harness before adding issuance and private distribution. Keep prior attempts and certificates intact. The remaining certificate steps, report jobs, permission editors, research, supporting modules, provider integrations and full-stack checks are tracked in the linked gap analysis. The six-file review packet is a proposal only. Separate approval is needed for any remote change.

### Files changed in this local checkpoint

<details>
<summary>Source, database, tests and documentation</summary>

```text
docs/API_IMPLEMENTATION_MATRIX.md
docs/BACKEND_COMPLETION_PLAN.md
docs/COURSE_OWNERSHIP.md
docs/DATABASE_SCHEMA.md
docs/DATA_MIGRATION_PLAN.md
docs/IMPLEMENTATION_STATUS.md
docs/PRODUCTION_GAP_ANALYSIS.md
docs/PRODUCTION_READINESS.md
docs/REQUIREMENTS_TRACEABILITY.md
docs/RLS_POLICIES.md
docs/SUPABASE_SETUP.md
docs/WORKFLOW_IMPLEMENTATION_MATRIX.md
scripts/check-postgres.cjs
src/app/api/v1/application/route.ts
src/app/api/v1/approvals/route.ts
src/app/api/v1/assignments/route.ts
src/app/api/v1/attendance/qr/route.ts
src/app/api/v1/attendance/route.ts
src/app/api/v1/auth/register/route.ts
src/app/api/v1/batches/route.ts
src/app/api/v1/courses/route.ts
src/app/api/v1/curriculum/route.ts
src/app/api/v1/enrollments/route.ts
src/app/api/v1/learning-path/route.ts
src/app/api/v1/policies/route.ts
src/app/api/v1/quizzes/route.ts
src/app/api/v1/reports/route.ts
src/app/api/v1/resources/route.ts
src/app/api/v1/schedules/route.ts
src/app/auth/status/ApplicationReply.tsx
src/app/auth/status/page.tsx
src/app/dashboard/admin/action-center/ActionCenter.tsx
src/app/dashboard/admin/page.tsx
src/app/dashboard/shared/AttendanceWorkspace.tsx
src/app/dashboard/shared/ReportsWorkspace.tsx
src/app/dashboard/shared/ResourcesWorkspace.tsx
src/app/dashboard/student/assignments/page.tsx
src/app/dashboard/student/learning-path/LearningPathWorkspace.tsx
src/app/dashboard/student/learning-path/page.tsx
src/app/dashboard/student/page.tsx
src/app/dashboard/student/quizzes/page.tsx
src/app/dashboard/teacher/assignments/TeacherAssignments.tsx
src/app/dashboard/teacher/attendance/lcd/AttendancePresentation.tsx
src/app/dashboard/teacher/page.tsx
src/app/dashboard/teacher/quizzes/page.tsx
src/components/dashboard/BatchManager.tsx
src/components/dashboard/CourseManager.tsx
src/components/dashboard/CurriculumEditor.tsx
src/components/dashboard/EnrollmentManager.tsx
src/components/dashboard/RoleReportsPage.tsx
src/components/layout/RoleNav.tsx
src/lib/academic-files.ts
src/lib/audit/logger.ts
src/lib/auth/session.ts
src/lib/supabase/academic.ts
supabase/migrations/20261220000018_academic_ownership_and_operations.sql
supabase/migrations/20261220000019_timetable_and_attendance.sql
supabase/migrations/20261220000020_private_learning_resources.sql
supabase/migrations/20261220000021_assignments_and_submissions.sql
supabase/migrations/20261220000022_quiz_workflow.sql
supabase/migrations/20261220000023_scoped_academic_reports.sql
tests/e2e/course-curriculum.spec.ts
tests/integration/academic-course-demo.test.ts
tests/integration/assignments-supabase.test.ts
tests/integration/courses-supabase.test.ts
tests/integration/qr-supabase.test.ts
tests/integration/quizzes-supabase.test.ts
tests/integration/reports-supabase.test.ts
tests/integration/resources-supabase.test.ts
```

</details>

## Earlier checkpoints

## UI/UX modernization milestone — 2026-12-20

Completed the Accountio V2 UI/UX redesign across the existing application (`D:\NEW_LMS`), preserving all Next.js 15 App Router contracts, TypeScript types, RBAC permission checks, policy engine resolution, demo persistence, and Supabase server isolation boundaries.

- **Design System & Components:** Established semantic CSS custom properties (`#EA5003` Accountio orange, `#F8F9FB` light canvas, `#111113` dark canvas, `tabular-nums`, `--ease-accountio` motion tokens, `prefers-reduced-motion` and `.reduce-motion` support) in `src/app/globals.css`, anti-flash theme initialization in `src/app/layout.tsx`, SVG brand favicon (`src/app/icon.svg`), reusable UI primitives (`Card`, `StatusBadge`, `KpiCard`, `PageHeader`, `SectionHeader`, `AlertBanner`, `ProgressBar`, `ProgressRing`, `EmptyState`, `SkeletonBlock`), accessible focus-managed modals (`Dialog`, `ConfirmDialog`, `PromptDialog`) replacing native `window.confirm`/`window.prompt`, `Accordion`/`TabList`, and Recharts components (`EnrollmentTrendChart`, `WeeklyBarChart`).
- **Public & Auth Flows:** Redesigned `/` (`src/app/page.tsx`, `LandingInteractive.tsx`) with sticky navbar, approved `public/images/hero-students.jpg` split hero, programs, 7-step journey, AI Munshi & OfficeSight showcases, university collaboration section, inline `/api/v1/certificates/verify` widget, and FAQ accordion. Upgraded `/verify`, `/portfolio/[studentId]`, `/auth/signin`, `/auth/register`, `/auth/set-password`, `/auth/status`, and shared `AuthSplitShell.tsx`.
- **Global Shell & All Five Workspaces (`96` Pages):** Upgraded `AppShell.tsx`, `RoleNav.tsx`, `FloatingAgentPanel.tsx` (with collapsible sidebar, `Ctrl+K`/`⌘K` search palette, notifications popover, theme toggle, mobile drawer, and sticky mobile bottom navigation bar), both `DemoRoleDashboard.tsx` and the five Supabase server dashboards, and all shared governance, academic, assessment, attendance, research, certificate, report, collaboration, and settings workspaces—including a new `/dashboard/teacher/attendance/lcd/[sessionId]` route and removing a duplicate learning resources block on student assignments.
- **Verification After Final Code Edit:** `pnpm typecheck` (`tsc --noEmit`) passed with 0 errors; `pnpm lint` (`next lint`) passed with 0 warnings/errors; `pnpm test` (`vitest run`) passed all 136 tests across 25 files; `pnpm build` (`next build`) generated all 141 route entries cleanly; and `ACCOUNTIO_PLAYWRIGHT_CHANNEL=msedge pnpm test:e2e` passed all 11 Playwright E2E journeys cleanly (`tests/e2e/certificate-correction.spec.ts` and `tests/e2e/quiz-progression.spec.ts` updated for the new modal dialog buttons). Multi-viewport responsive checks captured 25 screenshots in `docs/ui-screenshots/` across `1440px`, `1366px`, `1024px`, `768px`, `390px`, and `360px` with `0px` horizontal overflow and zero uncaught page errors. Notice: one transient 404 resource log was observed during screenshot capture, and Supabase live acceptance / automated `@axe-core/playwright` audits remain open. See [UI Implementation Status](UI_IMPLEMENTATION_STATUS.md), [UI Test Results](UI_TEST_RESULTS.md), [UI Route Inventory](UI_ROUTE_INVENTORY.md), and [Design System](DESIGN_SYSTEM.md).

## Focused course backend milestone — 2026-12-19

Supabase-mode `/api/v1/courses` now creates global course masters for Super Admin and platform-wide Accountio Admin accounts with effective `courses.create` permission; lists nonarchived courses by role and live assignment, enrollment, or batch organization scope; updates details; and publishes or archives authorized courses. Students see only published courses with active enrollment. Teachers can change a course only with an active assignment, the required effective permission, and assignments covering every batch of that shared course. Scoped Admins cannot mutate a global course master because `courses` has no organization ownership column. All Supabase-mode reads and writes use the database and fail closed on query errors; they do not fall back to demo data. Course create, edit, publish, and archive call the existing audit logger.

Changed files in this milestone: `src/app/api/v1/courses/route.ts`, `tests/integration/courses-supabase.test.ts`, and this status file. Focused verification: 33/33 tests passed across the Supabase course and existing demo course integration files; `tsc --noEmit` passed. No full browser suite, build, remote migration, live course record, or deployment was run. Database persistence and live role behavior have code and mocked repository coverage, but have not been exercised against the linked Supabase project. Audit writes remain best effort in the existing logger rather than transactionally coupled to course writes.

Next unfinished task: add an organization-owned course relationship and migration, then connect scoped Admin and assigned Teacher course editing and course-specific curriculum operations without allowing a change to affect another institution's batches. Review and test that migration locally before requesting separate remote approval. The current production course editor remains incomplete for organization-scoped Admins and some teacher scenarios.

## Current verification checkpoint — 2026-12-19

The full 24-file local Vitest suite now passes all 129 tests. TypeScript and compatibility-mode ESLint pass. The Next.js 15.5.29 production build passes. The full Edge suite passed 11/11 against the final upgraded dependencies. `pnpm audit --audit-level moderate` reports no known findings after removing `xlsx`, replacing its demo CSV/XLSX writer with the existing ZIP library, updating Zod and Vitest, and pinning patched PostCSS. A fresh isolated PostgreSQL run loaded all 17 migrations and passed directory, restricted grants, audit DML, owner reservation, coordinator scope, signup/approval rollback and tenant checks. A verified-TLS, read-only check of `accountio-lms-staging` confirmed 17 migrations, the active owner linkage, selected schema/grants, audit protection, Auth health and confidential directory-column denial. The QR signing secret is now present only in ignored `.env.local` as 64 hex characters; its value is not documented. This does not establish the complete live classroom workflow: the main attendance and schedule APIs still return 501 in Supabase mode.

The Supabase QR route now checks active student role and enrollment, signed session and batch scope, teacher assignment for token issuance, token validity, duplicate check-in and database errors. Focused tests pass. Role dashboard reads now distinguish unavailable data from actual zero counts; unsupported policy, AI and attendance claims were removed or labeled. The production policy route returns 503 when Supabase is unconfigured instead of returning fabricated defaults. See [Workflow Implementation Matrix](WORKFLOW_IMPLEMENTATION_MATRIX.md) for each production workflow and evidence limit. No new remote record, invitation, migration or deployment was made in this checkpoint. One approved non-account email delivery test to a proposed plus-address had not arrived when the owner checked; no remote test account was created.

Final local production-mode smoke: `/api/v1/health` returned `environment=production`, `backendMode=supabase`, Supabase/admin/QR configured, and mock/demo flags both `false`; `/api/v1/demo/session` returned `enabled=false` and an empty account list. The QR secret was absent from `.next/static` client assets. Email and AI are unconfigured. The temporary local server was stopped after the checks, and ports 3000 and 3100 are free.

## Prior live integration checkpoint — 2026-12-19

The approved Super Admin account signs in through Supabase Auth. In the confirmed project `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`), all 17 migrations are applied. The owner used the Super Admin Organizations page to create exactly one authorized test institution: `Accountio LMS Integration Test` (`ALMSTEST26`, `INSTITUTE`, `Test City`). The application returned HTTP 201; a verified-TLS database query found exactly one matching active organization and one `ORGANIZATION_CREATED` audit event by the owner. The browser listed it as `Institutions (1)` after a safe server restart. No coordinator invitation or other live write was made.

The Supabase-mode server returned the organization via its public directory without contact email; anonymous private listing returned 401. Mock accounts and data were disabled. An isolated PostgreSQL check passed duplicate-code rejection, unauthorized coordinator-creation denial and coordinator scope boundaries. These local checks do not replace live multi-user RLS acceptance. A Super Admin-only, on-demand recent-account directory now supports account lookup; it excludes the protected owner and does not invite anyone. The browser showed no other manageable accounts, consistent with the current single-owner state. Admin exact-email lookup and suspend/restore now check each target active organization against the Admin's effective permission before returning account details or calling the account RPC; a focused test covers explicit cross-organization denial.

Verification for this checkpoint: TypeScript, compatibility-mode ESLint and 119 Vitest tests across 22 files passed. The full Edge suite passed 9/11 initially; the certificate journey used a stale assertion despite a successful approval, and a five-role demo request had one local connection reset. After correcting the assertion, both targeted journeys passed (2/2); the whole suite was not rerun. The final Next.js production build passed with 141 app paths in its manifest. The final local health response reported Supabase mode, mock and demo flags off, and `QR_SIGNING_SECRET` missing. No deployment or data import occurred. The remaining academic, storage, research, AI and reporting Supabase repositories, five-role live acceptance, MFA and broader tenant-isolation tests are open. Historical checkpoints below preserve their original observations and may describe states that have since changed.

## Historical owner status — 2026-12-18

The approved initial invitation was accepted. Verified-TLS read-only checks show the Auth user email confirmed, the application profile verified and active, and the Super Admin role effective. A real authenticated `/api/v1/auth/session` request and `/dashboard/super-admin` response were observed on the local Supabase-mode server. The owner confirmed the Super Admin dashboard opens. Demo sign-in is blocked. No live organization test record or extra invitation was created. Earlier checkpoints below describe prior states.

Local browser acceptance was interrupted by two simultaneous `next dev` processes sharing `.next`, which caused missing generated assets and intermittent 500 responses. The duplicate port-3001 server was stopped and the port-3000 server restarted with a clean cache. The `/dashboard` role redirect, direct password-recovery destination and an extension-related hydration warning were corrected. A fresh owner browser sign-in is pending user confirmation.

A subsequent sign-in failure showed one Supabase auth cookie present on the request while `getUser()` returned a retryable fetch error. The server now retries that transient Auth request once. The sign-in page retries session verification twice and does not discard a valid browser session when verification is temporarily unavailable. An isolated Auth API probe succeeded. TypeScript and 116 tests across 22 files pass after these changes. A later real sign-in returned 200 for session and Super Admin dashboard, which the owner confirmed opens. The pasted browser error stack contains only a browser extension's `installHook.js`; the owner confirmed the dashboard opens without it in an InPrivate window. A read-only live preflight confirmed the active owner has `organizations.manage` and the proposed test organization does not exist. Its creation awaits final approval because the linked branch is labeled production.

## Historical invitation checkpoint — 2026-12-18

The approved initial owner invitation was sent once to the mailbox configured in `.env.local`. Verified-TLS checks show one sent reservation linked to one Auth user, profile and Super Admin role. The account is still unconfirmed and has never signed in, so `active_lms_role` returns false. The hosted Auth allowlist now permits the two local setup paths. The default Invite email is used because template customization was denied by the Free-tier project. The app is running in Supabase mode at `http://localhost:3000`; core schema is ready and demo login is blocked. TypeScript and all 116 Vitest tests pass after the invitation URL change. Real owner dashboard access, live permissions and live organization creation await email acceptance and user login.

## Owner activation checkpoint — 2026-12-18

Live Supabase migration history confirms 17 applied. A read-only database/API check with the published Supabase CA and certificate verification enabled passed. No owner reservation, pending owner invitation or active owner exists. The local app returned backendMode `supabase`, core schema ready, mock data disabled, demo accounts disabled and 403 for demo sign-in. Missing owner email confirmation, name and app URL block the approved invitation. Real owner login, live owner permissions and live organization workflow remain unverified. An authorized organization creation test passed in isolated PostgreSQL only.

## Live migration 017 verification — 2026-12-18

Approved migration 017 was applied to `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`), linked branch `production`. Read-only remote history confirms 001–017. Read-only PostgreSQL and Auth API checks passed for the new schema, effective directory grants, denied confidential organization columns, restricted invitation and account-management functions, audit append-only privileges and trigger, Auth health, and the public directory. No owner account was invited. Production readiness remains open. Earlier migration-017-pending references below are historical.

## Secure Supabase integration checkpoint — 2026-12-18

Migration 017 is prepared locally and remains unapplied to the linked project. An isolated PostgreSQL 17 run loaded migrations 001–017 and passed the database security/workflow checks in `scripts/check-postgres.cjs`. TypeScript, compatibility-mode ESLint, all 116 Vitest tests in 22 files, the Next.js build with 139 generated pages/routes, and all 11 local Edge Playwright journeys passed. These browser journeys used the development demo store. Supabase mode now includes registration, scoped approval, invitation recovery, organization access, account suspension, settings, announcements and support workflows. Existing demo workflows remain available in explicit development demo mode. Real owner login, target-specific RLS verification, private storage, academic operations and production acceptance remain unverified. The earlier ~75% frontend/mock estimate is retained as an estimate, not a new measured percentage.

# Accountio Agentic LMS — Implementation Status

Tracks actual implementation against the approved master plan. The master execution roadmap and feature/workflow estimate are separate: percentages are planning estimates, not verification results, and frontend completion is not production readiness.

**Current frontend/mock estimate: ~75% (planning estimate).** Latest local verification passed TypeScript, compatibility-mode ESLint, all 115 unit/integration tests across 22 files, and a Next.js production build generating 138 routes. Earlier Edge journeys passed five-role sign-in, assignment submission/grading, announcement-to-course with scoped support, and settings persistence/sign-out. After the notification UI update, a focused inbox journey passed through read confirmation and course navigation; the latest expanded support rerun stalled while the support queue remained loading. Full approved browser acceptance remains incomplete. The earlier intermittent development CSS compiler error was not reproduced in the latest build or settings journey. User-run Supabase CLI output reports migrations 001–016 applied to `accountio-lms-staging`, whose linked branch is labeled `production`. Migration 017 is the only local migration still pending; it has not been applied remotely.

## Approved Master Execution Roadmap

| Phase | Estimate | Current evidence and remaining exit conditions |
| --- | ---: | --- |
| 1 · Existing project reconciliation | 98% | Approved requirements, project boundaries, and route/page inventory are recorded in the repository. The traceability and role matrices are being reconciled to the present code; complete user acceptance remains. |
| 2 · Frontend and local workflows | ~75% | Persistent mock workflows cover portfolios, course discussions, group projects, scoped announcements/support, certificate correction/reissue, role workspaces and self-service settings. Action-level UI alignment, optional finance, broader academic CRUD, and production integrations remain. |
| 3 · Frontend acceptance | 82% | TypeScript, compatibility-mode ESLint and 115 unit/integration tests pass. Earlier Edge journeys passed five-role sign-in, assignment submission/rubric grading, announcement/support and settings. The latest focused inbox journey passed notification read confirmation and course navigation; a broader rerun stalled on the loading support queue. The earlier CSS compiler error did not recur in the latest build or settings journey. Most approved journeys remain untested in a browser. |
| 4 · Database preparation | 82% | User-run CLI output reports migrations 001–016 applied to the linked project. The current local dry run showed migration 017 as the only pending change. The linked branch is labeled `production`; SQL grants/RPC effects and RLS behavior still require target-specific review and verification. |
| 5 · Supabase integration | 10% (local slice) | `.env.local` has Supabase API credentials and database URL values; secrets were not copied into docs. Auto mode therefore selects Supabase in development. Auth/session/callback/signout and a Super Admin organization/coordinator service path are implemented locally. Live workflow activation is blocked on migration 017 and safe owner-account provisioning; the remote path has not been exercised end to end. Other LMS modules remain on demo services. |
| 6 · Data migration | 0% | No data or files have been imported; target environment and migration approval are prerequisites. |
| 7 · Production services | 0% | Real email, Realtime, AI providers and background jobs are not connected. |
| 8 · Security and quality | 28% | API role/scope checks and automated tests exist; full threat review, RLS, rate limiting, accessibility, performance, and security verification remain. |
| 9 · Deployment infrastructure | 15% | Health endpoint and environment separation scaffolding exist; CI, Docker/hosting artifacts, monitoring, backups and recovery validation remain. |
| 10 · Staging deployment | 0% | Not deployed; no hosting provider or staging services are configured. |
| 11 · Production launch | 0% | Not authorized or verified. |

Do not average these phases into a production-completion percentage. Frontend/mock, backend integration, migration, security, staging and production each have separate gates.

## Frontend and Workflow Feature Estimate

Weights represent an estimate of the effort needed to reach the product vision, and sum to 100%. Phase completion percentages are planning estimates based on the files and status notes inspected so far; they are not test or live-database results. A phase counts as complete only when its exit condition is met.

| Phase | Weight | Est. complete | Scope and exit condition | Current status |
| --- | ---: | ---: | --- | --- |
| 01 · Foundation & schema | 6% | 100% | Repository structure, design system, normalized schema and versioned migrations exist; architecture and setup docs match the code. | Implemented; SQL execution and live schema parity are not verified |
| 02 · Authentication & onboarding | 6% | 68% | Real sign-in, registration, verification, organization/teacher/student applications and approval lifecycle work end to end with server-enforced roles. | Role-selected login and Teacher/Student public signup are implemented; live email verification and full Supabase application lifecycle remain |
| 03 · RBAC, policy & action center | 5% | 90% | Permission grants and denials, scoped checks, policy changes, simulator and approvals are operable in UI and enforced by APIs/DB. | User/role overrides include expiry enforcement; templates support impact preview, application and conflict-safe audited rollback; workspace preview is read-only; named role lifecycle, assignment schedules, expiry, revoke, archive/restore and impact previews work in demo. Dashboard navigation uses effective permissions and APIs enforce protected actions; full control-by-control UI synchronization and live DB enforcement remain. |
| 04 · Development demo mode | 9% | 92% | Without Supabase, users can enter all five roles, use the linked dashboard pages, perform supported mock operations, and see an explicit simulated-data label; production always rejects mock sessions. | All 15 named demo credentials work. Local JSON store v17 preserves existing records and includes certificate correction/reissue fields; all five roles have settings routes. Broader browser walkthrough and production services remain. |
| 05 · Academic management | 14% | 80% | Manage organizations, courses/versions, curriculum, lectures/resources, batches, teacher assignments, enrollments, calendar and schedules through scoped CRUD workflows. | Organization, course, curriculum, batch and enrollment workflows exist. Role-scoped schedules share attendance records and include week/month calendar grids. Resources include private files, external HTTP(S) links, text notes, versions, publication and archive/restore. Broader academic CRUD, deadline aggregation, and production storage mapping remain. |
| 06 · Assignments, quizzes & progression | 15% | 54% | Create and submit assignments, grade with rubrics, author/attempt quizzes, handle reset and recovery requests, and enforce sequential access including direct API/file access. | Teacher/student assignment drafts, rubric grading, quiz recovery/review/scoring and reset requests work. Students now have an enrolled-course roadmap, lecture content view, policy lock reasons and server-checked activity completion. Edge verifies a required quiz changes the next lecture from locked to unlocked; broader progression and recovery acceptance remain. |
| 07 · QR attendance | 8% | 66% | Teachers start/manage a rotating QR session and students scan/check in; duplicate, expired, unauthorized and closed-session scans are rejected; scoped records update live. | Persistent demo sessions connect teacher controls, LCD QR, camera/code check-in, attendance history, scoped organization monitoring, audited corrections, and scheduled-class handoff. Browser verification, exports, approval-based corrections and live backend remain. |
| 08 · Analytics, reports & exports | 8% | 55% | Each role generates scoped, real PDF/XLSX/CSV/ZIP files, tracks jobs and downloads through authorized expiring links. | Role-specific report centers preview and export persisted mock student, attendance, assignment, quiz, progress, and certificate records. CSV/XLSX/PDF/ZIP downloads and export history/audit work; downloadable expiring job links and broader analytics remain |
| 09 · Certificates | 7% | 90% | Eligibility, preparation, Accountio approval/issuance, organization allocation/distribution, correction/reissue/revocation, PDF download and public verification work in the local demo workflow. | Policy-driven eligibility is recalculated through preparation. Student correction requests, scoped approval, linked replacement preparation/issuance and invalidation of the superseded certificate now have integration and Edge coverage. Branded production templates, live Supabase and wider acceptance remain. |
| 10 · Agentic AI & research | 8% | 62% | Role assistants use permission-checked simulated conversations, persistent histories, attachment references, and confirmation-gated draft previews; research projects include tasks, contributions, reviews, versions and private demo artifacts. Real model execution and research data/commercial-governance workflows remain. | Demo experiences are connected for all five roles. No external AI, autonomous official-record mutation, or live Supabase research storage is enabled. |
| 11 · Supporting modules & complete navigation | 6% | 80% | Approved announcements, notifications, support, portfolios, groups/discussions and optional finance features work to agreed scope; visible navigation reaches functional actions. | Portfolio review, discussions, group projects and all-role account settings have connected local workflows. Notifications also have a server-side Supabase GET/PATCH path, covered by mocked repository tests but not live-verified. Optional finance, profile photo/private storage, complete locale translation and action-control synchronization remain. |
| 12 · Verification, staging & operations | 8% | 82% | Frontend verification and automated role journeys pass; deployment readiness is documented. Backend, staging, backup and recovery are separate later work. | Current TypeScript, compatibility-mode ESLint, 115 unit/integration tests and 138-route production build pass. Earlier Edge checks passed five-role sign-in, assignment workflow, announcement/support and settings; the focused notification inbox journey also passes. The latest broader support rerun stalled on the loading queue. SQL/RLS acceptance, live backend, staging, backups and recovery remain unverified. |
| **Total** | **100%** | **~75% weighted** | **Remaining estimated frontend/mock effort: ~25%.** | Planning estimate only; local demo workflows do not establish live-backend or production readiness. |

## Progress by delivery dimension

These are separate planning estimates; none should be read as a live-backend readiness or production security claim.

| Dimension | Estimate | Basis |
| --- | ---: | --- |
| UI coverage | ~90% | 93 page files cover public/auth and five role workspaces, including portfolios, discussions, group projects and all-role settings. Optional finance, photo uploads, complete localized UI and broad product acceptance remain. |
| Mock workflow coverage | ~89% | Persistent demo workflows cover academics, assessments, progression, QR attendance, exports, certificate correction/reissue, governance, research, simulated AI, schedules/resources, collaboration, announcements, notification preferences/read state, support and profile preferences. Some broader academic operations and optional finance remain. |
| Governance workflow completion | ~84% | Named role lifecycle, organization-scoped assignment previews, scheduled/expiring grants, revoke, archive/restore, role history, temporary overrides, templates, impact/rollback and read-only workspace preview work in the demo layer. Dashboard navigation is filtered by effective permissions and API actions are server checked; full action-control synchronization and production integration remain. |
| Certificate workflow completion | ~90% | Eligibility is policy-driven and recalculated at admin preparation; issuance, allocation, release, correction request/review/reissue, download, verification and revocation exist. Branded production templates and expanded acceptance remain. |
| Scheduling workflow completion | ~78% | Shared scheduled-class records support recurring classes, teacher/batch/room conflict checks, scoped role lists, reschedule approvals, cancellations, attendance handoff, Asia/Karachi date handling, and navigable week/month grids. Assignment deadline aggregation and browser acceptance remain. |
| Resource workflow completion | ~78% | Scoped private local file upload/download/preview, versioning, publication, archive/restore, plus HTTP(S) link and text-note resources are implemented. Production storage mapping and additional format previews remain. |
| Research workflow completion | ~63% | Role-scoped project/task access, student contribution versions, artifact upload/download, technical review, usage authorization, and audit trails use persistent demo state. Production storage/DB integration and extended research governance remain. |
| Simulated AI workflow completion | ~60% | All five roles have persistent simulated conversations, scoped summaries, metadata-only attachment references and approval-gated draft previews. Provider integration, real attachment retrieval/indexing and tool execution remain. |
| Browser acceptance | 10 journeys passed in the last complete suite | Edge covers five-role sign-in, explicit-denial navigation and schedule-action cases, announcement-to-support, assignment creation/submission/rubric grading, required-quiz progression, discussion moderation, group-project submission/grading, portfolio review, certificate correction/reissue and settings persistence/sign-out. This milestone reran announcement/support and settings successfully; a full approved-journey denominator is not yet defined. |
| Overall frontend scope | ~75% weighted | Roadmap weights include schema, security foundation and verification as well as UI and workflow delivery. This estimate excludes live production gates. |
| Future backend integration readiness | ~40% planning estimate | Sixteen migration files and role-aware service boundaries exist; the offline v17 import dry run has zero failures across 77 relationship rules and seven domain-check categories, and zero missing files. The user reran the push successfully and CLI output shows migrations 001–016 applied. Full schema/RLS verification and resource-model parity remain incomplete. The app's domain APIs still use demo services. |

### Phase order and dependencies

This weighted table is the frontend feature workstream, not the approved master execution roadmap above. Remaining connected work includes broad action-level UI governance, full acceptance of research/AI and academic workflows, optional finance and accessibility/localization completion. Edge is available and ten representative browser journeys passed; most product acceptance scenarios are not yet covered. Supabase domain integration, complete SQL/RLS validation, production services, staging and release remain later gated phases and require explicit authorization where stated in the master plan.

### Demo-mode progress detail

| Area | Status | Notes |
| --- | --- | --- |
| Sign-in selector | **Implemented** | Uses the existing demo session endpoint and requires both demo flags; five roles are selectable. |
| Five role dashboards | **Implemented (overview)** | Mock sessions render role-specific summaries from the local persistent store without calling Supabase. |
| Demo operations | **Partially Implemented** | Approvals, policy changes, permission simulation and per-user allow/deny/inherit overrides, course/curriculum/batch creation, lecture publishing, and student enrollment work in persistent mock state. Teacher/Student demo applications enter the approval queue. Other nested workflows remain. |
| Persistence | **PERSISTENCE_VERIFIED (local server store)** | Version 17 JSON persistence under ignored `.data/`; additive migrations retain existing entities, backfill settings for 92 existing users and initialize certificate correction/reissue fields. Learning, research and portfolio artifacts use project-local `.data/` subfolders. This does not claim browser-local or production persistence. |
| Governance | **PARTIALLY_FUNCTIONAL** | User/role overrides and templates support scoped allow/deny/inherit, expiry, impact preview, rollback, history and audit. Named custom roles add persistent CRUD/duplicate/archive/restore, assignment preview, organization scope, scheduled start/expiry and revoke. Broad action coverage and production DB integration remain. |
| Assignments | **PARTIALLY_FUNCTIONAL** | Teacher page saves/edits/publishes drafts, attaches reference files, configures criteria-based rubrics, and publishes grades or revisions. Students download resources, save/resume draft versions, see rubric feedback, and submit versioned work. APIs enforce enrollment, lecture access, upload policy, deadline, resubmission and rubric totals. Group assignments, analytics and broader academic acceptance remain. |
| Quizzes | **PARTIALLY_FUNCTIONAL** | Teachers manage seven question types with search/edit/duplicate/archive, publish quizzes, and score written/coding responses. Students start, autosave, resume, navigate and submit attempts; objective scoring, pending-review confidentiality, final scores and feedback work. Time limits are checked on the server and reset requests enter the approval queue. Edge verifies a required quiz unlocks the next lecture. Import, draft wizard/randomization, reviewer UI for analytics and broader recovery cases remain. |
| Verification | **LOCAL_CHECKS_PASSED; LIVE_BACKEND_UNVERIFIED** | TypeScript and compatibility-mode ESLint pass; all 115 unit/integration tests pass across 22 files; production build generated 138 routes. Earlier Edge checks passed five-role sign-in, assignment submission/grading, announcement/support and settings. The latest focused inbox journey passed notification read confirmation and course navigation; a broader support rerun stalled at the loading queue. The earlier dev CSS error was not reproduced in the latest build or settings journey. Migration 017 remains unapplied; user CLI output confirms 001–016 applied. Schema/RLS and remote workflows are not verified. |

### Latest milestone — Supabase notification slice and browser acceptance (2026-12-14)

- Added a Supabase-backed GET/PATCH path to `/api/v1/notifications`. The server-only service client reads only the signed-in recipient's notifications and preferences, preserves security notices when optional categories are disabled, limits list size, accepts only same-origin relative action paths, and restricts read updates by both notification ID and recipient ID. The persistent demo path remains available.
- Added mocked Supabase repository tests for recipient isolation, preference behavior, unsafe action URLs and owner-only read updates. These tests exercise route logic without connecting to the remote project; the path depends on migration 017's service-role table grants and has not been live-verified.
- The app shell now waits for the first notification fetch before enabling its bell. After marking an item read, it navigates to the validated internal action path. A focused Edge journey passed teacher announcement → student notification read update → linked course roadmap. A separate expanded announcement/support rerun reached support but stalled with the support list still loading after switching roles; that broader journey is not counted as passed in the latest run.
- Notification read state now changes locally only after the API confirms the write. Failed read updates keep the item unread, show a retry message, and temporarily disable duplicate updates.
- Updated the browser journeys to wait for their actual form controls and cold development-server route loads. The settings journey now verifies settings persistence after reload and demo sign-out; the earlier CSS hot-reload error was not reproduced in the latest production build or settings journey.
- Tightened migration 017's local security-definer function search paths to `pg_catalog, public, pg_temp`. The migration remains unapplied and awaits exact-target approval.
- Verification on this milestone: all 115 unit/integration tests across 22 files passed; TypeScript and compatibility-mode ESLint passed; `next build` passed and generated 138 routes; the focused notification inbox Edge journey passed; the settings journey had passed in a prior targeted run. The latest broader announcement/support rerun did not complete because the support queue remained in its loading state. No remote database write, owner invitation, data import or deployment was performed.

### Previous milestone — First Supabase-backed identity and organization slice (2026-12-14)

- Added Supabase Auth session loading, callback handling, password setup, and signout. The local sign-in page uses Supabase Auth when backend mode resolves to Supabase; development demo mode remains explicit and unavailable in production.
- Connected Super Admin organization listing/create/update to Supabase queries and guarded transactional RPCs. Added organization coordinator invitation through Supabase Auth plus an organization-scoped role/membership provisioning RPC. The local demo implementation remains available for browser development.
- Reworked the initial Super Admin provisioning script to invite by email, require a matching `SUPER_ADMIN_EMAIL_CONFIRMATION`, and never create or store a password. It has not been run and no invitation has been sent because mailbox ownership has not been confirmed.
- Added local migration 017. It grants the Supabase API roles the SQL privileges needed for these endpoints, configures future service-role table/sequence grants, and adds four security-definer RPCs for organization create/update, initial Super Admin bootstrap, and coordinator provisioning. RPC execution is restricted to `service_role`, and business actor/permission checks are enforced inside the functions.
- The remote Supabase REST API is reachable, but a read-only table query returned SQLSTATE `42501` before migration 017. A linked-project `db push --dry-run --remote` showed only migration 017 pending. Applying it was rejected by the automatic review because the target project branch is labeled `production` and the migration changes SQL grants and authorization boundaries. **Migration 017 has not been applied; no remote data or schema was changed by this agent.**
- `.env.local` contains the Supabase URL, publishable key, server secret, and Postgres URL values and is ignored by Git. Values are intentionally omitted here. `ACCOUNTIO_BACKEND_MODE=auto` selects Supabase when credentials are present; no owner name/email confirmation values are configured.
- Auth redirect URLs still need to be allowlisted in Supabase, including the local callback `http://localhost:3000/auth/callback` and the actual application origin callback. SMTP/provider delivery and owner/coordinator email acceptance have not been tested.
- At that milestone, TypeScript passed (`tsc --noEmit --incremental false`), all 113 unit/integration tests passed (21 files), compatibility-mode ESLint passed, and `next build` generated 138 routes. Targeted Edge sign-in for all five roles and the assignment workflow passed. Announcement notification delivery and settings browser acceptance were still open then; the dev server intermittently reported `Module not found: Can't resolve './&'` from `src/app/globals.css` during hot reload. The newer milestone above records current outcomes.

### Previous milestone — Credential-driven Supabase setup

- Added `ACCOUNTIO_BACKEND_MODE=auto`: with no Supabase API credentials, development retains the local demo; once any Supabase API credential is entered, Supabase mode is selected. Partial configuration does not silently fall back to demo, and production always selects Supabase.
- Added `/api/v1/health/supabase` as a read-only development check for REST API reachability and four core tables. It returns no credential values or records, performs no writes, and is unavailable in production.
- Initially added Supabase API credential fields to ignored `.env.local` and `.env.example`, plus transaction- and session-pooler URL templates as `DATABASE_URL` and `DIRECT_URL`. The supplied Postgres URI was not assigned to `SUPABASE_JWKS_URL`; that setting is not used by this repository.
- Documented credential entry, mode selection, connection checking, and the separate approval-gated database migration steps.
- At that milestone, verification was 104 unit/integration tests across 20 files, a 134-route build and a five-role Edge sign-in journey with blank credentials. Current counts and actual environment state are recorded in the 2026-12-14 milestone above.

### Latest migration status — all 16 migrations applied

- The user-run CLI push targeted project accountio-lms-staging, branch production. The initial push failed on an unescaped apostrophe in migration 015; after the local SQL fix, the user reran the push and CLI output confirms migrations 015–016 applied successfully.
- Corrected all six references in migration 014 to check `public.batch_organizations`, which is the organization-to-batch join table in migration 003. A local search confirms migration 014 no longer refers to `organization_ids`.
- The user-provided `npx supabase migration list --remote` output earlier confirmed 001–014 applied; the subsequent dry run listed only 015 and 016, and the successful push output confirms both were applied. No schema objects or RLS behavior have been independently queried.
- The successful CLI push is user-reported; no remote command was run by this agent. No local PostgreSQL validation or live schema/RLS inspection has been performed.

### Previous milestone — Assignment and quiz progression acceptance, certificate correction/reissue and migration readiness

- Added the missing certificate correction lifecycle to the persistent demo workflow: learners request changes to permitted snapshot fields; Admin review is organization-scoped; Super Admin can prepare and issue a replacement linked to the original.
- The original certificate remains valid until the replacement is issued. Issuance then revokes the superseded certificate, and public verification rejects its code while accepting the replacement. Each transition records an audit event.
- Added integration coverage for role denial and the complete correction → approval → replacement → verification path, plus an Edge journey across Student, Admin and Super Admin.
- Added an Edge workflow that creates and publishes a rubric assignment as a teacher, uploads/submits the required student file, grades by rubric as the assigned teacher, then signs back in as the student to verify the saved grade and feedback.
- Added an Edge workflow that publishes a mandatory lecture quiz, confirms the next lecture is locked beforehand, submits a passing student attempt, and verifies the next lecture unlocks through the learning-path API.
- Upgraded the existing local demo store additively from v16 to v17, retaining 92 users, 92 settings and existing demo records while adding an empty correction collection and nullable `reissuedFromId` values to older certificates.
- Updated the offline migration dry-run checker to include v17 certificate correction/reissue entities and relationships. Current run: `READY_FOR_TARGET_REVIEW`, zero failures across 77 relationship rules and seven domain-check categories, 92 files, and no missing references; three duplicate SHA-256 groups remain for review. No SQL execution, database connection, import, storage upload or snapshot occurred.
- Verification on the application changes: 98 unit/integration tests across 19 files, TypeScript, compatibility-mode ESLint, 133-route Next.js production build and all ten Microsoft Edge journeys passed. The SQL migrations remain unapplied and unvalidated against PostgreSQL.

### Previous milestone — Permission-aware actions, self-service settings and migration preparation

- Added a role-scoped Profile & Settings page for Super Admin, Admin, Organization Coordinator, Teacher and Student. Users can update their own display name, phone, biography, appearance, locale preference, accessibility preferences and optional notification choices; verified identity, role and organization fields remain read-only.
- Notification preferences now filter optional categories in the inbox while account-security notices remain visible. The saved simulated-email choice does not send email. Avatar upload, full translation, MFA/password changes and the Supabase settings repository remain unavailable and are labeled as such.
- Added `/api/v1/settings` with self-only reads/writes, strict field validation, non-sensitive audit metadata and explicit rejection in Supabase mode until its repository is connected. The v16 store migration additively backfilled 92 existing accounts; no demo data was reset.
- Added migration 016 for profile metadata, user preferences, optional notification settings, owner-only RLS and a guard against self-editing verified identity or authority fields. The user-run CLI output confirms migrations 001–016 have been applied to the remote project; schema/RLS acceptance remains outstanding.
- Discussion GET responses now include scoped `canReply` and `canReport` capabilities per topic/reply, and the UI hides actions when those capabilities are false. Portfolio GET responses include each entry's course-scoped `canManage` capability and only list manageable courses in the create form. Both APIs retain server-side checks.
- The dashboard shell now fails closed for permission-tagged navigation when the session permission request fails, and Student Roadmap and Reports navigation declare their required permission keys. Regression tests cover explicit discussion and portfolio denials.
- Schedule responses now include each assigned teacher's `canStartAttendance` decision, combining assignment scope with `attendance.start`; the timetable only shows Start attendance when that decision allows it. Integration coverage verifies the action disappears under explicit denial while schedule management remains allowed.
- Added a browser acceptance case that grants an explicit `courses.read` denial, verifies the Student Roadmap link is hidden, and confirms direct navigation returns to the Student dashboard. The same journey denies `attendance.start` to a teacher, creates a scheduled class, and verifies its Start attendance action stays hidden. The five-role login journey resets its isolated Playwright demo store, selects each role's matching account, verifies the redirect and authenticated session role, and clears the demo cookie between role changes. The complete seven-journey Edge suite passed after this isolation fix.
- Admin course, batch and enrollment panels now wait for the respective API to confirm capabilities before rendering creation controls. The course catalog returns `canPublish` separately from `canCreate`, so a user who can create courses but cannot publish does not see Publish/Archive buttons.
- Verification: 97 unit/integration tests across 19 files, TypeScript, compatibility-mode ESLint, a 133-route Next.js production build, and all seven Microsoft Edge journeys passed. The offline data dry run is `READY_FOR_TARGET_REVIEW`: 92 users, 92 settings rows, zero relationship/domain failures, 65 files and zero missing references; three duplicate SHA-256 groups remain in its warnings.
- Database execution blocker: `psql` and Supabase CLI are unavailable; Docker is installed but its engine is unavailable. No live Supabase connection, SQL execution, import, storage upload or deployment was attempted.

### Previous milestone — Announcements, notifications and support conversations

- Added demo-only role-scoped announcements for platform managers, organization coordinators and assigned teachers. Managers can draft, publish, schedule and archive notices; teachers can publish to their assigned active batches.
- Publishing targets active, verified users in the selected organization/course/batch and creates in-app notifications. Batch/course notifications for students open the related enrolled course in the learning roadmap. Repeated publication and scheduled delivery are idempotent.
- Added an owned notification inbox with read/read-all actions, a header notification dropdown, scoped support ticket creation, ticket history, staff assignment, status/priority management and threaded replies. Server APIs enforce requester, assignee, permission and organization scope.
- Added all-five-role announcement, notification and support pages/navigation plus the student roadmap query selection used by course links. This milestone is historical; the store was version 16 at that point and is now version 17. The current verification record is above.
- At that milestone, 75 unit/integration tests and two Playwright Edge journeys passed. Live Supabase, external notification delivery, staging and deployment remained out of scope.

### Previous milestone — Read-only workspace preview and current-route access mapping

- Added a Super Admin-only demo API and permission-center action to preview a selected account's role workspace. It returns scoped aggregate metrics and accessible route labels without creating a delegated login or impersonated session.
- The preview is read-only: it does not mutate account/session state, exposes no consequential controls, and reports `impersonatesAccount: false` and `consequentialActionsEnabled: false`.
- Updated the permission simulator route map to use current role page paths and the actual Organization approval dashboard anchor. Stale URLs such as `/dashboard/student/courses` and `/dashboard/organization/approvals` were removed.
- Added integration coverage for student workspace scope, exclusion of other role routes, no persistence/audit mutation, and denial to non-Super-Admin accounts.
- Verification: 59 unit/integration tests across 11 test files pass; TypeScript and compatibility-mode ESLint pass; `next build` succeeds and generates 88 routes. Playwright discovers the five-role login test; browser execution remains blocked by missing browser binaries/cache.

### Previous milestone — Research, simulated AI, calendar and resource connections

- Added role-scoped research APIs and workspaces for Super Admin, Admin, Organization Coordinator, Teacher and Student. Projects connect to tasks, student contributions with version history, artifact upload/download, technical reviews, usage authorization/revocation, and audit events in the persistent demo store.
- Added simulated AI workspaces for all five roles with persistent conversation history, role-limited summaries, attachment references that do not read file contents, and human-confirmed draft previews. A preview is recorded as `DRAFT_SAVED`; it never executes a tool or changes an official academic or governance record.
- Added the persistent “Ask AI Munshi” corner panel across the app shell, with sign-in guidance for public users and links to the role-specific full workspace.
- Added Asia/Karachi-aware week and month timetable grids over the same scheduled-class records used by attendance. Added navigation and focused date-boundary unit coverage.
- Extended learning resources to support private files, HTTP(S) links and text notes, including scoped create/edit/read/publish/archive/restore behavior. URL values reject non-HTTP(S) schemes and embedded credentials; non-file entries do not expose download routes.
- Bumped the local persistent demo store to version 9 and added safe defaults for prior resource records and older AI preview statuses. Added migration 009 for research tasks/assignments/contribution versions plus research/AI RLS and private artifact access policies. The SQL is prepared only; it has not been applied or validated against Supabase.
- Evidence-based schema gap: local `learning_resources` now models versioned FILE/URL/NOTE items and course/module/week/lecture/assignment attachment, while the production SQL currently has lecture-centric `lecture_resources` without equivalent note bodies, unified resource versions, or full local attachment scope. Map this model before integration.
- Verification at this milestone: 57 unit/integration tests passed across 11 test files; TypeScript and compatibility-mode ESLint passed; `next build` generated 87 routes; Playwright discovered one five-role login test. Browser execution remains blocked because Edge/Chrome/Chromium and a cached Playwright browser are absent. No live Supabase, external AI, deployment, or browser E2E was run.

### Previous milestone — Permission templates, impact preview and rollback

- Added persistent Super Admin role permission templates with organization scope, individual `ALLOW`/`DENY`/`INHERIT` rules, create/edit/archive, and API validation. Owner-role templates are rejected; protected Super Admin permission invariants remain intact.
- Impact preview compares effective permissions for every matching account without mutating the store. The workspace shows account counts and per-user permission changes before application.
- Applying a template stores a before/after change set, role permission history and an audit event. Rollback restores the earlier scoped rules while retaining history; it rejects duplicate rollbacks and refuses to overwrite a newer change to the same permission keys.
- Added a Super Admin templates workspace linked from governance navigation. All actions remain local demo operations and use the existing role permission evaluator.
- Bumped the persistent demo-store schema from version 5 to 6 and added migration defaults for templates and change sets; regression coverage now checks legacy migration to version 6.
- Verification after these changes: TypeScript passed; compatibility-mode ESLint passed with no findings (the existing `.eslintrc` emits a deprecation notice under ESLint 9); all 45 tests across 8 files passed; the Next.js 15 production build generated 75 routes; Playwright discovered the five-role login test. No browser E2E was run because no browser is installed. Live Supabase, migration, staging and deployment remain unverified.

### Previous milestone — Certificate eligibility, schedules and learning resources

- Certificate eligibility now reads active enrollment, lecture progression, mandatory assignments and grades, required quizzes, attendance, marks and the centralized policy values. Students and the other roles can inspect scoped eligibility and its blocker reasons; teachers can recommend eligible learners, and administrators refresh eligibility when preparing a certificate. The existing issuance, allocation, release, download, verification and revocation flow remains in place. Authorized academic exceptions do not bypass account or enrollment hard blockers.
- Added role-scoped schedules for Super Admin, Admin, Organization Coordinator, Teacher and Student, based on the same scheduled-class records consumed by attendance. Admins create, edit, cancel and review reschedule requests; teachers see assigned classes, start attendance and request changes; students/coordinators see their scoped schedules. Weekly recurrence, teacher/batch/room conflicts, notification/audit events and `Asia/Karachi` time display are covered. Dedicated weekly/monthly calendar grids, deadline aggregation and a complete browser journey remain.
- Added private local learning resource management for course, module, week, lecture and assignment files: upload, download, safe inline preview, description/category/search, content/extension checks, policy-derived file limits, version replacement, publication, archive and restore. Random storage keys are used; private file keys and uploader IDs are omitted from API responses. Student access checks publication, enrollment, batch membership and sequential lecture unlock, including direct download requests. Python/notebook files are never executed.
- Learning files are written beneath ignored project-local `.data/resources/`; this is persistent demo storage, not Supabase Storage. Research-task attachments, external links, text-note resources and broader file preview support remain.
- At that milestone, the demo-store schema version was 5 and migrated earlier stores. The current version is 6 after the governance template addition below.
- Verification on this milestone: TypeScript passed; ESLint passed in compatibility mode for the repository's `.eslintrc` (no findings); all 42 tests across 8 files passed; Next.js 15 production build generated 73 routes. Playwright browser E2E, live Supabase, staging and production operations were not exercised.

### Previous milestone — Connected academic assessment workflows

- Teachers can save, reopen, edit and publish assignments, attach reference files, and set late-submission/resubmission controls.
- Students can download published assignment resources, save and resume file drafts, then submit versioned work.
- `assignment.max_upload_mb` is resolved by the centralized policy engine for the academic scope, with a 10 MB development default and a 25 MB server-side ceiling. Assignment file size, type, due date, enrollment and lecture unlock checks run on the API.
- Regression integration journeys cover assignment draft visibility/publish, student draft persistence, submission version preservation and grading; question edit/duplicate/archive and hidden archived records are covered.
- Teachers can manage scoped questions across seven types. Written quiz answers remain ungraded until an authorized teacher publishes criterion scores and feedback.
- Student quiz answers autosave and restore after refresh; the API enforces attempt limits and timer expiry while keeping unreviewed marks hidden.

### Previous milestone — Student sequential learning workspace

- Added a student learning-path screen that lists only the signed-in student's active enrolled courses and published curriculum, with module grouping, completion progress, lesson content, required assessment counts, and the evaluator's exact lock reasons.
- The student overview now selects its roadmap course from that student's active enrollments instead of showing the platform's first published course.
- Lecture shortcuts open assignment and quiz workspaces filtered to the selected course and lecture; an in-progress quiz resumes only when it matches that context.
- Added a mock API that requires the student role and the `courses.read` permission, scopes GET results to active enrollments, and checks enrollment, publication, and calculated unlock state again before recording lecture activity completion. Completion is idempotent and audited in the persistent demo store.
- Added the `courses.read` permission to the development student role. Supabase mode remains intentionally unsupported for this frontend-first workflow.
- Added integration coverage for enrolled roadmap visibility, completion persistence, and direct API rejection for a locked lecture. All 36 unit/integration tests passed, TypeScript passed, and the Next.js build passed after the change.

### Previous milestone — Role-scoped demo attendance

- Teachers can start a session for an assigned scheduled class; duration, QR rotation, and late-grace settings come from effective policies. Teachers can close their session and open a projector-ready LCD view without student names.
- The LCD rotates signed QR tokens; students can use camera scanning where `BarcodeDetector` is available or enter the displayed demo code. Both paths enforce active account, session state, active enrollment, and one check-in per student/session.
- Students can review their schedule and personal records. Organization Coordinators see records for their own organization. Admin workspaces can review sessions and make reasoned corrections when permission allows; changes are audited.
- All attendance data is labeled simulated. The demo HMAC secret is local-only and does not attest to physical presence or provide a production security guarantee.
- Added integration coverage for session creation, policy values, signed QR check-in, duplicate rejection, inactive-account denial, and closed-session denial. All 37 tests, TypeScript, targeted ESLint compatibility mode, and the Next.js production build passed.

### Previous milestone — Scoped reports and file exports

- Added role-specific report pages for Super Admin, Admin, Organization Coordinator, Teacher and Student with persisted demo-data previews and filters for course, batch, learner and applicable date ranges.
- Added scoped CSV, XLSX, PDF and ZIP generation for student, attendance, assignment, quiz-attempt, progression and certificate reports. ZIP bundles include CSV, XLSX, PDF and a demo manifest.
- Export jobs persist in the development store and are listed with expiry metadata; every export is audited and marked simulated. Downloads are returned immediately by the API; asynchronous workers and separate expiring download links are not implemented.
- Server-side role boundaries restrict student reports to the signed-in student's records. Integration coverage checks that a student cannot query another student's progress rows.
- Verification: TypeScript passed, all 39 tests across 8 files passed, and Next.js production build passed with all five report routes. No live Supabase data or browser E2E was exercised.

### Previous milestone — Certificate preparation and distribution

- Added role-specific certificate views: Admin prepares eligible records, only the Super Admin issues and allocates them, the matching Organization Coordinator releases allocated certificates, and learners can download only certificates released to them.
- Added audited demo API transitions for `ELIGIBLE → PREPARED → ISSUED → ALLOCATED → DISTRIBUTED`, plus reason-required Super Admin revocation. Public verification reads mock records when development mock mode is enabled and marks only active issued states valid.
- Certificate PDFs include a visible demonstration watermark and contain no student email or grade data. Download access is session-scoped and only available for distributed, non-revoked records.
- Integration coverage walks preparation, issue, allocation, institution release, learner PDF download, public verification and revocation. All 39 tests across 8 files passed; TypeScript passed; Next.js production build generated all role certificate routes. Automatic eligibility calculation, correction workflow, branded production templates, live Supabase, and browser E2E remain.

### Previous milestone — Institution management

- Added Super Admin organization management for creating institutions, normalizing unique short codes/slugs, editing status/name/type/city through the API, and suspending/reactivating institutions in the demo workspace.
- Public signup organization options use only active institutions in demo mode. A suspended institution's demo membership is reported as suspended and its role permissions are denied; reactivation restores the underlying demo user status.
- Creation and edits are audited. Organization management is explicitly a persistent local demo workflow; live Supabase organization mutations are not enabled.
- Integration coverage checks creation, duplicate rejection, unauthorized role denial, active organization selection, suspension/permission denial, and reactivation. At that milestone, 40 tests across 8 files passed. Current verification is recorded in the milestone above; browser E2E and live Supabase remain unverified.

### Academic workflow status by delivery layer

| Module | UI | Mock API | Persistence | Permission enforcement | Unit/integration tests | Browser tests | Remaining |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Assignments | Teacher draft/edit/publish and grading queue; student resources, draft/resume, submit and history | Create/edit/publish, draft/submit, grade/revision, upload/deadline/resubmission validation | Persistent assignment, reference file and versioned submission records in local demo store | Role checks, teacher-to-batch checks, enrollment, organization scope, lecture unlock and policy size limit | Create/publish, draft visibility/resume, submit, grade, and persistence covered in academic integration suite | Edge creates/publishes, uploads/submits, rubric-grades and verifies returned feedback across the teacher/student accounts | Group assignments, analytics and broader academic acceptance |
| Question bank and quizzes | Question create/edit/search/duplicate/archive and quiz builder; student quiz instructions, attempt and result; teacher written-response review | Question CRUD subset, quiz publish, start/answer-save/resume/submit, objective scoring, teacher review, reset and approval handoff | Questions, quizzes, attempts and reset requests in persistent local demo store | Teacher course/batch scope, student enrollment, answer-key privacy, attempt limits, and reviewer role/batch checks | Question lifecycle, attempt recovery, objective scoring, subjective grade visibility and reviewer authorization covered; more policy/reset edge cases remain | Edge creates a required lecture quiz, records a passing student attempt, and verifies the next lecture unlocks | Question import, full quiz draft wizard, randomization, robust timeout recovery and broader recovery acceptance |
| Schedules | Five role pages; Admin create/edit/cancel/review; Teacher start attendance/request changes; week/month calendar grids | Shared scheduled-class records; recurrence, conflict detection, reschedule workflow, notifications, audit and Asia/Karachi date handling | Local persistent scheduled classes and reschedule requests | Role-scoped APIs; organization, teacher, batch, classroom and attendance relationships checked | Recurrence, conflicts, role scope, reschedule approval, per-class `attendance.start` capability, and calendar date boundaries covered | Explicit-denial browser journey creates a scheduled class and verifies Start attendance is hidden when denied | Assignment/quiz deadline aggregation, reschedule learner alerts, full schedule browser acceptance |
| Learning resources | Five role pages; files, URL links and text notes; search, preview/download, replacement/version, publish/archive/restore | Scoped private upload/download/preview and URL/note CRUD, with role, organization, enrollment, publication, assignment and sequential lecture checks | Files beneath ignored `.data/resources/`; metadata and versions in local persistent store | Random storage keys; URL scheme validation; scoped APIs; direct-download lock checks; Python/notebooks are never executed | File and resource URL/note create/edit, invalid scheme, publication and student visibility checks in academic integration suite | Resource journey not covered by the ten passing browser journeys | Production private storage and normalized schema mapping, additional preview formats, browser acceptance |
| Research | Five role pages for projects, tasks, contributions, reviews, usage authorization | Role-scoped project/task/contribution/review/usage actions plus private artifact routes | Persistent demo tasks, versioned contributions, reviews, authorization records and local private artifact files | Research permissions, organization/project/task scope, contributor ownership, reviewer access and audit | `research-workflow.test.ts` covers task/contribution/artifact/review/authorization cases | Research journey not covered by the ten passing browser journeys | Supabase migration validation, legal/commercial governance, expanded role journey |
| Simulated AI | Five role-specific AI pages plus the persistent app-corner panel | Permission-checked summaries/messages, scoped history, attachment references, gated draft preview | Persistent demo AI sessions/messages/tool preview records | Session role and permission checks; no raw attachment content or autonomous official-record mutation | `agent-workspace.test.ts` covers role scope/history and preview confirmation | AI journey not covered by the ten passing browser journeys | Actual provider, retrieval/indexing, controlled tool execution, AI safety evaluation, browser acceptance |

### Previous milestone — Persistent demo accounts and user access overrides

- The development store writes version 5 JSON atomically under `.data/`, migrates earlier data versions, reloads from disk, flushes on process exit, and resets to the seeded state through the development demo reset flow. Production code paths do not read or write this store.
- All 15 requested role-specific demo credential pairs are exposed only while development demo/mock flags are enabled. Sign-in supports quick login, account selection, credential copying, and data reset.
- Super Admin can set per-user and role-wide `ALLOW`, explicit `DENY`, or `INHERIT` for a permission key, optionally scoped to an organization and optionally expiring within 30 days. Updates require a reason, persist in permission history and audit logs, and role changes affect all matching user authorization subjects. Super Admin owner accounts are protected.
- The auth session now reports effective permissions. Relevant sidebar links are filtered and direct restricted dashboard pages return users to their role workspace; mock APIs continue to enforce permissions server-side.
- At this earlier milestone, templates, impact preview, rollback and workspace preview had not yet been added. They are implemented in later milestones above. Remaining governance gaps are named custom-role lifecycle, complete UI action synchronization, and browser end-to-end journeys.

## Current User-Specified Frontend Scope

The frontend remains primarily a local demonstration, with a limited live Supabase slice. Supabase Auth, the real Super Admin session, organization creation/listing, and selected account and notification APIs are active against the linked project. All 17 migrations are applied, and the approved `ALMSTEST26` organization persists in Supabase. Most academic, attendance, quiz, certificate, research, report, storage, AI and email workflows still use demo services or lack full live acceptance. The supplied dashboard references use a consistent light shell across all five roles, and the shared shell has been aligned to that direction.

## External Assets and Remaining Acceptance Work

1. **Brand Logo Assets**: Standalone `accountiologowithwhitedots.webp` and `appicon(1).png` were referenced in the prompt text but not included in the uploaded image attachments (only the 7 UI screenshots were uploaded). Drop them into `references/branding/` and `public/brand/` to replace the matching SVG logo mark.
2. **Live integrations**: Supabase credentials are configured in ignored `.env.local`; migration 017, owner mailbox confirmation, Auth redirect configuration, and end-to-end remote acceptance remain pending. Real email, AI, storage mapping, staging and deployment are not complete.
3. **Browser E2E coverage**: Microsoft Edge is available. Five-role sign-in, assignment, announcement/support, and settings journeys have passed in targeted runs. The prior CSS hot-reload error was not reproduced in the latest build or settings journey. The full approved product acceptance set remains incomplete; the last complete ten-journey suite predates the current backend changes.
