# Entity Relationship Diagram (ERD)

```mermaid
erDiagram
  user_profiles ||--o{ user_roles : holds
  roles ||--o{ user_roles : assigned_to
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : mapped_in
  organizations ||--o{ organization_memberships : contains
  user_profiles ||--o{ organization_memberships : belongs_to
  organizations ||--o{ organization_permissions : configures
  courses ||--o{ modules : contains
  modules ||--o{ lectures : contains
  courses ||--o{ batches : delivered_via
  batches ||--o{ enrollments : enrolls
  user_profiles ||--o{ enrollments : student
  batches ||--o{ teacher_assignments : taught_by
  batches ||--o{ attendance_sessions : tracks
  attendance_sessions ||--o{ attendance_records : records
  lectures ||--o{ assignments : requires
  assignments ||--o{ submissions : receives
  submissions ||--o| grades : evaluated_with
  lectures ||--o{ quizzes : assesses
  quizzes ||--o{ quiz_attempts : attempted_in
  quizzes ||--o{ quiz_reset_requests : resets
  lectures ||--o{ lecture_progress : tracks
  courses ||--o{ certificates : awards
  organizations ||--o{ certificates : distributes
  research_projects ||--o{ research_contributions : collects
```
