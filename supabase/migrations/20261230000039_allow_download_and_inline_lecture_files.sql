-- Allow Super Admin / resource managers to toggle whether a lecture/course file is downloadable or view-only,
-- and expose file metadata (allowDownload, fileName, mimeType) in academic_roadmap & academic_resources.

BEGIN;

ALTER TABLE public.learning_resources
  ADD COLUMN IF NOT EXISTS allow_download BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION public.academic_resources(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid; rid uuid:=(payload->>'resourceId')::uuid;
 entity uuid:=(payload->>'entityId')::uuid; parent text:=payload->>'entityType'; kind public.app_role_code;
 c public.courses; r public.learning_resources; f public.learning_resource_files; paths jsonb:='[]';
 items jsonb; targets jsonb; max_mb int; filename text; n int:=0;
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

CREATE OR REPLACE FUNCTION public.academic_roadmap(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 e public.enrollments; c public.courses; l public.lectures; m public.modules;
 target uuid:=(payload->>'lectureId')::uuid; eid uuid:=(payload->>'enrollmentId')::uuid;
 courses jsonb:='[]'; modules jsonb; lessons jsonb; done uuid[]; prev_title text; blocked text[]; remaining text[];
 opened boolean; activity boolean; completed boolean; assigned int; submitted int; tested int; passed int;
 assignment_ok boolean; quiz_ok boolean; attendance_ok boolean; recorded boolean:=false; next_id uuid;
 lec_resources jsonb;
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
    lec_resources := '[]'::jsonb;
    IF opened THEN
      lec_resources := coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id', r.id,
          'title', coalesce(nullif(trim(r.description), ''), r.category, 'Lecture material'),
          'resourceType', r.resource_type,
          'resourceUrl', r.resource_url,
          'noteContent', r.note_content,
          'allowDownload', r.allow_download,
          'fileName', lf.file_name,
          'mimeType', lf.mime_type
        ) ORDER BY r.created_at)
        FROM public.learning_resources r
        LEFT JOIN public.assignments a ON a.id = r.assignment_id
        LEFT JOIN LATERAL (
          SELECT file_name, mime_type
          FROM public.learning_resource_files
          WHERE resource_id = r.id
          ORDER BY version DESC
          LIMIT 1
        ) lf ON r.resource_type = 'FILE'
        WHERE r.lecture_id = l.id
          AND r.publication_status = 'PUBLISHED'
          AND r.archived_at IS NULL
          AND (r.assignment_id IS NULL OR (a.status IN ('PUBLISHED', 'CLOSED') AND (a.batch_id IS NULL OR a.batch_id = e.batch_id)))
      ), '[]'::jsonb);
    END IF;
    lessons:=lessons||jsonb_build_object('id',l.id,'title',l.title,'lectureNumber',l.lecture_number,'status',l.status,'durationMinutes',l.duration_minutes,
      'summary',CASE WHEN opened THEN coalesce(l.summary,'') ELSE '' END,
      'contentMarkdown',CASE WHEN opened THEN coalesce(l.content_markdown,'') ELSE '' END,
      'videoUrl',CASE WHEN opened THEN coalesce(l.video_url,'') ELSE '' END,
      'resources',lec_resources,
      'unlocked',opened,'completed',completed,'activityCompleted',activity,'lockReasons',blocked,'requirements',remaining,
      'mandatoryAssignmentCount',assigned,'mandatoryQuizCount',tested);
   END LOOP;
   IF jsonb_array_length(lessons)>0 THEN modules:=modules||jsonb_build_object('id',m.id,'title',m.title,'moduleNumber',m.module_number,'lectures',lessons); END IF;
  END LOOP;
  courses:=courses||jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'coverImageUrl',c.cover_image_url,'enrollmentId',e.id,'nextLectureId',next_id,
    'batchName',(SELECT name FROM public.batches WHERE id=e.batch_id),'modules',modules);
 END LOOP;
 IF target IS NOT NULL AND NOT recorded THEN RAISE no_data_found; END IF;
 RETURN jsonb_build_object('mode','supabase','courses',courses,'completedLectureId',target);
END $$;

COMMIT;
