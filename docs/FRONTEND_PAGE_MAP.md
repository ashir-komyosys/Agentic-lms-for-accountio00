# Frontend page and API map

Inventory of the current local demonstration routes. All role pages are session guarded and use persistent demo data unless explicitly marked. The root app shell also renders the persistent “Ask AI Munshi” corner action; it sends public users to sign-in and uses the selected role's simulated assistant after login.

**Inventory checked 2026-12-13:** 93 `page.tsx` files, 40 `route.ts` API handlers, 16 prepared SQL migrations, and 133 Next.js routes in the production build. “Demo” indicates local mock persistence, not production integration.

## Page routes

| Area | Routes | What is present |
| --- | --- | --- |
| Public and auth | `/`, `/verify`, `/auth/signin`, `/auth/register`, `/auth/status` | Landing page, demo role sign-in, Teacher/Student self-registration, account status and certificate verification. |
| Super Admin | `/dashboard/super-admin`, `/dashboard/super-admin/organizations`, `/dashboard/super-admin/permissions`, `/dashboard/super-admin/permissions/roles`, `/dashboard/super-admin/permissions/templates`, `/dashboard/super-admin/policies`, `/dashboard/super-admin/attendance`, `/dashboard/super-admin/certificates`, `/dashboard/super-admin/reports`, `/dashboard/super-admin/schedules`, `/dashboard/super-admin/resources`, `/dashboard/super-admin/research`, `/dashboard/super-admin/ai`, `/dashboard/super-admin/announcements`, `/dashboard/super-admin/notifications`, `/dashboard/super-admin/support`, `/dashboard/super-admin/portfolio`, `/dashboard/super-admin/discussions`, `/dashboard/super-admin/group-projects`, `/dashboard/super-admin/settings` | Platform overview, governance, academic oversight, portfolios, discussions, group projects, research, simulated AI, notifications, support and self-service settings. |
| Admin | `/dashboard/admin` and 15 supporting routes: `action-center`, `attendance`, `certificates`, `reports`, `schedules`, `resources`, `research`, `ai`, `announcements`, `notifications`, `support`, `portfolio`, `discussions`, `group-projects`, `settings` | Operations, approvals, academic/attendance/certificate/report/schedule/resource workspaces, portfolio review, discussions, group projects, research, simulated assistant, notifications, support and settings. |
| Organization Coordinator | `/dashboard/organization` and 14 supporting routes: `attendance`, `certificates`, `reports`, `schedules`, `resources`, `research`, `ai`, `announcements`, `notifications`, `support`, `portfolio`, `discussions`, `group-projects`, `settings` | Organization-scoped operations, portfolio review, discussions, group projects, announcements, notifications, ticket queue and self-service settings. |
| Teacher | `/dashboard/teacher` and 17 supporting routes: `assignments`, `quizzes`, `attendance`, `attendance/lcd`, `certificates`, `reports`, `schedules`, `resources`, `research`, `ai`, `announcements`, `notifications`, `support`, `portfolio`, `discussions`, `group-projects`, `settings` | Teaching, assignment authoring/grading, quiz authoring/review, QR attendance/LCD, certificates/reports/schedules/resources, portfolio review, discussions, group projects, research, simulated assistant, announcements, support and settings. |
| Student | `/dashboard/student` and 17 supporting routes: `learning-path`, `assignments`, `quizzes`, `attendance`, `certificates`, `reports`, `schedules`, `resources`, `research`, `ai`, `announcements`, `notifications`, `support`, `portfolio`, `discussions`, `group-projects`, `settings` | Learning roadmap, assignments/quizzes, personal attendance/certificates/reports/schedule/resources, research, portfolio, discussions, group projects, simulated assistant, announcements, notifications, support and settings. |

The five role workspaces contain 87 pages, including the five role dashboards. Six other pages serve public/auth and portfolio verification. `/dashboard/teacher/attendance/lcd` is a projector page with no student names. The research and AI interfaces use demo-only data/provider simulation.

## API routes

| Domain | Route(s) | Current purpose |
| --- | --- | --- |
| System/auth/demo | `/api/v1/health`, `/api/v1/auth/session`, `/api/v1/auth/register`, `/api/v1/demo/session` | Health, role-aware session, demo registration and credentials/state helpers. |
| Organizations and approvals | `/api/v1/organizations`, `/api/v1/approvals` | Organization operations and approval queues/decisions. |
| RBAC and policies | `/api/v1/permissions/overrides`, `/api/v1/permissions/roles`, `/api/v1/permissions/custom-roles`, `/api/v1/permissions/simulate`, `/api/v1/permissions/templates`, `/api/v1/permissions/workspace-preview`, `/api/v1/policies`, `/api/v1/policies/resolve` | Super Admin governance, named role definitions and scheduled/revocable scoped assignments, permission simulation, templates/change sets, non-impersonating read-only workspace preview and effective policy resolution. Custom-role writes remain demo-only. |
| Academics and progression | `/api/v1/courses`, `/api/v1/curriculum`, `/api/v1/batches`, `/api/v1/enrollments`, `/api/v1/learning-path`, `/api/v1/schedules` | Course/curriculum/batch/enrollment operations, student progression and timetables. |
| Assessments | `/api/v1/assignments`, `/api/v1/quizzes` | Assignment, submission, grading, question, quiz, attempt and recovery workflows. |
| Schedule/attendance | `/api/v1/schedules`, `/api/v1/attendance`, `/api/v1/attendance/qr` | Timetable changes, class schedules, QR sessions and check-in. |
| Resources/exports | `/api/v1/resources`, `/api/v1/reports` | Private local file plus URL/note resource workflows, reports and exports. |
| Certificates | `/api/v1/certificates`, `/api/v1/certificates/verify` | Eligibility/lifecycle and public verification. |
| Research/assistant | `/api/v1/research`, `/api/v1/research/artifacts/[artifactId]`, `/api/v1/agents` | Research tasks/contributions/reviews/authorization/private artifacts and role-scoped simulated AI. |
| Portfolios, discussions and group work | `/api/v1/portfolio`, `/api/v1/portfolio/artifacts`, `/api/v1/portfolio/artifacts/[artifactId]`, `/api/v1/discussions`, `/api/v1/group-projects` | Private student portfolio drafts/artifacts and approval, moderated course discussions, team allocation/tasks/contributions, group submission, grading and individual marks. |
| Announcements, notifications, support and settings | `/api/v1/announcements`, `/api/v1/notifications`, `/api/v1/support`, `/api/v1/settings` | Scoped announcements, recipient-owned inbox/read state and optional preference filtering, scoped ticket threads, and self-owned profile/preferences. Account security notices are not user-filterable. |

API methods and permission keys are defined in each handler. Protected API calls perform server-side role/permission checks; UI visibility alone is not the authorization boundary. Some routes include Supabase-oriented scaffolding, but the newly connected research, assistant, resource and schedule flows are not proof of production DB/storage integration.

## Current gaps

- The local `learning_resources` persistence model includes versioned FILE/URL/NOTE resources. The SQL `lecture_resources` table does not yet match this generalized content/version model.
- Named custom roles now have a persistent demo lifecycle, assignment/access previews, organization-bound assignments, optional start/expiry, revoke, archive/restore, audit history, and a Super Admin workspace. Custom roles remain overlays on the existing primary role. Supabase CRUD and action-level permission synchronization remain incomplete.
- Announcements, notification inbox/read state and ticket conversations now persist in the local demo store. Announcement/support APIs include audience and tenant checks; migrations 011–012 prepare matching production schema/RLS but have not been executed. There is no email/realtime delivery.
- Action-level UI synchronization, optional finance, profile photo upload, full locale translation, and async export workers remain partial or absent; see [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).
- Six Playwright Edge journeys pass: five-role sign-in, announcements/support, discussions, group projects, portfolio review, and settings persistence/sign-out. Most approved workflows remain untested in a browser.
