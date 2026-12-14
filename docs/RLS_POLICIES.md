# Row Level Security (RLS) Policies

All domain tables in `public` have RLS enabled (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).

## Core Security Guarantees

1. **Deny by Default**: No anonymous reads on student records, submissions, grades, audit logs, or private storage buckets.
2. **Organization Isolation**: `is_org_coordinator(org_id)` restricts Organization Coordinators strictly to students, enrollments, attendance, submissions, and certificates belonging to their active organization membership.
3. **Teacher Batch Scoping**: `is_teacher_for_batch(batch_id)` limits teachers to assigned batches.
4. **Sequential Learning Lock Enforcement**: `lecture_resources_sequential_lock` checks `is_lecture_unlocked_for_student(lecture_id)` at the database layer so direct API/storage requests cannot bypass prerequisite locks.
5. **Quiz Answer Protection**: `questions_staff_and_teachers_only` ensures students cannot read `correct_answer_payload` directly.
6. **Private Storage**: All 7 buckets (`lecture-materials`, `assignments`, `submissions`, `certificates`, `research`, `exports`, `documents`) are private (`public = false`) and accessed via authorized signed URLs.
