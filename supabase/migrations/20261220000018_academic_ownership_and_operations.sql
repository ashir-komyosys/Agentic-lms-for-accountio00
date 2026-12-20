-- 018. A batch delivers a course. Only a course's owner controls its master.
BEGIN;
ALTER TABLE public.courses
 ADD COLUMN owner_organization_id uuid REFERENCES public.organizations(id) ON DELETE RESTRICT,
 ADD COLUMN source_course_id uuid REFERENCES public.courses(id) ON DELETE RESTRICT,
 ADD CONSTRAINT course_copy_scope CHECK (source_course_id IS NULL OR (source_course_id<>id AND owner_organization_id IS NOT NULL));
CREATE INDEX courses_by_owner ON public.courses(owner_organization_id,status,created_at);
CREATE INDEX course_copies ON public.courses(source_course_id) WHERE source_course_id IS NOT NULL;
CREATE INDEX course_batches ON public.batches(course_id,status);
CREATE INDEX organization_batches ON public.batch_organizations(organization_id,batch_id);
CREATE INDEX assigned_courses ON public.teacher_assignments(teacher_id,course_id,batch_id) WHERE is_active;
ALTER TABLE public.quizzes ADD COLUMN batch_id uuid REFERENCES public.batches(id) ON DELETE RESTRICT;
ALTER TABLE public.modules ADD COLUMN archived_at timestamptz;
INSERT INTO public.permissions(key,category,description) VALUES
 ('courses.read','Academics','Read enrolled or assigned courses'),
 ('curriculum.manage','Academics','Manage modules and lessons on assigned courses')
 ON CONFLICT(key) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p WHERE r.is_system AND
 ((r.code IN ('STUDENT','TEACHER','ORGANIZATION_COORDINATOR') AND p.key='courses.read')
 OR (r.code='TEACHER' AND p.key='curriculum.manage')) ON CONFLICT DO NOTHING;

-- No browser grants on raw rows containing drafts, membership, or locked content.
REVOKE ALL ON public.courses,public.course_versions,public.modules,public.lectures,public.lecture_resources,
 public.batches,public.teacher_assignments,public.batch_organizations,public.enrollments,public.lecture_progress
 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.courses,public.modules,public.lectures,public.batches,public.teacher_assignments,
 public.batch_organizations,public.enrollments,public.lecture_progress TO service_role;
REVOKE EXECUTE ON FUNCTION public.create_batch_with_allocations(uuid,text,text,date,date,uuid[],uuid[],uuid) FROM service_role;
DROP POLICY courses_read_published_or_staff ON public.courses;
DROP POLICY modules_read ON public.modules;
DROP POLICY lectures_read_roadmap ON public.lectures;
DROP POLICY enrollments_scoped ON public.enrollments;
DROP POLICY lecture_resources_sequential_lock ON public.lecture_resources;

CREATE SCHEMA accountio_academic;
REVOKE ALL ON SCHEMA accountio_academic FROM PUBLIC,anon,authenticated,service_role;
SET LOCAL search_path=pg_catalog,accountio_academic,public;

CREATE FUNCTION accountio_academic.permitted(who uuid, perm text, org uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM public.user_profiles p
  WHERE p.id=who AND (org IS NULL OR EXISTS(SELECT FROM public.organizations o WHERE o.id=org AND o.status='ACTIVE' AND o.archived_at IS NULL))
  AND (public.active_lms_role(who,p.primary_role_code,org) OR (
    p.primary_role_code='ADMIN' AND p.account_status='ACTIVE' AND p.email_verified AND p.archived_at IS NULL
    AND EXISTS(SELECT FROM auth.users a WHERE a.id=who AND a.email_confirmed_at IS NOT NULL AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<=now()))
    AND EXISTS(SELECT FROM public.user_roles u JOIN public.roles r ON r.id=u.role_id
     JOIN public.organization_memberships m ON m.user_id=u.user_id AND m.organization_id=u.organization_id
     WHERE u.user_id=who AND u.organization_id=org AND u.is_active AND u.revoked_at IS NULL AND u.starts_at<=now()
     AND (u.expires_at IS NULL OR u.expires_at>now()) AND r.is_system AND r.code='ADMIN' AND r.archived_at IS NULL
     AND m.membership_role='STAFF' AND m.status='ACTIVE')))
  AND public.has_permission(perm,org,who))
$$;

CREATE FUNCTION accountio_academic.manager(who uuid, perm text, org uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT EXISTS(SELECT FROM public.user_profiles WHERE id=who AND primary_role_code IN ('ADMIN','SUPER_ADMIN'))
 AND permitted(who,perm,org)
$$;

CREATE FUNCTION accountio_academic.batch_access(who uuid, bid uuid, perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT EXISTS(SELECT FROM public.batch_organizations WHERE batch_id=bid)
 AND NOT EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=bid AND NOT manager(who,perm,a.organization_id))
$$;

CREATE FUNCTION accountio_academic.student_access(who uuid, e public.enrollments)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT e.student_id=who AND e.status='ACTIVE' AND permitted(who,'courses.read',e.organization_id)
 AND EXISTS(SELECT FROM public.user_profiles WHERE id=who AND primary_role_code='STUDENT')
 AND EXISTS(SELECT FROM public.batches b JOIN public.courses c ON c.id=b.course_id
  WHERE b.id=e.batch_id AND b.course_id=e.course_id AND b.status='ACTIVE'
   AND c.status='PUBLISHED' AND c.archived_at IS NULL
   AND (c.owner_organization_id IS NULL OR c.owner_organization_id=e.organization_id)
   AND ((e.organization_id IS NULL AND public.active_lms_role(who,'STUDENT',NULL))
    OR EXISTS(SELECT FROM public.batch_organizations a JOIN public.organization_memberships m USING(organization_id)
      WHERE a.batch_id=e.batch_id AND a.organization_id=e.organization_id AND m.user_id=who
       AND m.status='ACTIVE' AND m.membership_role='STUDENT')))
$$;

CREATE FUNCTION accountio_academic.controls(who uuid, c public.courses, perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT (manager(who,perm,c.owner_organization_id)
    AND NOT EXISTS(SELECT FROM public.batches b JOIN public.batch_organizations a ON a.batch_id=b.id
      WHERE b.course_id=c.id AND NOT manager(who,perm,a.organization_id)))
 OR (EXISTS(SELECT FROM public.user_profiles WHERE id=who AND primary_role_code='TEACHER')
  AND EXISTS(SELECT FROM public.batches b WHERE b.course_id=c.id AND b.status IN ('PLANNED','ACTIVE'))
  AND NOT EXISTS(SELECT FROM public.batches b WHERE b.course_id=c.id AND
   (NOT EXISTS(SELECT FROM public.teacher_assignments t WHERE t.batch_id=b.id AND t.course_id=c.id AND t.teacher_id=who AND t.is_active)
    OR NOT EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=b.id)
    OR EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=b.id AND
     (NOT public.active_lms_role(who,'TEACHER',a.organization_id) OR NOT permitted(who,perm,a.organization_id))))))
$$;

CREATE FUNCTION accountio_academic.can_read(who uuid,c public.courses)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT controls(who,c,'courses.create') OR controls(who,c,'courses.publish') OR
 (c.archived_at IS NULL AND c.status<>'ARCHIVED' AND (
  EXISTS(SELECT FROM public.enrollments e WHERE e.course_id=c.id AND student_access(who,e))
  OR EXISTS(SELECT FROM public.batches b JOIN public.batch_organizations a ON a.batch_id=b.id
    WHERE b.course_id=c.id AND b.status IN ('PLANNED','ACTIVE') AND (
     (c.status='PUBLISHED' AND (manager(who,'courses.create',a.organization_id) OR manager(who,'courses.publish',a.organization_id)
      OR (public.is_org_coordinator(a.organization_id,who) AND permitted(who,'courses.read',a.organization_id))))
     OR (permitted(who,'courses.read',a.organization_id) AND public.active_lms_role(who,'TEACHER',a.organization_id)
      AND EXISTS(SELECT FROM public.teacher_assignments t WHERE t.batch_id=b.id AND t.course_id=c.id AND t.teacher_id=who AND t.is_active))))))
$$;

CREATE FUNCTION accountio_academic.log_change(who uuid, org uuid, verb text, relation_name text, target uuid, info jsonb DEFAULT '{}')
RETURNS void LANGUAGE sql SET search_path=pg_catalog AS $$
 INSERT INTO public.audit_logs(actor_user_id,actor_role,organization_id,action,resource_type,resource_id,details)
 VALUES(who,(SELECT primary_role_code FROM public.user_profiles WHERE id=who),org,verb,relation_name,target,info)
$$;

CREATE FUNCTION public.academic_courses(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid; org uuid:=(payload->>'ownerOrganizationId')::uuid;
 c public.courses; source public.courses; m public.modules; created_module uuid; l public.lectures;
 verb text; version_no int; items jsonb; owners jsonb; publish boolean;
 page_size int:=least(100,greatest(1,coalesce((payload->>'limit')::int,50)));
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 IF op='list' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name) ORDER BY o.name),'[]') INTO owners
    FROM public.organizations o WHERE manager(actor,'courses.create',o.id);
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO items FROM (
    SELECT id,slug,title,subtitle,description,duration_weeks,total_sessions,training_hours,status,is_free,fee_amount_pkr,created_at,updated_at,
     owner_organization_id,source_course_id,(SELECT name FROM public.organizations WHERE id=k.owner_organization_id) AS "ownerName",
     controls(actor,k,'courses.create') AS "canEdit", controls(actor,k,'courses.publish') AS "canPublish",
     (controls(actor,k,'courses.create') OR controls(actor,k,'curriculum.manage')) AS "canAuthor"
    FROM public.courses k WHERE (cid IS NULL OR k.id=cid) AND can_read(actor,k)
     AND (CASE WHEN payload->>'status'='ARCHIVED' THEN status='ARCHIVED'
       ELSE archived_at IS NULL AND status<>'ARCHIVED' AND (payload->>'status' IS NULL OR status::text=payload->>'status') END)
     AND (payload->>'search' IS NULL OR strpos(lower(title||' '||slug),lower(payload->>'search'))>0)
    ORDER BY created_at DESC,id LIMIT page_size+1 OFFSET coalesce((payload->>'offset')::int,0)
  ) x;
  RETURN jsonb_build_object('mode','supabase','courses',CASE WHEN jsonb_array_length(items)>page_size THEN items-page_size ELSE items END,
    'hasMore',jsonb_array_length(items)>page_size,'owners',owners,'canCreateGlobal',manager(actor,'courses.create',NULL),
    'canCreate',manager(actor,'courses.create',NULL) OR jsonb_array_length(owners)>0,
    'canPublish',EXISTS(SELECT FROM jsonb_array_elements(items) i WHERE (i->>'canPublish')::boolean));
 END IF;

 IF op='create' THEN
  IF NOT manager(actor,'courses.create',org) THEN RAISE insufficient_privilege; END IF;
  IF payload->>'sourceCourseId' IS NOT NULL THEN
   SELECT * INTO STRICT source FROM public.courses WHERE id=(payload->>'sourceCourseId')::uuid
    AND owner_organization_id IS NULL AND status='PUBLISHED' AND archived_at IS NULL FOR SHARE;
   IF org IS NULL OR NOT manager(actor,'courses.create',NULL) THEN RAISE insufficient_privilege; END IF;
  END IF;
  INSERT INTO public.courses(owner_organization_id,source_course_id,title,slug,description,duration_weeks,total_sessions,training_hours,
   is_free,fee_amount_pkr,created_by)
  VALUES(org,source.id,payload->>'title',payload->>'slug',payload->>'description',(payload->>'durationWeeks')::int,
   (payload->>'totalSessions')::int,(payload->>'trainingHours')::int,(payload->>'isFree')::boolean,
   CASE WHEN (payload->>'isFree')::boolean THEN 0 ELSE (payload->>'feeAmountPkr')::numeric END,actor) RETURNING * INTO c;
  IF source.id IS NOT NULL THEN
   FOR m IN SELECT * FROM public.modules WHERE course_id=source.id AND archived_at IS NULL LOOP
    INSERT INTO public.modules(course_id,module_number,title,description,week_start,week_end,sort_order)
     VALUES(c.id,m.module_number,m.title,m.description,m.week_start,m.week_end,m.sort_order) RETURNING id INTO created_module;
    INSERT INTO public.lectures(course_id,module_id,lecture_number,week_number,title,summary,content_markdown,duration_minutes,created_by)
     SELECT c.id,created_module,lecture_number,week_number,title,summary,content_markdown,duration_minutes,actor
      FROM public.lectures WHERE module_id=m.id AND course_id=source.id AND status='PUBLISHED';
   END LOOP;
   UPDATE public.lectures copy SET prerequisite_lecture_id=prior.id
   FROM public.lectures original JOIN public.lectures prereq ON prereq.id=original.prerequisite_lecture_id
    JOIN public.lectures prior ON prior.lecture_number=prereq.lecture_number AND prior.course_id=c.id
   WHERE original.course_id=source.id AND copy.course_id=c.id AND copy.lecture_number=original.lecture_number;
  END IF;
  verb:='COURSE_CREATED';
 ELSE
  SELECT * INTO STRICT c FROM public.courses WHERE id=cid FOR UPDATE;
  org:=c.owner_organization_id;
  publish:=op IN ('PUBLISHED','ARCHIVED','RESTORE');
  IF NOT controls(actor,c,CASE WHEN publish THEN 'courses.publish' ELSE 'courses.create' END) THEN RAISE insufficient_privilege; END IF;
  IF (c.status='ARCHIVED')<>(op='RESTORE') THEN RAISE serialization_failure; END IF;
  IF op='PUBLISHED' THEN
   IF c.status='PUBLISHED' THEN RAISE serialization_failure; END IF;
   IF NOT EXISTS(SELECT FROM public.lectures t JOIN public.modules n ON n.id=t.module_id AND n.course_id=c.id
       WHERE t.course_id=c.id AND n.archived_at IS NULL AND t.status='PUBLISHED') THEN RAISE EXCEPTION 'COURSE_NOT_READY'; END IF;
   SELECT coalesce(max(version_number),0)+1 INTO version_no FROM public.course_versions WHERE course_id=c.id;
   UPDATE public.course_versions SET is_current=false WHERE course_id=c.id AND is_current;
   UPDATE public.courses SET status='PUBLISHED',published_at=now() WHERE id=c.id RETURNING * INTO c;
   INSERT INTO public.course_versions(course_id,version_number,snapshot,published_by,published_at)
    VALUES(c.id,version_no,jsonb_build_object('course',to_jsonb(c),
      'modules',(SELECT jsonb_agg(n) FROM public.modules n WHERE course_id=c.id AND archived_at IS NULL),
      'lectures',(SELECT jsonb_agg(t) FROM public.lectures t WHERE course_id=c.id AND status='PUBLISHED')),actor,now());
   verb:='COURSE_PUBLISHED';
  ELSIF op IN ('ARCHIVED','RESTORE') THEN
   UPDATE public.courses SET status=CASE WHEN op='RESTORE' THEN 'DRAFT' ELSE 'ARCHIVED' END::public.course_status,
    archived_at=CASE WHEN op='ARCHIVED' THEN now() END, published_at=CASE WHEN op='ARCHIVED' THEN published_at END
    WHERE id=c.id RETURNING * INTO c;
   verb:=CASE WHEN op='RESTORE' THEN 'COURSE_RESTORED' ELSE 'COURSE_ARCHIVED' END;
  ELSIF op='edit' THEN
   UPDATE public.courses SET title=coalesce(payload->>'title',title),subtitle=coalesce(payload->>'subtitle',subtitle),
    description=coalesce(payload->>'description',description), duration_weeks=coalesce((payload->>'durationWeeks')::int,duration_weeks),
    total_sessions=coalesce((payload->>'totalSessions')::int,total_sessions), training_hours=coalesce((payload->>'trainingHours')::int,training_hours),
    is_free=coalesce((payload->>'isFree')::boolean,is_free),
    fee_amount_pkr=CASE WHEN coalesce((payload->>'isFree')::boolean,is_free) THEN 0 ELSE coalesce((payload->>'feeAmountPkr')::numeric,fee_amount_pkr) END
    WHERE id=c.id RETURNING * INTO c;
   verb:='COURSE_UPDATED';
  ELSE RAISE check_violation; END IF;
 END IF;
 IF NOT c.is_free AND c.fee_amount_pkr<=0 THEN RAISE check_violation; END IF;
 PERFORM log_change(actor,org,verb,'courses',c.id,jsonb_build_object('source',c.source_course_id,'version',version_no));
 RETURN jsonb_build_object('course',to_jsonb(c));
END $$;

CREATE FUNCTION accountio_academic.validate_order(cid uuid) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM public.lectures t JOIN public.lectures prior ON prior.id=t.prerequisite_lecture_id
    JOIN public.modules tm ON tm.id=t.module_id JOIN public.modules pm ON pm.id=prior.module_id
    WHERE t.course_id=cid AND (prior.course_id<>cid OR (pm.module_number,prior.lecture_number)>=(tm.module_number,t.lecture_number)
      OR (t.status='PUBLISHED' AND (prior.status<>'PUBLISHED' OR pm.archived_at IS NOT NULL))))
 THEN RAISE EXCEPTION 'INVALID_PREREQUISITE'; END IF;
END $$;

CREATE FUNCTION public.academic_curriculum(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid;
 mid uuid:=(payload->>'moduleId')::uuid; lid uuid:=(payload->>'lectureId')::uuid;
 c public.courses; m public.modules; l public.lectures; author_ok boolean; publish_ok boolean; verb text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 IF lid IS NOT NULL THEN
  SELECT course_id INTO STRICT cid FROM public.lectures WHERE id=lid AND (cid IS NULL OR course_id=cid);
 END IF;
 SELECT * INTO STRICT c FROM public.courses WHERE id=cid AND archived_at IS NULL AND status<>'ARCHIVED' FOR UPDATE;
 author_ok:=controls(actor,c,'courses.create') OR controls(actor,c,'curriculum.manage');
 publish_ok:=controls(actor,c,'courses.publish');
 IF op='list' THEN
  IF NOT (author_ok OR publish_ok) THEN RAISE insufficient_privilege; END IF;
  RETURN jsonb_build_object('canAuthor',author_ok,'canPublish',publish_ok,
   'modules',coalesce((SELECT jsonb_agg(n ORDER BY module_number) FROM public.modules n WHERE course_id=cid),'[]'),
   'lectures',coalesce((SELECT jsonb_agg(t ORDER BY lecture_number) FROM public.lectures t WHERE course_id=cid),'[]'));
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

CREATE FUNCTION public.academic_batches(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; bid uuid:=(payload->>'batchId')::uuid; cid uuid:=(payload->>'courseId')::uuid;
 orgs uuid[]; teachers uuid[]; allowed_orgs uuid[]; c public.courses; b public.batches; verb text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT ARRAY(SELECT id FROM public.organizations WHERE manager(actor,'batches.manage',id)) INTO allowed_orgs;
 IF cardinality(allowed_orgs)=0 AND NOT manager(actor,'batches.manage',NULL) THEN RAISE insufficient_privilege; END IF;
 IF op='list' THEN
  RETURN jsonb_build_object('mode','supabase','canManage',true,
   'organizations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'short_code',short_code) ORDER BY name)
    FROM public.organizations WHERE id=ANY(allowed_orgs)),'[]'),
   'courses',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'title',title,'ownerId',owner_organization_id) ORDER BY title)
    FROM public.courses WHERE status='PUBLISHED' AND archived_at IS NULL AND (owner_organization_id IS NULL OR owner_organization_id=ANY(allowed_orgs))),'[]'),
   'teachers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'full_name',full_name) ORDER BY full_name)
    FROM public.user_profiles p WHERE primary_role_code='TEACHER' AND
    (public.active_lms_role(id,'TEACHER',NULL) OR EXISTS(SELECT FROM unnest(allowed_orgs) o WHERE public.active_lms_role(p.id,'TEACHER',o)))),'[]'),
   'batches',coalesce((SELECT jsonb_agg(x) FROM (SELECT id,course_id,code,name,start_date,end_date,status,
     ARRAY(SELECT organization_id FROM public.batch_organizations WHERE batch_id=k.id) AS "organizationIds",
     ARRAY(SELECT teacher_id FROM public.teacher_assignments WHERE batch_id=k.id AND is_active ORDER BY is_lead DESC) AS "teacherIds"
     FROM public.batches k WHERE batch_access(actor,k.id,'batches.manage')
       AND (bid IS NULL OR k.id=bid) AND (payload->>'status' IS NULL OR k.status=payload->>'status')
       AND (payload->>'search' IS NULL OR strpos(lower(k.name||' '||k.code),lower(payload->>'search'))>0)
     ORDER BY created_at DESC,id
     LIMIT 100 OFFSET coalesce((payload->>'offset')::int,0)) x),'[]'));
 END IF;
 IF op<>'create' THEN SELECT course_id INTO STRICT cid FROM public.batches WHERE id=bid; END IF;
 SELECT * INTO STRICT c FROM public.courses WHERE id=cid FOR UPDATE;
 IF op<>'create' THEN
  SELECT * INTO STRICT b FROM public.batches WHERE id=bid AND course_id=cid FOR UPDATE;
  IF NOT batch_access(actor,bid,'batches.manage') THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF op='status' THEN
  IF NOT ((b.status='PLANNED' AND payload->>'status' IN ('ACTIVE','ARCHIVED'))
       OR (b.status='ACTIVE' AND payload->>'status' IN ('COMPLETED','ARCHIVED'))
       OR (b.status='COMPLETED' AND payload->>'status'='ARCHIVED')
       OR (b.status='ARCHIVED' AND payload->>'status'='PLANNED')) THEN RAISE serialization_failure; END IF;
  IF payload->>'status'='ACTIVE' AND (c.status<>'PUBLISHED' OR NOT EXISTS(SELECT FROM public.teacher_assignments t
    WHERE batch_id=bid AND is_active AND EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=bid AND public.active_lms_role(t.teacher_id,'TEACHER',a.organization_id))))
    THEN RAISE check_violation; END IF;
  UPDATE public.batches SET status=payload->>'status' WHERE id=bid RETURNING * INTO b;
  verb:='BATCH_'||b.status;
 ELSIF op IN ('create','edit') THEN
  orgs:=ARRAY(SELECT jsonb_array_elements_text(payload->'organizationIds')::uuid);
  teachers:=ARRAY(SELECT jsonb_array_elements_text(payload->'teacherIds')::uuid);
  IF cardinality(orgs)=0 OR cardinality(teachers)=0 OR NOT orgs <@ allowed_orgs OR
    (c.owner_organization_id IS NOT NULL AND orgs<>ARRAY[c.owner_organization_id]) THEN RAISE insufficient_privilege; END IF;
  IF c.status<>'PUBLISHED' OR c.archived_at IS NOT NULL THEN RAISE EXCEPTION 'COURSE_NOT_PUBLISHED'; END IF;
  IF EXISTS(SELECT FROM unnest(teachers) t WHERE NOT EXISTS(SELECT FROM unnest(orgs) o WHERE public.active_lms_role(t,'TEACHER',o))) THEN RAISE EXCEPTION 'TEACHER_NOT_ACTIVE'; END IF;
  IF op='create' THEN
   bid:=public.create_batch_with_allocations(cid,payload->>'code',payload->>'name',(payload->>'startDate')::date,
     (payload->>'endDate')::date,orgs,teachers,actor);
   verb:='BATCH_CREATED';
  ELSE
   IF b.status NOT IN ('PLANNED','ACTIVE') OR (payload->>'courseId')::uuid IS DISTINCT FROM cid THEN RAISE serialization_failure; END IF;
   IF EXISTS(SELECT FROM public.batch_organizations a WHERE batch_id=bid AND NOT organization_id=ANY(orgs)
     AND (b.status<>'PLANNED' OR EXISTS(SELECT FROM public.enrollments e WHERE e.batch_id=bid AND e.organization_id=a.organization_id)))
     THEN RAISE EXCEPTION 'ALLOCATION_IN_USE'; END IF;
   IF EXISTS(SELECT FROM public.scheduled_classes WHERE batch_id=bid AND status='SCHEDULED' AND NOT teacher_id=ANY(teachers))
    OR EXISTS(SELECT FROM public.attendance_sessions WHERE batch_id=bid AND status='ACTIVE' AND NOT teacher_id=ANY(teachers))
    THEN RAISE EXCEPTION 'TEACHER_IN_USE'; END IF;
   UPDATE public.batches SET name=payload->>'name',code=payload->>'code',start_date=(payload->>'startDate')::date,
     end_date=(payload->>'endDate')::date,is_multi_organization=cardinality(orgs)>1 WHERE id=bid;
   DELETE FROM public.batch_organizations WHERE batch_id=bid AND NOT organization_id=ANY(orgs);
   INSERT INTO public.batch_organizations(batch_id,organization_id) SELECT bid,o FROM unnest(orgs) o ON CONFLICT DO NOTHING;
   UPDATE public.teacher_assignments SET is_active=false,is_lead=false WHERE batch_id=bid AND is_active;
   INSERT INTO public.teacher_assignments(batch_id,course_id,teacher_id,is_lead,assigned_by)
    SELECT bid,cid,t,t=teachers[1],actor FROM unnest(teachers) t ON CONFLICT (batch_id,teacher_id)
    DO UPDATE SET is_active=true,is_lead=excluded.is_lead,assigned_by=actor,assigned_at=now();
   verb:='BATCH_UPDATED';
  END IF;
 ELSE RAISE check_violation; END IF;
 PERFORM log_change(actor,c.owner_organization_id,verb,'batches',bid,payload-'action');
 RETURN jsonb_build_object('batchId',bid);
END $$;

CREATE FUNCTION public.academic_enrollments(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; bid uuid:=(payload->>'batchId')::uuid; sid uuid:=(payload->>'studentId')::uuid;
 org uuid:=(payload->>'organizationId')::uuid; b public.batches; e public.enrollments;
 eligible uuid[]; scopes uuid[]; platform boolean:=manager(actor,'enrollments.manage',NULL);
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 scopes:=ARRAY(SELECT id FROM public.organizations WHERE manager(actor,'enrollments.manage',id));
 IF NOT platform AND cardinality(scopes)=0 THEN RAISE insufficient_privilege; END IF;
 IF op='list' THEN
  RETURN jsonb_build_object('mode','supabase','canManage',true,
   'organizations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name) FROM public.organizations WHERE id=ANY(scopes)),'[]'),
   'batches',coalesce((SELECT jsonb_agg(x) FROM (SELECT k.id,k.name,k.code,k.course_id,
     ARRAY(SELECT organization_id FROM public.batch_organizations WHERE batch_id=k.id AND organization_id=ANY(scopes)) AS "organizationIds"
     FROM public.batches k JOIN public.courses c ON c.id=k.course_id WHERE k.status IN ('ACTIVE','PLANNED') AND c.status='PUBLISHED'
     AND EXISTS(SELECT FROM public.batch_organizations WHERE batch_id=k.id AND organization_id=ANY(scopes)) ORDER BY k.name,k.id) x),'[]'),
   'students',coalesce((SELECT jsonb_agg(x) FROM (SELECT p.id,p.full_name,p.email,
     ARRAY(SELECT organization_id FROM public.organization_memberships m WHERE m.user_id=p.id AND m.membership_role='STUDENT'
      AND m.status='ACTIVE' AND m.organization_id=ANY(scopes) AND public.active_lms_role(p.id,'STUDENT',m.organization_id)) AS "organizationIds"
     FROM public.user_profiles p WHERE p.primary_role_code='STUDENT' AND
       ((platform AND public.active_lms_role(p.id,'STUDENT',NULL) AND NOT EXISTS(SELECT FROM public.organization_memberships WHERE user_id=p.id AND membership_role='STUDENT'))
        OR EXISTS(SELECT FROM public.organization_memberships m WHERE m.user_id=p.id AND m.membership_role='STUDENT'
         AND m.status='ACTIVE' AND m.organization_id=ANY(scopes) AND public.active_lms_role(p.id,'STUDENT',m.organization_id)))
     ORDER BY p.full_name,p.id) x),'[]'),
   'enrollments',coalesce((SELECT jsonb_agg(x) FROM (SELECT n.id,n.batch_id,n.student_id,n.organization_id,n.course_id,n.status,n.enrolled_at,
     p.full_name AS "studentName",k.name AS "batchName"
     FROM public.enrollments n JOIN public.user_profiles p ON p.id=n.student_id JOIN public.batches k ON k.id=n.batch_id
     WHERE (n.organization_id=ANY(scopes) OR (n.organization_id IS NULL AND platform AND batch_access(actor,n.batch_id,'enrollments.manage')))
       AND (bid IS NULL OR n.batch_id=bid) AND (payload->>'status' IS NULL OR n.status::text=payload->>'status')
       AND (payload->>'search' IS NULL OR strpos(lower(p.full_name||' '||k.name||' '||k.code),lower(payload->>'search'))>0)
     ORDER BY n.enrolled_at DESC,n.id LIMIT 100 OFFSET coalesce((payload->>'offset')::int,0)) x),'[]'));
 END IF;
 IF op IN ('withdraw','restore') THEN
  SELECT batch_id INTO STRICT bid FROM public.enrollments WHERE id=(payload->>'enrollmentId')::uuid;
 END IF;
 SELECT * INTO STRICT b FROM public.batches WHERE id=bid FOR UPDATE;
 IF op IN ('withdraw','restore') THEN
  SELECT * INTO STRICT e FROM public.enrollments WHERE id=(payload->>'enrollmentId')::uuid AND batch_id=bid FOR UPDATE;
  sid:=e.student_id; org:=e.organization_id;
  IF NOT manager(actor,'enrollments.manage',org) OR (org IS NULL AND NOT batch_access(actor,bid,'enrollments.manage')) THEN RAISE insufficient_privilege; END IF;
  IF (op='withdraw' AND e.status<>'ACTIVE') OR (op='restore' AND e.status<>'DROPPED') THEN RAISE serialization_failure; END IF;
 ELSIF op<>'enroll' THEN RAISE check_violation;
 END IF;
 IF op='withdraw' THEN
  UPDATE public.enrollments SET status='DROPPED' WHERE id=e.id RETURNING * INTO e;
 ELSE
  IF b.status NOT IN ('ACTIVE','PLANNED') OR NOT EXISTS(SELECT FROM public.courses WHERE id=b.course_id AND status='PUBLISHED' AND archived_at IS NULL)
   THEN RAISE EXCEPTION 'BATCH_UNAVAILABLE'; END IF;
  IF NOT EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=bid AND a.organization_id=ANY(scopes)) THEN RAISE insufficient_privilege; END IF;
  eligible:=ARRAY(SELECT m.organization_id FROM public.organization_memberships m JOIN public.batch_organizations a USING(organization_id)
   WHERE a.batch_id=bid AND m.user_id=sid AND m.membership_role='STUDENT' AND m.status='ACTIVE'
     AND public.active_lms_role(sid,'STUDENT',m.organization_id) AND m.organization_id=ANY(scopes));
  IF op='enroll' AND org IS NULL AND cardinality(eligible)=1 THEN org:=eligible[1]; END IF;
  IF org IS NULL THEN
   IF cardinality(eligible)>1 THEN RAISE EXCEPTION 'CHOOSE_ORGANIZATION'; END IF;
   IF NOT platform OR NOT batch_access(actor,bid,'enrollments.manage') OR NOT public.active_lms_role(sid,'STUDENT',NULL)
    OR EXISTS(SELECT FROM public.organization_memberships WHERE user_id=sid AND membership_role='STUDENT')
    OR EXISTS(SELECT FROM public.courses WHERE id=b.course_id AND owner_organization_id IS NOT NULL)
    THEN RAISE insufficient_privilege; END IF;
  ELSIF NOT org=ANY(eligible) THEN RAISE insufficient_privilege; END IF;
  IF b.max_capacity IS NOT NULL AND (SELECT count(*) FROM public.enrollments WHERE batch_id=bid AND status='ACTIVE')>=b.max_capacity
    OR EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=bid AND a.organization_id=org AND a.allocated_seats<=
      (SELECT count(*) FROM public.enrollments WHERE batch_id=bid AND status='ACTIVE' AND organization_id=org)) THEN RAISE EXCEPTION 'BATCH_FULL'; END IF;
  IF op='restore' THEN
   UPDATE public.enrollments SET status='ACTIVE' WHERE id=e.id RETURNING * INTO e;
  ELSE
   INSERT INTO public.enrollments(batch_id,course_id,student_id,organization_id,enrolled_by) VALUES(bid,b.course_id,sid,org,actor) RETURNING * INTO e;
  END IF;
 END IF;
 PERFORM log_change(actor,org,CASE op WHEN 'withdraw' THEN 'ENROLLMENT_WITHDRAWN' WHEN 'restore' THEN 'ENROLLMENT_RESTORED'
  ELSE 'STUDENT_ENROLLED' END,'enrollments',e.id,jsonb_build_object('studentId',sid,'batchId',bid));
 RETURN jsonb_build_object('enrollment',to_jsonb(e));
END $$;

CREATE FUNCTION public.academic_dashboard(actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT FROM public.user_profiles WHERE id=actor AND primary_role_code IN ('ADMIN','SUPER_ADMIN'))
 THEN RAISE insufficient_privilege; END IF;
 RETURN (WITH visible_batches AS (
   SELECT id,code,name,start_date,end_date,status FROM public.batches WHERE status IN ('ACTIVE','PLANNED') AND batch_access(actor,id,'batches.manage')
  ), requests AS (
   SELECT id,title,request_code,request_type,status,created_at FROM public.approval_requests
   WHERE request_type IN ('STUDENT_APPLICATION','TEACHER_APPLICATION')
    AND manager(actor,CASE WHEN request_type='TEACHER_APPLICATION' THEN 'teachers.approve' ELSE 'students.approve' END,organization_id)
  ), allowed AS (
   SELECT DISTINCT k FROM unnest(ARRAY['batches.manage','enrollments.manage','quizzes.reset.approve','certificates.prepare','teachers.approve','students.approve']) k
    WHERE manager(actor,k,NULL) OR EXISTS(SELECT FROM public.organizations WHERE manager(actor,k,id))
  )
  SELECT jsonb_build_object('active',CASE WHEN 'batches.manage' IN (SELECT k FROM allowed) THEN (SELECT count(*) FROM visible_batches WHERE status='ACTIVE') END,
   'batches',(SELECT jsonb_agg(x) FROM (SELECT * FROM visible_batches ORDER BY start_date DESC,id LIMIT 5) x),
   'enrolled',CASE WHEN 'enrollments.manage' IN (SELECT k FROM allowed) THEN
     (SELECT count(*) FROM public.enrollments e WHERE status='ACTIVE' AND manager(actor,'enrollments.manage',organization_id)
       AND (organization_id IS NOT NULL OR batch_access(actor,e.batch_id,'enrollments.manage'))) END,
   'resets',CASE WHEN 'quizzes.reset.approve' IN (SELECT k FROM allowed) THEN
     (SELECT count(*) FROM public.quiz_reset_requests WHERE status='PENDING' AND manager(actor,'quizzes.reset.approve',organization_id)) END,
   'certificates',CASE WHEN 'certificates.prepare' IN (SELECT k FROM allowed) THEN
     (SELECT count(*) FROM public.certificate_eligibility WHERE meets_policy AND manager(actor,'certificates.prepare',organization_id)) END,
   'pending',CASE WHEN EXISTS(SELECT FROM allowed WHERE k IN ('students.approve','teachers.approve')) THEN (SELECT count(*) FROM requests WHERE status='PENDING') END,
   'requests',(SELECT jsonb_agg(x) FROM (SELECT * FROM requests ORDER BY created_at DESC,id LIMIT 6) x)));
END $$;

-- A scoped Admin must never satisfy an older policy's platform-wide staff test.
CREATE OR REPLACE FUNCTION public.is_platform_staff(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.active_lms_role(p_user_id,'SUPER_ADMIN',NULL) OR public.active_lms_role(p_user_id,'ADMIN',NULL)
$$;

CREATE FUNCTION public.academic_application(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE a public.approval_requests; reply text:=trim(payload->>'reply');
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT FROM public.user_profiles p JOIN auth.users u ON u.id=p.id
   WHERE p.id=actor AND p.email_verified AND p.account_status='INFO_REQUESTED' AND p.archived_at IS NULL AND u.email_confirmed_at IS NOT NULL
    AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO STRICT a FROM public.approval_requests WHERE applicant_user_id=actor AND status='INFO_REQUESTED'
  AND request_type IN ('STUDENT_APPLICATION','TEACHER_APPLICATION') FOR UPDATE;
 IF payload->>'action'='list' THEN RETURN jsonb_build_object('question',a.decision_reason,'version',a.version); END IF;
 IF length(coalesce(reply,'')) NOT BETWEEN 3 AND 2000 OR a.version IS DISTINCT FROM (payload->>'version')::int THEN RAISE serialization_failure; END IF;
 IF a.request_type='STUDENT_APPLICATION' THEN
  UPDATE public.student_applications SET status='PENDING',decision_reason=NULL,reviewed_at=NULL,reviewed_by=NULL
   WHERE id=a.target_entity_id AND applicant_user_id=actor AND status='INFO_REQUESTED';
 ELSE
  UPDATE public.teacher_applications SET status='PENDING',decision_reason=NULL,reviewed_at=NULL,reviewed_by=NULL
   WHERE id=a.target_entity_id AND applicant_user_id=actor AND status='INFO_REQUESTED';
 END IF;
 IF NOT FOUND THEN RAISE no_data_found; END IF;
 UPDATE public.approval_requests SET status='PENDING',reason=reply,version=version+1,decision_reason=NULL,decided_at=NULL,decided_by=NULL WHERE id=a.id;
 UPDATE public.user_profiles SET account_status='PENDING_APPROVAL' WHERE id=actor AND account_status='INFO_REQUESTED';
 IF NOT FOUND THEN RAISE serialization_failure; END IF;
 INSERT INTO public.approval_history(approval_request_id,from_status,to_status,actor_user_id,comment)
 VALUES(a.id,'INFO_REQUESTED','PENDING',actor,reply);
 PERFORM log_change(actor,a.organization_id,'APPLICATION_RESUBMITTED','approval_requests',a.id);
 RETURN jsonb_build_object('status','PENDING');
END $$;

CREATE FUNCTION accountio_academic.policy_flag(setting text,e public.enrollments,lid uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT effective_value::boolean FROM public.resolve_effective_policy('progression.'||setting,e.organization_id,e.course_id,e.batch_id,lid,NULL,e.student_id)
$$;

CREATE FUNCTION public.academic_roadmap(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 e public.enrollments; c public.courses; l public.lectures; m public.modules;
 target uuid:=(payload->>'lectureId')::uuid; eid uuid:=(payload->>'enrollmentId')::uuid;
 courses jsonb:='[]'; modules jsonb; lessons jsonb; done uuid[]; prev_title text; blocked text[]; remaining text[];
 opened boolean; activity boolean; completed boolean; assigned int; submitted int; tested int; passed int;
 assignment_ok boolean; quiz_ok boolean; attendance_ok boolean; recorded boolean:=false; next_id uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT FROM public.user_profiles WHERE id=actor AND primary_role_code='STUDENT')
 THEN RAISE insufficient_privilege; END IF;
 IF target IS NOT NULL AND eid IS NULL THEN RAISE check_violation; END IF;
 FOR e IN SELECT * FROM public.enrollments s WHERE student_id=actor AND status='ACTIVE' AND (eid IS NULL OR s.id=eid)
  ORDER BY enrolled_at,id FOR SHARE LOOP
  IF NOT student_access(actor,e) THEN CONTINUE; END IF;
  SELECT * INTO STRICT c FROM public.courses WHERE id=e.course_id AND status='PUBLISHED' AND archived_at IS NULL FOR SHARE;
  IF target IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtext(e.id::text)); END IF;
  done:='{}'; prev_title:=NULL; modules:='[]'; next_id:=NULL;
  FOR m IN SELECT * FROM public.modules WHERE course_id=c.id AND archived_at IS NULL ORDER BY module_number LOOP
   lessons:='[]';
   FOR l IN SELECT * FROM public.lectures WHERE course_id=c.id AND module_id=m.id AND status='PUBLISHED' ORDER BY lecture_number LOOP
    blocked:='{}'; remaining:='{}';
    IF prev_title IS NOT NULL AND policy_flag('sequential_enabled',e,l.id) THEN
     blocked:=array_append(blocked,'Complete '||prev_title||' first.');
    END IF;
    IF l.prerequisite_lecture_id IS NOT NULL AND NOT l.prerequisite_lecture_id=ANY(done) THEN
     blocked:=array_append(blocked,'Complete the required prerequisite lecture.');
    END IF;
    opened:=cardinality(blocked)=0;
    activity:=EXISTS(SELECT FROM public.lecture_progress WHERE student_id=actor AND batch_id=e.batch_id AND lecture_id=l.id AND learning_activities_completed);
    IF l.id=target THEN
     IF NOT opened THEN RAISE EXCEPTION 'LECTURE_LOCKED'; END IF;
     recorded:=true;
     IF NOT activity THEN PERFORM log_change(actor,e.organization_id,'LECTURE_ACTIVITY_COMPLETED','lectures',l.id,jsonb_build_object('batchId',e.batch_id)); END IF;
     activity:=true;
    END IF;
    SELECT count(*),count(s.id) INTO assigned,submitted FROM public.assignments a LEFT JOIN public.submissions s
     ON s.assignment_id=a.id AND s.student_id=actor AND s.batch_id=e.batch_id AND s.organization_id IS NOT DISTINCT FROM e.organization_id
     AND s.status IN ('SUBMITTED','UNDER_REVIEW','GRADED','LATE_SUBMITTED')
     AND (NOT policy_flag('require_teacher_assignment_approval',e,l.id) OR s.teacher_approved_for_progression)
     WHERE a.course_id=c.id AND a.lecture_id=l.id AND a.is_mandatory AND a.status IN ('PUBLISHED','CLOSED') AND (a.batch_id IS NULL OR a.batch_id=e.batch_id);
    SELECT count(*),count(*) FILTER(WHERE EXISTS(SELECT FROM public.quiz_attempts qa WHERE qa.quiz_id=q.id AND qa.student_id=actor
       AND qa.organization_id IS NOT DISTINCT FROM e.organization_id AND qa.status='GRADED' AND qa.passed AND NOT qa.needs_manual_review))
     INTO tested,passed FROM public.quizzes q WHERE q.course_id=c.id AND q.lecture_id=l.id AND q.status='PUBLISHED' AND q.is_mandatory AND (q.batch_id IS NULL OR q.batch_id=e.batch_id);
    assignment_ok:=assigned=submitted OR NOT (policy_flag('require_assignment_submission',e,l.id) OR policy_flag('require_teacher_assignment_approval',e,l.id));
    quiz_ok:=tested=passed OR NOT policy_flag('require_mandatory_quiz_pass',e,l.id);
    attendance_ok:=NOT policy_flag('require_attendance',e,l.id) OR EXISTS(SELECT FROM public.attendance_sessions s JOIN public.attendance_records r ON r.session_id=s.id
       WHERE s.batch_id=e.batch_id AND s.course_id=c.id AND s.lecture_id=l.id AND s.status<>'CANCELLED' AND r.student_id=actor
        AND r.status IN ('PRESENT','LATE','MANUAL_PRESENT','EXCUSED'));
    IF NOT assignment_ok THEN remaining:=array_append(remaining,'Complete the required assignments and any instructor review.'); END IF;
    IF NOT quiz_ok THEN remaining:=array_append(remaining,'Pass the required quizzes.'); END IF;
    IF NOT attendance_ok THEN remaining:=array_append(remaining,'Attendance is required.'); END IF;
    completed:=opened AND activity AND assignment_ok AND quiz_ok AND attendance_ok;
    IF completed THEN done:=array_append(done,l.id);
    ELSE
     IF prev_title IS NULL THEN prev_title:=l.title; END IF;
     IF next_id IS NULL AND opened THEN next_id:=l.id; END IF;
    END IF;
    IF target IS NOT NULL THEN
     INSERT INTO public.lecture_progress(student_id,batch_id,course_id,lecture_id,is_unlocked,lock_reasons,learning_activities_completed,
      assignment_satisfied,quiz_satisfied,attendance_satisfied,is_completed,completed_at,unlocked_at)
     VALUES(actor,e.batch_id,c.id,l.id,opened,to_jsonb(blocked),activity,assignment_ok,quiz_ok,attendance_ok,completed,
       CASE WHEN completed THEN now() END,CASE WHEN opened THEN now() END)
     ON CONFLICT(student_id,batch_id,lecture_id) DO UPDATE SET is_unlocked=opened,lock_reasons=to_jsonb(blocked),
       learning_activities_completed=activity,assignment_satisfied=assignment_ok,quiz_satisfied=quiz_ok,attendance_satisfied=attendance_ok,
       is_completed=completed,completed_at=CASE WHEN completed THEN coalesce(lecture_progress.completed_at,now()) END,
       unlocked_at=CASE WHEN opened THEN coalesce(lecture_progress.unlocked_at,now()) END,updated_at=now();
    END IF;
    lessons:=lessons||jsonb_build_object('id',l.id,'title',l.title,'lectureNumber',l.lecture_number,'status',l.status,'durationMinutes',l.duration_minutes,
      'summary',CASE WHEN opened THEN coalesce(l.summary,'') ELSE '' END,'contentMarkdown',CASE WHEN opened THEN coalesce(l.content_markdown,'') ELSE '' END,
      'unlocked',opened,'completed',completed,'activityCompleted',activity,'lockReasons',blocked,'requirements',remaining,
      'mandatoryAssignmentCount',assigned,'mandatoryQuizCount',tested);
   END LOOP;
   IF jsonb_array_length(lessons)>0 THEN modules:=modules||jsonb_build_object('id',m.id,'title',m.title,'moduleNumber',m.module_number,'lectures',lessons); END IF;
  END LOOP;
  courses:=courses||jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'enrollmentId',e.id,'nextLectureId',next_id,
    'batchName',(SELECT name FROM public.batches WHERE id=e.batch_id),'modules',modules);
 END LOOP;
 IF target IS NOT NULL AND NOT recorded THEN RAISE no_data_found; END IF;
 RETURN jsonb_build_object('mode','supabase','courses',courses,'completedLectureId',target);
END $$;

-- Policy and QR inserts are already single statements. The event belongs to that same statement.
CREATE FUNCTION accountio_academic.audit_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
BEGIN
 IF tg_table_name='policy_versions' THEN
  IF new.status='PUBLISHED' THEN
   PERFORM log_change(new.published_by,NULL,'POLICY_VERSION_PUBLISHED','policy_versions',new.id,
     jsonb_build_object('version',new.version_number,'policyId',new.policy_id,'scope',new.scope,'reason',new.change_reason));
  END IF;
 ELSIF new.check_in_method='QR_SCAN' THEN
  PERFORM log_change(new.recorded_by,new.organization_id,'ATTENDANCE_QR_CHECKIN','attendance_records',new.id,jsonb_build_object('sessionId',new.session_id));
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER audit_policy_insert AFTER INSERT ON public.policy_versions FOR EACH ROW EXECUTE FUNCTION accountio_academic.audit_insert();
CREATE TRIGGER audit_attendance_insert AFTER INSERT ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION accountio_academic.audit_insert();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA accountio_academic FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE f regprocedure;
BEGIN
 FOR f IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN
  ('academic_courses','academic_curriculum','academic_batches','academic_enrollments','academic_dashboard','academic_application','academic_roadmap') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f);
 END LOOP;
END $$;
COMMIT;
