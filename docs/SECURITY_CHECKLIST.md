# Security Checklist

Current checklist for local demo behavior and the future production gate.

## Development demo

- [x] Role identity is loaded server-side; attendance actions do not accept a browser-supplied role or organization.
- [x] Student check-in requires an active, verified account and active enrollment in the session batch.
- [x] Teacher session actions require the assigned teacher and assigned batch permission.
- [x] Coordinator attendance records are filtered to the coordinator's organization.
- [x] Duplicate check-ins are rejected by session and student.
- [x] Closed or expired sessions reject check-in; authorized corrections require a reason and create audit records.
- [x] User-facing attendance and LCD views label records as simulated and do not show student names on the LCD.
- [ ] Camera scan behavior has not been exercised in a real browser.
- [ ] No E2E role-isolation test suite is configured yet.

## Production requirements

- [ ] Verify Supabase RLS for all roles and mixed-organization batches.
- [ ] Store the QR signing secret in managed server configuration; remove demo signing key from production execution paths.
- [ ] Add token replay/rate-limit controls and use the unique attendance constraint transactionally.
- [ ] Validate correction approval requirements and maintain append-only audit history.
- [ ] Use private object storage, authorization-checked downloads and expiring URLs.
- [ ] Run production mock-isolation tests, dependency scanning, security review and restore drills.

The in-code attendance HMAC key is deliberately demo-only and is not a production secret.
