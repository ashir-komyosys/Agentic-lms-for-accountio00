# Database Mapping

This map connects the current attendance demo domain to the existing migration schema; it does not claim live database execution.

| Demo record | Supabase table | Key relationship |
| --- | --- | --- |
| `DemoScheduledClass` | `scheduled_classes` | `batch_id`, `course_id`, `lecture_id`, `teacher_id` |
| `DemoAttendanceSession` | `attendance_sessions` | Scheduled class, batch, course, lecture and teacher; stores timing, rotating interval, status and session code |
| `DemoAttendanceRecord` | `attendance_records` | Session, student, organization; status, check-in time/method and correction metadata |
| `DemoEnrollment` | `enrollments` | Student and batch/course; eligibility source for check-in |
| `DemoBatch` | `batches` | Course and organization allocations; teacher assignment scope |
| `DemoLecture` | `lectures` | Course/module and ordered lecture identity |
| Policy records | `policy_versions`, `policy_exceptions` | Effective session length, QR rotation, grace period and progression policy |
| Demo audit log | `audit_logs` | Actor, action, resource, outcome, timestamp and details |

Schema references: migrations `20261210000003_academic_curriculum_batches.sql`, `20261210000004_attendance_assignments_quizzes_progression.sql`, `20261210000006_rls_policies_and_storage.sql`, and the centralized policy engine in `src/lib/policy/engine.ts`.

The database declares a unique `(session_id, student_id)` attendance record constraint. The demo API mirrors that invariant in application logic; production must rely on and handle the database constraint as the concurrency-safe source of truth.
