-- 1. Invite-first user onboarding: invited users start in PENDING_EMAIL (not ACTIVE)
--    and activate only when they open their invite link and set their password.
-- 2. Safe permanent user deletion: check audit_logs and governance FKs alongside
--    academic history so DELETE FROM user_profiles never triggers audit_append_only.

BEGIN;

-- Split audit_append_only into FOR EACH ROW (for UPDATE/DELETE) and FOR EACH STATEMENT (for TRUNCATE)
-- so deleting an unused user_profile with 0 audit_logs does not trigger ON DELETE SET NULL on 0 rows.
DROP TRIGGER IF EXISTS audit_append_only ON public.audit_logs;
DROP TRIGGER IF EXISTS audit_append_only_row ON public.audit_logs;
DROP TRIGGER IF EXISTS audit_append_only_truncate ON public.audit_logs;
CREATE TRIGGER audit_append_only_row BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION public.reject_audit_change();
CREATE TRIGGER audit_append_only_truncate BEFORE TRUNCATE ON public.audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_change();

CREATE OR REPLACE FUNCTION public.staff_invitation(
  p_actor uuid,
  p_org uuid,
  p_role public.app_role_code,
  p_email text,
  p_name text,
  p_phone text DEFAULT NULL,
  p_finish uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  i public.staff_invitations;
  recipient uuid;
  rid uuid;
  dest text := lower(trim(p_email));
  actor_allowed boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  IF p_role = 'SUPER_ADMIN' THEN
    IF p_actor IS NOT NULL OR p_org IS NOT NULL THEN RAISE insufficient_privilege; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('accountio-initial-super-admin'));
  ELSE
    actor_allowed :=
      public.is_super_admin(p_actor)
      OR (
        public.active_lms_role(p_actor, 'ADMIN', NULL)
        AND p_role IN ('ADMIN', 'ORGANIZATION_COORDINATOR', 'TEACHER', 'STUDENT')
      )
      OR (
        p_role = 'STUDENT'
        AND p_org IS NOT NULL
        AND public.active_lms_role(p_actor, 'ORGANIZATION_COORDINATOR', p_org)
      );
    IF NOT actor_allowed THEN RAISE insufficient_privilege; END IF;
  END IF;

  IF p_org IS NOT NULL THEN
    PERFORM FROM public.organizations WHERE id = p_org AND status = 'ACTIVE' AND archived_at IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
  END IF;

  SELECT id INTO STRICT rid FROM public.roles WHERE code = p_role::text AND is_system AND archived_at IS NULL FOR SHARE;
  PERFORM pg_advisory_xact_lock(17, hashtext(dest));
  SELECT * INTO i FROM public.staff_invitations WHERE email = dest FOR UPDATE;
  IF FOUND THEN
    IF (i.actor, i.org, i.staff_role, i.full_name, i.phone) IS DISTINCT FROM (p_actor, p_org, p_role, p_name, p_phone)
       OR (p_finish IS NOT NULL AND p_finish <> i.id) THEN RAISE unique_violation; END IF;
    IF i.provisioned_id IS NOT NULL THEN
      RETURN jsonb_build_object('state', 'existing', 'user', i.provisioned_id);
    END IF;
  ELSIF p_finish IS NOT NULL THEN RAISE no_data_found;
  END IF;

  IF p_role = 'SUPER_ADMIN' AND EXISTS (
    SELECT FROM public.user_roles u JOIN public.user_profiles p ON p.id = u.user_id
    WHERE u.role_id = rid AND (public.is_super_admin(u.user_id) OR
     (NOT p.email_verified AND p.account_status IN ('ACTIVE', 'PENDING_EMAIL') AND p.archived_at IS NULL
      AND u.is_active AND u.revoked_at IS NULL AND u.starts_at <= now() AND (u.expires_at IS NULL OR u.expires_at > now())))
  ) THEN RAISE unique_violation; END IF;

  IF i.id IS NULL THEN
    IF EXISTS(SELECT FROM auth.users WHERE lower(email) = dest) OR
       EXISTS(SELECT FROM public.user_profiles WHERE lower(email::text) = dest) THEN RAISE unique_violation; END IF;
    INSERT INTO public.staff_invitations(email, staff_role, actor, org, full_name, phone)
      VALUES(dest, p_role, p_actor, p_org, p_name, p_phone) RETURNING * INTO i;
    INSERT INTO public.audit_logs(actor_user_id, organization_id, action, resource_type, resource_id, details)
      VALUES(p_actor, p_org, 'INVITATION_RESERVED', 'staff_invitations', i.id, jsonb_build_object('role', p_role));
  END IF;

  SELECT id INTO recipient FROM auth.users WHERE lower(email) = dest AND invited_at IS NOT NULL
    AND invited_at >= i.reserved_at AND raw_user_meta_data->>'accountio_invitation' = i.id::text
    AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until <= now()) FOR UPDATE;
  IF recipient IS NULL THEN
    IF EXISTS(SELECT FROM auth.users WHERE lower(email) = dest) THEN RAISE unique_violation; END IF;
    IF p_finish IS NOT NULL OR i.sent_at > clock_timestamp() - interval '5 minutes' THEN
      RETURN jsonb_build_object('state', 'pending');
    END IF;
    UPDATE public.staff_invitations SET sent_at = clock_timestamp() WHERE id = i.id;
    RETURN jsonb_build_object('state', 'send', 'id', i.id);
  END IF;

  INSERT INTO public.user_profiles(id, email, full_name, display_name, phone, primary_role_code, account_status, email_verified)
  VALUES(recipient, dest, i.full_name, i.full_name, i.phone, p_role,
    CASE WHEN p_role = 'SUPER_ADMIN' THEN 'ACTIVE' ELSE 'PENDING_EMAIL' END::public.account_status, FALSE);
  INSERT INTO public.user_roles(user_id, role_id, organization_id, assigned_by) VALUES(recipient, rid, p_org, p_actor);
  IF p_org IS NOT NULL THEN
    INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
    VALUES(p_org, recipient,
      CASE WHEN p_role = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE p_role::text END,
      CASE WHEN p_role = 'SUPER_ADMIN' THEN 'ACTIVE' ELSE 'PENDING' END,
      TRUE, p_actor, CASE WHEN p_role = 'SUPER_ADMIN' THEN now() ELSE NULL END);
  END IF;
  UPDATE public.staff_invitations SET provisioned_id = recipient WHERE id = i.id;
  INSERT INTO public.audit_logs(actor_user_id, organization_id, action, resource_type, resource_id, details)
  VALUES(p_actor, p_org, 'STAFF_ACCOUNT_INVITED', 'user_profiles', recipient, jsonb_build_object('role', p_role, 'invitation', i.id));
  RETURN jsonb_build_object('state', 'provisioned', 'user', recipient);
END $$;

CREATE OR REPLACE FUNCTION public.complete_invited_setup(actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  prof public.user_profiles;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO prof FROM public.user_profiles WHERE id = actor FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users a WHERE a.id = actor AND a.deleted_at IS NULL AND a.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE insufficient_privilege;
  END IF;

  UPDATE public.user_profiles
  SET email_verified = TRUE,
      account_status = CASE WHEN account_status = 'PENDING_EMAIL' THEN 'ACTIVE'::public.account_status ELSE account_status END,
      updated_at = now()
  WHERE id = actor
  RETURNING * INTO prof;

  UPDATE public.organization_memberships
  SET status = 'ACTIVE',
      approved_at = coalesce(approved_at, now())
  WHERE user_id = actor AND status = 'PENDING';

  INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
  VALUES(actor, prof.primary_role_code, 'INVITED_SETUP_COMPLETED', 'user_profiles', actor, jsonb_build_object('email', prof.email));

  RETURN jsonb_build_object('activated', TRUE, 'email', prof.email, 'fullName', prof.full_name, 'role', prof.primary_role_code);
END $$;

REVOKE ALL ON FUNCTION public.complete_invited_setup(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_invited_setup(uuid) TO service_role;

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
  PERFORM public.require_owner(actor);
  IF target IS NULL OR target = actor THEN RAISE insufficient_privilege; END IF;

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
    VALUES (actor, 'SUPER_ADMIN', 'ACCOUNT_PROFILE_UPDATED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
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
    VALUES (actor, 'SUPER_ADMIN', org_id, 'ACCOUNT_ROLE_CHANGED', 'user_profiles', target,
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
      VALUES (actor, 'SUPER_ADMIN', 'ORG_MEMBERSHIP_REMOVED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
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
    VALUES (actor, 'SUPER_ADMIN', org_id, 'ORG_MEMBERSHIP_CHANGED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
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
    VALUES (actor, 'SUPER_ADMIN', org_id, 'ORG_MEMBERSHIP_UPDATED', 'user_profiles', target, jsonb_build_object('action', act, 'reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'archive' THEN
    UPDATE public.user_profiles SET account_status = 'ARCHIVED', archived_at = now(), suspended_reason = reason_text WHERE id = target;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', 'ACCOUNT_ARCHIVED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'restore_archived' THEN
    UPDATE public.user_profiles SET account_status = 'ACTIVE', archived_at = NULL, suspended_reason = NULL
    WHERE id = target AND account_status = 'ARCHIVED';
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', 'ACCOUNT_ARCHIVED_RESTORED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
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
    VALUES (actor, 'SUPER_ADMIN', 'ACCOUNT_PERMANENTLY_DELETED', 'user_profiles', target,
      jsonb_build_object('retainedAcademicHistory', has_history, 'reason', reason_text));

    UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text WHERE user_id = target;
    DELETE FROM public.user_permission_overrides WHERE user_id = target;
    DELETE FROM public.organization_memberships WHERE user_id = target;

    IF has_history THEN
      UPDATE public.user_profiles
      SET full_name = 'Deleted Account',
          display_name = 'Deleted Account',
          phone = NULL,
          biography = NULL,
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

COMMIT;
