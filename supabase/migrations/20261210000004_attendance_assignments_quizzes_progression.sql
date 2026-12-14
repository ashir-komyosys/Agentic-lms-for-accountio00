-- ============================================================================
-- Migration 004: QR Attendance, Assignments, Submissions, Quizzes, Progression
-- Accountio Agentic LMS
-- ============================================================================

CREATE TYPE public.attendance_status AS ENUM (
  'PENDING', 'PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'MANUAL_PRESENT', 'CANCELLED'
);

CREATE TYPE public.submission_status AS ENUM (
  'DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUESTED', 'GRADED', 'LATE_SUBMITTED'
);

CREATE TYPE public.quiz_attempt_status AS ENUM (
  'IN_PROGRESS', 'SUBMITTED', 'GRADED', 'EXPIRED', 'ABANDONED', 'TECHNICALLY_INVALID'
);

-- Live Dynamic QR Attendance
CREATE TABLE public.attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_class_id UUID REFERENCES public.scheduled_classes(id) ON DELETE SET NULL,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  teacher_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  session_code TEXT NOT NULL UNIQUE DEFAULT ('ATT-' || upper(substr(gen_random_uuid()::text, 1, 8))),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED', 'CANCELLED')),
  window_minutes INTEGER NOT NULL DEFAULT 10 CHECK (window_minutes > 0),
  rotation_seconds INTEGER NOT NULL DEFAULT 30 CHECK (rotation_seconds >= 10),
  late_grace_minutes INTEGER NOT NULL DEFAULT 15 CHECK (late_grace_minutes >= 0),
  policy_version_id UUID REFERENCES public.policy_versions(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ,
  require_second_checkin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_attendance_sessions_batch ON public.attendance_sessions(batch_id, status);

CREATE TRIGGER trg_attendance_sessions_updated_at
  BEFORE UPDATE ON public.attendance_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  status public.attendance_status NOT NULL DEFAULT 'PENDING',
  checked_in_at TIMESTAMPTZ,
  second_checked_in_at TIMESTAMPTZ,
  qr_token_hash TEXT,
  check_in_method TEXT NOT NULL DEFAULT 'QR_SCAN' CHECK (check_in_method IN ('QR_SCAN', 'MANUAL', 'SYSTEM_FINALIZED')),
  presence_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, student_id)
);

CREATE INDEX idx_attendance_records_student ON public.attendance_records(student_id, status);

CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.attendance_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_record_id UUID NOT NULL REFERENCES public.attendance_records(id) ON DELETE CASCADE,
  previous_status public.attendance_status NOT NULL,
  new_status public.attendance_status NOT NULL,
  reason TEXT NOT NULL,
  corrected_by UUID NOT NULL REFERENCES public.user_profiles(id),
  approved_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Short-lived scan continuation token when an unauthenticated student scans QR then logs in
CREATE TABLE public.qr_scan_continuations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  continuation_token_hash TEXT NOT NULL UNIQUE,
  session_id UUID NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  qr_token_nonce TEXT NOT NULL,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  consumed_by UUID REFERENCES public.user_profiles(id)
);

-- Assignments & Deliverables
CREATE TABLE public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  assignment_type TEXT NOT NULL DEFAULT 'WRITTEN' CHECK (assignment_type IN (
    'WRITTEN', 'PROGRAMMING', 'DATASET_COLLECTION', 'DATA_ANNOTATION',
    'IMAGE_PROCESSING', 'AUDIO_PROCESSING', 'MODEL_TRAINING', 'RESEARCH_REPORT',
    'GROUP_PROJECT', 'FINAL_PROJECT'
  )),
  instructions_markdown TEXT NOT NULL,
  max_marks NUMERIC(6,2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  due_at TIMESTAMPTZ,
  late_policy TEXT NOT NULL DEFAULT 'ALLOW_WITH_PENALTY' CHECK (late_policy IN ('DISALLOW', 'ALLOW_NO_PENALTY', 'ALLOW_WITH_PENALTY')),
  late_penalty_percent NUMERIC(5,2) NOT NULL DEFAULT 10,
  allow_resubmission BOOLEAN NOT NULL DEFAULT TRUE,
  ai_assistance_policy TEXT NOT NULL DEFAULT 'GUIDED_ALLOWED' CHECK (ai_assistance_policy IN ('DISALLOWED', 'GUIDED_ALLOWED', 'OPEN_WITH_CITATION')),
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  is_group_assignment BOOLEAN NOT NULL DEFAULT FALSE,
  research_project_id UUID,
  status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED')),
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assignment_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, version_number)
);

CREATE TABLE public.assignment_reference_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'assignments',
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT,
  uploaded_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.assignment_deliverables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  allowed_extensions TEXT[] NOT NULL DEFAULT ARRAY['pdf'],
  required_count INTEGER NOT NULL DEFAULT 1 CHECK (required_count >= 1),
  max_file_size_mb INTEGER NOT NULL DEFAULT 50 CHECK (max_file_size_mb > 0),
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (assignment_id, field_key)
);

-- Submissions & Grading
CREATE TABLE public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  status public.submission_status NOT NULL DEFAULT 'DRAFT',
  current_version_number INTEGER NOT NULL DEFAULT 1,
  submitted_at TIMESTAMPTZ,
  is_late BOOLEAN NOT NULL DEFAULT FALSE,
  resubmission_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  teacher_approved_for_progression BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id)
);

CREATE INDEX idx_submissions_assignment ON public.submissions(assignment_id, status);
CREATE INDEX idx_submissions_student ON public.submissions(student_id);

CREATE TRIGGER trg_submissions_updated_at
  BEFORE UPDATE ON public.submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.submission_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  notes TEXT,
  is_draft BOOLEAN NOT NULL DEFAULT TRUE,
  submitted_at TIMESTAMPTZ,
  similarity_indicator JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (submission_id, version_number)
);

CREATE TABLE public.submission_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_version_id UUID NOT NULL REFERENCES public.submission_versions(id) ON DELETE CASCADE,
  deliverable_id UUID REFERENCES public.assignment_deliverables(id) ON DELETE SET NULL,
  original_filename TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'submissions',
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT NOT NULL,
  sha256_checksum TEXT,
  scan_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (scan_status IN ('PENDING', 'CLEAN', 'QUARANTINED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.grading_rubrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  criterion_title TEXT NOT NULL,
  description TEXT,
  max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE public.grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL UNIQUE REFERENCES public.submissions(id) ON DELETE CASCADE,
  score NUMERIC(6,2) NOT NULL CHECK (score >= 0),
  max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
  percentage NUMERIC(5,2) GENERATED ALWAYS AS (ROUND((score / max_marks) * 100.0, 2)) STORED,
  rubric_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  feedback_markdown TEXT,
  revision_requested BOOLEAN NOT NULL DEFAULT FALSE,
  graded_by UUID NOT NULL REFERENCES public.user_profiles(id),
  graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_grades_updated_at
  BEFORE UPDATE ON public.grades
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.grading_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grade_id UUID NOT NULL REFERENCES public.grades(id) ON DELETE CASCADE,
  previous_score NUMERIC(6,2),
  new_score NUMERIC(6,2) NOT NULL,
  feedback_snapshot TEXT,
  changed_by UUID NOT NULL REFERENCES public.user_profiles(id),
  change_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Question Bank & Quiz Engine
CREATE TABLE public.question_banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_question_banks_updated_at
  BEFORE UPDATE ON public.question_banks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_bank_id UUID NOT NULL REFERENCES public.question_banks(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN (
    'SINGLE_MCQ', 'MULTI_MCQ', 'TRUE_FALSE', 'NUMERICAL', 'SHORT_ANSWER', 'SUBJECTIVE', 'CODING'
  )),
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  learning_objective TEXT,
  prompt_markdown TEXT NOT NULL,
  marks NUMERIC(6,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  correct_answer_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  explanation_markdown TEXT,
  ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  review_status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (review_status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'ARCHIVED')),
  author_id UUID REFERENCES public.user_profiles(id),
  reviewed_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_questions_updated_at
  BEFORE UPDATE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.question_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (question_id, version_number)
);

CREATE TABLE public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (question_id, option_key)
);

CREATE TABLE public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  passing_percentage NUMERIC(5,2), -- NULL means resolve dynamically from Policy Engine (default 70%)
  max_attempts INTEGER,             -- NULL means resolve dynamically from Policy Engine (default 10)
  time_limit_minutes INTEGER CHECK (time_limit_minutes IS NULL OR time_limit_minutes > 0),
  retry_delay_minutes INTEGER NOT NULL DEFAULT 0 CHECK (retry_delay_minutes >= 0),
  randomize_questions BOOLEAN NOT NULL DEFAULT TRUE,
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  show_answers_after_pass BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_quizzes_updated_at
  BEFORE UPDATE ON public.quizzes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.quiz_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (quiz_id, version_number)
);

CREATE TABLE public.quiz_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  marks_override NUMERIC(6,2),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (quiz_id, question_id)
);

-- Quiz Attempt Grants (tracks active attempt allowance & reset history without erasing prior attempts)
CREATE TABLE public.quiz_attempt_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  granted_attempts INTEGER NOT NULL CHECK (granted_attempts > 0),
  grant_type TEXT NOT NULL CHECK (grant_type IN ('INITIAL_POLICY', 'RESET_APPROVAL', 'TECHNICAL_RESTORE')),
  reset_request_id UUID,
  granted_by UUID REFERENCES public.user_profiles(id),
  reason TEXT NOT NULL,
  policy_version_id UUID REFERENCES public.policy_versions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_quiz_attempt_grants_lookup ON public.quiz_attempt_grants(quiz_id, student_id);

CREATE TABLE public.quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  status public.quiz_attempt_status NOT NULL DEFAULT 'IN_PROGRESS',
  question_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
  earned_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
  score_percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  passing_percentage_snapshot NUMERIC(5,2) NOT NULL DEFAULT 70,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  policy_version_id UUID REFERENCES public.policy_versions(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  needs_manual_review BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  UNIQUE (quiz_id, student_id, attempt_number)
);

CREATE INDEX idx_quiz_attempts_student ON public.quiz_attempts(quiz_id, student_id, status);

-- Prevent simultaneous IN_PROGRESS attempts from multiple tabs
CREATE UNIQUE INDEX idx_quiz_attempts_single_active
  ON public.quiz_attempts(quiz_id, student_id)
  WHERE status = 'IN_PROGRESS';

CREATE TABLE public.quiz_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  answer_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_correct BOOLEAN,
  marks_awarded NUMERIC(6,2) NOT NULL DEFAULT 0,
  grader_feedback TEXT,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);

CREATE TABLE public.quiz_reset_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  best_score_percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  lifetime_attempts_at_request INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status public.approval_status NOT NULL DEFAULT 'PENDING',
  approval_request_id UUID REFERENCES public.approval_requests(id) ON DELETE SET NULL,
  additional_attempts_granted INTEGER,
  decision_reason TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_quiz_reset_requests_updated_at
  BEFORE UPDATE ON public.quiz_reset_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sequential Learning & Progress Intelligence
CREATE TABLE public.lecture_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  lecture_id UUID NOT NULL REFERENCES public.lectures(id) ON DELETE CASCADE,
  is_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  lock_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  learning_activities_completed BOOLEAN NOT NULL DEFAULT FALSE,
  assignment_satisfied BOOLEAN NOT NULL DEFAULT TRUE,
  quiz_satisfied BOOLEAN NOT NULL DEFAULT TRUE,
  attendance_satisfied BOOLEAN NOT NULL DEFAULT TRUE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  unlocked_at TIMESTAMPTZ,
  exception_granted_by UUID REFERENCES public.user_profiles(id),
  policy_version_id UUID REFERENCES public.policy_versions(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, batch_id, lecture_id)
);

CREATE INDEX idx_lecture_progress_student_course ON public.lecture_progress(student_id, course_id);

CREATE TRIGGER trg_lecture_progress_updated_at
  BEFORE UPDATE ON public.lecture_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.module_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  module_id UUID NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  completed_lectures INTEGER NOT NULL DEFAULT 0,
  total_lectures INTEGER NOT NULL DEFAULT 0,
  completion_percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, batch_id, module_id)
);

CREATE TABLE public.course_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  lecture_completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  attendance_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  assignment_completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  assignment_marks_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  quiz_average_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  overall_marks_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, batch_id)
);

CREATE TABLE public.recovery_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  quiz_id UUID REFERENCES public.quizzes(id) ON DELETE SET NULL,
  failed_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_resources JSONB NOT NULL DEFAULT '[]'::jsonb,
  practice_tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED')),
  recommended_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_recovery_plans_updated_at
  BEFORE UPDATE ON public.recovery_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.skill_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  competency_name TEXT NOT NULL,
  evidence_source TEXT NOT NULL CHECK (evidence_source IN ('ASSIGNMENT_GRADE', 'QUIZ_SCORE', 'TEACHER_RUBRIC', 'RESEARCH_REVIEW')),
  evidence_entity_id UUID NOT NULL,
  verified_score_pct NUMERIC(5,2) NOT NULL CHECK (verified_score_pct >= 0 AND verified_score_pct <= 100),
  verified_by UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Transactional helper: atomic approval decision (prevents duplicate concurrent approvals)
CREATE OR REPLACE FUNCTION public.process_approval_decision(
  p_request_id UUID,
  p_reviewer_id UUID,
  p_decision public.approval_status,
  p_reason TEXT,
  p_expected_version INTEGER DEFAULT NULL
)
RETURNS public.approval_requests
LANGUAGE plpgsql
AS $$
DECLARE
  v_req public.approval_requests%ROWTYPE;
  v_prev_status public.approval_status;
BEGIN
  SELECT * INTO v_req
  FROM public.approval_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Approval request % not found.', p_request_id;
  END IF;

  IF v_req.status NOT IN ('PENDING', 'INFO_REQUESTED') THEN
    RAISE EXCEPTION 'CONFLICT_ALREADY_DECIDED: Request % has already been finalized as %.', p_request_id, v_req.status;
  END IF;

  IF p_expected_version IS NOT NULL AND v_req.version <> p_expected_version THEN
    RAISE EXCEPTION 'CONFLICT_VERSION_MISMATCH: Request % was modified by another reviewer.', p_request_id;
  END IF;

  v_prev_status := v_req.status;

  UPDATE public.approval_requests
  SET status = p_decision,
      decision_reason = p_reason,
      decided_by = p_reviewer_id,
      decided_at = NOW(),
      version = version + 1
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  INSERT INTO public.approval_history (
    approval_request_id, from_status, to_status, actor_user_id, comment
  ) VALUES (
    p_request_id, v_prev_status, p_decision, p_reviewer_id, p_reason
  );

  RETURN v_req;
END;
$$;
