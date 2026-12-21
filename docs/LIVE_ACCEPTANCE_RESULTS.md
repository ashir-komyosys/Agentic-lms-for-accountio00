# Stabilization acceptance results · 2026-12-21

Vercel production deployment `dpl_FXux5u4a6wBaoittbdZebN5VLB4q` is ready at the stable public address. Public pages, anonymous access controls, both disabled demo flags, active organization directory, light default on dark OS, 1366px and 390px widths and recent runtime error count passed. Supabase history 001–024, grants, owner state and 11 scoped reads passed. Authenticated checks with the existing owner on this Vercel release remain pending.

The final isolated Supabase and Edge run covered all five roles, institution synchronization, theme persistence, managed account lifecycle, recovery from a real locally captured email, invalid-link rejection, private storage, coursework, QR token check-in and XLSX. The hosted mail provider and physical phone QR are still unverified.

## Previous presentation release acceptance

[Presentation](https://accountio-lms-presentation.vercel.app) · [Deployment identity](VERCEL_DEPLOYMENT_PLAN.md) · [Presentation script](PRESENTATION_SCRIPT.md)

| Area | Status | Evidence and limits |
| --- | --- | --- |
| Release | VERIFIED LIVE | Vercel production deployment dpl_9r5G8YVxEqbwJ9Hi9oMfgQymZQkt reached READY. Stable HTTPS alias served the application. |
| Public browser | VERIFIED LIVE | Edge at 1366 and 390 pixels loaded /, /auth/signin and /auth/register with HTTP 200, no horizontal overflow, uncaught page errors or 5xx responses. Five sign-in roles and no quick demo sign-in. |
| Public access controls | VERIFIED LIVE | Health reported production, supabase, configured admin connection and QR signing, no missing required settings and both mock flags false. Demo session returned 403. Session and courses returned 401 without login. Owner dashboard and an invalid callback with an external destination returned 307 to local sign-in. |
| Hosted database | VERIFIED LIVE | History 001–024 matched, none pending. Verified selected RLS and service-only grants, append-only audit trigger, limited directory and denied confidential column, seven private buckets and restrictive policies. Eleven owner-scoped PostgREST reads succeeded for dashboard, courses, batches, enrollments, schedules, attendance, resources, assignments, quizzes, reports and permissions. |
| Hosted identity | PARTIAL | One confirmed active owner, no outstanding owner invitation, existing organization present. Previous sign-in and organization creation used the hosted database. A prior sign-in timestamp alone cannot establish access through this Vercel deployment. Owner browser acceptance pending. |
| Email links | PARTIAL | [Approved URLs](SUPABASE_SETUP.md) read back after update, email confirmation still on, sign-in and health both returned 200 afterward. No email sent. Recovery, delivery and expiry through the public domain remain untested. |
| Five-role flow | VERIFIED LOCALLY | Separate Edge contexts, a production build, real Docker Supabase Auth, PostgreSQL, PostgREST and private object storage. Synthetic identities only. Sign-in, refresh, sign-out and post-sign-out rejection passed for all five. No hosted test accounts or academic fixtures were created. |
| Physical classroom | BLOCKED | Local signed-token transport passed. Requires authorized hosted teacher, student, class and camera test over HTTPS. |
| Release acceptance | PARTIAL | Single deployed revision. Cold starts, repeated deployments, multi-device renewal and cross-tenant hosted write and revocation tests remain open. |

## Isolated workflow evidence

`scripts/rehearse-local.cjs` uses the app's signed-in browser sessions. Local invitation and signup tokens were verified through Auth. These tests bypass external email transport. The table separates browser interaction from authenticated application requests.

| Role | Browser interaction | Service or API evidence |
| --- | --- | --- |
| Super Admin | Opened Academic permissions and selected a rule | Created a local institution. Denied Admin course creation, observed refusal, restored inheritance and succeeded. |
| Admin | Signed in and refreshed own dashboard | Approved teacher, created AI/ML course, eight lessons, published course, activated batch, assigned teacher, enrolled student and scheduled workshop. |
| Organization Coordinator | Selected course and progress report and downloaded XLSX | Approved student. Direct submission download denied. Parsed workbook with CRC checks and matched the correct student, batch and one finished lecture. |
| Teacher | Opened assignment and grading workspace and saw the published assignment | Published second lecture, private resource, assignment with rubric and quiz. Retrieved submission, published grade, started attendance, observed count and closed session. |
| Student | Mobile-size roadmap showed a disabled second lesson. Marked first activity complete. Opened second lesson after refresh. | Compared bytes of resource and reference, saved draft, submitted Python file, remained locked before passing, saved answers and passed. Check-in accepted once and duplicate refused. |

Teacher download matched the submitted bytes. The coordinator could not retrieve that file. No uploaded student code was executed. A repeated run hit a correctly enforced teacher scheduling conflict. Each subsequent rehearsal uses a fresh isolated instructor and batch. A missing permission catalog and demo-only teacher page were corrected and retested.

## Engineering checks

- TypeScript and ESLint passed. Vitest passed 162 tests across 30 files. Both normal and isolated Next.js builds generated 142 entries. No matches for the four checked server-only values in 195 public JavaScript files or the release snapshot.
- Embedded PostgreSQL 17 exercised the 017 upgrade, retained fixtures, scope and service grants, permission conflict and audit checks and restart persistence. The isolated Supabase run additionally exercised Auth and Storage.
- Twelve development-only Edge journeys passed across runs. The first run reached eight passes, an ambiguous selector, two navigation timeouts and the suite time limit. A specific course combobox and longer dashboard navigation waits resolved the first failures. Portfolio and settings reruns were interrupted by ERR_NETWORK_IO_SUSPENDED and passed on a separate two-test run. These tests use development data.
- Hosted institutional sign-off, real email, complete user-interface authoring and grading, recovery exercise and provider-backed AI remain open.
