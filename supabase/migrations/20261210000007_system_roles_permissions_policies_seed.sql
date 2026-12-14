-- ============================================================================
-- Migration 007: System Roles, Permissions Matrix & Default Global Policies
-- Safe for both Production and Development (contains NO demo accounts)
-- ============================================================================

-- 1. Core Protected System Roles
INSERT INTO public.roles (code, name, description, base_role, is_system, is_internal)
VALUES
  ('SUPER_ADMIN', 'Super Admin', 'Complete Accountio platform ownership, global policies, permissions, and governance', 'SUPER_ADMIN', TRUE, TRUE),
  ('ADMIN', 'Admin', 'Accountio operational management within assigned permissions and scope', 'ADMIN', TRUE, TRUE),
  ('ORGANIZATION_COORDINATOR', 'Organization Coordinator', 'University/institution coordinator with organization-scoped authority', 'ORGANIZATION_COORDINATOR', TRUE, FALSE),
  ('TEACHER', 'Teacher', 'Course delivery, live QR attendance, assignments, quizzes, and grading for assigned batches', 'TEACHER', TRUE, FALSE),
  ('STUDENT', 'Student', 'Course learning, attendance check-in, submissions, quizzes, recovery, and portfolio', 'STUDENT', TRUE, FALSE)
ON CONFLICT (code) DO NOTHING;

-- 2. Granular Permission Identifiers
INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('organizations.create', 'Organizations', 'Create new organizations', TRUE),
  ('organizations.approve', 'Organizations', 'Approve or reject organization applications', TRUE),
  ('organizations.manage', 'Organizations', 'Edit, suspend, and configure organizations', TRUE),
  ('organizations.permissions.manage', 'Organizations', 'Configure organization-specific permission grants', TRUE),
  ('users.approve', 'Users & Approvals', 'Approve pending user applications', TRUE),
  ('users.manage', 'Users & Approvals', 'Manage user accounts and suspensions', TRUE),
  ('admins.manage', 'Users & Approvals', 'Create and manage Admin accounts', TRUE),
  ('teachers.approve', 'Users & Approvals', 'Approve or reject teacher applications', TRUE),
  ('teachers.manage', 'Users & Approvals', 'Manage teacher profiles and batch assignments', FALSE),
  ('students.approve', 'Users & Approvals', 'Approve or reject student applications', FALSE),
  ('students.manage', 'Users & Approvals', 'Register and manage student records', FALSE),
  ('roles.manage', 'RBAC', 'Create custom roles and modify role permissions', TRUE),
  ('permissions.manage', 'RBAC', 'Grant or revoke individual user permission overrides', TRUE),
  ('permissions.simulate', 'RBAC', 'Use the Permission Simulator', FALSE),
  ('policies.manage', 'Policy Engine', 'Create, publish, and roll back policy versions', TRUE),
  ('policies.exception.grant', 'Policy Engine', 'Approve individual academic progression exceptions', TRUE),
  ('courses.create', 'Academics', 'Create and edit master courses and modules', FALSE),
  ('courses.publish', 'Academics', 'Publish or archive courses and lectures', FALSE),
  ('batches.manage', 'Academics', 'Create batches and manage multi-org allocations', FALSE),
  ('enrollments.manage', 'Academics', 'Enroll students into batches and courses', FALSE),
  ('schedules.manage', 'Academics', 'Create and update scheduled classes', FALSE),
  ('attendance.start', 'Attendance', 'Start and close live dynamic QR attendance sessions', FALSE),
  ('attendance.correct', 'Attendance', 'Perform audited attendance corrections', TRUE),
  ('assignments.create', 'Assignments', 'Create assignments, deliverables, and grading rubrics', FALSE),
  ('assignments.grade', 'Assignments', 'Grade student submissions and request revisions', FALSE),
  ('submissions.download', 'Assignments', 'Download individual or bulk student submissions', FALSE),
  ('quizzes.create', 'Quizzes', 'Manage question banks and publish quizzes', FALSE),
  ('quizzes.reset.approve', 'Quizzes', 'Approve or reject student quiz reset requests', TRUE),
  ('progression.override', 'Progression', 'Override sequential lecture lock for a student', TRUE),
  ('reports.export', 'Reports & Exports', 'Generate and download authorized PDF/XLSX/CSV/ZIP exports', FALSE),
  ('reports.export.platform', 'Reports & Exports', 'Generate full platform-wide ZIP exports', TRUE),
  ('certificates.recommend', 'Certificates', 'Recommend eligible students for certification', FALSE),
  ('certificates.prepare', 'Certificates', 'Prepare certificate eligibility and records', TRUE),
  ('certificates.issue', 'Certificates', 'Officially approve, issue, or revoke certificates', TRUE),
  ('certificates.distribute', 'Certificates', 'Download allocated certificates and record distribution', FALSE),
  ('research.recommend', 'Research', 'Recommend student work for research review', FALSE),
  ('research.approve', 'Research', 'Conduct technical review and authorize research usage', TRUE),
  ('agents.execute', 'Agentic AI', 'Invoke role-scoped AI assistants and authorized tools', FALSE),
  ('agents.configure', 'Agentic AI', 'Configure AI providers, budgets, and agent tools', TRUE),
  ('audit_logs.view', 'Security', 'View immutable security and compliance audit logs', TRUE),
  ('settings.manage', 'Security', 'Manage platform configuration and security settings', TRUE)
ON CONFLICT (key) DO NOTHING;

-- 3. Default Role Permissions Mapping
-- ADMIN defaults (operational management, cannot modify platform ownership or RBAC security settings)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key IN (
  'organizations.approve', 'organizations.manage',
  'users.approve', 'teachers.approve', 'teachers.manage',
  'students.approve', 'students.manage',
  'courses.create', 'courses.publish', 'batches.manage', 'enrollments.manage', 'schedules.manage',
  'attendance.correct', 'assignments.create', 'assignments.grade', 'submissions.download',
  'quizzes.create', 'quizzes.reset.approve', 'reports.export',
  'certificates.prepare', 'certificates.recommend', 'agents.execute'
)
WHERE r.code = 'ADMIN'
ON CONFLICT DO NOTHING;

-- ORGANIZATION_COORDINATOR defaults (strictly org-scoped; quiz reset & student approval can be toggled per org)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key IN (
  'students.approve', 'students.manage', 'reports.export', 'certificates.distribute', 'agents.execute'
)
WHERE r.code = 'ORGANIZATION_COORDINATOR'
ON CONFLICT DO NOTHING;

-- TEACHER defaults (assigned batches only; quiz reset & progression override DISABLED by default)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key IN (
  'courses.publish', 'schedules.manage',
  'attendance.start', 'assignments.create', 'assignments.grade', 'submissions.download',
  'quizzes.create', 'reports.export', 'certificates.recommend', 'research.recommend', 'agents.execute'
)
WHERE r.code = 'TEACHER'
ON CONFLICT DO NOTHING;

-- STUDENT defaults
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key IN (
  'reports.export', 'agents.execute'
)
WHERE r.code = 'STUDENT'
ON CONFLICT DO NOTHING;

-- 4. Default Global Policy Definitions (Authoritative Specification Section 10)
INSERT INTO public.policies (key, category, name, description, value_type, default_value, is_security_invariant, allow_lower_scope_override)
VALUES
  ('quiz.passing_percentage', 'QUIZ', 'Quiz Passing Percentage', 'Minimum percentage score required to pass a quiz', 'NUMBER', '70'::jsonb, FALSE, TRUE),
  ('quiz.max_attempts', 'QUIZ', 'Maximum Quiz Attempts', 'Default maximum attempts allowed per quiz before reset request', 'INTEGER', '10'::jsonb, FALSE, TRUE),
  ('quiz.reset_additional_attempts', 'QUIZ', 'Additional Attempts After Reset', 'Number of extra attempts granted when a quiz reset request is approved', 'INTEGER', '10'::jsonb, FALSE, TRUE),
  ('progression.sequential_enabled', 'PROGRESSION', 'Sequential Lecture Progression', 'Enforce prerequisite-based lecture unlocking', 'BOOLEAN', 'true'::jsonb, FALSE, TRUE),
  ('progression.require_assignment_submission', 'PROGRESSION', 'Require Assignment Submission', 'Require valid submission for mandatory lecture assignments before unlocking next lecture', 'BOOLEAN', 'true'::jsonb, FALSE, TRUE),
  ('progression.require_teacher_assignment_approval', 'PROGRESSION', 'Require Teacher Assignment Approval', 'Require teacher grading approval of critical assignments before unlocking next lecture', 'BOOLEAN', 'false'::jsonb, FALSE, TRUE),
  ('progression.require_mandatory_quiz_pass', 'PROGRESSION', 'Require Passing Mandatory Quizzes', 'Require passing score on mandatory lecture quizzes before unlocking next lecture', 'BOOLEAN', 'true'::jsonb, FALSE, TRUE),
  ('progression.require_attendance', 'PROGRESSION', 'Require Attendance for Progression', 'Link classroom attendance to online lecture progression', 'BOOLEAN', 'false'::jsonb, FALSE, TRUE),
  ('attendance.qr_window_minutes', 'ATTENDANCE', 'Live QR Attendance Window (Minutes)', 'Default duration a live QR attendance session remains open', 'INTEGER', '10'::jsonb, FALSE, TRUE),
  ('attendance.qr_rotation_seconds', 'ATTENDANCE', 'QR Code Rotation Interval (Seconds)', 'Interval before a dynamic QR token automatically rotates', 'INTEGER', '30'::jsonb, FALSE, TRUE),
  ('attendance.late_grace_minutes', 'ATTENDANCE', 'Late Attendance Grace Period (Minutes)', 'Grace minutes after session start before check-in is marked LATE', 'INTEGER', '15'::jsonb, FALSE, TRUE),
  ('certification.min_attendance_percentage', 'CERTIFICATION', 'Minimum Certification Attendance (%)', 'Minimum attendance rate required for certificate eligibility', 'NUMBER', '75'::jsonb, FALSE, TRUE),
  ('certification.min_assignment_completion_percentage', 'CERTIFICATION', 'Minimum Assignment Completion (%)', 'Minimum assignment completion rate required for certification', 'NUMBER', '80'::jsonb, FALSE, TRUE),
  ('certification.min_overall_marks_percentage', 'CERTIFICATION', 'Minimum Overall Certification Marks (%)', 'Minimum overall score required for certification', 'NUMBER', '60'::jsonb, FALSE, TRUE),
  ('certification.final_project_required', 'CERTIFICATION', 'Final Project Requirement', 'Require completion and passing of final capstone project for certification', 'BOOLEAN', 'true'::jsonb, FALSE, TRUE),
  ('certification.university_distribution_enabled', 'CERTIFICATION', 'University Certificate Distribution', 'Allocate issued certificates to partner universities for distribution', 'BOOLEAN', 'true'::jsonb, FALSE, TRUE),
  ('registration.student_approval_required', 'REGISTRATION', 'Student Registration Approval', 'Require coordinator or Accountio approval before activating student accounts', 'BOOLEAN', 'true'::jsonb, FALSE, FALSE),
  ('registration.teacher_approval_required', 'REGISTRATION', 'Teacher Registration Approval', 'Require Accountio approval before activating teacher accounts', 'BOOLEAN', 'true'::jsonb, FALSE, FALSE),
  ('registration.organization_approval_required', 'REGISTRATION', 'Organization Registration Approval', 'Require Accountio approval before activating organization workspaces', 'BOOLEAN', 'true'::jsonb, FALSE, FALSE),
  ('security.password_protection_required', 'SECURITY_INVARIANT', 'Password & Credential Protection', 'System invariant enforcing Supabase Auth and hashed credentials', 'BOOLEAN', 'true'::jsonb, TRUE, FALSE),
  ('security.tenant_isolation_required', 'SECURITY_INVARIANT', 'Multi-Tenant Organization Isolation', 'System invariant enforcing strict row-level organization isolation', 'BOOLEAN', 'true'::jsonb, TRUE, FALSE),
  ('security.backend_authorization_required', 'SECURITY_INVARIANT', 'Backend Authorization Enforcement', 'System invariant requiring server-side RBAC and resource validation', 'BOOLEAN', 'true'::jsonb, TRUE, FALSE)
ON CONFLICT (key) DO NOTHING;

-- Publish initial v1 global policy versions for all policies
INSERT INTO public.policy_versions (policy_id, version_number, scope, value, status, change_reason, published_at)
SELECT p.id, 1, 'GLOBAL', p.default_value, 'PUBLISHED', 'Initial platform policy baseline', NOW()
FROM public.policies p
WHERE NOT EXISTS (
  SELECT 1 FROM public.policy_versions pv WHERE pv.policy_id = p.id
);
