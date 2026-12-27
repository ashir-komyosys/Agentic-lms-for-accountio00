-- Phase 1: Read-Only Teacher defaults (unless Super Admin grants edit permissions)
-- and Super Admin -> Accountio Admin organization delegation.

BEGIN;

-- 1. Make TEACHER read-only on master course content & submission formats by default.
-- Super Admin can still grant courses.publish, resources.manage, or assignments.create via Roles & Permissions.
DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.is_system = TRUE
  AND r.code = 'TEACHER'
  AND p.key IN ('courses.publish', 'resources.manage', 'assignments.create');

-- 2. Allow read-only assigned Teachers (courses.read) to view published modules & lectures in academic_curriculum.
CREATE OR REPLACE FUNCTION public.academic_curriculum(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid;
 mid uuid:=(payload->>'moduleId')::uuid; lid uuid:=(payload->>'lectureId')::uuid;
 c public.courses; m public.modules; l public.lectures; author_ok boolean; publish_ok boolean; read_ok boolean; verb text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 IF lid IS NOT NULL THEN
  SELECT course_id INTO STRICT cid FROM public.lectures WHERE id=lid AND (cid IS NULL OR course_id=cid);
 END IF;
 SELECT * INTO STRICT c FROM public.courses WHERE id=cid AND archived_at IS NULL AND status<>'ARCHIVED' FOR UPDATE;
 author_ok:=controls(actor,c,'courses.create') OR controls(actor,c,'curriculum.manage');
 publish_ok:=controls(actor,c,'courses.publish');
 read_ok:=can_read(actor,c);
 IF op='list' THEN
  IF NOT (author_ok OR publish_ok OR read_ok) THEN RAISE insufficient_privilege; END IF;
  RETURN jsonb_build_object('canAuthor',author_ok,'canPublish',publish_ok,
   'modules',coalesce((SELECT jsonb_agg(n ORDER BY module_number) FROM public.modules n WHERE course_id=cid AND (author_ok OR publish_ok OR n.archived_at IS NULL)),'[]'),
   'lectures',coalesce((SELECT jsonb_agg(t ORDER BY lecture_number) FROM public.lectures t WHERE course_id=cid AND (author_ok OR publish_ok OR t.status='PUBLISHED')),'[]'));
 END IF;
 IF op='update_lecture_status' THEN
  IF NOT publish_ok THEN RAISE insufficient_privilege; END IF;
 ELSIF NOT author_ok THEN RAISE insufficient_privilege;
 END IF;
 IF op='create_module' THEN
  INSERT INTO public.modules(course_id,module_number,title,description,week_start,week_end)
   VALUES(cid,(payload->>'moduleNumber')::int,payload->>'title',payload->>'description',(payload->>'weekStart')::int,(payload->>'weekEnd')::int)
   RETURNING * INTO m;
  verb:='COURSE_MODULE_CREATED';
 ELSIF op IN ('edit_module','archive_module','restore_module') THEN
  SELECT * INTO STRICT m FROM public.modules WHERE course_id=cid AND id=mid;
  IF (m.archived_at IS NOT NULL)<>(op='restore_module') THEN RAISE serialization_failure; END IF;
  IF op='archive_module' AND EXISTS(SELECT FROM public.lectures WHERE module_id=mid AND status='PUBLISHED') THEN RAISE EXCEPTION 'MODULE_IN_USE'; END IF;
  UPDATE public.modules SET title=coalesce(payload->>'title',title), module_number=coalesce((payload->>'moduleNumber')::int,module_number),
   description=coalesce(payload->>'description',description),week_start=coalesce((payload->>'weekStart')::int,week_start),
   week_end=coalesce((payload->>'weekEnd')::int,week_end),archived_at=CASE WHEN op='archive_module' THEN now() END
   WHERE id=mid RETURNING * INTO m;
  verb:=upper(op);
 ELSIF op IN ('create_lecture','edit_lecture','update_lecture_status') THEN
  IF op<>'create_lecture' THEN
   SELECT * INTO STRICT l FROM public.lectures WHERE course_id=cid AND id=lid;
   mid:=coalesce(mid,l.module_id);
   IF op='edit_lecture' AND l.status='PUBLISHED' AND NOT publish_ok THEN RAISE insufficient_privilege; END IF;
  END IF;
  IF NOT EXISTS(SELECT FROM public.modules WHERE course_id=cid AND id=mid AND archived_at IS NULL) THEN RAISE no_data_found; END IF;
  IF op='create_lecture' THEN
   INSERT INTO public.lectures(course_id,module_id,lecture_number,week_number,title,summary,content_markdown,duration_minutes,created_by,prerequisite_lecture_id)
   VALUES(cid,mid,(payload->>'lectureNumber')::int,(payload->>'weekNumber')::int,payload->>'title',payload->>'summary',
    payload->>'contentMarkdown',coalesce((payload->>'durationMinutes')::int,180),actor,(payload->>'prerequisiteLectureId')::uuid)
   RETURNING * INTO l;
   verb:='LECTURE_CREATED';
  ELSIF op='edit_lecture' THEN
   UPDATE public.lectures SET module_id=mid, lecture_number=coalesce((payload->>'lectureNumber')::int,lecture_number),
    week_number=coalesce((payload->>'weekNumber')::int,week_number),title=coalesce(payload->>'title',title),
    summary=coalesce(payload->>'summary',summary),content_markdown=coalesce(payload->>'contentMarkdown',content_markdown),
    duration_minutes=coalesce((payload->>'durationMinutes')::int,duration_minutes),
    prerequisite_lecture_id=CASE WHEN payload?'prerequisiteLectureId' THEN (payload->>'prerequisiteLectureId')::uuid ELSE prerequisite_lecture_id END
    WHERE id=lid RETURNING * INTO l;
   verb:='LECTURE_UPDATED';
  ELSE
   UPDATE public.lectures SET status=(payload->>'status')::public.lecture_status,
    published_at=CASE WHEN payload->>'status'='PUBLISHED' THEN now() END WHERE id=lid RETURNING * INTO l;
   verb:='LECTURE_'||l.status;
  END IF;
  IF l.status='PUBLISHED' AND length(trim(coalesce(l.content_markdown,'')))<20 THEN RAISE EXCEPTION 'LECTURE_NOT_READY'; END IF;
  PERFORM validate_order(cid);
  IF c.status='PUBLISHED' AND NOT EXISTS(SELECT FROM public.lectures WHERE course_id=cid AND status='PUBLISHED') THEN RAISE EXCEPTION 'COURSE_NOT_READY'; END IF;
  PERFORM log_change(actor,c.owner_organization_id,verb,'lectures',l.id,jsonb_build_object('courseId',cid));
  RETURN jsonb_build_object('lecture',to_jsonb(l));
 ELSE RAISE check_violation; END IF;
 PERFORM validate_order(cid);
 PERFORM log_change(actor,c.owner_organization_id,verb,'modules',m.id,jsonb_build_object('courseId',cid));
 RETURN jsonb_build_object('module',to_jsonb(m));
END $$;

-- 3. Allow delegated Accountio Admin (when granted organizations.create / organizations.manage)
-- to create and update organizations via the existing SECURITY DEFINER RPCs.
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
  v_role public.app_role_code;
BEGIN
  SELECT primary_role_code INTO v_role
  FROM public.user_profiles
  WHERE id = p_actor_user_id AND account_status = 'ACTIVE' AND email_verified = TRUE AND archived_at IS NULL;

  IF v_role = 'SUPER_ADMIN' THEN
    PERFORM public.require_owner(p_actor_user_id);
  ELSIF v_role = 'ADMIN' AND (
    public.has_permission('organizations.create', NULL, p_actor_user_id)
    OR public.has_permission('organizations.manage', NULL, p_actor_user_id)
  ) THEN
    NULL;
  ELSE
    RAISE insufficient_privilege;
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
    p_actor_user_id, v_role, 'ORGANIZATION_CREATED', 'organizations',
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
  v_role public.app_role_code;
BEGIN
  SELECT primary_role_code INTO v_role
  FROM public.user_profiles
  WHERE id = p_actor_user_id AND account_status = 'ACTIVE' AND email_verified = TRUE AND archived_at IS NULL;

  IF v_role = 'SUPER_ADMIN' THEN
    PERFORM public.require_owner(p_actor_user_id);
  ELSIF v_role = 'ADMIN' AND public.has_permission('organizations.manage', p_organization_id, p_actor_user_id) THEN
    NULL;
  ELSE
    RAISE insufficient_privilege;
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
    p_actor_user_id, v_role, v_organization.id, 'ORGANIZATION_UPDATED',
    'organizations', v_organization.id, 'SUCCESS',
    jsonb_strip_nulls(jsonb_build_object(
      'name', p_name, 'city', p_city,
      'organization_type', p_organization_type, 'status', p_status
    ))
  );

  RETURN v_organization;
END;
$$;

COMMIT;
