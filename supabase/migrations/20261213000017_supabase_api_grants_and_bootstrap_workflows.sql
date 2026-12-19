-- 017: server operations and a six-field signup directory.
BEGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

-- Limit grants to LMS relations. Leave extension objects and future defaults alone.
REVOKE ALL ON public.organizations, public.audit_logs, public.user_roles, public.roles,
 public.permissions, public.role_permissions, public.organization_memberships,
 public.user_profiles, public.role_permission_overrides, public.organization_permissions,
 public.user_permission_overrides, public.approval_requests, public.approval_history,
 public.teacher_applications, public.student_applications, public.support_tickets,
 public.support_ticket_messages, public.notifications, public.announcements,
 public.user_preferences, public.user_notification_preferences
 FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.organizations, public.user_roles, public.roles, public.permissions,
 public.role_permissions, public.organization_memberships, public.user_profiles,
 public.role_permission_overrides, public.organization_permissions, public.user_permission_overrides,
 public.approval_requests, public.student_applications, public.user_preferences,
 public.user_notification_preferences, public.notifications, public.audit_logs,
 public.policies, public.policy_versions, public.policy_exceptions, public.courses,
 public.modules, public.lectures, public.enrollments, public.batches, public.batch_organizations,
 public.teacher_assignments, public.scheduled_classes, public.attendance_sessions,
 public.lecture_progress, public.quiz_attempts, public.quiz_reset_requests, public.certificates,
 public.certificate_eligibility TO service_role;
GRANT INSERT ON public.audit_logs, public.enrollments, public.attendance_records TO service_role;
GRANT INSERT, UPDATE ON public.courses, public.modules, public.lectures, public.policy_versions TO service_role;
GRANT UPDATE (is_read,read_at) ON public.notifications TO service_role;
-- Auth reconciliation can only advance a verified pending application.
CREATE FUNCTION public.sync_auth_profile(actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 UPDATE public.user_profiles p SET email=a.email,email_verified=a.email_confirmed_at IS NOT NULL,
 account_status=CASE WHEN a.email_confirmed_at IS NOT NULL AND p.account_status='PENDING_EMAIL'
 THEN 'PENDING_APPROVAL'::public.account_status ELSE p.account_status END
 FROM auth.users a WHERE a.id=actor AND p.id=a.id AND a.deleted_at IS NULL AND a.email IS NOT NULL
 AND (a.banned_until IS NULL OR a.banned_until<=now());
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
END $$;

CREATE FUNCTION public.manage_lms_account(actor uuid, target uuid, suspend boolean, reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE kind public.app_role_code; target_role public.app_role_code;
BEGIN
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor;
 SELECT primary_role_code INTO STRICT target_role FROM public.user_profiles WHERE id=target FOR UPDATE;
 IF auth.role() IS DISTINCT FROM 'service_role' OR kind NOT IN ('SUPER_ADMIN','ADMIN') OR target=actor
 OR NOT public.active_lms_role(actor,kind,NULL) OR target_role='SUPER_ADMIN'
 OR EXISTS(SELECT FROM public.user_roles u JOIN public.roles r ON r.id=u.role_id WHERE u.user_id=target AND r.code='SUPER_ADMIN')
 OR (kind='ADMIN' AND (target_role NOT IN ('TEACHER','STUDENT') OR NOT public.has_permission(lower(target_role::text)||'s.manage',NULL,actor)))
 OR length(trim(reason))<5 OR reason IS NULL OR suspend IS NULL THEN RAISE insufficient_privilege; END IF;
 UPDATE public.user_profiles SET account_status=CASE WHEN suspend THEN 'SUSPENDED'::public.account_status ELSE 'ACTIVE'::public.account_status END,
 suspended_reason=CASE WHEN suspend THEN reason END
 WHERE id=target AND archived_at IS NULL AND account_status::text=CASE WHEN suspend THEN 'ACTIVE' ELSE 'SUSPENDED' END;
 IF NOT FOUND THEN RAISE no_data_found; END IF;
 INSERT INTO public.audit_logs(actor_user_id,actor_role,action,resource_type,resource_id,details)
 VALUES(actor,kind,CASE WHEN suspend THEN 'ACCOUNT_SUSPENDED' ELSE 'ACCOUNT_RESTORED' END,'user_profiles',target,jsonb_build_object('reason',reason));
END $$;
GRANT SELECT ON public.policies,public.policy_versions TO authenticated;

-- Table ACLs may coexist with column ACLs from an older installation.
DO $$
DECLARE t regclass; cols text;
BEGIN
  FOREACH t IN ARRAY ARRAY['public.organizations'::regclass,'public.audit_logs'::regclass] LOOP
    SELECT string_agg(quote_ident(attname), ',') INTO cols FROM pg_attribute
    WHERE attrelid=t AND attnum>0 AND NOT attisdropped;
    EXECUTE format('REVOKE ALL (%s) ON %s FROM PUBLIC,anon,authenticated,service_role',cols,t);
  END LOOP;
END $$;
DROP POLICY organizations_active_public_list ON public.organizations;
CREATE POLICY public_directory ON public.organizations FOR SELECT TO anon,authenticated
 USING (status='ACTIVE' AND archived_at IS NULL);
GRANT SELECT (id,name,slug,short_code,organization_type,city) ON public.organizations TO anon,authenticated;

-- Reject indirect FK SET NULL, cascades and privileged function mutations too.
CREATE FUNCTION public.reject_audit_change() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Audit records are append only' USING ERRCODE='42501';
END $$;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON public.audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_change();

CREATE FUNCTION public.active_lms_role(actor uuid, wanted public.app_role_code, org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
  SELECT FROM public.user_profiles p JOIN public.user_roles u ON u.user_id=p.id
  JOIN public.roles r ON r.id=u.role_id JOIN auth.users a ON a.id=p.id
  WHERE p.id=actor AND p.primary_role_code=wanted AND p.account_status='ACTIVE'
   AND p.email_verified AND p.archived_at IS NULL AND a.email_confirmed_at IS NOT NULL
   AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now())
   AND r.is_system AND r.code=wanted::text AND r.archived_at IS NULL
   AND u.is_active AND u.revoked_at IS NULL AND u.starts_at<=now() AND (u.expires_at IS NULL OR u.expires_at>now())
   AND (u.organization_id IS NULL OR u.organization_id=org)
   AND (wanted NOT IN ('SUPER_ADMIN','ADMIN') OR u.organization_id IS NULL)
   AND (wanted<>'ORGANIZATION_COORDINATOR' OR u.organization_id=org)
   AND (u.organization_id IS NULL OR EXISTS (
    SELECT FROM public.organization_memberships m JOIN public.organizations o ON o.id=m.organization_id
    WHERE m.user_id=actor AND m.organization_id=org AND m.status='ACTIVE' AND o.status='ACTIVE' AND o.archived_at IS NULL
      AND m.membership_role=CASE WHEN wanted='ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE wanted::text END))
 )
$$;

CREATE OR REPLACE FUNCTION public.is_org_coordinator(p_org_id uuid,p_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.active_lms_role(p_user_id,'ORGANIZATION_COORDINATOR',p_org_id)
$$;

-- Avoid trusting a caller-supplied identity or exposing functions to browser roles.
CREATE FUNCTION public.require_owner(actor uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.is_super_admin(actor)
    OR NOT public.active_lms_role(actor,'SUPER_ADMIN',NULL)
    OR NOT public.has_permission('organizations.manage',NULL,actor)
    OR EXISTS (SELECT FROM public.user_permission_overrides u JOIN public.permissions p ON p.id=u.permission_id
      WHERE u.user_id=actor AND p.key='organizations.manage' AND u.effect='DENY' AND u.organization_id IS NULL
      AND (u.expires_at IS NULL OR u.expires_at>now())) THEN
   RAISE EXCEPTION 'Owner required' USING ERRCODE='42501';
 END IF;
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
BEGIN
  PERFORM public.require_owner(p_actor_user_id);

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
  PERFORM public.require_owner(p_actor_user_id);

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


-- An Auth HTTP request cannot share a transaction with a database function.
-- Reserve the owner slot and destination before delivery, then resume by the nonce.
CREATE TABLE public.staff_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE, staff_role public.app_role_code NOT NULL,
 actor uuid REFERENCES public.user_profiles(id), org uuid REFERENCES public.organizations(id),
 full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 255), phone text,
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(), sent_at timestamptz,
 provisioned_id uuid UNIQUE REFERENCES public.user_profiles(id),
 CHECK ((staff_role='SUPER_ADMIN' AND actor IS NULL AND org IS NULL) OR
   (staff_role='ADMIN' AND actor IS NOT NULL AND org IS NULL) OR
   (staff_role='ORGANIZATION_COORDINATOR' AND actor IS NOT NULL AND org IS NOT NULL))
);
CREATE UNIQUE INDEX first_owner_slot ON public.staff_invitations(staff_role) WHERE staff_role='SUPER_ADMIN';
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_invitations FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.staff_invitation(p_actor uuid,p_org uuid,p_role public.app_role_code,
 p_email text,p_name text,p_phone text DEFAULT NULL,p_finish uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 i public.staff_invitations;
 recipient uuid;
 rid uuid;
 dest text:=lower(trim(p_email));
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 IF p_role='SUPER_ADMIN' THEN
   IF p_actor IS NOT NULL OR p_org IS NOT NULL THEN RAISE insufficient_privilege; END IF;
   PERFORM pg_advisory_xact_lock(hashtext('accountio-initial-super-admin'));
 ELSE
   PERFORM public.require_owner(p_actor);
 END IF;
 IF p_org IS NOT NULL THEN
   PERFORM FROM public.organizations WHERE id=p_org AND status='ACTIVE' AND archived_at IS NULL FOR SHARE;
   IF NOT FOUND THEN RAISE no_data_found; END IF;
 END IF;
 SELECT id INTO STRICT rid FROM public.roles WHERE code=p_role::text AND is_system AND archived_at IS NULL FOR SHARE;
 PERFORM pg_advisory_xact_lock(17,hashtext(dest));
 SELECT * INTO i FROM public.staff_invitations WHERE email=dest FOR UPDATE;
 IF FOUND THEN
   IF (i.actor,i.org,i.staff_role,i.full_name,i.phone) IS DISTINCT FROM (p_actor,p_org,p_role,p_name,p_phone)
      OR (p_finish IS NOT NULL AND p_finish<>i.id) THEN RAISE unique_violation; END IF;
   IF i.provisioned_id IS NOT NULL THEN
     RETURN jsonb_build_object('state','existing','user',i.provisioned_id);
   END IF;
 ELSIF p_finish IS NOT NULL THEN RAISE no_data_found;
 END IF;

 -- A verified owner or a still-valid unverified invitation blocks a second owner.
 -- Future and expired grants are not current owners. The reserved slot survives suspension.
 IF p_role='SUPER_ADMIN' AND EXISTS (
   SELECT FROM public.user_roles u JOIN public.user_profiles p ON p.id=u.user_id
   WHERE u.role_id=rid AND (public.is_super_admin(u.user_id) OR
    (NOT p.email_verified AND p.account_status IN ('ACTIVE','PENDING_EMAIL') AND p.archived_at IS NULL
     AND u.is_active AND u.revoked_at IS NULL AND u.starts_at<=now() AND (u.expires_at IS NULL OR u.expires_at>now())))
 ) THEN RAISE unique_violation; END IF;

 IF i.id IS NULL THEN
   IF EXISTS(SELECT FROM auth.users WHERE lower(email)=dest) OR
      EXISTS(SELECT FROM public.user_profiles WHERE lower(email::text)=dest) THEN RAISE unique_violation; END IF;
   INSERT INTO public.staff_invitations(email,staff_role,actor,org,full_name,phone)
     VALUES(dest,p_role,p_actor,p_org,p_name,p_phone) RETURNING * INTO i;
   INSERT INTO public.audit_logs(actor_user_id,organization_id,action,resource_type,resource_id,details)
     VALUES(p_actor,p_org,'INVITATION_RESERVED','staff_invitations',i.id,jsonb_build_object('role',p_role));
 END IF;

 SELECT id INTO recipient FROM auth.users WHERE lower(email)=dest AND invited_at IS NOT NULL
   AND invited_at>=i.reserved_at AND raw_user_meta_data->>'accountio_invitation'=i.id::text
   AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=now()) FOR UPDATE;
 IF recipient IS NULL THEN
   IF EXISTS(SELECT FROM auth.users WHERE lower(email)=dest) THEN RAISE unique_violation; END IF;
   IF p_finish IS NOT NULL OR i.sent_at>clock_timestamp()-interval '5 minutes' THEN
     RETURN jsonb_build_object('state','pending');
   END IF;
   UPDATE public.staff_invitations SET sent_at=clock_timestamp() WHERE id=i.id;
   RETURN jsonb_build_object('state','send','id',i.id);
 END IF;
 INSERT INTO public.user_profiles(id,email,full_name,display_name,phone,primary_role_code,account_status,email_verified)
 VALUES(recipient,dest,i.full_name,i.full_name,i.phone,p_role,'ACTIVE',false);
 INSERT INTO public.user_roles(user_id,role_id,organization_id,assigned_by) VALUES(recipient,rid,p_org,p_actor);
 IF p_role='ORGANIZATION_COORDINATOR' THEN
   INSERT INTO public.organization_memberships(organization_id,user_id,membership_role,status,is_primary,approved_by,approved_at)
   VALUES(p_org,recipient,'COORDINATOR','ACTIVE',true,p_actor,now());
 END IF;
 UPDATE public.staff_invitations SET provisioned_id=recipient WHERE id=i.id;
 INSERT INTO public.audit_logs(actor_user_id,organization_id,action,resource_type,resource_id,details)
 VALUES(p_actor,p_org,p_role::text||'_INVITED','user_profiles',recipient,jsonb_build_object('reservation',i.id));
 RETURN jsonb_build_object('state','provisioned','user',recipient);
END $$;


CREATE FUNCTION public.register_application(p_user uuid,p_email text,p_form jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 kind public.app_role_code:=(p_form->>'applicantType')::public.app_role_code;
 org uuid:=(p_form->>'organizationId')::uuid;
 nm text:=trim(p_form->>'fullName');
 tel text:=p_form->>'phone';
 independent boolean:=coalesce((p_form->>'isIndependent')::boolean,false);
 platform boolean:=true;
 app uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR kind IS NULL OR kind NOT IN ('TEACHER','STUDENT')
  OR NOT EXISTS(SELECT FROM auth.users WHERE id=p_user AND lower(email)=lower(p_email) AND invited_at IS NULL AND deleted_at IS NULL)
  OR EXISTS(SELECT FROM public.staff_invitations WHERE email=lower(p_email)) THEN RAISE insufficient_privilege; END IF;
 IF org IS NOT NULL THEN
   PERFORM FROM public.organizations WHERE id=org AND status='ACTIVE' AND archived_at IS NULL FOR SHARE;
   IF NOT FOUND THEN RAISE no_data_found; END IF;
 END IF;
 INSERT INTO public.user_profiles(id,email,full_name,display_name,phone,primary_role_code)
 VALUES(p_user,lower(p_email),nm,nm,tel,kind);
 IF kind='STUDENT' THEN
   IF independent<>(org IS NULL) OR (p_form->>'policyConsent')::boolean IS NOT TRUE THEN RAISE check_violation; END IF;
   platform:=independent OR EXISTS(SELECT FROM public.organization_permissions op JOIN public.permissions p ON p.id=op.permission_id
    WHERE op.organization_id=org AND p.key='students.approve' AND op.effect='DENY');
   INSERT INTO public.student_applications(applicant_user_id,organization_id,is_independent,full_name,email,phone,
    registration_or_roll_number,degree_or_department,semester,course_preference_slug,policy_consent,policy_consent_at,routed_to_accountio)
   VALUES(p_user,org,independent,nm,p_email,tel,p_form->>'registrationOrRollNumber',p_form->>'degreeOrDepartment',
    p_form->>'semester',p_form->>'coursePreferenceSlug',true,now(),platform) RETURNING id INTO app;
 ELSE
   INSERT INTO public.teacher_applications(applicant_user_id,organization_id,full_name,email,phone,designation,qualifications,expertise,experience_years)
   VALUES(p_user,org,nm,p_email,tel,p_form->>'designation',p_form->>'qualifications',p_form->>'expertise',(p_form->>'experienceYears')::int)
   RETURNING id INTO app;
 END IF;
 INSERT INTO public.approval_requests(request_type,applicant_user_id,organization_id,target_entity_type,target_entity_id,title,assigned_reviewer_role)
 VALUES((kind::text||'_APPLICATION')::public.approval_request_type,p_user,org,lower(kind::text)||'_applications',app,
 kind::text||' Application — '||nm,(CASE WHEN platform THEN 'ADMIN' ELSE 'ORGANIZATION_COORDINATOR' END)::public.app_role_code);
 INSERT INTO public.audit_logs(actor_user_id,actor_role,organization_id,action,resource_type,resource_id)
 VALUES(p_user,kind,org,'REGISTRATION_SUBMITTED','applications',app);
 RETURN app;
END $$;

CREATE FUNCTION public.review_application(p_request_id uuid,p_reviewer_id uuid,p_decision public.approval_status,p_reason text,p_expected_version integer)
RETURNS public.approval_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a public.approval_requests;
 kind public.app_role_code;
 reviewer public.app_role_code;
 org uuid;
BEGIN
 SELECT * INTO STRICT a FROM public.approval_requests WHERE id=p_request_id FOR UPDATE;
 org:=a.organization_id;
 SELECT primary_role_code INTO STRICT reviewer FROM public.user_profiles WHERE id=p_reviewer_id;
 kind:=CASE WHEN a.request_type='STUDENT_APPLICATION' THEN 'STUDENT' ELSE 'TEACHER' END;
 IF auth.role() IS DISTINCT FROM 'service_role' OR a.request_type NOT IN ('STUDENT_APPLICATION','TEACHER_APPLICATION')
  OR a.applicant_user_id=p_reviewer_id OR p_decision NOT IN ('APPROVED','REJECTED','INFO_REQUESTED')
  OR reviewer NOT IN ('SUPER_ADMIN','ADMIN','ORGANIZATION_COORDINATOR')
  OR NOT public.active_lms_role(p_reviewer_id,reviewer,org)
  OR (reviewer='ORGANIZATION_COORDINATOR' AND (kind<>'STUDENT' OR a.assigned_reviewer_role IS DISTINCT FROM reviewer))
  OR NOT public.has_permission(lower(kind::text)||'s.approve',org,p_reviewer_id) THEN RAISE insufficient_privilege; END IF;
 IF org IS NOT NULL AND NOT EXISTS(SELECT FROM public.organizations WHERE id=org AND status='ACTIVE' AND archived_at IS NULL)
 THEN RAISE no_data_found; END IF;
 SELECT * INTO a FROM public.process_approval_decision(p_request_id,p_reviewer_id,p_decision,p_reason,p_expected_version);
 UPDATE public.user_profiles SET account_status=(CASE WHEN p_decision='APPROVED' THEN 'ACTIVE' ELSE p_decision::text END)::public.account_status
 WHERE id=a.applicant_user_id AND primary_role_code=kind AND email_verified AND archived_at IS NULL
 AND account_status IN ('INFO_REQUESTED','PENDING_APPROVAL')
 AND EXISTS (SELECT FROM auth.users WHERE id=a.applicant_user_id AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL);
 IF NOT FOUND THEN RAISE EXCEPTION 'CONFLICT_APPLICANT_NOT_READY'; END IF;
 IF kind='STUDENT' THEN
   UPDATE public.student_applications SET status=p_decision,decision_reason=p_reason,reviewed_by=p_reviewer_id,reviewed_at=now()
   WHERE id=a.target_entity_id AND applicant_user_id=a.applicant_user_id AND organization_id IS NOT DISTINCT FROM org AND policy_consent;
 ELSE
   UPDATE public.teacher_applications SET status=p_decision,decision_reason=p_reason,reviewed_by=p_reviewer_id,reviewed_at=now()
   WHERE id=a.target_entity_id AND applicant_user_id=a.applicant_user_id AND organization_id IS NOT DISTINCT FROM org;
 END IF;
 IF NOT FOUND THEN RAISE no_data_found; END IF;
 IF p_decision='APPROVED' THEN
   INSERT INTO public.user_roles(user_id,role_id,organization_id,assigned_by)
   VALUES(a.applicant_user_id,(SELECT id FROM public.roles WHERE code=kind::text AND is_system AND archived_at IS NULL),org,p_reviewer_id);
   IF org IS NOT NULL THEN
     INSERT INTO public.organization_memberships(organization_id,user_id,membership_role,status,is_primary,approved_by,approved_at)
     VALUES(org,a.applicant_user_id,kind::text,'ACTIVE',true,p_reviewer_id,now());
   END IF;
 END IF;
 INSERT INTO public.notifications(recipient_user_id,category,title,body,action_url)
 VALUES(a.applicant_user_id,'ACCOUNT_SECURITY','Application '||lower(p_decision::text),p_reason,'/auth/status');
 INSERT INTO public.audit_logs(actor_user_id,actor_role,organization_id,action,resource_type,resource_id,details)
 VALUES(p_reviewer_id,reviewer,org,'APPROVAL_'||p_decision::text,'approval_requests',a.id,jsonb_build_object('reason',p_reason));
 RETURN a;
END $$;

CREATE FUNCTION public.workspace_settings(actor uuid, changes jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE profile public.user_profiles; pref public.user_preferences; alerts public.user_notification_preferences;
 n jsonb:=changes->'notifications'; membership public.organization_memberships;
BEGIN
 SELECT * INTO STRICT profile FROM public.user_profiles WHERE id=actor FOR UPDATE;
 SELECT * INTO membership FROM public.organization_memberships WHERE user_id=actor AND status='ACTIVE'
 ORDER BY is_primary DESC, created_at LIMIT 1;
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.active_lms_role(actor,profile.primary_role_code,membership.organization_id)
 THEN RAISE insufficient_privilege; END IF;
 IF changes<>'{}' THEN
   UPDATE public.user_profiles SET display_name=coalesce(changes->>'displayName',display_name),
    phone=coalesce(changes->>'phone',phone),biography=coalesce(changes->>'biography',biography),
    preferred_theme=coalesce(changes->>'theme',preferred_theme),preferred_locale=coalesce(changes->>'preferredLocale',preferred_locale)
   WHERE id=actor RETURNING * INTO profile;
   INSERT INTO public.user_preferences(user_id) VALUES(actor) ON CONFLICT DO NOTHING;
   INSERT INTO public.user_notification_preferences(user_id) VALUES(actor) ON CONFLICT DO NOTHING;
   UPDATE public.user_preferences SET theme=profile.preferred_theme,preferred_locale=profile.preferred_locale,
    sidebar_collapsed=coalesce((changes->>'sidebarCollapsed')::boolean,sidebar_collapsed),
    reduced_motion=coalesce((changes->>'reducedMotion')::boolean,reduced_motion),updated_at=now() WHERE user_id=actor;
   UPDATE public.user_notification_preferences SET
    announcements_enabled=coalesce((n->>'announcements')::boolean,announcements_enabled),
    academic_reminders_enabled=coalesce((n->>'academicReminders')::boolean,academic_reminders_enabled),
    attendance_updates_enabled=coalesce((n->>'attendanceUpdates')::boolean,attendance_updates_enabled),
    grade_updates_enabled=coalesce((n->>'gradeUpdates')::boolean,grade_updates_enabled),
    research_updates_enabled=coalesce((n->>'researchUpdates')::boolean,research_updates_enabled),
    support_updates_enabled=coalesce((n->>'supportUpdates')::boolean,support_updates_enabled),updated_at=now()
   WHERE user_id=actor;
   INSERT INTO public.audit_logs(actor_user_id,action,resource_type,resource_id)
   VALUES(actor,'SETTINGS_UPDATED','user_profiles',actor);
 END IF;
 SELECT * INTO pref FROM public.user_preferences WHERE user_id=actor;
 SELECT * INTO alerts FROM public.user_notification_preferences WHERE user_id=actor;
 RETURN jsonb_build_object('profile',jsonb_build_object('userId',actor,'fullName',profile.full_name,'displayName',profile.display_name,
 'email',profile.email,'phone',coalesce(profile.phone,''),'biography',profile.biography,'role',profile.primary_role_code,
 'organizationName',(SELECT name FROM public.organizations WHERE id=membership.organization_id),
 'academic',jsonb_build_object('rollNumber',membership.roll_or_registration_number,'department',membership.degree_or_department,'semester',membership.semester)),
 'settings',jsonb_build_object('theme',coalesce(pref.theme,profile.preferred_theme),'preferredLocale',coalesce(pref.preferred_locale,profile.preferred_locale),
 'sidebarCollapsed',coalesce(pref.sidebar_collapsed,false),'reducedMotion',coalesce(pref.reduced_motion,false),'updatedAt',coalesce(pref.updated_at,profile.updated_at),
 'notifications',jsonb_build_object('announcements',coalesce(alerts.announcements_enabled,true),'academicReminders',coalesce(alerts.academic_reminders_enabled,true),
 'attendanceUpdates',coalesce(alerts.attendance_updates_enabled,true),'gradeUpdates',coalesce(alerts.grade_updates_enabled,true),
 'researchUpdates',coalesce(alerts.research_updates_enabled,true),'supportUpdates',coalesce(alerts.support_updates_enabled,true),'simulatedEmail',false)),
 'security',jsonb_build_object('sessionType','SUPABASE','notice','Your password and verification are managed through Supabase Auth.',
 'mfaAvailable',false,'passwordChangeAvailable',false));
END $$;

CREATE FUNCTION public.support_workspace(actor uuid, payload jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 role_code public.app_role_code;
 org uuid;
 manager boolean;
 global_access boolean;
 ticket public.support_tickets;
 msg public.support_ticket_messages;
 op text:=payload->>'action';
 staff jsonb;
BEGIN
 SELECT primary_role_code INTO STRICT role_code FROM public.user_profiles WHERE id=actor;
 SELECT organization_id INTO org FROM public.organization_memberships WHERE user_id=actor AND status='ACTIVE'
 AND membership_role=CASE WHEN role_code='ORGANIZATION_COORDINATOR' THEN 'COORDINATOR' ELSE role_code::text END
 ORDER BY is_primary DESC,created_at LIMIT 1;
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.active_lms_role(actor,role_code,org) THEN RAISE insufficient_privilege; END IF;
 global_access:=role_code IN ('SUPER_ADMIN','ADMIN') AND public.has_permission('support.manage',null,actor);
 manager:=global_access OR (role_code='ORGANIZATION_COORDINATOR' AND public.has_permission('support.manage',org,actor));
 IF manager THEN
   SELECT jsonb_agg(jsonb_build_object('id',p.id,'fullName',p.full_name,'role',p.primary_role_code,'org',m.organization_id))
   INTO staff FROM public.user_profiles p LEFT JOIN public.organization_memberships m ON m.user_id=p.id AND m.status='ACTIVE'
   WHERE p.primary_role_code IN ('ADMIN','SUPER_ADMIN','TEACHER','ORGANIZATION_COORDINATOR')
    AND (global_access OR m.organization_id=org)
    AND public.active_lms_role(p.id,p.primary_role_code,m.organization_id);
 END IF;
 IF op IS NULL THEN
   RETURN jsonb_build_object('assignees',coalesce(staff,'[]'),'tickets',coalesce((
     SELECT jsonb_agg(jsonb_build_object(
       'id',t.id,'ticketCode',t.ticket_code,'requesterId',t.requester_id,'organizationId',t.organization_id,
       'requesterName',p.full_name,'assigneeName',s.full_name,'assignedTo',t.assigned_to,
       'subject',t.subject,'description',t.description,'category',t.category,'priority',t.priority,'status',t.status,
       'canManage',manager AND public.has_permission('support.manage',t.organization_id,actor),
       'canReply',t.status<>'CLOSED','createdAt',t.created_at,'updatedAt',t.updated_at,
       'messages',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'body',m.body,'ticketId',t.id,'authorId',m.author_id,
        'authorName',u.full_name,'authorRole',u.primary_role_code,'createdAt',m.created_at) ORDER BY m.created_at)
        FROM public.support_ticket_messages m JOIN public.user_profiles u ON u.id=m.author_id WHERE m.ticket_id=t.id),'[]')
     ) ORDER BY t.updated_at DESC)
     FROM public.support_tickets t JOIN public.user_profiles p ON p.id=t.requester_id LEFT JOIN public.user_profiles s ON s.id=t.assigned_to
     WHERE (global_access OR t.organization_id IS NOT DISTINCT FROM org)
      AND (actor IN (t.requester_id,t.assigned_to) OR (manager AND public.has_permission('support.manage',t.organization_id,actor)))
   ),'[]'));
 END IF;
 IF op='create' THEN
   INSERT INTO public.support_tickets(requester_id,organization_id,category,subject,description,priority)
    VALUES(actor,org,payload->>'category',payload->>'subject',payload->>'description',payload->>'priority') RETURNING * INTO ticket;
 ELSE
   SELECT * INTO STRICT ticket FROM public.support_tickets WHERE id=(payload->>'ticketId')::uuid FOR UPDATE;
   IF NOT global_access AND ticket.organization_id IS DISTINCT FROM org THEN RAISE insufficient_privilege; END IF;
   manager:=manager AND public.has_permission('support.manage',ticket.organization_id,actor);
   IF op='reply' THEN
     IF ticket.status='CLOSED' OR (NOT manager AND actor<>ticket.requester_id AND actor IS DISTINCT FROM ticket.assigned_to)
     THEN RAISE insufficient_privilege; END IF;
     INSERT INTO public.support_ticket_messages(ticket_id,author_id,body) VALUES(ticket.id,actor,payload->>'body') RETURNING * INTO msg;
     UPDATE public.support_tickets SET status=CASE WHEN requester_id=actor AND status IN ('WAITING_USER','RESOLVED') THEN 'OPEN' ELSE status END
       WHERE id=ticket.id RETURNING * INTO ticket;
   ELSIF op='update' AND manager THEN
     IF payload->>'assignedTo' IS NOT NULL AND NOT EXISTS (
       SELECT FROM jsonb_array_elements(staff) item WHERE item->>'id'=payload->>'assignedTo'
        AND ((item->>'org')::uuid IS NOT DISTINCT FROM ticket.organization_id OR item->>'role' IN ('SUPER_ADMIN','ADMIN'))
     ) THEN RAISE insufficient_privilege; END IF;
     UPDATE public.support_tickets SET priority=coalesce(payload->>'priority',priority),status=coalesce(payload->>'status',status),
       assigned_to=CASE WHEN payload?'assignedTo' THEN (payload->>'assignedTo')::uuid ELSE assigned_to END
       WHERE id=ticket.id RETURNING * INTO ticket;
   ELSE RAISE insufficient_privilege;
   END IF;
 END IF;
 INSERT INTO public.audit_logs(actor_user_id,actor_role,organization_id,action,resource_type,resource_id,details)
 VALUES(actor,role_code,ticket.organization_id,'SUPPORT_'||upper(op),'support_tickets',ticket.id,jsonb_build_object('reason',payload->>'reason'));
 INSERT INTO public.notifications(recipient_user_id,category,title,body,action_url)
 SELECT p.id,'SUPPORT','Ticket '||ticket.ticket_code,ticket.subject,'/dashboard/'||
  CASE WHEN p.primary_role_code='ORGANIZATION_COORDINATOR' THEN 'organization' ELSE replace(lower(p.primary_role_code::text),'_','-') END||'/support'
 FROM public.user_profiles p WHERE p.id<>actor AND public.active_lms_role(p.id,p.primary_role_code,ticket.organization_id)
 AND (p.id IN (ticket.requester_id,ticket.assigned_to) OR (ticket.assigned_to IS NULL AND p.primary_role_code IN ('SUPER_ADMIN','ADMIN','ORGANIZATION_COORDINATOR')
  AND public.has_permission('support.manage',ticket.organization_id,p.id)));
 RETURN jsonb_build_object('ticket',jsonb_build_object('id',ticket.id,'ticketCode',ticket.ticket_code,'status',ticket.status),
 'status',ticket.status,'message',jsonb_build_object('id',msg.id,'body',msg.body));
END $$;

-- Scope checks shared by delivery, read and publication.
CREATE FUNCTION public.announcement_access(actor uuid, a public.announcements, edit boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS (
 SELECT FROM public.user_profiles p WHERE p.id=actor AND
 (a.organization_id IS NULL OR EXISTS (SELECT FROM public.organizations WHERE id=a.organization_id AND status='ACTIVE' AND archived_at IS NULL))
 AND (a.target_scope='PLATFORM' OR public.active_lms_role(actor,p.primary_role_code,a.organization_id))
 AND (
 (p.primary_role_code IN ('SUPER_ADMIN','ADMIN','ORGANIZATION_COORDINATOR')
   AND public.active_lms_role(actor,p.primary_role_code,a.organization_id)
   AND public.has_permission('announcements.manage',a.organization_id,actor))
 OR (p.primary_role_code='TEACHER' AND a.target_scope='BATCH' AND a.author_id=actor
   AND public.has_permission('announcements.publish',a.organization_id,actor)
   AND EXISTS(SELECT FROM public.teacher_assignments t JOIN public.batch_organizations bo USING(batch_id)
    WHERE t.teacher_id=actor AND t.is_active AND t.batch_id=a.batch_id AND t.course_id=a.course_id AND bo.organization_id=a.organization_id))
 OR (NOT edit AND a.status='PUBLISHED' AND a.published_at<=now() AND (
   a.target_scope='PLATFORM' OR
   (a.target_scope='ORGANIZATION' AND EXISTS (SELECT FROM public.organization_memberships WHERE user_id=actor AND organization_id=a.organization_id AND status='ACTIVE'))
   OR (a.target_scope IN ('COURSE','BATCH') AND (EXISTS (
     SELECT FROM public.enrollments e WHERE e.student_id=actor AND e.status='ACTIVE' AND e.organization_id=a.organization_id
      AND e.course_id=a.course_id AND (a.batch_id IS NULL OR e.batch_id=a.batch_id))
     OR EXISTS(SELECT FROM public.teacher_assignments t JOIN public.batch_organizations bo USING(batch_id)
      WHERE t.teacher_id=actor AND t.is_active AND t.course_id=a.course_id AND bo.organization_id=a.organization_id
      AND (a.batch_id IS NULL OR t.batch_id=a.batch_id))))))))
$$;

CREATE FUNCTION public.announcement_workspace(actor uuid,payload jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a public.announcements;
 kind public.app_role_code;
 org uuid;
 op text:=payload->>'action';
 targets jsonb;
 feed jsonb;
BEGIN
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor;
 SELECT organization_id INTO org FROM public.organization_memberships WHERE user_id=actor AND status='ACTIVE' ORDER BY is_primary DESC LIMIT 1;
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.active_lms_role(actor,kind,org) THEN RAISE insufficient_privilege; END IF;
 IF op IS NULL THEN
   WITH allowed AS (
     SELECT o.id,o.name FROM public.organizations o WHERE o.status='ACTIVE' AND o.archived_at IS NULL AND
      public.active_lms_role(actor,kind,o.id) AND
      ((kind IN ('SUPER_ADMIN','ADMIN','ORGANIZATION_COORDINATOR') AND public.has_permission('announcements.manage',o.id,actor))
       OR (kind='TEACHER' AND public.has_permission('announcements.publish',o.id,actor) AND EXISTS (
         SELECT FROM public.teacher_assignments t JOIN public.batch_organizations bo USING(batch_id)
         JOIN public.batches b ON t.batch_id=b.id WHERE t.teacher_id=actor AND t.is_active AND bo.organization_id=o.id AND b.status='ACTIVE')))
   ), groups AS (
     SELECT b.id,b.name,b.course_id,c.title,jsonb_agg(o.id) ids FROM public.batches b JOIN public.courses c ON c.id=b.course_id
      JOIN public.batch_organizations bo ON bo.batch_id=b.id JOIN allowed o ON o.id=bo.organization_id WHERE b.status='ACTIVE'
      AND (kind<>'TEACHER' OR EXISTS (SELECT FROM public.teacher_assignments WHERE batch_id=b.id AND teacher_id=actor AND is_active))
      GROUP BY b.id,c.title
   ) SELECT jsonb_build_object('canCreate',EXISTS(SELECT FROM allowed) OR (kind IN ('SUPER_ADMIN','ADMIN') AND public.has_permission('announcements.manage',null,actor)),
     'organizations',coalesce((SELECT jsonb_agg(o) FROM allowed o),'[]'),
     'courses',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',course_id,'title',title)) FROM groups),'[]'),
     'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'courseId',course_id,'courseName',title,'organizationIds',ids)) FROM groups),'[]'))
   INTO targets;
   SELECT jsonb_agg(jsonb_build_object('id',n.id,'authorId',n.author_id,'authorName',p.full_name,'title',n.title,'body',n.body_markdown,
    'organizationId',n.organization_id,'organizationName',o.name,'courseId',n.course_id,'courseName',c.title,'batchId',n.batch_id,'batchName',b.name,
    'targetScope',n.target_scope,'status',n.status,'publishedAt',n.published_at,'scheduledAt',n.scheduled_at,'createdAt',n.created_at,
    'updatedAt',n.updated_at,'canEdit',public.announcement_access(actor,n,true)) ORDER BY n.created_at DESC)
    INTO feed FROM public.announcements n JOIN public.user_profiles p ON p.id=n.author_id LEFT JOIN public.organizations o ON o.id=n.organization_id
    LEFT JOIN public.courses c ON c.id=n.course_id LEFT JOIN public.batches b ON b.id=n.batch_id WHERE public.announcement_access(actor,n,false);
   RETURN jsonb_build_object('targets',targets,'announcements',coalesce(feed,'[]'));
 END IF;
 IF op='create' THEN
   a.author_id:=actor;
   a.organization_id:=(payload->>'organizationId')::uuid;
   a.target_scope:=payload->>'targetScope';
   a.batch_id:=(payload->>'batchId')::uuid;
   a.course_id:=(payload->>'courseId')::uuid;
   IF a.target_scope IN ('COURSE','BATCH') THEN
     SELECT b.course_id INTO STRICT a.course_id FROM public.batches b JOIN public.batch_organizations bo ON bo.batch_id=b.id
     WHERE bo.organization_id=a.organization_id AND b.status='ACTIVE'
      AND ((a.target_scope='COURSE' AND b.course_id=a.course_id) OR (a.target_scope='BATCH' AND b.id=a.batch_id)) LIMIT 1;
   END IF;
   IF payload->>'mode'='SCHEDULE' THEN RAISE EXCEPTION 'Scheduling unavailable' USING ERRCODE='0A000'; END IF;
   IF NOT public.announcement_access(actor,a,true) THEN RAISE insufficient_privilege; END IF;
   INSERT INTO public.announcements(author_id,organization_id,target_scope,course_id,batch_id,title,body_markdown,status,published_at)
   VALUES(actor,a.organization_id,a.target_scope,a.course_id,a.batch_id,payload->>'title',payload->>'body',
    CASE WHEN payload->>'mode'='PUBLISH_NOW' THEN 'PUBLISHED' ELSE 'DRAFT' END,
    CASE WHEN payload->>'mode'='PUBLISH_NOW' THEN now() END) RETURNING * INTO a;
 ELSE
   SELECT * INTO STRICT a FROM public.announcements WHERE id=(payload->>'announcementId')::uuid FOR UPDATE;
   IF NOT public.announcement_access(actor,a,true) OR (op='publish' AND a.status NOT IN ('DRAFT','SCHEDULED')) THEN RAISE insufficient_privilege; END IF;
   UPDATE public.announcements SET status=CASE WHEN op='publish' THEN 'PUBLISHED' ELSE 'ARCHIVED' END,
    scheduled_at=null,published_at=CASE WHEN op='publish' THEN now() ELSE published_at END WHERE id=a.id RETURNING * INTO a;
 END IF;
 IF a.status='PUBLISHED' THEN
   INSERT INTO public.notifications(recipient_user_id,category,title,body,action_url,idempotency_key)
   SELECT p.id,'ANNOUNCEMENT',a.title,a.body_markdown,'/dashboard/'||
     CASE WHEN p.primary_role_code='ORGANIZATION_COORDINATOR' THEN 'organization' ELSE replace(lower(p.primary_role_code::text),'_','-') END||'/announcements#announcement-'||a.id,
     'announcement:'||a.id||':'||p.id
   FROM public.user_profiles p WHERE p.id<>actor AND p.account_status='ACTIVE' AND p.email_verified AND public.announcement_access(p.id,a,false)
   ON CONFLICT(idempotency_key) DO NOTHING;
 END IF;
 INSERT INTO public.audit_logs(actor_user_id,actor_role,organization_id,action,resource_type,resource_id)
 VALUES(actor,kind,a.organization_id,'ANNOUNCEMENT_'||a.status,'announcements',a.id);
 RETURN jsonb_build_object('announcement',jsonb_build_object('id',a.id,'status',a.status));
END $$;
-- No default PUBLIC execution on any new entry point, including Supabase default grants.
DO $$
DECLARE f regprocedure; runtime text;
BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace
 AND proname IN ('require_owner','active_lms_role','reject_audit_change','announcement_access','staff_invitation',
 'create_organization_for_super_admin','update_organization_for_super_admin','process_approval_decision',
 'register_application','review_application','workspace_settings','support_workspace','announcement_workspace',
 'create_batch_with_allocations','manage_lms_account','sync_auth_profile') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f);
   IF (SELECT proname FROM pg_proc WHERE oid=f) NOT IN ('process_approval_decision','require_owner','active_lms_role','reject_audit_change','announcement_access') THEN
     EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f);
   END IF;
 END LOOP;
 FOREACH runtime IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_table_privilege(runtime,'public.audit_logs','UPDATE,DELETE,TRUNCATE,TRIGGER')
    OR has_any_column_privilege(runtime,'public.audit_logs','UPDATE')
    OR (runtime<>'service_role' AND EXISTS (
      SELECT FROM pg_attribute WHERE attrelid='public.organizations'::regclass AND attnum>0 AND NOT attisdropped
       AND attname NOT IN ('id','name','slug','short_code','city','organization_type')
       AND has_column_privilege(runtime,attrelid,attnum,'SELECT'))) THEN
     RAISE EXCEPTION 'Unsafe inherited permissions for %',runtime;
   END IF;
 END LOOP;
END $$;
COMMIT;
