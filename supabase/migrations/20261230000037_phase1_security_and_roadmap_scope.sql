-- Phase 1 Security & Consistency:
-- Ensure academic_roadmap inline lecture resources enforce batch/assignment scope
-- so students never see assignment-linked notes/URLs intended for another batch.

BEGIN;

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
        LEFT JOIN public.assignments a ON a.id = r.assignment_id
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
