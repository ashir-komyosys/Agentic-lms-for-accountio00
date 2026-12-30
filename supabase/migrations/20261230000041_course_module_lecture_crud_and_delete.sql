-- Full CRUD & safe permanent deletion for courses, modules, lectures, and learning resources,
-- plus atomic module reordering and unpublish-to-draft for lectures.

BEGIN;

CREATE OR REPLACE FUNCTION public.academic_courses(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid; org uuid:=(payload->>'ownerOrganizationId')::uuid;
 c public.courses; source public.courses; m public.modules; created_module uuid;
 verb text; version_no int; items jsonb; owners jsonb; publish boolean; storage_paths jsonb:='[]';
 page_size int:=least(100,greatest(1,coalesce((payload->>'limit')::int,50)));
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 IF op='list' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name) ORDER BY o.name),'[]') INTO owners
    FROM public.organizations o WHERE manager(actor,'courses.create',o.id);
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO items FROM (
    SELECT id,slug,title,subtitle,description,cover_image_url,duration_weeks,total_sessions,training_hours,status,is_free,fee_amount_pkr,created_at,updated_at,
     owner_organization_id,source_course_id,(SELECT name FROM public.organizations WHERE id=k.owner_organization_id) AS "ownerName",
     controls(actor,k,'courses.create') AS "canEdit", controls(actor,k,'courses.publish') AS "canPublish",
     (controls(actor,k,'courses.create') OR controls(actor,k,'curriculum.manage')) AS "canAuthor",
     (SELECT count(*)::int FROM public.modules md WHERE md.course_id=k.id AND md.archived_at IS NULL) AS "moduleCount",
     (SELECT count(*)::int FROM public.lectures lc WHERE lc.course_id=k.id AND lc.status<>'ARCHIVED') AS "lectureCount",
     (SELECT count(*)::int FROM public.lectures lc JOIN public.modules md ON md.id=lc.module_id WHERE lc.course_id=k.id AND md.archived_at IS NULL AND lc.status='PUBLISHED') AS "publishedLectureCount"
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
  INSERT INTO public.courses(owner_organization_id,source_course_id,title,slug,description,cover_image_url,duration_weeks,total_sessions,training_hours,
   is_free,fee_amount_pkr,created_by)
  VALUES(org,source.id,payload->>'title',payload->>'slug',payload->>'description',
   nullif(trim(coalesce(payload->>'coverImageUrl','')),''),
   (payload->>'durationWeeks')::int,(payload->>'totalSessions')::int,(payload->>'trainingHours')::int,(payload->>'isFree')::boolean,
   CASE WHEN (payload->>'isFree')::boolean THEN 0 ELSE (payload->>'feeAmountPkr')::numeric END,actor) RETURNING * INTO c;
  IF source.id IS NOT NULL THEN
   FOR m IN SELECT * FROM public.modules WHERE course_id=source.id AND archived_at IS NULL LOOP
    INSERT INTO public.modules(course_id,module_number,title,description,week_start,week_end,sort_order)
     VALUES(c.id,m.module_number,m.title,m.description,m.week_start,m.week_end,m.sort_order) RETURNING id INTO created_module;
    INSERT INTO public.lectures(course_id,module_id,lecture_number,week_number,title,summary,content_markdown,video_url,duration_minutes,created_by)
     SELECT c.id,created_module,lecture_number,week_number,title,summary,content_markdown,video_url,duration_minutes,actor
      FROM public.lectures WHERE module_id=m.id AND course_id=source.id AND status='PUBLISHED';
   END LOOP;
   UPDATE public.lectures copy SET prerequisite_lecture_id=prior.id
   FROM public.lectures original JOIN public.lectures prereq ON prereq.id=original.prerequisite_lecture_id
    JOIN public.lectures prior ON prior.lecture_number=prereq.lecture_number AND prior.course_id=c.id
   WHERE original.course_id=source.id AND copy.course_id=c.id AND copy.lecture_number=original.lecture_number;
  END IF;
  verb:='COURSE_CREATED';
 ELSIF op='delete' THEN
  SELECT * INTO STRICT c FROM public.courses WHERE id=cid FOR UPDATE;
  org:=c.owner_organization_id;
  IF NOT (controls(actor,c,'courses.create') OR controls(actor,c,'courses.publish')) THEN RAISE insufficient_privilege; END IF;
  IF c.status NOT IN ('DRAFT','ARCHIVED') THEN RAISE EXCEPTION 'COURSE_ACTIVE'; END IF;
  IF EXISTS(SELECT FROM public.batches WHERE course_id=cid)
   OR EXISTS(SELECT FROM public.enrollments WHERE course_id=cid)
   OR EXISTS(SELECT FROM public.scheduled_classes WHERE course_id=cid)
   OR EXISTS(SELECT FROM public.certificates WHERE course_id=cid) THEN
   RAISE EXCEPTION 'COURSE_IN_USE';
  END IF;
  SELECT coalesce(jsonb_agg(object_name),'[]') INTO storage_paths FROM public.learning_resource_files WHERE course_id=cid;
  DELETE FROM public.learning_resource_files WHERE course_id=cid;
  DELETE FROM public.learning_resources WHERE course_id=cid;
  DELETE FROM public.course_versions WHERE course_id=cid;
  DELETE FROM public.courses WHERE id=cid;
  PERFORM log_change(actor,org,'COURSE_DELETED','courses',cid,jsonb_build_object('title',c.title,'slug',c.slug));
  RETURN jsonb_build_object('deleted',true,'courseId',cid,'storagePaths',storage_paths,'coverImageUrl',c.cover_image_url);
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
    description=coalesce(payload->>'description',description),
    cover_image_url=CASE WHEN payload?'coverImageUrl' THEN nullif(trim(coalesce(payload->>'coverImageUrl','')),'') ELSE cover_image_url END,
    duration_weeks=coalesce((payload->>'durationWeeks')::int,duration_weeks),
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

CREATE OR REPLACE FUNCTION public.academic_curriculum(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid;
 mid uuid:=(payload->>'moduleId')::uuid; lid uuid:=(payload->>'lectureId')::uuid;
 c public.courses; m public.modules; neighbor public.modules; l public.lectures;
 author_ok boolean; publish_ok boolean; read_ok boolean; verb text;
 storage_paths jsonb:='[]'; dir text; tmp_num int;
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
 ELSIF op='reorder_module' THEN
  dir:=upper(coalesce(payload->>'direction',''));
  SELECT * INTO STRICT m FROM public.modules WHERE course_id=cid AND id=mid FOR UPDATE;
  IF dir='UP' THEN
   SELECT * INTO neighbor FROM public.modules WHERE course_id=cid AND module_number < m.module_number ORDER BY module_number DESC LIMIT 1 FOR UPDATE;
  ELSIF dir='DOWN' THEN
   SELECT * INTO neighbor FROM public.modules WHERE course_id=cid AND module_number > m.module_number ORDER BY module_number ASC LIMIT 1 FOR UPDATE;
  ELSE RAISE check_violation; END IF;
  IF neighbor.id IS NULL THEN RAISE EXCEPTION 'CANNOT_REORDER'; END IF;
  tmp_num:=neighbor.module_number;
  UPDATE public.modules SET module_number=-1000000-m.module_number WHERE id=m.id;
  UPDATE public.modules SET module_number=m.module_number WHERE id=neighbor.id;
  UPDATE public.modules SET module_number=tmp_num WHERE id=m.id RETURNING * INTO m;
  PERFORM log_change(actor,c.owner_organization_id,'COURSE_MODULE_REORDERED','modules',m.id,jsonb_build_object('courseId',cid,'direction',dir));
  RETURN jsonb_build_object('module',to_jsonb(m));
 ELSIF op='delete_module' THEN
  SELECT * INTO STRICT m FROM public.modules WHERE course_id=cid AND id=mid FOR UPDATE;
  IF EXISTS(SELECT FROM public.lectures WHERE module_id=mid AND status='PUBLISHED') THEN RAISE EXCEPTION 'MODULE_HAS_PUBLISHED'; END IF;
  IF EXISTS(SELECT FROM public.lecture_progress lp JOIN public.lectures lc ON lc.id=lp.lecture_id WHERE lc.module_id=mid)
   OR EXISTS(SELECT FROM public.scheduled_classes WHERE lecture_id IN (SELECT id FROM public.lectures WHERE module_id=mid))
   OR EXISTS(SELECT FROM public.assignments WHERE lecture_id IN (SELECT id FROM public.lectures WHERE module_id=mid))
   OR EXISTS(SELECT FROM public.quizzes WHERE lecture_id IN (SELECT id FROM public.lectures WHERE module_id=mid)) THEN
   RAISE EXCEPTION 'MODULE_NOT_EMPTY_IN_USE';
  END IF;
  SELECT coalesce(jsonb_agg(f.object_name),'[]') INTO storage_paths
   FROM public.learning_resource_files f JOIN public.learning_resources r ON r.id=f.resource_id
   WHERE r.module_id=mid OR r.lecture_id IN (SELECT id FROM public.lectures WHERE module_id=mid);
  DELETE FROM public.learning_resource_files WHERE resource_id IN (
   SELECT id FROM public.learning_resources WHERE module_id=mid OR lecture_id IN (SELECT id FROM public.lectures WHERE module_id=mid));
  DELETE FROM public.learning_resources WHERE module_id=mid OR lecture_id IN (SELECT id FROM public.lectures WHERE module_id=mid);
  DELETE FROM public.lectures WHERE module_id=mid;
  DELETE FROM public.modules WHERE id=mid;
  PERFORM log_change(actor,c.owner_organization_id,'COURSE_MODULE_DELETED','modules',mid,jsonb_build_object('courseId',cid,'title',m.title));
  RETURN jsonb_build_object('deleted',true,'moduleId',mid,'storagePaths',storage_paths);
 ELSIF op='delete_lecture' THEN
  SELECT * INTO STRICT l FROM public.lectures WHERE course_id=cid AND id=lid FOR UPDATE;
  IF l.status<>'DRAFT' THEN RAISE EXCEPTION 'LECTURE_PUBLISHED'; END IF;
  IF EXISTS(SELECT FROM public.lecture_progress WHERE lecture_id=lid)
   OR EXISTS(SELECT FROM public.scheduled_classes WHERE lecture_id=lid)
   OR EXISTS(SELECT FROM public.assignments WHERE lecture_id=lid)
   OR EXISTS(SELECT FROM public.quizzes WHERE lecture_id=lid) THEN
   RAISE EXCEPTION 'LECTURE_IN_USE';
  END IF;
  SELECT coalesce(jsonb_agg(f.object_name),'[]') INTO storage_paths
   FROM public.learning_resource_files f JOIN public.learning_resources r ON r.id=f.resource_id WHERE r.lecture_id=lid;
  DELETE FROM public.learning_resource_files WHERE resource_id IN (SELECT id FROM public.learning_resources WHERE lecture_id=lid);
  DELETE FROM public.learning_resources WHERE lecture_id=lid;
  DELETE FROM public.lectures WHERE id=lid;
  PERFORM log_change(actor,c.owner_organization_id,'LECTURE_DELETED','lectures',lid,jsonb_build_object('courseId',cid,'title',l.title));
  RETURN jsonb_build_object('deleted',true,'lectureId',lid,'storagePaths',storage_paths);
 ELSIF op IN ('create_lecture','edit_lecture','update_lecture_status') THEN
  IF op<>'create_lecture' THEN
   SELECT * INTO STRICT l FROM public.lectures WHERE course_id=cid AND id=lid;
   mid:=coalesce(mid,l.module_id);
   IF op='edit_lecture' AND l.status='PUBLISHED' AND NOT publish_ok THEN RAISE insufficient_privilege; END IF;
  END IF;
  IF NOT EXISTS(SELECT FROM public.modules WHERE course_id=cid AND id=mid AND archived_at IS NULL) THEN RAISE no_data_found; END IF;
  IF op='create_lecture' THEN
   INSERT INTO public.lectures(course_id,module_id,lecture_number,week_number,title,summary,content_markdown,video_url,duration_minutes,created_by,prerequisite_lecture_id)
   VALUES(cid,mid,(payload->>'lectureNumber')::int,(payload->>'weekNumber')::int,payload->>'title',payload->>'summary',
    payload->>'contentMarkdown',nullif(trim(coalesce(payload->>'videoUrl','')),''),coalesce((payload->>'durationMinutes')::int,180),actor,(payload->>'prerequisiteLectureId')::uuid)
   RETURNING * INTO l;
   verb:='LECTURE_CREATED';
  ELSIF op='edit_lecture' THEN
   UPDATE public.lectures SET module_id=mid, lecture_number=coalesce((payload->>'lectureNumber')::int,lecture_number),
    week_number=coalesce((payload->>'weekNumber')::int,week_number),title=coalesce(payload->>'title',title),
    summary=coalesce(payload->>'summary',summary),content_markdown=coalesce(payload->>'contentMarkdown',content_markdown),
    video_url=CASE WHEN payload?'videoUrl' THEN nullif(trim(coalesce(payload->>'videoUrl','')),'') ELSE video_url END,
    duration_minutes=coalesce((payload->>'durationMinutes')::int,duration_minutes),
    prerequisite_lecture_id=CASE WHEN payload?'prerequisiteLectureId' THEN (payload->>'prerequisiteLectureId')::uuid ELSE prerequisite_lecture_id END
    WHERE id=lid RETURNING * INTO l;
   verb:='LECTURE_UPDATED';
  ELSE
   UPDATE public.lectures SET status=(payload->>'status')::public.lecture_status,
    published_at=CASE WHEN payload->>'status'='PUBLISHED' THEN now() ELSE NULL END WHERE id=lid RETURNING * INTO l;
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

CREATE OR REPLACE FUNCTION public.academic_resources(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid; rid uuid:=(payload->>'resourceId')::uuid;
 entity uuid:=(payload->>'entityId')::uuid; parent text:=payload->>'entityType'; kind public.app_role_code;
 c public.courses; r public.learning_resources; f public.learning_resource_files; paths jsonb:='[]';
 items jsonb; targets jsonb; max_mb int; filename text; n int:=0; storage_paths jsonb:='[]';
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor AND account_status='ACTIVE' AND email_verified AND archived_at IS NULL;
 IF op IN ('list','download') AND kind='STUDENT' THEN paths:=public.academic_roadmap(actor,'{}')->'courses'; END IF;
 IF op='list' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',k.id,'title',k.title,'maxUploadMb',upload_limit(actor,k),
   'modules',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'title',m.title)) FROM public.modules m WHERE m.course_id=k.id AND m.archived_at IS NULL),'[]'),
   'lectures',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'weekNumber',l.week_number,'status',l.status))
     FROM public.lectures l WHERE l.course_id=k.id AND l.status<>'ARCHIVED'),'[]'),
   'assignments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'lectureId',a.lecture_id))
     FROM public.assignments a WHERE a.course_id=k.id AND a.status<>'ARCHIVED' AND controls(actor,k,'resources.manage')),'[]')) ORDER BY k.title),'[]')
  INTO targets FROM public.courses k WHERE k.archived_at IS NULL AND k.status<>'ARCHIVED' AND controls(actor,k,'resources.manage');
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."createdAt" DESC),'[]') INTO items FROM (
   SELECT t.id,t.course_id AS "courseId",t.resource_type AS "resourceType",t.resource_url AS "resourceUrl",t.note_content AS "noteContent",
     CASE WHEN t.module_id IS NOT NULL THEN 'MODULE' WHEN t.lecture_id IS NOT NULL THEN 'LECTURE'
       WHEN t.assignment_id IS NOT NULL THEN 'ASSIGNMENT' WHEN t.week_number IS NOT NULL THEN 'WEEK' ELSE 'COURSE' END AS "entityType",
     coalesce(t.module_id,t.lecture_id,t.assignment_id,t.course_id) AS "entityId",
     t.week_number AS "weekNumber",t.lecture_id AS "lectureId",t.assignment_id AS "assignmentId",
     t.category,coalesce(t.description,'') AS description,t.publication_status AS "publicationStatus",
     t.allow_download AS "allowDownload",
     (t.archived_at IS NOT NULL) AS "isArchived",t.created_at AS "createdAt",
     coalesce((SELECT max(version) FROM public.learning_resource_files WHERE resource_id=t.id),0) AS "currentVersion",
     coalesce((SELECT jsonb_agg(jsonb_build_object('version',v.version,'fileName',v.file_name,'mimeType',v.mime_type,'sizeBytes',v.size_bytes,
       'createdAt',v.created_at,'checksumSha256',v.checksum) ORDER BY v.version) FROM public.learning_resource_files v WHERE v.resource_id=t.id
       AND (kind<>'STUDENT' OR v.version=(SELECT max(version) FROM public.learning_resource_files WHERE resource_id=t.id))),'[]') AS versions,
     CASE WHEN t.resource_type='FILE' AND (t.allow_download OR controls(actor,k,'resources.manage')) THEN '/api/v1/resources?download='||t.id END AS "downloadUrl",
     CASE WHEN t.resource_type='FILE' THEN '/api/v1/resources?preview='||t.id END AS "previewUrl"
    FROM public.learning_resources t JOIN public.courses k ON k.id=t.course_id
    WHERE (cid IS NULL OR t.course_id=cid) AND k.archived_at IS NULL AND k.status<>'ARCHIVED'
    AND (controls(actor,k,'resources.manage') OR material_visible(actor,t,paths))) x;
  RETURN jsonb_build_object('mode','supabase','resources',items,'targets',targets,'canManage',jsonb_array_length(targets)>0,
    'maxUploadMb',coalesce((targets->0->>'maxUploadMb')::int,20));
 END IF;
 IF rid IS NOT NULL THEN
  SELECT * INTO STRICT r FROM public.learning_resources WHERE id=rid AND (cid IS NULL OR course_id=cid) FOR UPDATE;
  cid:=r.course_id;
 END IF;
 SELECT * INTO STRICT c FROM public.courses WHERE id=cid AND archived_at IS NULL AND status<>'ARCHIVED' FOR SHARE;
 IF op='download' THEN
  IF r.resource_type IS DISTINCT FROM 'FILE' OR r.archived_at IS NOT NULL OR NOT (controls(actor,c,'resources.manage') OR material_visible(actor,r,paths))
    THEN RAISE insufficient_privilege; END IF;
  IF kind='STUDENT' AND NOT r.allow_download AND coalesce(payload->>'mode','download')='download' THEN
    RAISE insufficient_privilege;
  END IF;
  SELECT * INTO STRICT f FROM public.learning_resource_files WHERE resource_id=rid ORDER BY version DESC LIMIT 1;
  PERFORM log_change(actor,c.owner_organization_id,'RESOURCE_DOWNLOAD_AUTHORIZED','learning_resources',rid,jsonb_build_object('version',f.version));
  RETURN jsonb_build_object('objectName',f.object_name,'fileName',f.file_name,'mimeType',f.mime_type,'checksum',f.checksum);
 END IF;
 IF NOT controls(actor,c,'resources.manage') THEN RAISE insufficient_privilege; END IF;
 IF op='delete' AND rid IS NOT NULL THEN
  SELECT coalesce(jsonb_agg(object_name),'[]') INTO storage_paths FROM public.learning_resource_files WHERE resource_id=rid;
  DELETE FROM public.learning_resource_files WHERE resource_id=rid;
  DELETE FROM public.learning_resources WHERE id=rid;
  PERFORM log_change(actor,c.owner_organization_id,'RESOURCE_DELETED','learning_resources',rid,jsonb_build_object('courseId',cid));
  RETURN jsonb_build_object('mode','supabase','deleted',true,'resourceId',rid,'storagePaths',storage_paths);
 END IF;
 IF r.archived_at IS NOT NULL AND op<>'restore' THEN RAISE serialization_failure; END IF;
 IF op IN ('upload','create_link','create_note','prepare') AND rid IS NULL THEN
  IF parent IS NULL OR NOT (
    (parent='COURSE' AND entity IS NOT DISTINCT FROM cid)
    OR (parent='WEEK' AND EXISTS(SELECT FROM public.lectures WHERE course_id=cid AND week_number=(payload->>'weekNumber')::int))
    OR (parent='MODULE' AND EXISTS(SELECT FROM public.modules WHERE course_id=cid AND id=entity AND archived_at IS NULL))
    OR (parent='LECTURE' AND EXISTS(SELECT FROM public.lectures WHERE course_id=cid AND id=entity AND status<>'ARCHIVED'))
    OR (parent='ASSIGNMENT' AND EXISTS(SELECT FROM public.assignments WHERE course_id=cid AND id=entity AND status<>'ARCHIVED')))
   THEN RAISE check_violation; END IF;
 END IF;
 IF op IN ('prepare','upload','replace') THEN
  max_mb:=upload_limit(actor,c);
  IF max_mb IS NULL OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='lecture-materials' AND NOT public) THEN RAISE insufficient_privilege; END IF;
  IF op='prepare' THEN
   IF rid IS NOT NULL AND r.resource_type<>'FILE' THEN RAISE check_violation; END IF;
   IF (payload->>'size')::bigint>max_mb*1048576 THEN RAISE EXCEPTION 'FILE_TOO_LARGE'; END IF;
   filename:=cid::text||'/'||gen_random_uuid()::text;
   INSERT INTO public.learning_resource_files(course_id,uploader_id,object_name,file_name,mime_type,size_bytes,checksum)
    VALUES(cid,actor,filename,payload->>'fileName',payload->>'mime',(payload->>'size')::bigint,payload->>'checksum') RETURNING * INTO f;
   RETURN jsonb_build_object('uploadId',f.id,'objectName',filename);
  END IF;
  SELECT * INTO STRICT f FROM public.learning_resource_files WHERE id=(payload->>'uploadId')::uuid AND course_id=cid AND uploader_id=actor
   AND resource_id IS NULL AND created_at>now()-interval '1 hour' AND size_bytes<=max_mb*1048576 FOR UPDATE;
  IF NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='lecture-materials' AND name=f.object_name) THEN RAISE no_data_found; END IF;
 END IF;
 IF op IN ('create_link','create_note','upload') AND rid IS NULL THEN
  INSERT INTO public.learning_resources(course_id,module_id,lecture_id,assignment_id,week_number,resource_type,resource_url,note_content,
   category,description,publication_status,allow_download,owner_id) VALUES(cid,CASE WHEN parent='MODULE' THEN entity END,CASE WHEN parent='LECTURE' THEN entity END,
   CASE WHEN parent='ASSIGNMENT' THEN entity END,CASE WHEN parent='WEEK' THEN (payload->>'weekNumber')::int END,
   CASE op WHEN 'create_link' THEN 'URL' WHEN 'create_note' THEN 'NOTE' ELSE 'FILE' END,payload->>'url',payload->>'content',
   payload->>'category',payload->>'description',payload->>'publicationStatus',
   coalesce((payload->>'allowDownload')::boolean, TRUE),actor) RETURNING * INTO r;
 ELSIF op='replace' AND r.resource_type='FILE' THEN
  UPDATE public.learning_resources SET updated_at=now(), allow_download=coalesce((payload->>'allowDownload')::boolean, allow_download) WHERE id=rid RETURNING * INTO r;
 ELSIF op IN ('set_status','set_downloadable','archive','restore','edit_link','edit_note') AND rid IS NOT NULL THEN
  IF (op='edit_link' AND r.resource_type<>'URL') OR (op='edit_note' AND r.resource_type<>'NOTE') OR (op='restore' AND r.archived_at IS NULL)
   THEN RAISE check_violation; END IF;
  UPDATE public.learning_resources SET updated_at=now(),resource_url=coalesce(payload->>'url',resource_url),
   note_content=coalesce(payload->>'content',note_content),category=coalesce(payload->>'category',category),description=coalesce(payload->>'description',description),
   publication_status=coalesce(payload->>'publicationStatus',publication_status),
   allow_download=CASE WHEN op='set_downloadable' THEN coalesce((payload->>'allowDownload')::boolean, allow_download) ELSE allow_download END,
   archived_at=CASE WHEN op='archive' THEN now() END WHERE id=rid RETURNING * INTO r;
 ELSE RAISE check_violation; END IF;
 IF f.id IS NOT NULL THEN
  SELECT coalesce(max(version),0)+1 INTO n FROM public.learning_resource_files WHERE resource_id=r.id;
  UPDATE public.learning_resource_files SET resource_id=r.id,version=n WHERE id=f.id;
 END IF;
 PERFORM log_change(actor,c.owner_organization_id,'RESOURCE_'||upper(op),'learning_resources',r.id,jsonb_build_object('courseId',cid,'version',n));
 RETURN jsonb_build_object('mode','supabase','resource',jsonb_build_object('id',r.id,'currentVersion',n,'versions','[]'::jsonb));
END $$;

COMMIT;
