# Current gaps · 2026-12-21

Previously pending migrations 018–024 are installed. Real private transfers and five-role sign-in passed in Docker with the actual Auth, REST and Storage services. Live grant checks, deployment and public HTTPS checks passed. Earlier estimates and SQL-only evidence below are historical.

| Priority | Current evidence | Remaining acceptance |
| --- | --- | --- |
| P0 | Local owner permissions, approvals, enrollment, file submission, grading, quiz, roadmap, attendance and XLSX passed | Four approved hosted identities, consented coursework, manual browser actions, physical phone scan, email recovery, cross-tenant storage revocation and persistence across deployments |
| P1 | CSV and XLSX scoped reports, selective assignment and account operations | Certificate eligibility and issuance, PDF and ZIP workers, provider-backed AI, research, full notification and support coverage |
| Institutional launch | Verified configuration and an encrypted pre-upgrade public-schema backup | Security and load review, MFA, monitoring, independent backups, recovery exercise and institutional acceptance |

See [current evidence](LIVE_ACCEPTANCE_RESULTS.md) and [role walkthrough](PRESENTATION_SCRIPT.md).

## Earlier analysis

# Production gap analysis

Local checkpoint on 2026-12-20 against main 8993cae. The last confirmed remote database has migrations 001–017. Applying 018–023, inviting users, importing records and deployment are outside this authorization.

## Evidence and measurement

Measure each step of the specified 26-step academic journey once. Count a step when its central database change or result was exercised in isolated PostgreSQL. A hosted action, real device, object transfer or email needs its own evidence. Do not add these counts to estimate a release percentage.

| Steps | Isolated database evidence | Count |
| --- | --- | --- |
| 1–2 organization creation and coordinator delivery | create_organization_for_super_admin persisted an organization. staff_invitation bound a synthetic coordinator identity and created its membership. No actual email delivery or mailbox acceptance. | 2/2 |
| 3–6 teacher and student application and approval | Both registration and decision paths tested with synthetic verified identities. Email confirmation was simulated. | 4/4 |
| 7–11 course, curriculum, batch, teacher allocation and enrollment | Created and queried linked records with mixed-campus access checks. | 5/5 |
| 12 teacher publishes lecture | Dedicated course copy published by assigned teacher. Unrelated instructor denied and student prerequisite preserved. | 1/1 |
| 13–15 open session, check in and access lecture | Scheduled session, QR record insert and student roadmap read tested. Camera transport untested. | 3/3 |
| 16–18 publish assignment, submit and grade | SQL submission versions, stored object fixtures, private feedback and published grade. No real Storage upload. | 3/3 |
| 19–23 publish quiz, pass, unlock, update progress and show reports | Objective and manual attempts, lock recomputation and scoped report totals tested. | 5/5 |
| 24–26 evaluate course completion, generate and distribute certificate | No end-to-end eligibility or issuance. | 0/3 |

**23 of 26 central database behaviors** were exercised under this conservative definition. The tests use related fixtures. A single uninterrupted browser journey remains pending. The hosted 26-step journey has not been run.

| Dimension | Current evidence and limits |
| --- | --- |
| UI | 96 page files. V2 preserved. No exhaustive visual acceptance claim. |
| Functional frontend | Twelve demo browser journeys passed across runs. Supabase browser journeys pending. |
| Supabase backend | 29 of 46 handlers have at least one connected application operation. Two are diagnostics and 15 are demo or development only. See [matrix](API_IMPLEMENTATION_MATRIX.md). |
| Database relationships | 23 migrations exercised from a clean disposable cluster, followed by a separate server restart and persistence check. Six are local only. Validate legacy rows and generated Supabase types against a real stack. |
| Authentication | One of five roles has prior live sign-in evidence. SMTP, invitation recovery, password reset, MFA, refresh, revocation and other roles need acceptance. |
| Private storage | Three private bucket paths covered by SQL or mocked client checks. Zero real transfers in this run. Add malware scanning and quarantine enforcement, true multipart submissions, size limits at ingress, reconciliation and retention. Draft files require reattachment for a new submission. |
| Academic | 23/26 SQL-level evidence above. Confirm reorder conflicts, academic exceptions, minimum-grade gates, recovery, late penalties, scheduled absences, expired attempts without a browser and historical enrollment reporting. |
| Real AI | Zero of five assistants verified with a provider. Tool authorization and paid use require a separate decision. |
| Automated acceptance | See [test record](IMPLEMENTATION_STATUS.md). No full local Supabase service or live browser coverage here. |
| Live verification | Existing owner session and organization creation only. No new hosted checks claimed. |
| Production readiness | Blocked. No deployment, restore drill, hosted RLS sign-off, load testing, mail delivery, university acceptance or release approval. |

## Remaining controls

Keep server-only credentials and verified TLS. Confirm privileged MFA and enforce request limits on login, uploads and scoring. Verify security headers with the deployed proxy. Configure redacted logs, alerts, health checks and backup rotation. Run migration, role isolation, client, build and browser checks in CI. Restore to an isolated target and reconcile activity and object counts. Retain the separation between development demo data, staging tests and approved institutional records.

The next missing connected workflow is eligibility and certificate issuance. Preserve historic attempts, support a policy-based completion calculation and prove that another institution cannot list, download or distribute the certificate. Evaluate this in a full isolated Supabase stack before requesting a hosted rollout.
