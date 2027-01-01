-- Allow Super Admin to delegate operational authorities (including user/org management and deletion)
-- to Accountio Admin via permission overrides while keeping owner invariants locked to SUPER_ADMIN.
BEGIN;

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('users.delete', 'Users', 'Permanently delete or bulk-delete non-Super-Admin accounts', TRUE),
  ('organizations.delete', 'Organizations', 'Permanently delete archived, unused organizations', TRUE)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.require_delegated_authority(
  actor uuid,
  perm_key text,
  org_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
  END IF;

  IF public.is_super_admin(actor) AND public.active_lms_role(actor, 'SUPER_ADMIN', NULL) THEN
    PERFORM public.require_owner(actor);
    RETURN;
  END IF;

  IF NOT public.active_lms_role(actor, 'ADMIN', NULL)
     OR NOT public.has_permission(perm_key, org_id, actor)
     OR EXISTS (
       SELECT 1
       FROM public.user_permission_overrides u
       JOIN public.permissions p ON p.id = u.permission_id
       WHERE u.user_id = actor
         AND p.key = perm_key
         AND u.effect = 'DENY'
         AND (u.organization_id IS NULL OR u.organization_id = org_id)
         AND (u.expires_at IS NULL OR u.expires_at > now())
     ) THEN
    RAISE EXCEPTION 'Delegated authority required' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.require_delegated_authority(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.require_delegated_authority(uuid, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.super_admin_manage_account(actor uuid, payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  act text := payload->>'action';
  target uuid := (payload->>'target')::uuid;
  reason_text text := btrim(coalesce(payload->>'reason', ''));
  required_perm text := CASE
    WHEN act IN ('delete_preview', 'delete_account', 'delete_mark_state') THEN 'users.delete'
    ELSE 'users.manage'
  END;
  actor_role_text text;
  prof public.user_profiles;
  new_role_code public.app_role_code;
  new_role_id uuid;
  org_id uuid;
  mem_role text;
  dep_enrollments int := 0;
  dep_submissions int := 0;
  dep_grades int := 0;
  dep_attendance int := 0;
  dep_research int := 0;
  dep_certificates int := 0;
  dep_memberships int := 0;
  dep_audit int := 0;
  dep_other_fk int := 0;
  has_history boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  PERFORM public.require_delegated_authority(actor, required_perm, NULL);
  IF target IS NULL OR target = actor THEN RAISE insufficient_privilege; END IF;

  SELECT primary_role_code::text INTO actor_role_text FROM public.user_profiles WHERE id = actor;
  actor_role_text := coalesce(actor_role_text, 'ADMIN');

  SELECT * INTO prof FROM public.user_profiles WHERE id = target FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  IF prof.primary_role_code = 'SUPER_ADMIN' OR EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = target AND r.code = 'SUPER_ADMIN' AND ur.is_active AND ur.revoked_at IS NULL
  ) THEN
    RAISE insufficient_privilege;
  END IF;

  IF act = 'delete_preview' THEN
    SELECT count(*) INTO dep_enrollments FROM public.enrollments WHERE student_id = target;
    SELECT count(*) INTO dep_submissions FROM public.submissions WHERE student_id = target;
    SELECT count(*) INTO dep_grades FROM public.grades WHERE graded_by = target;
    SELECT count(*) INTO dep_attendance FROM public.attendance_records WHERE student_id = target;
    SELECT count(*) INTO dep_research FROM public.research_contributions WHERE contributor_id = target;
    SELECT count(*) INTO dep_certificates FROM public.certificates WHERE student_id = target;
    SELECT count(*) INTO dep_memberships FROM public.organization_memberships WHERE user_id = target AND status IN ('ACTIVE', 'PENDING');
    SELECT count(*) INTO dep_audit FROM public.audit_logs WHERE actor_user_id = target;
    SELECT (
      (SELECT count(*) FROM public.approval_requests WHERE applicant_user_id = target OR decided_by = target OR assigned_reviewer_id = target) +
      (SELECT count(*) FROM public.announcements WHERE author_id = target) +
      (SELECT count(*) FROM public.support_tickets WHERE requester_id = target) +
      (SELECT count(*) FROM public.courses WHERE created_by = target) +
      (SELECT count(*) FROM public.batches WHERE created_by = target)
    ) INTO dep_other_fk;
    has_history := (dep_enrollments + dep_submissions + dep_grades + dep_attendance + dep_research + dep_certificates + dep_audit + dep_other_fk) > 0;
    RETURN jsonb_build_object(
      'userId', target,
      'email', prof.email,
      'fullName', prof.full_name,
      'role', prof.primary_role_code,
      'dependencies', jsonb_build_object(
        'enrollments', dep_enrollments,
        'submissions', dep_submissions,
        'gradesIssued', dep_grades,
        'attendanceRecords', dep_attendance,
        'researchContributions', dep_research,
        'certificates', dep_certificates,
        'organizationMemberships', dep_memberships,
        'auditRecords', dep_audit + dep_other_fk
      ),
      'hasRetainedAcademicHistory', has_history
    );
  END IF;

  IF length(reason_text) < 5 THEN RAISE check_violation; END IF;

  IF act = 'edit_profile' THEN
    UPDATE public.user_profiles
    SET full_name = coalesce(nullif(btrim(payload->>'fullName'), ''), full_name),
        display_name = coalesce(nullif(btrim(payload->>'fullName'), ''), display_name),
        phone = nullif(btrim(coalesce(payload->>'phone', '')), '')
    WHERE id = target;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, 'ACCOUNT_PROFILE_UPDATED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'change_role' THEN
    new_role_code := (payload->>'role')::public.app_role_code;
    IF new_role_code = 'SUPER_ADMIN' THEN RAISE insufficient_privilege; END IF;
    SELECT id INTO STRICT new_role_id FROM public.roles WHERE code = new_role_code::text AND archived_at IS NULL;
    org_id := nullif(payload->>'organizationId', '')::uuid;

    IF new_role_code = 'ORGANIZATION_COORDINATOR' AND org_id IS NULL THEN
      SELECT organization_id INTO org_id FROM public.organization_memberships WHERE user_id = target AND status = 'ACTIVE' ORDER BY is_primary DESC LIMIT 1;
      IF org_id IS NULL THEN RAISE check_violation; END IF;
    END IF;

    UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text
    WHERE user_id = target AND is_active = TRUE;
    INSERT INTO public.user_roles(user_id, role_id, organization_id, assigned_by) VALUES (target, new_role_id, org_id, actor);
    UPDATE public.user_profiles SET primary_role_code = new_role_code WHERE id = target;

    IF org_id IS NOT NULL THEN
      mem_role := CASE WHEN new_role_code = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE new_role_code::text END;
      INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
      VALUES (org_id, target, mem_role, 'ACTIVE', TRUE, actor, now())
      ON CONFLICT (organization_id, user_id) DO UPDATE SET membership_role = EXCLUDED.membership_role, status = 'ACTIVE', is_primary = TRUE;
    END IF;

    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, org_id, 'ACCOUNT_ROLE_CHANGED', 'user_profiles', target,
      jsonb_build_object('previousRole', prof.primary_role_code, 'newRole', new_role_code, 'reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'change_organization' THEN
    org_id := nullif(payload->>'organizationId', '')::uuid;
    IF prof.primary_role_code = 'ORGANIZATION_COORDINATOR' AND org_id IS NULL THEN RAISE check_violation; END IF;
    IF org_id IS NULL THEN
      UPDATE public.organization_memberships SET status = 'INACTIVE', is_primary = FALSE WHERE user_id = target AND status = 'ACTIVE';
      UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text
      WHERE user_id = target AND organization_id IS NOT NULL AND is_active = TRUE;
      INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
      VALUES (actor, actor_role_text, 'ORG_MEMBERSHIP_REMOVED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
      RETURN jsonb_build_object('updated', true);
    END IF;
    PERFORM 1 FROM public.organizations WHERE id = org_id AND status = 'ACTIVE' AND archived_at IS NULL;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    UPDATE public.organization_memberships SET is_primary = FALSE WHERE user_id = target;
    mem_role := CASE WHEN prof.primary_role_code = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE prof.primary_role_code::text END;
    INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
    VALUES (org_id, target, mem_role, 'ACTIVE', TRUE, actor, now())
    ON CONFLICT (organization_id, user_id) DO UPDATE SET membership_role = EXCLUDED.membership_role, status = 'ACTIVE', is_primary = TRUE;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, org_id, 'ORG_MEMBERSHIP_CHANGED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act IN ('add_membership', 'remove_membership') THEN
    org_id := nullif(payload->>'organizationId', '')::uuid;
    IF org_id IS NULL THEN RAISE check_violation; END IF;
    IF act = 'remove_membership' THEN
      UPDATE public.organization_memberships SET status = 'INACTIVE', is_primary = FALSE WHERE user_id = target AND organization_id = org_id;
    ELSE
      PERFORM 1 FROM public.organizations WHERE id = org_id AND status = 'ACTIVE' AND archived_at IS NULL;
      IF NOT FOUND THEN RAISE no_data_found; END IF;
      mem_role := CASE WHEN prof.primary_role_code = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE prof.primary_role_code::text END;
      INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
      VALUES (org_id, target, mem_role, 'ACTIVE', FALSE, actor, now())
      ON CONFLICT (organization_id, user_id) DO UPDATE SET status = 'ACTIVE';
    END IF;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, org_id, 'ORG_MEMBERSHIP_UPDATED', 'user_profiles', target, jsonb_build_object('action', act, 'reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'archive' THEN
    UPDATE public.user_profiles SET account_status = 'ARCHIVED', archived_at = now(), suspended_reason = reason_text WHERE id = target;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, 'ACCOUNT_ARCHIVED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'restore_archived' THEN
    UPDATE public.user_profiles SET account_status = 'ACTIVE', archived_at = NULL, suspended_reason = NULL
    WHERE id = target AND account_status = 'ARCHIVED';
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, 'ACCOUNT_ARCHIVED_RESTORED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'delete_account' THEN
    IF lower(trim(coalesce(payload->>'confirmEmail', ''))) <> lower(prof.email::text) THEN
      RAISE check_violation;
    END IF;
    SELECT count(*) INTO dep_enrollments FROM public.enrollments WHERE student_id = target;
    SELECT count(*) INTO dep_submissions FROM public.submissions WHERE student_id = target;
    SELECT count(*) INTO dep_grades FROM public.grades WHERE graded_by = target;
    SELECT count(*) INTO dep_attendance FROM public.attendance_records WHERE student_id = target;
    SELECT count(*) INTO dep_research FROM public.research_contributions WHERE contributor_id = target;
    SELECT count(*) INTO dep_certificates FROM public.certificates WHERE student_id = target;
    SELECT count(*) INTO dep_audit FROM public.audit_logs WHERE actor_user_id = target;
    SELECT (
      (SELECT count(*) FROM public.approval_requests WHERE applicant_user_id = target OR decided_by = target OR assigned_reviewer_id = target) +
      (SELECT count(*) FROM public.announcements WHERE author_id = target) +
      (SELECT count(*) FROM public.support_tickets WHERE requester_id = target) +
      (SELECT count(*) FROM public.courses WHERE created_by = target) +
      (SELECT count(*) FROM public.batches WHERE created_by = target)
    ) INTO dep_other_fk;
    has_history := (dep_enrollments + dep_submissions + dep_grades + dep_attendance + dep_research + dep_certificates + dep_audit + dep_other_fk) > 0;

    INSERT INTO public.account_deletion_jobs(target_user_id, actor_user_id, target_email, reason, has_retained_history, state)
    VALUES (target, actor, prof.email::text, reason_text, has_history, 'DB_CLEANED')
    ON CONFLICT (target_user_id) DO UPDATE SET state = 'DB_CLEANED', last_error = NULL, updated_at = now();

    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, actor_role_text, 'ACCOUNT_PERMANENTLY_DELETED', 'user_profiles', target,
      jsonb_build_object('retainedAcademicHistory', has_history, 'reason', reason_text));

    UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text WHERE user_id = target;
    DELETE FROM public.user_permission_overrides WHERE user_id = target;
    DELETE FROM public.organization_memberships WHERE user_id = target;

    IF has_history THEN
      UPDATE public.user_profiles
      SET full_name = 'Deleted Account',
          display_name = 'Deleted Account',
          phone = NULL,
          biography = '',
          avatar_url = NULL,
          email = ('deleted-' || replace(target::text, '-', '') || '@deleted.invalid')::citext,
          account_status = 'ARCHIVED',
          archived_at = now(),
          email_verified = FALSE,
          suspended_reason = 'Permanently deleted with audit/academic history preserved'
      WHERE id = target;
    ELSE
      DELETE FROM public.staff_invitations WHERE provisioned_id = target OR lower(email) = lower(prof.email::text);
      DELETE FROM public.user_profiles WHERE id = target;
    END IF;

    RETURN jsonb_build_object('deleted', true, 'anonymizedHistory', has_history, 'state', 'DB_CLEANED');

  ELSIF act = 'delete_mark_state' THEN
    UPDATE public.account_deletion_jobs
    SET state = coalesce(nullif(payload->>'state', ''), 'COMPLETED'),
        last_error = nullif(payload->>'lastError', ''),
        updated_at = now()
    WHERE target_user_id = target;
    RETURN jsonb_build_object('updated', true);
  END IF;

  RAISE check_violation;
END $$;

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
  v_actor_role text;
BEGIN
  PERFORM public.require_delegated_authority(p_actor_user_id, 'organizations.create', NULL);
  SELECT primary_role_code::text INTO v_actor_role FROM public.user_profiles WHERE id = p_actor_user_id;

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
    p_actor_user_id, coalesce(v_actor_role, 'ADMIN'), 'ORGANIZATION_CREATED', 'organizations',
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
  v_actor_role text;
BEGIN
  PERFORM public.require_delegated_authority(p_actor_user_id, 'organizations.manage', p_organization_id);
  SELECT primary_role_code::text INTO v_actor_role FROM public.user_profiles WHERE id = p_actor_user_id;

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
    p_actor_user_id, coalesce(v_actor_role, 'ADMIN'), v_organization.id, 'ORGANIZATION_UPDATED',
    'organizations', v_organization.id, 'SUCCESS',
    jsonb_strip_nulls(jsonb_build_object(
      'name', p_name, 'city', p_city,
      'organization_type', p_organization_type, 'status', p_status
    ))
  );

  RETURN v_organization;
END;
$$;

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
  v_actor_role text;
BEGIN
  PERFORM public.require_delegated_authority(p_actor_user_id, 'organizations.delete', p_organization_id);
  SELECT primary_role_code::text INTO v_actor_role FROM public.user_profiles WHERE id = p_actor_user_id;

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
  THEN
    RAISE EXCEPTION 'ORGANIZATION_IN_USE' USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.role_permission_overrides WHERE organization_id = p_organization_id;
  DELETE FROM public.user_permission_overrides WHERE organization_id = p_organization_id;
  DELETE FROM public.announcements WHERE organization_id = p_organization_id;
  DELETE FROM public.approval_requests WHERE organization_id = p_organization_id;
  DELETE FROM public.organizations WHERE id = p_organization_id;

  INSERT INTO public.audit_logs (
    actor_user_id, actor_role, action, resource_type, resource_id, outcome, details
  ) VALUES (
    p_actor_user_id, coalesce(v_actor_role, 'ADMIN'), 'ORGANIZATION_DELETED', 'organizations', p_organization_id, 'SUCCESS',
    jsonb_build_object('name', v_org.name, 'short_code', v_org.short_code)
  );

  RETURN jsonb_build_object('deleted', true, 'id', p_organization_id);
END;
$$;

COMMIT;
