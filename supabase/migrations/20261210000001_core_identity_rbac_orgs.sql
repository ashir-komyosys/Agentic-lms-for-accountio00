-- ============================================================================
-- Migration 001: Core Identity, Dynamic RBAC, Organizations, and Action Center
-- Accountio Agentic LMS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- Enums
CREATE TYPE public.app_role_code AS ENUM (
  'SUPER_ADMIN',
  'ADMIN',
  'ORGANIZATION_COORDINATOR',
  'TEACHER',
  'STUDENT',
  'CUSTOM'
);

CREATE TYPE public.account_status AS ENUM (
  'PENDING_EMAIL',
  'PENDING_APPROVAL',
  'INFO_REQUESTED',
  'ACTIVE',
  'SUSPENDED',
  'REJECTED',
  'ARCHIVED'
);

CREATE TYPE public.organization_status AS ENUM (
  'PENDING_APPROVAL',
  'INFO_REQUESTED',
  'ACTIVE',
  'SUSPENDED',
  'REJECTED',
  'ARCHIVED'
);

CREATE TYPE public.organization_type AS ENUM (
  'UNIVERSITY',
  'COLLEGE',
  'INSTITUTE',
  'ACADEMY',
  'CORPORATE',
  'OTHER'
);

CREATE TYPE public.approval_request_type AS ENUM (
  'ORGANIZATION_APPLICATION',
  'TEACHER_APPLICATION',
  'STUDENT_APPLICATION',
  'ORGANIZATION_MEMBERSHIP',
  'COURSE_ENROLLMENT',
  'QUIZ_RESET',
  'PROGRESSION_EXCEPTION',
  'ATTENDANCE_CORRECTION',
  'ASSIGNMENT_EXTENSION',
  'CERTIFICATE_ELIGIBILITY',
  'CERTIFICATE_CORRECTION',
  'PERMISSION_REQUEST',
  'SUPPORT_TICKET'
);

CREATE TYPE public.approval_status AS ENUM (
  'PENDING',
  'INFO_REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED'
);

-- Shared timestamp trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- User Profiles (1:1 with auth.users; auth.users is the sole password/credential store)
CREATE TABLE public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email CITEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  phone TEXT,
  avatar_url TEXT,
  primary_role_code public.app_role_code NOT NULL DEFAULT 'STUDENT',
  account_status public.account_status NOT NULL DEFAULT 'PENDING_EMAIL',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_locale TEXT NOT NULL DEFAULT 'en',
  preferred_theme TEXT NOT NULL DEFAULT 'system' CHECK (preferred_theme IN ('light', 'dark', 'system')),
  last_active_at TIMESTAMPTZ,
  suspended_reason TEXT,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_profiles_status ON public.user_profiles(account_status);
CREATE INDEX idx_user_profiles_primary_role ON public.user_profiles(primary_role_code);

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Roles & Permissions
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  base_role public.app_role_code NOT NULL DEFAULT 'CUSTOM',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  is_security_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, permission_id)
);

-- Organizations
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  short_code TEXT UNIQUE,
  organization_type public.organization_type NOT NULL DEFAULT 'UNIVERSITY',
  department_or_society TEXT,
  official_website TEXT,
  contact_email CITEXT,
  contact_phone TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'Pakistan',
  logo_url TEXT,
  expected_student_count INTEGER CHECK (expected_student_count IS NULL OR expected_student_count >= 0),
  status public.organization_status NOT NULL DEFAULT 'PENDING_APPROVAL',
  is_partner BOOLEAN NOT NULL DEFAULT FALSE,
  custom_branding JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_by UUID REFERENCES public.user_profiles(id),
  approved_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_organizations_unique_active_name
  ON public.organizations (lower(trim(name)))
  WHERE archived_at IS NULL;
CREATE INDEX idx_organizations_status ON public.organizations(status);

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- User Role Assignments (supports multiple roles + optional org scope)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES public.user_profiles(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_user_roles_unique_scope
  ON public.user_roles (user_id, role_id, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE is_active = TRUE;
CREATE INDEX idx_user_roles_user ON public.user_roles(user_id) WHERE is_active = TRUE;

-- Organization Memberships (coordinators, staff, students)
CREATE TABLE public.organization_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  membership_role TEXT NOT NULL CHECK (membership_role IN ('COORDINATOR', 'TEACHER', 'STUDENT', 'STAFF')),
  designation TEXT,
  roll_or_registration_number TEXT,
  degree_or_department TEXT,
  semester TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED', 'ARCHIVED')),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by UUID REFERENCES public.user_profiles(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id, membership_role)
);

CREATE INDEX idx_org_memberships_org ON public.organization_memberships(organization_id, status);
CREATE INDEX idx_org_memberships_user ON public.organization_memberships(user_id, status);

CREATE TRIGGER trg_org_memberships_updated_at
  BEFORE UPDATE ON public.organization_memberships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Organization Permission Configuration (controlled by Super Admin)
CREATE TABLE public.organization_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  effect TEXT NOT NULL CHECK (effect IN ('ALLOW', 'DENY')),
  reason TEXT,
  granted_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, permission_id)
);

CREATE TRIGGER trg_org_permissions_updated_at
  BEFORE UPDATE ON public.organization_permissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Individual User Permission Overrides (explicit DENY cannot be bypassed by broader role grants)
CREATE TABLE public.user_permission_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  effect TEXT NOT NULL CHECK (effect IN ('ALLOW', 'DENY')),
  reason TEXT,
  granted_by UUID REFERENCES public.user_profiles(id),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_user_perm_override_unique
  ON public.user_permission_overrides (
    user_id,
    permission_id,
    COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE TRIGGER trg_user_perm_overrides_updated_at
  BEFORE UPDATE ON public.user_permission_overrides
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- User Sessions Metadata (for revocation and security oversight)
CREATE TABLE public.user_sessions_meta (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  active_role public.app_role_code NOT NULL,
  active_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  ip_address INET,
  user_agent TEXT,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Protect the final active SUPER_ADMIN from accidental removal or deactivation
CREATE OR REPLACE FUNCTION public.protect_final_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_super_role_id UUID;
  v_remaining_count INTEGER;
BEGIN
  SELECT id INTO v_super_role_id FROM public.roles WHERE code = 'SUPER_ADMIN';
  IF v_super_role_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF (TG_OP = 'DELETE' AND OLD.role_id = v_super_role_id AND OLD.is_active = TRUE)
     OR (TG_OP = 'UPDATE' AND OLD.role_id = v_super_role_id AND OLD.is_active = TRUE AND (NEW.is_active = FALSE OR NEW.role_id <> v_super_role_id)) THEN
    SELECT COUNT(*) INTO v_remaining_count
    FROM public.user_roles
    WHERE role_id = v_super_role_id
      AND is_active = TRUE
      AND id <> OLD.id;

    IF v_remaining_count < 1 THEN
      RAISE EXCEPTION 'SECURITY_INVARIANT: Cannot deactivate or remove the final active SUPER_ADMIN account.';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_protect_final_super_admin
  BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.protect_final_super_admin();

-- Registration Applications
CREATE TABLE public.organization_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  existing_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  organization_name TEXT NOT NULL,
  organization_type public.organization_type NOT NULL DEFAULT 'UNIVERSITY',
  department_or_society TEXT,
  official_website TEXT,
  representative_name TEXT NOT NULL,
  designation TEXT NOT NULL,
  email CITEXT NOT NULL,
  phone TEXT NOT NULL,
  expected_student_count INTEGER CHECK (expected_student_count IS NULL OR expected_student_count >= 0),
  supporting_document_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_membership_request BOOLEAN NOT NULL DEFAULT FALSE,
  status public.approval_status NOT NULL DEFAULT 'PENDING',
  decision_reason TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_org_applications_updated_at
  BEFORE UPDATE ON public.organization_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.teacher_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email CITEXT NOT NULL,
  phone TEXT NOT NULL,
  designation TEXT NOT NULL,
  qualifications TEXT NOT NULL,
  expertise TEXT NOT NULL,
  experience_years INTEGER CHECK (experience_years >= 0),
  cv_file_url TEXT,
  bio TEXT,
  status public.approval_status NOT NULL DEFAULT 'PENDING',
  decision_reason TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_teacher_applications_updated_at
  BEFORE UPDATE ON public.teacher_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.student_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  is_independent BOOLEAN NOT NULL DEFAULT FALSE,
  full_name TEXT NOT NULL,
  email CITEXT NOT NULL,
  phone TEXT NOT NULL,
  registration_or_roll_number TEXT,
  degree_or_department TEXT,
  semester TEXT,
  course_preference_slug TEXT,
  supporting_document_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  policy_consent BOOLEAN NOT NULL DEFAULT FALSE,
  policy_consent_at TIMESTAMPTZ,
  routed_to_accountio BOOLEAN NOT NULL DEFAULT FALSE,
  status public.approval_status NOT NULL DEFAULT 'PENDING',
  decision_reason TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_student_apps_org_status ON public.student_applications(organization_id, status);

CREATE TRIGGER trg_student_applications_updated_at
  BEFORE UPDATE ON public.student_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Centralized Action Center
CREATE TABLE public.approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code TEXT NOT NULL UNIQUE DEFAULT ('REQ-' || upper(substr(gen_random_uuid()::text, 1, 8))),
  request_type public.approval_request_type NOT NULL,
  applicant_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  target_entity_type TEXT NOT NULL,
  target_entity_id UUID NOT NULL,
  related_course_id UUID,
  title TEXT NOT NULL,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status public.approval_status NOT NULL DEFAULT 'PENDING',
  assigned_reviewer_role public.app_role_code,
  assigned_reviewer_id UUID REFERENCES public.user_profiles(id),
  decision_reason TEXT,
  decided_by UUID REFERENCES public.user_profiles(id),
  decided_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_approval_requests_status_type ON public.approval_requests(status, request_type);
CREATE INDEX idx_approval_requests_org ON public.approval_requests(organization_id, status);

CREATE TRIGGER trg_approval_requests_updated_at
  BEFORE UPDATE ON public.approval_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.approval_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_request_id UUID NOT NULL REFERENCES public.approval_requests(id) ON DELETE CASCADE,
  from_status public.approval_status,
  to_status public.approval_status NOT NULL,
  actor_user_id UUID REFERENCES public.user_profiles(id),
  comment TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_approval_history_request ON public.approval_history(approval_request_id, created_at DESC);
