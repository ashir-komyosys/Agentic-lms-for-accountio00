# V3 workflow additions

| Workflow | Implementation | Open work |
| --- | --- | --- |
| Common shell | Independent scroll panes and accessible mobile modal on each role workspace | Hosted role and responsive acceptance |
| Owner identity | Shared academic overview keeps owner navigation. Policy Engine reads the verified profile | Broad identity audit |
| Accounts | Separate search and paginated lists for authorized staff. Existing status and recovery actions | Full profile, membership, role, archive and export CRUD |
| Organizations | Table-first owner form and accurate loading state. Existing Supabase lifecycle operations | Server pagination and advanced institutional operations |
| Tutor | Dedicated role route and one floating action | Approved provider and persistent hosted messages |

[V3 verification](UI_TEST_RESULTS.md) and [implementation status](IMPLEMENTATION_STATUS.md) record the tests.

# Stabilization verification matrix · 2026-12-21

| Workflow | Scope | What the evidence establishes | Still pending |
| --- | --- | --- | --- |
| Organization synchronization | Local production-mode Supabase and Edge | Owner creation appeared immediately and via Admin API. The Admin count and list agreed. Edited data, archive removal and restored registration choice persisted. | Hosted acceptance after publishing, Admin lifecycle delegation, richer institution fields and reports. |
| Theme | Local production-mode Edge | Light under both a dark OS and a legacy system preference. Manual Dark and Light survived reload. | Fresh hosted session on the new release. |
| User management | Local production-mode Supabase, Edge and route tests | An authorized Admin listed the teacher, suspended access and restored it. Explicit organization denial is enforced and the account history is preserved. | Multi-organization hosted acceptance, full profile CRUD and session management. |
| Password recovery | Local Supabase, Mailpit, Edge and route tests | Email reached the local catcher. The teacher saved a new password and signed in. An invalid code was rejected while signed in. Route tests cover protected-owner denial and audit. | Hosted provider delivery and recipient acceptance. |
| Permissions | Local PostgreSQL and Supabase | Academic override denial blocks API change and restore re-enables it. Directory scope rules are separately tested. | Full privileged action and page coverage, advanced templates and role lifecycle. |
| Coursework and reports | Five local Supabase sessions | Restored connected flow through documents, coursework, grade, quiz, unlock, attendance token and scoped XLSX. | Hosted write acceptance and physical phone QR. |
| Certificates, research and AI | Prior development workflows | Some UI and development-only flows exist. | Institutional issuance, research persistence, collaboration, provider-backed AI, PDF and ZIP. |

The approved stabilization deployment is ready at the public alias. See [implementation status](IMPLEMENTATION_STATUS.md) for test evidence and [presentation readiness](PRESENTATION_READINESS.md) for the walkthrough.

## Historical workflow matrix

# Workflow implementation matrix

## Superseding checkpoint, 2026-12-20

Use [operation-level evidence](API_IMPLEMENTATION_MATRIX.md) and [acceptance counts](PRODUCTION_GAP_ANALYSIS.md) for current status. The prior snapshot below predates local migrations 018–023. No new hosted operation was authorized.

| Workflow | Database behavior exercised in isolation | Remaining verification |
| --- | --- | --- |
| Membership and approval | Registration, information request, reply, activation, suspension and restoration | Email and real multi-role sessions |
| Curriculum | Owner copies, authoring, publication, batch allocation, enrollment and withdrawal | UI acceptance on an actual Supabase stack |
| Class and resources | Recurrence, corrections, QR record, restricted file metadata, roadmap | Device check-in, object transfer, link expiry and revocation |
| Coursework | Submission versions, concurrent submit, private draft grade, revision, published rubric | Browser upload and scan handling |
| Quiz | Timing, autosave, manual grading, unlock and reset grant | Browser with PostgREST, deadline recovery on abandoned attempts |
| Reports | Scoped options and rows, active enrollment totals, authorized export log | Private asynchronous files, PDF and ZIP |
| Certification | Existing public verification route | Eligibility, issuance, distribution, correction and revocation from PostgreSQL |

## Earlier snapshot

Snapshot: 2026-12-19. This records what the application does today, based on route inspection and the verification in [Implementation Status](IMPLEMENTATION_STATUS.md). A table or page in the database is not proof of an operational workflow. The protected remote project is `accountio-lms-staging` (`vyunvwgtnoluwcygfwua`), branch labeled `production`; migrations 001–017 are applied. No further remote mutation is authorized by this document.

| Workflow | Current state | Evidence and next exit condition |
| --- | --- | --- |
| Owner authentication and Super Admin dashboard | **Live verified, limited** | Real owner signed in; session and dashboard loaded from Supabase. Broader session, MFA and failure-path acceptance remain. |
| Organization create, list and persistence | **Live verified, limited** | Exactly one approved `ALMSTEST26` organization was created through the UI, read back after restart, and linked to one audit event. Update, suspend, archive and restore still need live acceptance. |
| Public organization directory | **Live verified, limited** | The approved organization appears without private contact fields; anonymous private list was denied. Full RLS isolation needs real users from separate organizations. |
| Initial owner and internal staff invitations | **Owner live verified; staff local implementation** | One owner invitation was accepted. Admin/coordinator invitation code and local PostgreSQL checks exist; no additional real invitation is approved or sent. A non-account delivery test to a proposed plus-address did not arrive, so alias routing is unverified. |
| Teacher/student registration and application review | **Local implementation, not live verified** | Supabase Auth signup, `register_application` and approval routes exist. Real email, two-role account activation and organization review journeys require approved test identities. |
| Account status management | **Local implementation, not live verified** | Protected owner and scoped lookup/suspend/restore routes exist; organization denial has an integration test. Real non-owner accounts are needed for live acceptance. |
| Custom roles, permission overrides, templates and preview | **Demo workflow; production partial** | SQL tables and permission evaluation exist, but several `/api/v1/permissions/*` write routes return 501 in Supabase mode. Build authenticated, guarded repositories and test explicit denials with real role sessions. |
| Central policy management | **Local Supabase implementation, not live verified** | Policy read/publish routes exist. Unconfigured live mode now returns 503 rather than successful defaults. Version history, target scope and security invariants need live acceptance. |
| Courses, curriculum, batches and enrollments | **Local Supabase implementation, not live verified** | Server routes have Supabase branches; batch creation uses a guarded SQL function. Verify connected create/edit/publish/enroll journeys and organization/resource scope. |
| Role dashboards | **Partially live** | All five have Supabase read paths. Counts and lists are being corrected to show query errors instead of invented zeroes; each role still needs a real browser journey. |
| Schedules, attendance sessions and corrections | **Demo-only workspace** | `/api/v1/schedules` and `/api/v1/attendance` return 501 in Supabase mode. A separate QR token/check-in route exists, but cannot complete the classroom journey until live session and correction workflows are connected. |
| QR signing and check-in | **Local Supabase route, not live verified** | A local secret is configured; route checks active student, signed session/batch, enrollment, active teacher assignment, expiration and unique record. No real attendance mutation or full session journey has been approved. A database transaction and stronger audit guarantee remain. |
| Assignments, submissions, quizzes and sequential learning | **Demo-only workflows** | Main routes return 501 in Supabase mode. Connect scoped DB records, private files and policy-based progression, then test real teacher/student journeys. |
| Certificates, reports and exports | **Demo-only workflows** | Operational routes return 501 in Supabase mode. Official issuance, private PDFs, public verification and scoped exports need production repositories and acceptance. |
| Portfolios, discussions, group projects, research and learning resources | **Demo-only workflows** | Routes return 501 or otherwise lack complete Supabase paths. Private Storage and tenant-scoped services are required. |
| Announcements, support, notifications and settings | **Local Supabase implementation, not live verified** | Guarded Supabase paths and local tests exist. Verify real cross-role delivery, persistence and organization isolation after approved test accounts exist. |
| Agentic AI and transactional email | **Blocked by external provider configuration** | Simulated agent is demo-only; no approved AI or email provider credentials are configured. Human review, data minimization and delivery tests remain. |
| Hosting, backups, monitoring and recovery | **Prepared in documents; not accepted** | No public deployment or restore drill. Approval and a separate staging/production plan are required. |

## Evidence boundaries

- Frontend coverage: not quantified against every approved screen and action; responsive and accessibility acceptance remains.
- Functional workflow coverage: individual demo journeys exist, but the live five-role path is incomplete. Proposed plus-addresses are not yet usable for live acceptance because the first delivery test was not received; Docker is not running for the full local Supabase stack. Isolated PostgreSQL and demo identities remain available for local security/workflow tests.
- Backend integration: only the owner and organization slice has live end-to-end evidence. Other Supabase code paths are unverified or return 501.
- Security verification: selected grants, directory confidentiality, owner protections and local PostgreSQL cases pass; full real-user RLS, storage and penetration checks remain.
- Browser acceptance: a complete local Edge run passed 11 of 11 demo journeys against the final upgraded dependencies. Real five-role Supabase browser acceptance remains open.
- Dependency security: the final package audit reports no known findings. The vulnerable `xlsx` package was removed; the demo export uses the existing ZIP library for XLSX and CSV formula escaping. This does not establish security of the missing live report repository.
- Deployment readiness: not established. Supabase Storage, real email and AI, backup recovery, five real roles and public release approval remain open.

Next connected milestone: complete the teacher/student onboarding and organization approval journey with isolated local tests, then request one consolidated approval for any real test identities, email invitations, database migrations or records needed for live acceptance.
