-- ============================================================================
-- Migration 025: Super Admin V4 Complete Account Lifecycle, Dynamic Authorities,
--                Custom Roles & Permission Templates Persistence
-- ============================================================================

BEGIN;

-- 1. Seed full registered permission catalog (non-destructive ON CONFLICT DO NOTHING)
INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('discussions.view', 'Announcements & Support', 'View course discussion threads', FALSE),
  ('discussions.moderate', 'Announcements & Support', 'Pin, lock, and moderate course discussions', FALSE),
  ('announcements.manage', 'Announcements & Support', 'Create, schedule, and publish announcements', FALSE),
  ('support.manage', 'Announcements & Support', 'Triage and reply to support tickets', FALSE),
  ('curriculum.manage', 'Academics', 'Create, order, and update course modules and lectures', FALSE),
  ('resources.manage', 'Academics', 'Upload and organize private lecture resources', FALSE),
  ('assignments.submit', 'Assignments', 'Save drafts and submit assignment deliverables', FALSE),
  ('quizzes.grade', 'Quizzes', 'Grade subjective quiz responses', FALSE),
  ('research.manage', 'Research', 'Create and assign research project tasks', FALSE),
  ('research.review', 'Research', 'Conduct technical review of research contributions', FALSE),
  ('research.usage.authorize', 'Research', 'Grant or revoke separate dataset usage authorization', TRUE),
  ('research.contribute', 'Research', 'Submit annotated datasets and artifacts to research tasks', FALSE),
  ('portfolios.review', 'Research', 'Inspect and review student research portfolios', FALSE),
  ('group_projects.view', 'Research', 'View assigned group projects', FALSE),
  ('group_projects.manage', 'Research', 'Allocate and manage capstone teams', FALSE),
  ('group_projects.grade', 'Research', 'Grade capstone team deliverables', FALSE)
ON CONFLICT (key) DO NOTHING;

-- 2. Extend staff_invitations to support Super Admin inviting TEACHER & STUDENT
DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.staff_invitations'::regclass AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.staff_invitations DROP CONSTRAINT %I', c_name);
  END LOOP;
END;
$$;

ALTER TABLE public.staff_invitations
  ADD CONSTRAINT staff_invitations_role_scope_check CHECK (
    (staff_role = 'SUPER_ADMIN' AND actor IS NULL AND org IS NULL) OR
    (staff_role = 'ADMIN' AND actor IS NOT NULL AND org IS NULL) OR
    (staff_role = 'ORGANIZATION_COORDINATOR' AND actor IS NOT NULL AND org IS NOT NULL) OR
    (staff_role IN ('TEACHER', 'STUDENT') AND actor IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION public.staff_invitation(
  p_actor uuid,
  p_org uuid,
  p_role public.app_role_code,
  p_email text,
  p_name text,
  p_phone text DEFAULT NULL,
  p_finish uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  i public.staff_invitations;
  recipient uuid;
  rid uuid;
  dest text := lower(trim(p_email));
  mem_role text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  IF p_role = 'SUPER_ADMIN' THEN
    IF p_actor IS NOT NULL OR p_org IS NOT NULL THEN RAISE insufficient_privilege; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('accountio-initial-super-admin'));
  ELSE
    PERFORM public.require_owner(p_actor);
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
    IF EXISTS (SELECT FROM auth.users WHERE lower(email) = dest) OR
       EXISTS (SELECT FROM public.user_profiles WHERE lower(email::text) = dest) THEN RAISE unique_violation; END IF;
    INSERT INTO public.staff_invitations(email, staff_role, actor, org, full_name, phone)
      VALUES (dest, p_role, p_actor, p_org, p_name, p_phone) RETURNING * INTO i;
    INSERT INTO public.audit_logs(actor_user_id, organization_id, action, resource_type, resource_id, details)
      VALUES (p_actor, p_org, 'INVITATION_RESERVED', 'staff_invitations', i.id, jsonb_build_object('role', p_role));
  END IF;

  SELECT id INTO recipient FROM auth.users WHERE lower(email) = dest AND invited_at IS NOT NULL
    AND invited_at >= i.reserved_at AND raw_user_meta_data->>'accountio_invitation' = i.id::text
    AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until <= now()) FOR UPDATE;
  IF recipient IS NULL THEN
    IF EXISTS (SELECT FROM auth.users WHERE lower(email) = dest) THEN RAISE unique_violation; END IF;
    IF p_finish IS NOT NULL OR i.sent_at > clock_timestamp() - interval '5 minutes' THEN
      RETURN jsonb_build_object('state', 'pending');
    END IF;
    UPDATE public.staff_invitations SET sent_at = clock_timestamp() WHERE id = i.id;
    RETURN jsonb_build_object('state', 'send', 'id', i.id);
  END IF;

  INSERT INTO public.user_profiles(id, email, full_name, display_name, phone, primary_role_code, account_status, email_verified)
  VALUES (recipient, dest, i.full_name, i.full_name, i.phone, p_role, 'ACTIVE', false);

  INSERT INTO public.user_roles(user_id, role_id, organization_id, assigned_by)
  VALUES (recipient, rid, CASE WHEN p_role IN ('ORGANIZATION_COORDINATOR', 'TEACHER', 'STUDENT') THEN p_org ELSE NULL END, p_actor);

  IF p_org IS NOT NULL AND p_role IN ('ORGANIZATION_COORDINATOR', 'TEACHER', 'STUDENT') THEN
    mem_role := CASE WHEN p_role = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE p_role::text END;
    INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
    VALUES (p_org, recipient, mem_role, 'ACTIVE', true, p_actor, now())
    ON CONFLICT (organization_id, user_id, membership_role) DO UPDATE SET status = 'ACTIVE', is_primary = true, approved_by = p_actor, approved_at = now();
  END IF;

  UPDATE public.staff_invitations SET provisioned_id = recipient WHERE id = i.id;
  INSERT INTO public.audit_logs(actor_user_id, organization_id, action, resource_type, resource_id, details)
  VALUES (p_actor, p_org, 'STAFF_ACCOUNT_PROVISIONED', 'user_profiles', recipient, jsonb_build_object('role', p_role, 'invitation', i.id));
  RETURN jsonb_build_object('state', 'provisioned', 'user', recipient);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_invitation(uuid, uuid, public.app_role_code, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_invitation(uuid, uuid, public.app_role_code, text, text, text, uuid) TO service_role;

-- 3. Permission Templates & Change History Tables (real Supabase persistence)
CREATE TABLE IF NOT EXISTS public.permission_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 3 AND 100),
  description text NOT NULL DEFAULT '',
  role_code public.app_role_code NOT NULL CHECK (role_code IN ('ADMIN', 'ORGANIZATION_COORDINATOR', 'TEACHER', 'STUDENT', 'CUSTOM')),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_archived boolean NOT NULL DEFAULT FALSE,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.permission_template_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.permission_templates(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  role_code public.app_role_code NOT NULL,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  affected_permission_keys text[] NOT NULL DEFAULT '{}',
  before_overrides jsonb NOT NULL DEFAULT '[]'::jsonb,
  applied_overrides jsonb NOT NULL DEFAULT '[]'::jsonb,
  reason text NOT NULL,
  rolled_back_at timestamptz,
  rolled_back_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rollback_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.permission_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permission_template_changes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "permission_templates_owner_only" ON public.permission_templates;
CREATE POLICY "permission_templates_owner_only" ON public.permission_templates
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "permission_template_changes_owner_only" ON public.permission_template_changes;
CREATE POLICY "permission_template_changes_owner_only" ON public.permission_template_changes
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

REVOKE ALL ON public.permission_templates, public.permission_template_changes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.permission_templates, public.permission_template_changes TO service_role;

-- 3b. Durable Cross-Service Account Deletion State (idempotent & resumable)
CREATE TABLE IF NOT EXISTS public.account_deletion_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id uuid NOT NULL UNIQUE,
  actor_user_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  target_email text NOT NULL,
  reason text NOT NULL,
  has_retained_history boolean NOT NULL DEFAULT FALSE,
  state text NOT NULL DEFAULT 'DB_CLEANED' CHECK (state IN ('DB_CLEANED', 'AUTH_DELETED', 'COMPLETED', 'FAILED')),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_deletion_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "account_deletion_jobs_owner_only" ON public.account_deletion_jobs;
CREATE POLICY "account_deletion_jobs_owner_only" ON public.account_deletion_jobs
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
REVOKE ALL ON public.account_deletion_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.account_deletion_jobs TO service_role;

-- 4. Super Admin Complete Account Lifecycle RPC
CREATE FUNCTION public.super_admin_manage_account(actor uuid, payload jsonb)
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
    SELECT count(*) INTO dep_memberships FROM public.organization_memberships WHERE user_id = target AND status = 'ACTIVE';
    has_history := (dep_enrollments + dep_submissions + dep_grades + dep_attendance + dep_research + dep_certificates) > 0;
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
        'organizationMemberships', dep_memberships
      ),
      'hasRetainedAcademicHistory', has_history
    );
  END IF;

  IF length(reason_text) < 5 OR length(reason_text) > 500 THEN RAISE check_violation; END IF;

  IF act = 'edit_profile' THEN
    UPDATE public.user_profiles
    SET full_name = btrim(payload->>'fullName'),
        display_name = btrim(payload->>'fullName'),
        phone = nullif(btrim(coalesce(payload->>'phone', '')), '')
    WHERE id = target;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', 'ACCOUNT_PROFILE_UPDATED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act = 'change_role' THEN
    new_role_code := (payload->>'role')::public.app_role_code;
    IF new_role_code NOT IN ('ADMIN', 'ORGANIZATION_COORDINATOR', 'TEACHER', 'STUDENT') THEN
      RAISE insufficient_privilege;
    END IF;
    SELECT id INTO STRICT new_role_id FROM public.roles WHERE code = new_role_code::text AND is_system AND archived_at IS NULL;

    UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text
    WHERE user_id = target AND is_active = TRUE AND role_id IN (SELECT id FROM public.roles WHERE is_system = TRUE);

    SELECT organization_id INTO org_id FROM public.organization_memberships WHERE user_id = target AND status = 'ACTIVE' ORDER BY is_primary DESC, created_at ASC LIMIT 1;
    IF new_role_code = 'ORGANIZATION_COORDINATOR' AND org_id IS NULL THEN
      org_id := nullif(payload->>'organizationId', '')::uuid;
      IF org_id IS NULL THEN RAISE check_violation; END IF;
    END IF;

    INSERT INTO public.user_roles(user_id, role_id, organization_id, assigned_by)
    VALUES (target, new_role_id, CASE WHEN new_role_code = 'ADMIN' THEN NULL ELSE org_id END, actor);

    UPDATE public.user_profiles SET primary_role_code = new_role_code WHERE id = target;

    IF org_id IS NOT NULL THEN
      mem_role := CASE WHEN new_role_code = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' WHEN new_role_code = 'ADMIN' THEN 'STAFF' ELSE new_role_code::text END;
      INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
      VALUES (org_id, target, mem_role, 'ACTIVE', TRUE, actor, now())
      ON CONFLICT (organization_id, user_id, membership_role) DO UPDATE SET status = 'ACTIVE', is_primary = TRUE;
    END IF;

    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', org_id, 'ACCOUNT_ROLE_CHANGED', 'user_profiles', target,
      jsonb_build_object('previousRole', prof.primary_role_code, 'newRole', new_role_code, 'reason', reason_text));
    RETURN jsonb_build_object('updated', true);

  ELSIF act IN ('change_organization', 'add_membership', 'remove_membership') THEN
    org_id := nullif(payload->>'organizationId', '')::uuid;
    IF act = 'remove_membership' THEN
      IF org_id IS NULL THEN RAISE check_violation; END IF;
      UPDATE public.organization_memberships SET status = 'ARCHIVED', is_primary = FALSE
      WHERE user_id = target AND organization_id = org_id;
      UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text
      WHERE user_id = target AND organization_id = org_id AND is_active = TRUE;
      INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
      VALUES (actor, 'SUPER_ADMIN', org_id, 'ORG_MEMBERSHIP_REMOVED', 'user_profiles', target, jsonb_build_object('reason', reason_text));
      RETURN jsonb_build_object('updated', true);
    END IF;

    IF org_id IS NOT NULL THEN
      PERFORM FROM public.organizations WHERE id = org_id AND status = 'ACTIVE' AND archived_at IS NULL;
      IF NOT FOUND THEN RAISE no_data_found; END IF;
    END IF;

    IF act = 'change_organization' THEN
      UPDATE public.organization_memberships SET is_primary = FALSE WHERE user_id = target;
      IF org_id IS NULL THEN
        UPDATE public.organization_memberships SET status = 'ARCHIVED' WHERE user_id = target AND status = 'ACTIVE';
      END IF;
    END IF;

    IF org_id IS NOT NULL THEN
      mem_role := CASE WHEN prof.primary_role_code = 'ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' WHEN prof.primary_role_code = 'ADMIN' THEN 'STAFF' ELSE prof.primary_role_code::text END;
      INSERT INTO public.organization_memberships(organization_id, user_id, membership_role, status, is_primary, approved_by, approved_at)
      VALUES (org_id, target, mem_role, 'ACTIVE', TRUE, actor, now())
      ON CONFLICT (organization_id, user_id, membership_role) DO UPDATE SET status = 'ACTIVE', is_primary = TRUE;

      IF act = 'change_organization' THEN
        SELECT id INTO STRICT new_role_id FROM public.roles WHERE code = prof.primary_role_code::text AND is_system;
        UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text
        WHERE user_id = target AND role_id = new_role_id AND is_active = TRUE;
        INSERT INTO public.user_roles(user_id, role_id, organization_id, assigned_by)
        VALUES (target, new_role_id, CASE WHEN prof.primary_role_code = 'ADMIN' THEN NULL ELSE org_id END, actor);
      END IF;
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
    has_history := (dep_enrollments + dep_submissions + dep_grades + dep_attendance + dep_research + dep_certificates) > 0;

    INSERT INTO public.account_deletion_jobs(target_user_id, actor_user_id, target_email, reason, has_retained_history, state)
    VALUES (target, actor, prof.email::text, reason_text, has_history, 'DB_CLEANED')
    ON CONFLICT (target_user_id) DO UPDATE SET state = 'DB_CLEANED', last_error = NULL, updated_at = now();

    INSERT INTO public.audit_logs(actor_user_id, actor_role, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', 'ACCOUNT_PERMANENTLY_DELETED', 'user_profiles', target,
      jsonb_build_object('retainedAcademicHistory', has_history, 'reason', reason_text));

    -- Revoke all sessions, roles, overrides, memberships
    UPDATE public.user_roles SET is_active = FALSE, revoked_at = now(), revoked_by = actor, revocation_reason = reason_text WHERE user_id = target;
    DELETE FROM public.user_permission_overrides WHERE user_id = target;
    DELETE FROM public.organization_memberships WHERE user_id = target;

    IF has_history THEN
      -- Preserve academic & audit integrity while removing personal identifiers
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
          suspended_reason = 'Permanently deleted with academic history preserved'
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
END;
$$;
REVOKE ALL ON FUNCTION public.super_admin_manage_account(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_manage_account(uuid, jsonb) TO service_role;

-- 5. Comprehensive Dynamic Authority Management RPC (all registered non-owner permissions)
CREATE FUNCTION public.super_admin_permissions(actor uuid, payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  act text := payload->>'action';
  target uuid := nullif(payload->>'userId', '')::uuid;
  org uuid := nullif(payload->>'organizationId', '')::uuid;
  reason_text text := btrim(coalesce(payload->>'reason', ''));
  protected_keys text[] := ARRAY['permissions.manage', 'policies.manage', 'settings.manage', 'system.settings.manage'];
  item jsonb;
  perm text;
  decision text;
  expiry timestamptz;
  pid uuid;
  latest_ts timestamptz;
  prev_ts timestamptz;
  role_id_val uuid;
  role_code_val text;
  overrides_json jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  PERFORM public.require_owner(actor);

  IF act = 'list_user' THEN
    IF target IS NULL OR target = actor THEN RAISE insufficient_privilege; END IF;
    PERFORM 1 FROM public.user_profiles WHERE id = target AND primary_role_code <> 'SUPER_ADMIN';
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;

    SELECT max(updated_at) INTO latest_ts
    FROM public.user_permission_overrides
    WHERE user_id = target AND organization_id IS NOT DISTINCT FROM org;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'permissionKey', p.key,
      'effect', CASE WHEN o.expires_at IS NOT NULL AND o.expires_at <= now() THEN 'INHERIT' ELSE o.effect END,
      'expiresAt', o.expires_at,
      'organizationId', o.organization_id,
      'reason', o.reason
    )), '[]'::jsonb) INTO overrides_json
    FROM public.user_permission_overrides o
    JOIN public.permissions p ON p.id = o.permission_id
    WHERE o.user_id = target AND o.organization_id IS NOT DISTINCT FROM org;

    RETURN jsonb_build_object(
      'userId', target,
      'organizationId', org,
      'previousVersion', latest_ts,
      'overrides', overrides_json
    );

  ELSIF act = 'save_user_batch' THEN
    IF target IS NULL OR target = actor THEN RAISE insufficient_privilege; END IF;
    PERFORM 1 FROM public.user_profiles WHERE id = target AND primary_role_code <> 'SUPER_ADMIN' FOR UPDATE;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
    IF length(reason_text) < 5 OR length(reason_text) > 500 THEN RAISE check_violation; END IF;

    SELECT max(updated_at) INTO latest_ts
    FROM public.user_permission_overrides
    WHERE user_id = target AND organization_id IS NOT DISTINCT FROM org;
    prev_ts := nullif(payload->>'previousVersion', '')::timestamptz;
    IF latest_ts IS DISTINCT FROM prev_ts THEN RAISE serialization_failure; END IF;

    FOR item IN SELECT * FROM jsonb_array_elements(coalesce(payload->'changes', '[]'::jsonb)) LOOP
      perm := item->>'permissionKey';
      decision := item->>'effect';
      expiry := nullif(item->>'expiresAt', '')::timestamptz;
      IF perm = ANY(protected_keys) THEN RAISE insufficient_privilege; END IF;
      SELECT id INTO pid FROM public.permissions WHERE key = perm;
      IF pid IS NULL THEN RAISE check_violation; END IF;
      IF decision NOT IN ('ALLOW', 'DENY', 'INHERIT') THEN RAISE check_violation; END IF;
      IF expiry IS NOT NULL AND (expiry <= now() OR expiry > now() + interval '30 days' OR decision = 'INHERIT') THEN
        RAISE check_violation;
      END IF;

      IF decision = 'INHERIT' THEN
        DELETE FROM public.user_permission_overrides
        WHERE user_id = target AND permission_id = pid AND organization_id IS NOT DISTINCT FROM org;
      ELSE
        INSERT INTO public.user_permission_overrides(user_id, permission_id, organization_id, effect, reason, granted_by, expires_at)
        VALUES (target, pid, org, decision, reason_text, actor, expiry)
        ON CONFLICT (user_id, permission_id, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
        DO UPDATE SET effect = EXCLUDED.effect, reason = EXCLUDED.reason, granted_by = actor, expires_at = EXCLUDED.expires_at, updated_at = now();
      END IF;

      INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
      VALUES (actor, 'SUPER_ADMIN', org, 'PERMISSION_' || decision, 'user_permission_override', target,
        jsonb_build_object('key', perm, 'effect', decision, 'expiresAt', expiry, 'reason', reason_text));
    END LOOP;

    SELECT max(updated_at) INTO latest_ts
    FROM public.user_permission_overrides
    WHERE user_id = target AND organization_id IS NOT DISTINCT FROM org;
    RETURN jsonb_build_object('saved', true, 'previousVersion', latest_ts);

  ELSIF act = 'list_role' THEN
    role_code_val := payload->>'roleCode';
    SELECT id INTO role_id_val FROM public.roles WHERE code = role_code_val AND archived_at IS NULL;
    IF role_id_val IS NULL THEN RAISE no_data_found; END IF;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'permissionKey', p.key,
      'effect', CASE WHEN o.expires_at IS NOT NULL AND o.expires_at <= now() THEN 'INHERIT' ELSE o.effect END,
      'expiresAt', o.expires_at,
      'organizationId', o.organization_id
    )), '[]'::jsonb) INTO overrides_json
    FROM public.role_permission_overrides o
    JOIN public.permissions p ON p.id = o.permission_id
    WHERE o.role_id = role_id_val AND o.organization_id IS NOT DISTINCT FROM org;

    RETURN jsonb_build_object(
      'roleCode', role_code_val,
      'organizationId', org,
      'overrides', overrides_json
    );

  ELSIF act = 'save_role_batch' THEN
    role_code_val := payload->>'roleCode';
    IF role_code_val = 'SUPER_ADMIN' THEN RAISE insufficient_privilege; END IF;
    SELECT id INTO role_id_val FROM public.roles WHERE code = role_code_val AND archived_at IS NULL;
    IF role_id_val IS NULL THEN RAISE no_data_found; END IF;
    IF length(reason_text) < 5 OR length(reason_text) > 500 THEN RAISE check_violation; END IF;

    FOR item IN SELECT * FROM jsonb_array_elements(coalesce(payload->'changes', '[]'::jsonb)) LOOP
      perm := item->>'permissionKey';
      decision := item->>'effect';
      expiry := nullif(item->>'expiresAt', '')::timestamptz;
      IF perm = ANY(protected_keys) THEN RAISE insufficient_privilege; END IF;
      SELECT id INTO pid FROM public.permissions WHERE key = perm;
      IF pid IS NULL OR decision NOT IN ('ALLOW', 'DENY', 'INHERIT') THEN RAISE check_violation; END IF;
      IF expiry IS NOT NULL AND (expiry <= now() OR expiry > now() + interval '30 days' OR decision = 'INHERIT') THEN
        RAISE check_violation;
      END IF;

      IF decision = 'INHERIT' THEN
        DELETE FROM public.role_permission_overrides
        WHERE role_id = role_id_val AND permission_id = pid AND organization_id IS NOT DISTINCT FROM org;
      ELSE
        INSERT INTO public.role_permission_overrides(role_id, permission_id, organization_id, effect, expires_at, created_by, reason)
        VALUES (role_id_val, pid, org, decision, expiry, actor, reason_text)
        ON CONFLICT (role_id, permission_id, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
        DO UPDATE SET effect = EXCLUDED.effect, expires_at = EXCLUDED.expires_at, created_by = actor, reason = EXCLUDED.reason;
      END IF;

      INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, details)
      VALUES (actor, 'SUPER_ADMIN', org, 'ROLE_PERMISSION_' || decision, 'role_permission_override',
        jsonb_build_object('roleCode', role_code_val, 'key', perm, 'effect', decision, 'expiresAt', expiry, 'reason', reason_text));
    END LOOP;

    RETURN jsonb_build_object('saved', true);
  END IF;

  RAISE check_violation;
END;
$$;
REVOKE ALL ON FUNCTION public.super_admin_permissions(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_permissions(uuid, jsonb) TO service_role;

-- 6. Permission Templates RPC
CREATE FUNCTION public.super_admin_permission_templates(actor uuid, payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  act text := payload->>'action';
  tid uuid := nullif(payload->>'templateId', '')::uuid;
  cid uuid := nullif(payload->>'changeSetId', '')::uuid;
  tmpl public.permission_templates;
  cs public.permission_template_changes;
  role_id_val uuid;
  rule jsonb;
  pid uuid;
  perm text;
  eff text;
  reason_text text := btrim(coalesce(payload->>'reason', ''));
  before_list jsonb := '[]'::jsonb;
  applied_list jsonb := '[]'::jsonb;
  affected_keys text[] := '{}';
  existing_eff text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
  PERFORM public.require_owner(actor);

  IF act = 'list' THEN
    RETURN jsonb_build_object(
      'templates', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'description', t.description, 'roleCode', t.role_code,
        'organizationId', t.organization_id, 'rules', t.rules, 'isArchived', t.is_archived, 'updatedAt', t.updated_at
      ) ORDER BY t.updated_at DESC) FROM public.permission_templates t WHERE t.is_archived = FALSE), '[]'::jsonb),
      'organizations', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'shortCode', coalesce(o.short_code, '')) ORDER BY o.name)
        FROM public.organizations o WHERE o.status = 'ACTIVE' AND o.archived_at IS NULL), '[]'::jsonb),
      'changeSets', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'templateId', c.template_id, 'roleCode', c.role_code, 'organizationId', c.organization_id,
        'affectedPermissionKeys', c.affected_permission_keys, 'reason', c.reason, 'createdAt', c.created_at, 'rolledBackAt', c.rolled_back_at
      ) ORDER BY c.created_at DESC) FROM (SELECT * FROM public.permission_template_changes ORDER BY created_at DESC LIMIT 30) c), '[]'::jsonb)
    );
  ELSIF act = 'create' THEN
    INSERT INTO public.permission_templates(name, description, role_code, organization_id, rules, created_by)
    VALUES (
      btrim(payload->'template'->>'name'),
      coalesce(payload->'template'->>'description', ''),
      (payload->'template'->>'roleCode')::public.app_role_code,
      nullif(payload->'template'->>'organizationId', '')::uuid,
      payload->'template'->'rules',
      actor
    ) RETURNING * INTO tmpl;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', tmpl.organization_id, 'PERMISSION_TEMPLATE_CREATED', 'permission_templates', tmpl.id, jsonb_build_object('name', tmpl.name));
    RETURN jsonb_build_object('id', tmpl.id);
  ELSIF act = 'update' THEN
    UPDATE public.permission_templates
    SET name = btrim(payload->'template'->>'name'),
        description = coalesce(payload->'template'->>'description', ''),
        role_code = (payload->'template'->>'roleCode')::public.app_role_code,
        organization_id = nullif(payload->'template'->>'organizationId', '')::uuid,
        rules = payload->'template'->'rules',
        updated_at = now()
    WHERE id = tid RETURNING * INTO tmpl;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    RETURN jsonb_build_object('id', tmpl.id);
  ELSIF act = 'archive' THEN
    UPDATE public.permission_templates SET is_archived = TRUE, updated_at = now() WHERE id = tid;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    RETURN jsonb_build_object('archived', true);
  ELSIF act = 'apply' THEN
    IF length(reason_text) < 5 THEN RAISE check_violation; END IF;
    SELECT * INTO tmpl FROM public.permission_templates WHERE id = tid AND is_archived = FALSE FOR SHARE;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    SELECT id INTO STRICT role_id_val FROM public.roles WHERE code = tmpl.role_code::text AND archived_at IS NULL;

    FOR rule IN SELECT * FROM jsonb_array_elements(tmpl.rules) LOOP
      perm := rule->>'permissionKey';
      eff := rule->>'effect';
      affected_keys := array_append(affected_keys, perm);
      SELECT id INTO STRICT pid FROM public.permissions WHERE key = perm;

      SELECT effect INTO existing_eff FROM public.role_permission_overrides
      WHERE role_id = role_id_val AND permission_id = pid AND organization_id IS NOT DISTINCT FROM tmpl.organization_id;

      before_list := before_list || jsonb_build_object('permissionKey', perm, 'effect', coalesce(existing_eff, 'INHERIT'));
      applied_list := applied_list || jsonb_build_object('permissionKey', perm, 'effect', eff);

      IF eff = 'INHERIT' THEN
        DELETE FROM public.role_permission_overrides
        WHERE role_id = role_id_val AND permission_id = pid AND organization_id IS NOT DISTINCT FROM tmpl.organization_id;
      ELSE
        INSERT INTO public.role_permission_overrides(role_id, permission_id, organization_id, effect, created_by, reason)
        VALUES (role_id_val, pid, tmpl.organization_id, eff, actor, reason_text)
        ON CONFLICT (role_id, permission_id, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
        DO UPDATE SET effect = EXCLUDED.effect, created_by = actor, reason = EXCLUDED.reason;
      END IF;
    END LOOP;

    INSERT INTO public.permission_template_changes(template_id, actor_user_id, role_code, organization_id, affected_permission_keys, before_overrides, applied_overrides, reason)
    VALUES (tmpl.id, actor, tmpl.role_code, tmpl.organization_id, affected_keys, before_list, applied_list, reason_text)
    RETURNING * INTO cs;

    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', tmpl.organization_id, 'PERMISSION_TEMPLATE_APPLIED', 'permission_templates', tmpl.id, jsonb_build_object('changeSetId', cs.id, 'reason', reason_text));
    RETURN jsonb_build_object('changeSetId', cs.id);
  ELSIF act = 'rollback' THEN
    IF length(reason_text) < 5 THEN RAISE check_violation; END IF;
    SELECT * INTO cs FROM public.permission_template_changes WHERE id = cid AND rolled_back_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE no_data_found; END IF;
    SELECT id INTO STRICT role_id_val FROM public.roles WHERE code = cs.role_code::text AND archived_at IS NULL;

    FOR rule IN SELECT * FROM jsonb_array_elements(cs.before_overrides) LOOP
      perm := rule->>'permissionKey';
      eff := rule->>'effect';
      SELECT id INTO STRICT pid FROM public.permissions WHERE key = perm;
      IF eff = 'INHERIT' THEN
        DELETE FROM public.role_permission_overrides
        WHERE role_id = role_id_val AND permission_id = pid AND organization_id IS NOT DISTINCT FROM cs.organization_id;
      ELSE
        INSERT INTO public.role_permission_overrides(role_id, permission_id, organization_id, effect, created_by, reason)
        VALUES (role_id_val, pid, cs.organization_id, eff, actor, reason_text)
        ON CONFLICT (role_id, permission_id, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
        DO UPDATE SET effect = EXCLUDED.effect, created_by = actor, reason = EXCLUDED.reason;
      END IF;
    END LOOP;

    UPDATE public.permission_template_changes SET rolled_back_at = now(), rolled_back_by = actor, rollback_reason = reason_text WHERE id = cs.id;
    INSERT INTO public.audit_logs(actor_user_id, actor_role, organization_id, action, resource_type, resource_id, details)
    VALUES (actor, 'SUPER_ADMIN', cs.organization_id, 'PERMISSION_TEMPLATE_ROLLED_BACK', 'permission_template_changes', cs.id, jsonb_build_object('reason', reason_text));
    RETURN jsonb_build_object('rolledBack', true);
  END IF;

  RAISE check_violation;
END;
$$;
REVOKE ALL ON FUNCTION public.super_admin_permission_templates(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_permission_templates(uuid, jsonb) TO service_role;

COMMIT;
