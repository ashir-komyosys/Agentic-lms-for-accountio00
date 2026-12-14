-- ============================================================================
-- Migration 005: Research Workspace, Certificates, Exports, Comms, AI, Audit
-- Accountio Agentic LMS
-- ============================================================================

CREATE TYPE public.certificate_status AS ENUM (
  'ELIGIBLE', 'PREPARED', 'ISSUED', 'ALLOCATED', 'DISTRIBUTED', 'REVOKED'
);

CREATE TYPE public.export_status AS ENUM (
  'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'EXPIRED'
);

CREATE TYPE public.research_review_status AS ENUM (
  'RECOMMENDED', 'UNDER_TECHNICAL_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'ARCHIVED'
);

-- Accountio Research Workspace (AI Munshi, OfficeSight, and future projects)
CREATE TABLE public.research_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  domain TEXT NOT NULL,
  governance_notes TEXT,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'ARCHIVED')),
  lead_reviewer_id UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_research_projects_updated_at
  BEFORE UPDATE ON public.research_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.research_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  contributor_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  assignment_id UUID REFERENCES public.assignments(id) ON DELETE SET NULL,
  submission_id UUID REFERENCES public.submissions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  dataset_version TEXT NOT NULL DEFAULT 'v1.0.0',
  annotation_format TEXT,
  training_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  evaluation_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  review_status public.research_review_status NOT NULL DEFAULT 'RECOMMENDED',
  usage_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  usage_authorization_scope TEXT,
  contribution_terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  contribution_terms_accepted_at TIMESTAMPTZ,
  recommended_by UUID REFERENCES public.user_profiles(id),
  authorized_by UUID REFERENCES public.user_profiles(id),
  authorized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_research_contributions_updated_at
  BEFORE UPDATE ON public.research_contributions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.research_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contribution_id UUID NOT NULL REFERENCES public.research_contributions(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.user_profiles(id),
  decision public.research_review_status NOT NULL,
  technical_notes TEXT NOT NULL,
  quality_score NUMERIC(5,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.research_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contribution_id UUID NOT NULL REFERENCES public.research_contributions(id) ON DELETE CASCADE,
  artifact_type TEXT NOT NULL CHECK (artifact_type IN ('DATASET', 'ANNOTATIONS', 'MODEL_WEIGHTS', 'EVALUATION_REPORT', 'PAPER', 'CODE')),
  file_name TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'research',
  storage_path TEXT NOT NULL,
  file_size_bytes BIGINT,
  sha256_checksum TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Certificate Management (Accountio issues; Universities distribute)
CREATE TABLE public.certificate_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  template_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.certificate_eligibility (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  attendance_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  assignment_completion_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  overall_marks_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  final_project_passed BOOLEAN NOT NULL DEFAULT FALSE,
  meets_policy BOOLEAN NOT NULL DEFAULT FALSE,
  teacher_recommended BOOLEAN NOT NULL DEFAULT FALSE,
  teacher_recommended_by UUID REFERENCES public.user_profiles(id),
  teacher_recommended_at TIMESTAMPTZ,
  admin_prepared BOOLEAN NOT NULL DEFAULT FALSE,
  admin_prepared_by UUID REFERENCES public.user_profiles(id),
  admin_prepared_at TIMESTAMPTZ,
  policy_version_id UUID REFERENCES public.policy_versions(id),
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, batch_id)
);

CREATE TABLE public.certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_code TEXT NOT NULL UNIQUE DEFAULT ('ACC-CERT-' || upper(substr(gen_random_uuid()::text, 1, 10))),
  eligibility_id UUID UNIQUE REFERENCES public.certificate_eligibility(id) ON DELETE SET NULL,
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  template_id UUID REFERENCES public.certificate_templates(id) ON DELETE SET NULL,
  student_name_snapshot TEXT NOT NULL,
  organization_name_snapshot TEXT,
  course_title_snapshot TEXT NOT NULL,
  duration_label TEXT NOT NULL,
  training_hours INTEGER NOT NULL,
  completion_date DATE NOT NULL,
  status public.certificate_status NOT NULL DEFAULT 'PREPARED',
  pdf_storage_bucket TEXT DEFAULT 'certificates',
  pdf_storage_path TEXT,
  issued_by UUID REFERENCES public.user_profiles(id),
  issued_at TIMESTAMPTZ,
  allocated_to_org_at TIMESTAMPTZ,
  released_to_student_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.user_profiles(id),
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  reissued_from_id UUID REFERENCES public.certificates(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_certificates_verification ON public.certificates(verification_code);
CREATE INDEX idx_certificates_org_status ON public.certificates(organization_id, status);

CREATE TRIGGER trg_certificates_updated_at
  BEFORE UPDATE ON public.certificates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.certificate_distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  distribution_mode TEXT NOT NULL CHECK (distribution_mode IN ('SOFT_COPY', 'HARD_COPY', 'BOTH')),
  distributed_by UUID NOT NULL REFERENCES public.user_profiles(id),
  recipient_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  distributed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.certificate_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id UUID NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES public.user_profiles(id),
  requested_changes JSONB NOT NULL,
  reason TEXT NOT NULL,
  status public.approval_status NOT NULL DEFAULT 'PENDING',
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Files, Reports & Async Export Center
CREATE TABLE public.file_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  storage_bucket TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT,
  sha256_checksum TEXT,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (storage_bucket, storage_path)
);

CREATE TABLE public.export_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  requested_role public.app_role_code NOT NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  export_type TEXT NOT NULL CHECK (export_type IN (
    'FULL_PLATFORM_ZIP', 'ORGANIZATION_ZIP', 'BATCH_ZIP', 'INDIVIDUAL_STUDENT_PDFS_ZIP',
    'STUDENT_LIST_XLSX', 'STUDENT_LIST_CSV', 'ATTENDANCE_REPORT_PDF', 'PROGRESS_REPORT_PDF',
    'SUBMISSIONS_BUNDLE_ZIP', 'CERTIFICATE_BUNDLE_ZIP', 'PERSONAL_REPORT_PDF'
  )),
  format TEXT NOT NULL CHECK (format IN ('PDF', 'XLSX', 'CSV', 'JSON', 'ZIP')),
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  status public.export_status NOT NULL DEFAULT 'QUEUED',
  error_message TEXT,
  expires_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_export_jobs_updated_at
  BEFORE UPDATE ON public.export_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.export_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  export_job_id UUID NOT NULL REFERENCES public.export_jobs(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'exports',
  storage_path TEXT NOT NULL,
  file_size_bytes BIGINT,
  manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notifications, Email Delivery Logs, Announcements, Support
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_recipient ON public.notifications(recipient_user_id, is_read, created_at DESC);

CREATE TABLE public.email_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email CITEXT NOT NULL,
  event_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  provider TEXT,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'BOUNCED')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  idempotency_key TEXT UNIQUE,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  target_scope TEXT NOT NULL CHECK (target_scope IN ('PLATFORM', 'ORGANIZATION', 'COURSE', 'BATCH')),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code TEXT NOT NULL UNIQUE DEFAULT ('SUP-' || upper(substr(gen_random_uuid()::text, 1, 8))),
  requester_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('ACADEMIC', 'TECHNICAL', 'ATTENDANCE', 'QUIZ_ISSUE', 'CERTIFICATE', 'BILLING', 'OTHER')),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED')),
  assigned_to UUID REFERENCES public.user_profiles(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Student Portfolios & Optional Financial Records
CREATE TABLE public.portfolios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  repository_url TEXT,
  demo_url TEXT,
  verified_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by UUID REFERENCES public.user_profiles(id),
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.financial_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  student_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('COURSE_FEE', 'SCHOLARSHIP', 'FEE_WAIVER', 'INVOICE', 'INSTITUTIONAL_BILLING', 'SUBSCRIPTION')),
  amount_pkr NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'WAIVED', 'VOID')),
  invoice_number TEXT UNIQUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Agentic AI Orchestration Layer
CREATE TABLE public.ai_agent_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role_code public.app_role_code NOT NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  agent_type TEXT NOT NULL CHECK (agent_type IN (
    'SUPER_ADMIN_AGENT', 'ADMIN_AGENT', 'ORGANIZATION_AGENT', 'TEACHER_AGENT', 'STUDENT_TUTOR', 'RESEARCH_AGENT'
  )),
  title TEXT,
  locale TEXT NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ai_agent_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.ai_agent_sessions(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('USER', 'ASSISTANT', 'TOOL', 'SYSTEM')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ai_tool_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.ai_agent_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL,
  tool_arguments JSONB NOT NULL DEFAULT '{}'::jsonb,
  authorized BOOLEAN NOT NULL,
  requires_human_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_by_user BOOLEAN,
  execution_status TEXT NOT NULL CHECK (execution_status IN ('PENDING_CONFIRMATION', 'EXECUTED', 'DENIED', 'FAILED')),
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ai_usage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable Security & Compliance Audit Logs
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_role public.app_role_code,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id UUID,
  outcome TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (outcome IN ('SUCCESS', 'DENIED', 'ERROR')),
  ip_address INET,
  user_agent TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_actor ON public.audit_logs(actor_user_id, created_at DESC);
CREATE INDEX idx_audit_logs_org ON public.audit_logs(organization_id, created_at DESC);
CREATE INDEX idx_audit_logs_action ON public.audit_logs(action, created_at DESC);
