# API implementation matrix

Updated 2026-12-21 for the deployment based on a884728 and migrations 001–024. Paths are relative to /api/v1 except the callback. SQL checks and local Supabase exercises are separate from [verified hosted operations](LIVE_ACCEPTANCE_RESULTS.md).

| Route | Operations and evidence |
| --- | --- |
| /auth/callback | GET invite and password callback implemented. Owner acceptance previously live verified. Recovery and every email path still need staging. |
| auth/session | GET verified session and effective permissions. Supabase owner navigation uses the live permission catalog and explicit denial checks. Fails closed if that lookup fails. All five roles tested locally. |
| auth/register | POST Teacher or Student application. SQL registration, duplicate and approval rollback checks isolated. Hosted confirmation delivery pending. |
| auth/signout | POST Supabase session sign-out implemented. Multi-device revocation pending. |
| accounts | GET directory and PATCH lifecycle partially connected. Exhaustive delegation, active session revocation and owner protection acceptance pending. |
| organizations | GET and POST list and create previously live verified. PATCH lifecycle implemented. Cross-scope mutations need live tests. |
| organizations/coordinator | POST coordinator or internal administrator invitation implemented. Local reservation, concurrency, recovery and scope tested. No external sends this milestone. |
| application | GET requested information and POST versioned reply. Isolated workflow and replay denial. |
| approvals | GET scoped queue. POST application review, information request, approval or rejection via 017. Quiz reset approval and rejection via 022. SQL approval and reset grant tested. Other request types incomplete. |
| courses | GET visible catalog and detail, POST create or independent copy, PATCH edit, publish, archive or restore. Isolated ownership, copy, read, mutation and permission denials. |
| curriculum | GET modules and lectures. POST create, edit, archive or restore module, author lesson and change publication state. Isolated parent and publication checks. |
| batches | GET scoped batches and allocations, POST create, PATCH edit or transition status. Isolated mixed cohort, staff allocation and manager scope. |
| enrollments | GET scoped roster, POST enroll, PATCH withdraw or restore. Isolated duplicate, cross-campus and revoked access tests. |
| learning-path | GET course requirements and lock reasons, POST complete activity against enrollment. Isolated lock, unlock and rollback. |
| schedules | GET calendar and choices. POST recurring classes, requests, review and status changes. Isolated conflict rollback and rescheduling. |
| attendance | GET sessions and history. POST start, close and correct. Isolated access and duplicate prevention. Typed demo codes disabled in real mode. |
| attendance/qr | GET issue signed QR and POST check-in. Isolated SQL and separate route tests. Device scanning and real class acceptance pending. |
| resources | GET list and authorized download, POST upload, replace, link or note, PATCH edit, publish, archive and restore. Metadata and revocation isolated. Local Supabase Storage round trip passed for a Python resource. |
| assignments | GET assignments, submissions and authorized files. POST create, edit draft, publish, archive, draft, submit, request revision, draft grade or publish grade. Isolated permissions, rubric, revision and progression. Local Supabase reference and submission transfers passed, including coordinator denial. |
| quizzes | GET scoped questions, quizzes and attempts. POST author, edit, duplicate or archive question, create, publish or archive quiz, start, resume, autosave, submit, manually grade or request reset. Isolated timed objective and written grading. Approval handled separately. |
| announcements | GET audience, POST create, publish and archive implemented. Audience and notification SQL isolated. |
| notifications | GET inbox, PATCH read one or all implemented. Notification creation isolated. |
| settings | GET and PATCH persisted preferences implemented. Isolated persistence. |
| support | GET queues, POST create, reply and update implemented. Isolated scoped conversation. |
| policies | GET definitions and POST versions implemented. Audit trigger in 018. Full authority UI and policy coverage incomplete. |
| policies/resolve | POST effective value implemented. Quiz limits and progression use real policy resolution locally. |
| permissions/simulate | POST access evaluation partially connected. Compare against effective SQL decisions before relying on previews. |
| certificates/verify | GET public lookup implemented separately from issuance. End-to-end verification pending. |
| health | GET runtime check implemented. No workflow evidence. |
| health/supabase | GET development diagnostics implemented. No production monitoring claim. |
| demo/session | GET account options, POST sign-in or test store reset and DELETE sign-out are development only. |
| agents | GET assistant history, POST messages and tool decisions demo only. Real provider, budget controls and approvals missing. |
| certificates | GET, recommend, prepare, issue, allocate, distribute, request or review correction, reissue and revoke demo only. |
| discussions | GET, create, reply, moderate, report and resolve demo only. |
| group-projects | GET, create project, add or update tasks, resources, contributions, submission, grade and revision demo only. |
| permissions/custom-roles | GET, create, edit, duplicate, archive, restore, preview, assign and revoke demo only. |
| permissions/overrides | GET account and scope, decision and history. POST owner-only academic allow, deny and inherit via academic_permissions with reason, version check, optional expiry and audit. Local Supabase exercised an actual denial and restoration. Hosted reads verified. |
| permissions/roles | GET and POST role permission changes demo only. |
| permissions/templates | GET, create, update, archive, preview, apply and rollback demo only. |
| permissions/workspace-preview | POST preview demo only. |
| portfolio | GET, create, update, submit, review and delete demo only. |
| portfolio/artifacts | POST upload demo only. |
| portfolio/artifacts/[artifactId] | GET download and DELETE artifact demo only. |
| reports | GET preview and filter options for six report types. POST synchronous CSV and XLSX via scoped SQL. Mixed-cohort isolation and audit history tested. PDF, ZIP and async delivery still demo only. |
| research | GET, project or task creation, contribution submission and review, usage authorization demo only. |
| research/artifacts/[artifactId] | GET artifact download demo only. |

Inventory covers 46 handlers. Fourteen are development or demo only, two are diagnostic and 30 have at least one connected or partially connected application operation. Dashboards also call session helpers and academic_dashboard directly. See the acceptance log for the narrower list of live checks.
