-- Course cover images, lecture video URLs, and student inline lecture materials:
-- 1. Add lectures.video_url for YouTube / Vimeo / direct MP4 embeds.
-- 2. Create public-read course-covers storage bucket (5 MB, PNG/JPG/WEBP).
-- 3. Update academic_courses, academic_curriculum, and academic_roadmap to expose
--    cover_image_url, video_url, and attached lecture resources.

BEGIN;

ALTER TABLE public.lectures
  ADD COLUMN IF NOT EXISTS video_url TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'course-covers',
  'course-covers',
  TRUE,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = TRUE,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];

CREATE OR REPLACE FUNCTION public.academic_courses(actor uuid, payload jsonb) RETURNS jsonb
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
    SELECT id,slug,title,subtitle,description,cover_image_url,duration_weeks,total_sessions,training_hours,status,is_free,fee_amount_pkr,created_at,updated_at,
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
          'noteContent', r.note_content
        ) ORDER BY r.created_at)
        FROM public.learning_resources r
        WHERE r.lecture_id = l.id AND r.publication_status = 'PUBLISHED' AND r.archived_at IS NULL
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
