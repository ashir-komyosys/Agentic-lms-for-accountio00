-- Super Admin permanent deletion for archived organizations without active academic/member dependencies.
BEGIN;

CREATE OR REPLACE FUNCTION public.delete_organization_for_super_admin(
  p_actor_user_id UUID,
  p_organization_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_org public.organizations%ROWTYPE;
BEGIN
  PERFORM public.require_owner(p_actor_user_id);

  SELECT * INTO v_org
  FROM public.organizations
  WHERE id = p_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_org.status <> 'ARCHIVED' THEN
    RAISE EXCEPTION 'ARCHIVE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (SELECT 1 FROM public.organization_memberships WHERE organization_id = p_organization_id)
     OR EXISTS (SELECT 1 FROM public.enrollments WHERE organization_id = p_organization_id)
     OR EXISTS (SELECT 1 FROM public.batch_organizations WHERE organization_id = p_organization_id)
     OR EXISTS (SELECT 1 FROM public.courses WHERE owner_organization_id = p_organization_id)
     OR EXISTS (SELECT 1 FROM public.certificates WHERE organization_id = p_organization_id)
     OR EXISTS (SELECT 1 FROM public.research_project_assignments WHERE organization_id = p_organization_id)
  THEN
    RAISE EXCEPTION 'ORGANIZATION_IN_USE' USING ERRCODE = '23503';
  END IF;

  UPDATE public.audit_logs SET organization_id = NULL WHERE organization_id = p_organization_id;

  DELETE FROM public.organizations WHERE id = p_organization_id;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details
  )
  VALUES (
    p_actor_user_id,
    'SUPER_ADMIN',
    NULL,
    'ORGANIZATION_DELETED',
    'organizations',
    p_organization_id,
    jsonb_build_object('name', v_org.name, 'shortCode', v_org.short_code)
  );

  RETURN jsonb_build_object('deleted', TRUE, 'id', p_organization_id, 'name', v_org.name);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_organization_for_super_admin(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_organization_for_super_admin(UUID, UUID) TO service_role;

COMMIT;
