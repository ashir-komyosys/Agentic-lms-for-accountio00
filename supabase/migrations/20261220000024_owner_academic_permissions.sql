-- The owner may adjust one academic permission at a time. Role and membership checks still apply.
BEGIN;
CREATE FUNCTION accountio_academic.permission_target(who uuid, org uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM public.user_profiles p
  WHERE p.id=who AND p.primary_role_code<>'SUPER_ADMIN'
  AND ((org IS NULL AND p.primary_role_code='ADMIN') OR EXISTS(SELECT FROM public.organization_memberships m WHERE m.user_id=who AND m.organization_id=org AND m.status='ACTIVE')) AND (org IS NULL OR EXISTS(SELECT FROM public.organizations o WHERE o.id=org AND o.status='ACTIVE' AND o.archived_at IS NULL))
  AND (public.active_lms_role(who,p.primary_role_code,org) OR (
    p.primary_role_code='ADMIN' AND p.account_status='ACTIVE' AND p.email_verified AND p.archived_at IS NULL
    AND EXISTS(SELECT FROM auth.users a WHERE a.id=who AND a.email_confirmed_at IS NOT NULL AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now()))
    AND EXISTS(SELECT FROM public.user_roles u JOIN public.roles r ON r.id=u.role_id
     JOIN public.organization_memberships m ON m.user_id=u.user_id AND m.organization_id=u.organization_id
     WHERE u.user_id=who AND u.organization_id=org AND u.is_active AND u.revoked_at IS NULL AND u.starts_at<=now()
     AND (u.expires_at IS NULL OR u.expires_at>now()) AND r.is_system AND r.code='ADMIN' AND r.archived_at IS NULL
     AND m.membership_role='STAFF' AND m.status='ACTIVE')))
 )
$$;
REVOKE ALL ON FUNCTION accountio_academic.permission_target(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.academic_permissions(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 target uuid:=(payload->>'userId')::uuid;
 org uuid:=(payload->>'organizationId')::uuid;
 perm text:=payload->>'permissionKey';
 decision text:=payload->>'effect';
 expiry timestamptz:=(payload->>'expiresAt')::timestamptz;
 reason_text text:=btrim(payload->>'reason');
 pid uuid;
 previous public.user_permission_overrides;
 current_rule public.user_permission_overrides;
 scopes jsonb;
 keys text[]:=ARRAY['courses.read','courses.create','courses.publish','curriculum.manage','batches.manage',
   'enrollments.manage','schedules.manage','resources.manage','assignments.create','assignments.grade',
   'assignments.submit','submissions.download','quizzes.create','attendance.start','attendance.correct','reports.export'];
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.active_lms_role(actor,'SUPER_ADMIN',NULL)
 THEN RAISE insufficient_privilege; END IF;

 IF payload->>'action'='list' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'role',p.primary_role_code,
    'organizationId',m.organization_id,'organization',o.name) ORDER BY p.full_name,p.id,m.organization_id),'[]')
  INTO scopes FROM public.user_profiles p
  LEFT JOIN public.organization_memberships m ON m.user_id=p.id AND m.status='ACTIVE'
  LEFT JOIN public.organizations o ON o.id=m.organization_id
  WHERE p.id<>actor AND permission_target(p.id,m.organization_id);
  RETURN jsonb_build_object('accounts',scopes,'keys',(SELECT jsonb_agg(key ORDER BY key) FROM public.permissions WHERE key=ANY(keys)));
 END IF;
 SELECT id INTO pid FROM public.permissions WHERE key=perm AND key=ANY(keys);
 IF pid IS NULL OR target IS NULL OR target=actor OR NOT permission_target(target,org) THEN RAISE insufficient_privilege; END IF;
 IF payload->>'action'='change' THEN
  IF decision IS NULL OR decision NOT IN ('ALLOW','DENY','INHERIT') OR coalesce(length(reason_text),0) NOT BETWEEN 5 AND 500
    OR (expiry IS NOT NULL AND (expiry<=now() OR expiry>now()+interval '30 days' OR decision='INHERIT'))
  THEN RAISE check_violation; END IF;
  PERFORM 1 FROM public.user_profiles WHERE id=target FOR UPDATE;
  SELECT * INTO previous FROM public.user_permission_overrides WHERE user_id=target AND permission_id=pid
    AND organization_id IS NOT DISTINCT FROM org FOR UPDATE;
  IF NOT (payload ? 'previousVersion') OR previous.updated_at IS DISTINCT FROM (payload->>'previousVersion')::timestamptz
  THEN RAISE serialization_failure; END IF;
  IF previous.id IS NOT NULL THEN
   UPDATE public.user_permission_overrides SET reason=reason_text,granted_by=actor,
     effect=CASE WHEN decision='INHERIT' THEN previous.effect ELSE decision END,
     expires_at=CASE WHEN decision='INHERIT' THEN now() ELSE expiry END WHERE id=previous.id;
  ELSIF decision<>'INHERIT' THEN
   INSERT INTO public.user_permission_overrides(user_id,permission_id,organization_id,effect,reason,granted_by,expires_at)
     VALUES(target,pid,org,decision,reason_text,actor,expiry);
  END IF;
  PERFORM log_change(actor,org,'PERMISSION_'||decision,'user_permission_override',target,
    jsonb_build_object('key',perm,'previous',previous.effect,'previousExpiry',previous.expires_at,
                       'effect',decision,'expiresAt',expiry,'reason',reason_text));
 ELSIF payload->>'action' IS DISTINCT FROM 'inspect' THEN RAISE check_violation;
 END IF;
 SELECT * INTO current_rule FROM public.user_permission_overrides WHERE user_id=target AND permission_id=pid
    AND organization_id IS NOT DISTINCT FROM org;
 RETURN jsonb_build_object('userId',target,'organizationId',org,'permissionKey',perm,
  'allowed',permitted(target,perm,org),'previousVersion',current_rule.updated_at,
  'effect',CASE WHEN current_rule.expires_at<=now() THEN 'INHERIT' ELSE coalesce(current_rule.effect,'INHERIT') END,'expiresAt',current_rule.expires_at,
  'history',(SELECT coalesce(jsonb_agg(h),'[]') FROM (
    SELECT created_at AS "at",details FROM public.audit_logs WHERE resource_type='user_permission_override'
    AND resource_id=target AND organization_id IS NOT DISTINCT FROM org AND details->>'key'=perm
    ORDER BY created_at DESC LIMIT 10) h));
END $$;
REVOKE ALL ON FUNCTION public.academic_permissions(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.academic_permissions(uuid,jsonb) TO service_role;
COMMIT;
