-- ============================================================================
-- Migration 010: Named custom-role lifecycle, scoped permission overrides,
--               scheduled/revocable assignments, and effective-time checks.
-- Preparation only: this migration has not been applied to Supabase.
-- ============================================================================

BEGIN;

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revocation_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_roles_valid_time_window'
      AND conrelid = 'public.user_roles'::regclass
  ) THEN
    ALTER TABLE public.user_roles
      ADD CONSTRAINT user_roles_valid_time_window
      CHECK (expires_at IS NULL OR expires_at > starts_at);
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_custom_active_name
  ON public.roles (LOWER(TRIM(name)))
  WHERE is_system = FALSE AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_roles_effective
  ON public.user_roles (user_id, organization_id, starts_at, expires_at)
  WHERE is_active = TRUE AND revoked_at IS NULL;

-- The existing role_permissions table represents permanent ALLOW grants.
-- This table adds scoped ALLOW/DENY overrides and expiries used by the policy UI.
CREATE TABLE IF NOT EXISTS public.role_permission_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  effect TEXT NOT NULL CHECK (effect IN ('ALLOW', 'DENY')),
  expires_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_role_permission_overrides_unique_scope
  ON public.role_permission_overrides (
    role_id,
    permission_id,
    COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::UUID)
  );
CREATE INDEX IF NOT EXISTS idx_role_permission_overrides_expiry
  ON public.role_permission_overrides (role_id, expires_at);

ALTER TABLE public.role_permission_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "role_permission_overrides_assigned_or_owner" ON public.role_permission_overrides;
CREATE POLICY "role_permission_overrides_assigned_or_owner"
  ON public.role_permission_overrides
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR (
      (organization_id IS NULL OR EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.user_id = auth.uid()
          AND om.organization_id = role_permission_overrides.organization_id
          AND om.status = 'ACTIVE'
      ))
      AND EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.role_id = role_permission_overrides.role_id
          AND ur.is_active = TRUE
          AND ur.revoked_at IS NULL
          AND ur.starts_at <= NOW()
          AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      )
    )
  );

-- A named custom role must stay a scoped overlay on the account's primary role.
-- Its assignment cannot create a platform-owner identity or cross tenant scope.
CREATE OR REPLACE FUNCTION public.validate_custom_role_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_system BOOLEAN;
  v_base_role public.app_role_code;
  v_archived_at TIMESTAMPTZ;
  v_primary_role public.app_role_code;
  v_account_status public.account_status;
  v_has_scope BOOLEAN := FALSE;
BEGIN
  -- Revocation is always safe, even after a user's organization membership ends.
  IF TG_OP = 'UPDATE' AND (NEW.is_active = FALSE OR NEW.revoked_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  SELECT r.is_system, r.base_role, r.archived_at, up.primary_role_code, up.account_status
    INTO v_is_system, v_base_role, v_archived_at, v_primary_role, v_account_status
  FROM public.roles r
  JOIN public.user_profiles up ON up.id = NEW.user_id
  WHERE r.id = NEW.role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: A role assignment requires an existing user and role.';
  END IF;

  IF v_is_system THEN
    RETURN NEW;
  END IF;

  IF v_archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: An archived custom role cannot be assigned.';
  END IF;
  IF v_base_role IN ('SUPER_ADMIN', 'CUSTOM') OR v_primary_role <> v_base_role THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: A custom role must match a non-owner primary role.';
  END IF;
  IF NEW.organization_id IS NULL THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: Custom role assignments require an organization scope.';
  END IF;
  IF v_account_status <> 'ACTIVE' OR NOT (SELECT email_verified FROM public.user_profiles WHERE id = NEW.user_id) THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: Custom roles require an active, email-verified account.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = NEW.organization_id AND o.status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: Custom role scope must be an active organization.';
  END IF;

  CASE v_base_role
    WHEN 'ADMIN' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.organization_id = NEW.organization_id AND om.user_id = NEW.user_id
          AND om.membership_role = 'STAFF' AND om.status = 'ACTIVE'
      ) INTO v_has_scope;
    WHEN 'ORGANIZATION_COORDINATOR' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.organization_id = NEW.organization_id AND om.user_id = NEW.user_id
          AND om.membership_role = 'COORDINATOR' AND om.status = 'ACTIVE'
      ) INTO v_has_scope;
    WHEN 'TEACHER' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.organization_id = NEW.organization_id AND om.user_id = NEW.user_id
          AND om.membership_role = 'TEACHER' AND om.status = 'ACTIVE'
      ) OR EXISTS (
        SELECT 1
        FROM public.teacher_assignments ta
        JOIN public.batch_organizations bo ON bo.batch_id = ta.batch_id
        JOIN public.batches b ON b.id = ta.batch_id
        WHERE ta.teacher_id = NEW.user_id AND ta.is_active = TRUE
          AND bo.organization_id = NEW.organization_id AND b.status <> 'ARCHIVED'
      ) INTO v_has_scope;
    WHEN 'STUDENT' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.organization_memberships om
        WHERE om.organization_id = NEW.organization_id AND om.user_id = NEW.user_id
          AND om.membership_role = 'STUDENT' AND om.status = 'ACTIVE'
      ) OR EXISTS (
        SELECT 1
        FROM public.enrollments e
        JOIN public.batch_organizations bo ON bo.batch_id = e.batch_id
        WHERE e.student_id = NEW.user_id
          AND e.status::TEXT IN ('ACTIVE', 'COMPLETED')
          AND (e.organization_id = NEW.organization_id OR e.organization_id IS NULL)
          AND bo.organization_id = NEW.organization_id
      ) INTO v_has_scope;
    ELSE
      v_has_scope := FALSE;
  END CASE;

  IF NOT v_has_scope THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: The account has no active membership or academic assignment in this organization.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_custom_role_assignment ON public.user_roles;
CREATE TRIGGER trg_validate_custom_role_assignment
  BEFORE INSERT OR UPDATE OF user_id, role_id, organization_id, starts_at, expires_at, is_active
  ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.validate_custom_role_assignment();

CREATE OR REPLACE FUNCTION public.protect_system_role_definition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_system = TRUE AND (
    NEW.code IS DISTINCT FROM OLD.code
    OR NEW.base_role IS DISTINCT FROM OLD.base_role
    OR NEW.is_system IS DISTINCT FROM OLD.is_system
    OR NEW.is_internal IS DISTINCT FROM OLD.is_internal
    OR NEW.archived_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'SECURITY_INVARIANT: Core system roles cannot be recoded, re-based, or archived.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_system_role_definition ON public.roles;
CREATE TRIGGER trg_protect_system_role_definition
  BEFORE UPDATE OF code, base_role, is_system, is_internal, archived_at
  ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.protect_system_role_definition();

CREATE OR REPLACE FUNCTION public.revoke_archived_custom_role_assignments()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL AND NEW.is_system = FALSE THEN
    UPDATE public.user_roles
    SET is_active = FALSE,
        revoked_at = COALESCE(revoked_at, NEW.archived_at),
        revocation_reason = COALESCE(revocation_reason, 'Custom role archived.')
    WHERE role_id = NEW.id AND is_active = TRUE AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_revoke_archived_custom_role_assignments ON public.roles;
CREATE TRIGGER trg_revoke_archived_custom_role_assignments
  AFTER UPDATE OF archived_at ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.revoke_archived_custom_role_assignments();

-- Recheck scheduled and expiring assignments at every database permission call.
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
      AND ur.is_active = TRUE AND ur.revoked_at IS NULL
      AND ur.starts_at <= NOW() AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      AND r.archived_at IS NULL AND r.code = 'SUPER_ADMIN'
      AND up.account_status = 'ACTIVE' AND up.email_verified = TRUE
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
      AND ur.is_active = TRUE AND ur.revoked_at IS NULL
      AND ur.starts_at <= NOW() AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      AND r.archived_at IS NULL AND r.code IN ('SUPER_ADMIN', 'ADMIN')
      AND up.account_status = 'ACTIVE' AND up.email_verified = TRUE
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
  v_role_deny BOOLEAN;
  v_role_allow BOOLEAN;
BEGIN
  IF p_user_id IS NULL THEN RETURN FALSE; END IF;

  SELECT account_status INTO v_status FROM public.user_profiles WHERE id = p_user_id;
  IF v_status IS NULL OR v_status <> 'ACTIVE' THEN RETURN FALSE; END IF;

  IF public.is_super_admin(p_user_id) THEN RETURN TRUE; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_permission_overrides upo
    JOIN public.permissions p ON p.id = upo.permission_id
    WHERE upo.user_id = p_user_id AND p.key = p_permission_key
      AND upo.effect = 'DENY' AND (upo.expires_at IS NULL OR upo.expires_at > NOW())
      AND (upo.organization_id IS NULL OR upo.organization_id = p_organization_id)
  ) INTO v_explicit_deny;
  IF v_explicit_deny THEN RETURN FALSE; END IF;

  -- Role DENY is evaluated before all broader role and organization ALLOW rules.
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.role_permission_overrides rpo ON rpo.role_id = r.id
    JOIN public.permissions p ON p.id = rpo.permission_id
    WHERE ur.user_id = p_user_id AND ur.is_active = TRUE AND ur.revoked_at IS NULL
      AND ur.starts_at <= NOW() AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      AND r.archived_at IS NULL AND p.key = p_permission_key
      AND rpo.effect = 'DENY' AND (rpo.expires_at IS NULL OR rpo.expires_at > NOW())
      AND (rpo.organization_id IS NULL OR rpo.organization_id = p_organization_id)
      AND (ur.organization_id IS NULL OR (p_organization_id IS NOT NULL AND ur.organization_id = p_organization_id))
  ) INTO v_role_deny;
  IF v_role_deny THEN RETURN FALSE; END IF;

  IF p_organization_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.organization_permissions op
      JOIN public.permissions p ON p.id = op.permission_id
      WHERE op.organization_id = p_organization_id AND p.key = p_permission_key AND op.effect = 'DENY'
    ) INTO v_org_deny;
    IF v_org_deny THEN RETURN FALSE; END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_permission_overrides upo
    JOIN public.permissions p ON p.id = upo.permission_id
    WHERE upo.user_id = p_user_id AND p.key = p_permission_key
      AND upo.effect = 'ALLOW' AND (upo.expires_at IS NULL OR upo.expires_at > NOW())
      AND (upo.organization_id IS NULL OR upo.organization_id = p_organization_id)
  ) INTO v_explicit_allow;
  IF v_explicit_allow THEN RETURN TRUE; END IF;

  IF p_organization_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.organization_permissions op
      JOIN public.permissions p ON p.id = op.permission_id
      JOIN public.organization_memberships om ON om.organization_id = op.organization_id
      WHERE op.organization_id = p_organization_id AND p.key = p_permission_key
        AND op.effect = 'ALLOW' AND om.user_id = p_user_id AND om.status = 'ACTIVE'
    ) INTO v_org_allow;
    IF v_org_allow THEN RETURN TRUE; END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id AND ur.is_active = TRUE AND ur.revoked_at IS NULL
      AND ur.starts_at <= NOW() AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      AND r.archived_at IS NULL AND p.key = p_permission_key
      AND (ur.organization_id IS NULL OR (p_organization_id IS NOT NULL AND ur.organization_id = p_organization_id))
  ) OR EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.role_permission_overrides rpo ON rpo.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rpo.permission_id
    WHERE ur.user_id = p_user_id AND ur.is_active = TRUE AND ur.revoked_at IS NULL
      AND ur.starts_at <= NOW() AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      AND r.archived_at IS NULL AND p.key = p_permission_key
      AND rpo.effect = 'ALLOW' AND (rpo.expires_at IS NULL OR rpo.expires_at > NOW())
      AND (rpo.organization_id IS NULL OR rpo.organization_id = p_organization_id)
      AND (ur.organization_id IS NULL OR (p_organization_id IS NOT NULL AND ur.organization_id = p_organization_id))
  ) INTO v_role_allow;

  RETURN COALESCE(v_role_allow, FALSE);
END;
$$;

-- Keep the final active owner protected when an assignment is expired or scheduled.
CREATE OR REPLACE FUNCTION public.protect_final_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_super_role_id UUID;
  v_remaining_count INTEGER;
  v_old_effective BOOLEAN := FALSE;
  v_removes_owner BOOLEAN := FALSE;
BEGIN
  SELECT id INTO v_super_role_id FROM public.roles WHERE code = 'SUPER_ADMIN';
  IF v_super_role_id IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;

  IF TG_OP <> 'INSERT' THEN
    v_old_effective := OLD.role_id = v_super_role_id AND OLD.is_active = TRUE AND OLD.revoked_at IS NULL
      AND OLD.starts_at <= NOW() AND (OLD.expires_at IS NULL OR OLD.expires_at > NOW());
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_removes_owner := v_old_effective;
  ELSIF TG_OP = 'UPDATE' THEN
    v_removes_owner := v_old_effective AND (
      NEW.role_id <> v_super_role_id OR NEW.is_active = FALSE OR NEW.revoked_at IS NOT NULL
      OR NEW.starts_at > NOW() OR (NEW.expires_at IS NOT NULL AND NEW.expires_at <= NOW())
    );
  END IF;

  IF v_removes_owner THEN
    SELECT COUNT(*) INTO v_remaining_count
    FROM public.user_roles ur
    JOIN public.user_profiles up ON up.id = ur.user_id
    WHERE ur.role_id = v_super_role_id AND ur.is_active = TRUE AND ur.revoked_at IS NULL
      AND ur.starts_at <= NOW() AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      AND up.account_status = 'ACTIVE' AND up.email_verified = TRUE
      AND ur.id <> OLD.id;
    IF v_remaining_count < 1 THEN
      RAISE EXCEPTION 'SECURITY_INVARIANT: Cannot expire, deactivate, or remove the final active SUPER_ADMIN account.';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

COMMIT;
