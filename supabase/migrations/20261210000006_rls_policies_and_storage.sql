-- ============================================================================
-- Migration 006: Row Level Security (RLS), Helper Functions, & Storage Buckets
-- Accountio Agentic LMS
-- ============================================================================

-- Helper functions for RLS (SECURITY DEFINER with fixed search_path)
CREATE OR REPLACE FUNCTION public.is_super_admin(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.user_profiles up ON up.id = ur.user_id
    WHERE ur.user_id = p_user_id
      AND ur.is_active = TRUE
      AND r.code = 'SUPER_ADMIN'
      AND up.account_status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_platform_staff(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.user_profiles up ON up.id = ur.user_id
    WHERE ur.user_id = p_user_id
      AND ur.is_active = TRUE
      AND r.code IN ('SUPER_ADMIN', 'ADMIN')
      AND up.account_status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(
  p_permission_key TEXT,
  p_organization_id UUID DEFAULT NULL,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status public.account_status;
  v_explicit_deny BOOLEAN;
  v_explicit_allow BOOLEAN;
  v_org_deny BOOLEAN;
  v_org_allow BOOLEAN;
  v_role_allow BOOLEAN;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT account_status INTO v_status FROM public.user_profiles WHERE id = p_user_id;
  IF v_status IS NULL OR v_status <> 'ACTIVE' THEN
    RETURN FALSE;
  END IF;

  IF public.is_super_admin(p_user_id) THEN
    RETURN TRUE;
  END IF;

  -- Explicit DENY on user override cannot be bypassed by broader role grants
  SELECT EXISTS (
    SELECT 1
    FROM public.user_permission_overrides upo
    JOIN public.permissions p ON p.id = upo.permission_id
    WHERE upo.user_id = p_user_id
      AND p.key = p_permission_key
      AND upo.effect = 'DENY'
      AND (upo.expires_at IS NULL OR upo.expires_at > NOW())
      AND (upo.organization_id IS NULL OR upo.organization_id = p_organization_id)
  ) INTO v_explicit_deny;

  IF v_explicit_deny THEN
    RETURN FALSE;
  END IF;

  -- Organization-level explicit DENY
  IF p_organization_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.organization_permissions op
      JOIN public.permissions p ON p.id = op.permission_id
      WHERE op.organization_id = p_organization_id
        AND p.key = p_permission_key
        AND op.effect = 'DENY'
    ) INTO v_org_deny;

    IF v_org_deny THEN
      RETURN FALSE;
    END IF;
  END IF;

  -- User-level explicit ALLOW
  SELECT EXISTS (
    SELECT 1
    FROM public.user_permission_overrides upo
    JOIN public.permissions p ON p.id = upo.permission_id
    WHERE upo.user_id = p_user_id
      AND p.key = p_permission_key
      AND upo.effect = 'ALLOW'
      AND (upo.expires_at IS NULL OR upo.expires_at > NOW())
      AND (upo.organization_id IS NULL OR upo.organization_id = p_organization_id)
  ) INTO v_explicit_allow;

  IF v_explicit_allow THEN
    RETURN TRUE;
  END IF;

  -- Organization-level ALLOW (for members of that organization)
  IF p_organization_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.organization_permissions op
      JOIN public.permissions p ON p.id = op.permission_id
      JOIN public.organization_memberships om ON om.organization_id = op.organization_id
      WHERE op.organization_id = p_organization_id
        AND p.key = p_permission_key
        AND op.effect = 'ALLOW'
        AND om.user_id = p_user_id
        AND om.status = 'ACTIVE'
    ) INTO v_org_allow;

    IF v_org_allow THEN
      RETURN TRUE;
    END IF;
  END IF;

  -- Role-based permission
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id
      AND ur.is_active = TRUE
      AND p.key = p_permission_key
      AND (ur.organization_id IS NULL OR p_organization_id IS NULL OR ur.organization_id = p_organization_id)
  ) INTO v_role_allow;

  RETURN COALESCE(v_role_allow, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.is_org_coordinator(p_org_id UUID, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_memberships om
    JOIN public.user_profiles up ON up.id = om.user_id
    WHERE om.organization_id = p_org_id
      AND om.user_id = p_user_id
      AND om.membership_role = 'COORDINATOR'
      AND om.status = 'ACTIVE'
      AND up.account_status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_batch(p_batch_id UUID, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.user_profiles up ON up.id = ta.teacher_id
    WHERE ta.batch_id = p_batch_id
      AND ta.teacher_id = p_user_id
      AND ta.is_active = TRUE
      AND up.account_status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_student_enrolled_in_course(p_course_id UUID, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.user_profiles up ON up.id = e.student_id
    WHERE e.course_id = p_course_id
      AND e.student_id = p_user_id
      AND e.status IN ('ACTIVE', 'COMPLETED')
      AND up.account_status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_lecture_unlocked_for_student(p_lecture_id UUID, p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lecture_progress lp
    JOIN public.lectures l ON l.id = lp.lecture_id
    WHERE lp.lecture_id = p_lecture_id
      AND lp.student_id = p_user_id
      AND lp.is_unlocked = TRUE
      AND l.status = 'PUBLISHED'
  );
$$;

-- Enable RLS on all domain tables
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lectures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempt_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_reset_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_tool_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Core RLS Policies
CREATE POLICY "user_profiles_self_or_staff" ON public.user_profiles
  FOR SELECT USING (id = auth.uid() OR public.is_platform_staff());

CREATE POLICY "user_profiles_self_update" ON public.user_profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "roles_read_authenticated" ON public.roles
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "permissions_read_authenticated" ON public.permissions
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "user_roles_self_or_super_admin" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid() OR public.is_super_admin());

CREATE POLICY "organizations_active_public_list" ON public.organizations
  FOR SELECT USING (status = 'ACTIVE' OR public.is_platform_staff() OR public.is_org_coordinator(id));

CREATE POLICY "org_memberships_scoped" ON public.organization_memberships
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.is_platform_staff()
    OR public.is_org_coordinator(organization_id)
  );

CREATE POLICY "student_apps_scoped" ON public.student_applications
  FOR SELECT USING (
    applicant_user_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
  );

CREATE POLICY "teacher_apps_scoped" ON public.teacher_applications
  FOR SELECT USING (applicant_user_id = auth.uid() OR public.is_platform_staff());

CREATE POLICY "org_apps_scoped" ON public.organization_applications
  FOR SELECT USING (applicant_user_id = auth.uid() OR public.is_platform_staff());

CREATE POLICY "approval_requests_scoped" ON public.approval_requests
  FOR SELECT USING (
    applicant_user_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
  );

CREATE POLICY "policies_read_authenticated" ON public.policies
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "policy_versions_read_authenticated" ON public.policy_versions
  FOR SELECT TO authenticated USING (status = 'PUBLISHED' OR public.is_super_admin());

CREATE POLICY "courses_read_published_or_staff" ON public.courses
  FOR SELECT USING (status = 'PUBLISHED' OR public.is_platform_staff() OR public.is_student_enrolled_in_course(id));

CREATE POLICY "modules_read" ON public.modules
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_id AND (c.status = 'PUBLISHED' OR public.is_platform_staff()))
  );

-- Lectures roadmap visibility (titles/metadata visible to enrolled students, full markdown/resources only when unlocked)
CREATE POLICY "lectures_read_roadmap" ON public.lectures
  FOR SELECT USING (
    public.is_platform_staff()
    OR EXISTS (SELECT 1 FROM public.teacher_assignments ta WHERE ta.course_id = lectures.course_id AND ta.teacher_id = auth.uid() AND ta.is_active = TRUE)
    OR (status = 'PUBLISHED' AND public.is_student_enrolled_in_course(course_id))
  );

-- Lecture resources strictly enforce Sequential Learning Lock!
CREATE POLICY "lecture_resources_sequential_lock" ON public.lecture_resources
  FOR SELECT USING (
    public.is_platform_staff()
    OR EXISTS (
      SELECT 1 FROM public.lectures l
      JOIN public.teacher_assignments ta ON ta.course_id = l.course_id
      WHERE l.id = lecture_resources.lecture_id AND ta.teacher_id = auth.uid() AND ta.is_active = TRUE
    )
    OR public.is_lecture_unlocked_for_student(lecture_id)
  );

CREATE POLICY "enrollments_scoped" ON public.enrollments
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
    OR public.is_teacher_for_batch(batch_id)
  );

CREATE POLICY "attendance_records_scoped" ON public.attendance_records
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
    OR EXISTS (
      SELECT 1 FROM public.attendance_sessions s
      WHERE s.id = attendance_records.session_id AND public.is_teacher_for_batch(s.batch_id)
    )
  );

CREATE POLICY "submissions_scoped" ON public.submissions
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
    OR (batch_id IS NOT NULL AND public.is_teacher_for_batch(batch_id))
  );

CREATE POLICY "quiz_attempts_scoped" ON public.quiz_attempts
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
  );

CREATE POLICY "quiz_reset_requests_scoped" ON public.quiz_reset_requests
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
  );

-- Never expose answer keys to students directly via RLS
CREATE POLICY "questions_staff_and_teachers_only" ON public.questions
  FOR SELECT USING (
    public.is_platform_staff()
    OR EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.code = 'TEACHER' AND ur.is_active = TRUE)
  );

CREATE POLICY "certificates_scoped_and_public_verify" ON public.certificates
  FOR SELECT USING (
    student_id = auth.uid()
    OR public.is_platform_staff()
    OR (organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
  );

CREATE POLICY "notifications_self_only" ON public.notifications
  FOR SELECT USING (recipient_user_id = auth.uid());

CREATE POLICY "notifications_self_update" ON public.notifications
  FOR UPDATE USING (recipient_user_id = auth.uid())
  WITH CHECK (recipient_user_id = auth.uid());

CREATE POLICY "export_jobs_owner_or_super_admin" ON public.export_jobs
  FOR SELECT USING (requested_by = auth.uid() OR public.is_super_admin());

CREATE POLICY "audit_logs_super_admin_only" ON public.audit_logs
  FOR SELECT USING (public.is_super_admin());

-- Storage Buckets Initialization
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('lecture-materials', 'lecture-materials', FALSE),
  ('assignments', 'assignments', FALSE),
  ('submissions', 'submissions', FALSE),
  ('certificates', 'certificates', FALSE),
  ('research', 'research', FALSE),
  ('exports', 'exports', FALSE),
  ('documents', 'documents', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: deny public reads; allow platform staff or authorized owners
CREATE POLICY "storage_staff_full_access" ON storage.objects
  FOR ALL TO authenticated
  USING (public.is_platform_staff())
  WITH CHECK (public.is_platform_staff());

CREATE POLICY "storage_user_own_submissions_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'submissions'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_user_own_submissions_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'submissions'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
