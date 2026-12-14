-- Migration 017: API grants and the first persisted Super Admin organization workflow.
-- RLS remains enabled and authoritative for client-scoped requests. The service role
-- is used only by server-side routes after application authorization checks.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- The public signup selector may list active organizations only (the existing RLS
-- policy on organizations limits anon to ACTIVE rows).
GRANT SELECT ON public.organizations TO anon, authenticated;
GRANT SELECT ON public.roles, public.permissions TO authenticated;

-- Secret API keys use Postgres' service_role. Explicit table grants are required in
-- addition to BYPASSRLS; RLS bypass does not bypass ordinary SQL privileges.
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO service_role;

CREATE OR REPLACE FUNCTION public.create_organization_for_super_admin(
  p_actor_user_id UUID,
  p_name TEXT,
  p_slug TEXT,
  p_short_code TEXT,
  p_organization_type public.organization_type,
  p_city TEXT
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_organization public.organizations%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR NOT public.is_super_admin(p_actor_user_id)
    OR NOT public.has_permission('organizations.manage', NULL, p_actor_user_id) THEN
    RAISE EXCEPTION 'Not authorized to create organizations' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.organizations (
    name, slug, short_code, organization_type, city, status, approved_by, approved_at
  ) VALUES (
    p_name, p_slug, p_short_code, p_organization_type, p_city,
    'ACTIVE', p_actor_user_id, NOW()
  )
  RETURNING * INTO v_organization;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_role, action, resource_type, resource_id, outcome, details
  ) VALUES (
    p_actor_user_id, 'SUPER_ADMIN', 'ORGANIZATION_CREATED', 'organizations',
    v_organization.id, 'SUCCESS',
    jsonb_build_object('name', v_organization.name, 'short_code', v_organization.short_code)
  );

  RETURN v_organization;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_organization_for_super_admin(
  p_actor_user_id UUID,
  p_organization_id UUID,
  p_name TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_organization_type public.organization_type DEFAULT NULL,
  p_status public.organization_status DEFAULT NULL
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_organization public.organizations%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR NOT public.is_super_admin(p_actor_user_id)
    OR NOT public.has_permission('organizations.manage', NULL, p_actor_user_id) THEN
    RAISE EXCEPTION 'Not authorized to update organizations' USING ERRCODE = '42501';
  END IF;

  UPDATE public.organizations AS o
  SET name = COALESCE(p_name, o.name),
      city = COALESCE(p_city, o.city),
      organization_type = COALESCE(p_organization_type, o.organization_type),
      status = COALESCE(p_status, o.status),
      archived_at = CASE
        WHEN COALESCE(p_status, o.status) = 'ARCHIVED' THEN COALESCE(o.archived_at, NOW())
        ELSE NULL
      END
  WHERE o.id = p_organization_id
  RETURNING * INTO v_organization;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_role, organization_id, action, resource_type, resource_id, outcome, details
  ) VALUES (
    p_actor_user_id, 'SUPER_ADMIN', v_organization.id, 'ORGANIZATION_UPDATED',
    'organizations', v_organization.id, 'SUCCESS',
    jsonb_strip_nulls(jsonb_build_object(
      'name', p_name, 'city', p_city,
      'organization_type', p_organization_type, 'status', p_status
    ))
  );

  RETURN v_organization;
END;
$$;

CREATE OR REPLACE FUNCTION public.bootstrap_initial_super_admin(
  p_user_id UUID,
  p_email CITEXT,
  p_full_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role_id UUID;
  v_auth_email CITEXT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('accountio-initial-super-admin'));

  IF EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.user_profiles up ON up.id = ur.user_id
    WHERE r.code = 'SUPER_ADMIN' AND ur.is_active = TRUE AND up.account_status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'An active Super Admin already exists' USING ERRCODE = '23505';
  END IF;

  SELECT u.email INTO v_auth_email
  FROM auth.users AS u
  WHERE u.id = p_user_id;

  IF v_auth_email IS NULL OR lower(v_auth_email::TEXT) <> lower(p_email::TEXT) THEN
    RAISE EXCEPTION 'The invited authentication account does not match the requested email' USING ERRCODE = '23514';
  END IF;

  SELECT id INTO v_role_id FROM public.roles WHERE code = 'SUPER_ADMIN' AND is_system = TRUE;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'The system Super Admin role is missing' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.user_profiles (
    id, email, full_name, primary_role_code, account_status, email_verified
  ) VALUES (
    p_user_id, p_email, p_full_name, 'SUPER_ADMIN', 'ACTIVE', FALSE
  );

  INSERT INTO public.user_roles (user_id, role_id, organization_id, is_active, assigned_by)
  VALUES (p_user_id, v_role_id, NULL, TRUE, p_user_id);

  INSERT INTO public.audit_logs (
    actor_user_id, actor_role, action, resource_type, resource_id, outcome, details
  ) VALUES (
    p_user_id, 'SUPER_ADMIN', 'SYSTEM_SUPER_ADMIN_INVITED', 'user_profiles',
    p_user_id, 'SUCCESS', jsonb_build_object('provisioned_via', 'verified_email_invitation')
  );

  RETURN p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.provision_organization_coordinator(
  p_actor_user_id UUID,
  p_organization_id UUID,
  p_user_id UUID,
  p_email CITEXT,
  p_full_name TEXT,
  p_phone TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_org_name TEXT;
  v_role_id UUID;
  v_auth_email CITEXT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR NOT public.is_super_admin(p_actor_user_id)
    OR NOT public.has_permission('organizations.manage', NULL, p_actor_user_id) THEN
    RAISE EXCEPTION 'Not authorized to invite organization coordinators' USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_org_name FROM public.organizations
  WHERE id = p_organization_id AND status = 'ACTIVE' AND archived_at IS NULL;
  IF v_org_name IS NULL THEN
    RAISE EXCEPTION 'Active organization not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.email INTO v_auth_email FROM auth.users AS u WHERE u.id = p_user_id;
  IF v_auth_email IS NULL OR lower(v_auth_email::TEXT) <> lower(p_email::TEXT) THEN
    RAISE EXCEPTION 'The invited authentication account does not match the requested email' USING ERRCODE = '23514';
  END IF;

  SELECT id INTO v_role_id FROM public.roles WHERE code = 'ORGANIZATION_COORDINATOR' AND is_system = TRUE;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'The system Organization Coordinator role is missing' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.user_profiles (
    id, email, full_name, phone, primary_role_code, account_status, email_verified
  ) VALUES (
    p_user_id, p_email, p_full_name, p_phone,
    'ORGANIZATION_COORDINATOR', 'ACTIVE', FALSE
  );

  INSERT INTO public.user_roles (
    user_id, role_id, organization_id, is_active, assigned_by
  ) VALUES (
    p_user_id, v_role_id, p_organization_id, TRUE, p_actor_user_id
  );

  INSERT INTO public.organization_memberships (
    organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at
  ) VALUES (
    p_organization_id, p_user_id, 'COORDINATOR', 'ACTIVE', TRUE, p_actor_user_id, NOW()
  );

  INSERT INTO public.audit_logs (
    actor_user_id, actor_role, organization_id, action, resource_type, resource_id, outcome, details
  ) VALUES (
    p_actor_user_id, 'SUPER_ADMIN', p_organization_id,
    'ORGANIZATION_COORDINATOR_INVITED', 'user_profiles', p_user_id, 'SUCCESS',
    jsonb_build_object('organization_name', v_org_name, 'role', 'ORGANIZATION_COORDINATOR')
  );

  RETURN p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_for_super_admin(UUID, TEXT, TEXT, TEXT, public.organization_type, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_organization_for_super_admin(UUID, UUID, TEXT, TEXT, public.organization_type, public.organization_status) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bootstrap_initial_super_admin(UUID, CITEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.provision_organization_coordinator(UUID, UUID, UUID, CITEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_organization_for_super_admin(UUID, TEXT, TEXT, TEXT, public.organization_type, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_organization_for_super_admin(UUID, UUID, TEXT, TEXT, public.organization_type, public.organization_status) TO service_role;
GRANT EXECUTE ON FUNCTION public.bootstrap_initial_super_admin(UUID, CITEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.provision_organization_coordinator(UUID, UUID, UUID, CITEXT, TEXT, TEXT) TO service_role;
