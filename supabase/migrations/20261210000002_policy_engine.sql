-- ============================================================================
-- Migration 002: Centralized Versioned Policy Engine
-- Accountio Agentic LMS
-- ============================================================================

CREATE TYPE public.policy_scope AS ENUM (
  'GLOBAL',
  'ORGANIZATION',
  'COURSE',
  'BATCH',
  'LECTURE',
  'ASSESSMENT',
  'INDIVIDUAL_EXCEPTION'
);

CREATE TYPE public.policy_version_status AS ENUM (
  'DRAFT',
  'PUBLISHED',
  'ARCHIVED',
  'ROLLED_BACK'
);

CREATE TABLE public.policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN (
    'QUIZ',
    'PROGRESSION',
    'ATTENDANCE',
    'ASSIGNMENT',
    'CERTIFICATION',
    'REGISTRATION',
    'AI_GOVERNANCE',
    'SECURITY_INVARIANT'
  )),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  value_type TEXT NOT NULL CHECK (value_type IN ('INTEGER', 'NUMBER', 'BOOLEAN', 'STRING', 'JSON')),
  default_value JSONB NOT NULL,
  validation_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_security_invariant BOOLEAN NOT NULL DEFAULT FALSE,
  allow_lower_scope_override BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_policies_updated_at
  BEFORE UPDATE ON public.policies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.policy_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES public.policies(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  scope public.policy_scope NOT NULL DEFAULT 'GLOBAL',
  scope_entity_id UUID,
  value JSONB NOT NULL,
  status public.policy_version_status NOT NULL DEFAULT 'DRAFT',
  change_reason TEXT NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_until TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id),
  published_by UUID REFERENCES public.user_profiles(id),
  published_at TIMESTAMPTZ,
  rolled_back_from_version_id UUID REFERENCES public.policy_versions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (policy_id, version_number)
);

CREATE INDEX idx_policy_versions_lookup
  ON public.policy_versions(policy_id, scope, scope_entity_id, status, effective_from DESC);

CREATE TABLE public.policy_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_version_id UUID NOT NULL REFERENCES public.policy_versions(id) ON DELETE CASCADE,
  scope public.policy_scope NOT NULL,
  scope_entity_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_policy_assignments_scope
  ON public.policy_assignments(scope, scope_entity_id) WHERE is_active = TRUE;

CREATE TABLE public.policy_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES public.policies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  scope public.policy_scope NOT NULL DEFAULT 'INDIVIDUAL_EXCEPTION',
  context_entity_id UUID,
  override_value JSONB NOT NULL,
  reason TEXT NOT NULL,
  approved_by UUID NOT NULL REFERENCES public.user_profiles(id),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_policy_exceptions_updated_at
  BEFORE UPDATE ON public.policy_exceptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent modification or override of security invariant policies
CREATE OR REPLACE FUNCTION public.guard_security_invariant_policies()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_invariant BOOLEAN;
BEGIN
  SELECT is_security_invariant INTO v_invariant FROM public.policies WHERE id = NEW.policy_id;
  IF v_invariant = TRUE THEN
    IF TG_TABLE_NAME = 'policy_exceptions' THEN
      RAISE EXCEPTION 'SECURITY_INVARIANT: Individual exceptions cannot override security invariant policies.';
    END IF;
    IF NEW.scope <> 'GLOBAL' THEN
      RAISE EXCEPTION 'SECURITY_INVARIANT: Security invariant policies cannot be overridden at non-global scopes.';
    END IF;
    IF (NEW.value #>> '{}') = 'false' THEN
      RAISE EXCEPTION 'SECURITY_INVARIANT: Security invariant policies cannot be disabled.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_policy_versions_invariant
  BEFORE INSERT OR UPDATE ON public.policy_versions
  FOR EACH ROW EXECUTE FUNCTION public.guard_security_invariant_policies();

CREATE TRIGGER trg_guard_policy_exceptions_invariant
  BEFORE INSERT OR UPDATE ON public.policy_exceptions
  FOR EACH ROW EXECUTE FUNCTION public.guard_security_invariant_policies();

-- Deterministic Policy Resolution Function
-- Precedence (highest to lowest): INDIVIDUAL_EXCEPTION -> ASSESSMENT -> LECTURE -> BATCH -> COURSE -> ORGANIZATION -> GLOBAL -> policy.default_value
CREATE OR REPLACE FUNCTION public.resolve_effective_policy(
  p_policy_key TEXT,
  p_organization_id UUID DEFAULT NULL,
  p_course_id UUID DEFAULT NULL,
  p_batch_id UUID DEFAULT NULL,
  p_lecture_id UUID DEFAULT NULL,
  p_assessment_id UUID DEFAULT NULL,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  policy_key TEXT,
  effective_value JSONB,
  resolved_scope public.policy_scope,
  policy_version_id UUID,
  version_number INTEGER,
  is_security_invariant BOOLEAN
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_policy public.policies%ROWTYPE;
  v_exc public.policy_exceptions%ROWTYPE;
  v_ver public.policy_versions%ROWTYPE;
BEGIN
  SELECT * INTO v_policy FROM public.policies WHERE key = p_policy_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_POLICY: Policy key % does not exist.', p_policy_key;
  END IF;

  -- Security invariants always resolve from GLOBAL published or default_value
  IF v_policy.is_security_invariant THEN
    SELECT pv.* INTO v_ver
    FROM public.policy_versions pv
    WHERE pv.policy_id = v_policy.id
      AND pv.scope = 'GLOBAL'
      AND pv.status = 'PUBLISHED'
      AND pv.effective_from <= NOW()
      AND (pv.effective_until IS NULL OR pv.effective_until > NOW())
    ORDER BY pv.version_number DESC
    LIMIT 1;

    RETURN QUERY SELECT
      v_policy.key,
      COALESCE(v_ver.value, v_policy.default_value),
      'GLOBAL'::public.policy_scope,
      v_ver.id,
      COALESCE(v_ver.version_number, 0),
      TRUE;
    RETURN;
  END IF;

  -- 1. Check active Individual Exception
  IF p_user_id IS NOT NULL AND v_policy.allow_lower_scope_override THEN
    SELECT pe.* INTO v_exc
    FROM public.policy_exceptions pe
    WHERE pe.policy_id = v_policy.id
      AND pe.user_id = p_user_id
      AND pe.is_active = TRUE
      AND (pe.expires_at IS NULL OR pe.expires_at > NOW())
      AND (pe.context_entity_id IS NULL OR pe.context_entity_id IN (p_assessment_id, p_lecture_id, p_batch_id, p_course_id, p_organization_id))
    ORDER BY pe.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT
        v_policy.key,
        v_exc.override_value,
        'INDIVIDUAL_EXCEPTION'::public.policy_scope,
        NULL::UUID,
        0,
        FALSE;
      RETURN;
    END IF;
  END IF;

  -- 2. Check published scoped policy versions in deterministic order
  SELECT pv.* INTO v_ver
  FROM public.policy_versions pv
  WHERE pv.policy_id = v_policy.id
    AND pv.status = 'PUBLISHED'
    AND pv.effective_from <= NOW()
    AND (pv.effective_until IS NULL OR pv.effective_until > NOW())
    AND (
      (pv.scope = 'ASSESSMENT' AND p_assessment_id IS NOT NULL AND pv.scope_entity_id = p_assessment_id)
      OR (pv.scope = 'LECTURE' AND p_lecture_id IS NOT NULL AND pv.scope_entity_id = p_lecture_id)
      OR (pv.scope = 'BATCH' AND p_batch_id IS NOT NULL AND pv.scope_entity_id = p_batch_id)
      OR (pv.scope = 'COURSE' AND p_course_id IS NOT NULL AND pv.scope_entity_id = p_course_id)
      OR (pv.scope = 'ORGANIZATION' AND p_organization_id IS NOT NULL AND pv.scope_entity_id = p_organization_id)
      OR (pv.scope = 'GLOBAL' AND pv.scope_entity_id IS NULL)
    )
  ORDER BY
    CASE pv.scope
      WHEN 'ASSESSMENT' THEN 1
      WHEN 'LECTURE' THEN 2
      WHEN 'BATCH' THEN 3
      WHEN 'COURSE' THEN 4
      WHEN 'ORGANIZATION' THEN 5
      WHEN 'GLOBAL' THEN 6
      ELSE 99
    END ASC,
    pv.version_number DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_policy.key,
      v_ver.value,
      v_ver.scope,
      v_ver.id,
      v_ver.version_number,
      FALSE;
    RETURN;
  END IF;

  -- 3. Fallback to policy default_value
  RETURN QUERY SELECT
    v_policy.key,
    v_policy.default_value,
    'GLOBAL'::public.policy_scope,
    NULL::UUID,
    0,
    FALSE;
END;
$$;
