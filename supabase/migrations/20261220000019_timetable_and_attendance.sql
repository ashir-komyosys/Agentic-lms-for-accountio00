-- All calendar writes go through the session-bound server API.
BEGIN;
CREATE TABLE public.schedule_change_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 class_id uuid NOT NULL REFERENCES public.scheduled_classes(id) ON DELETE RESTRICT,
 requested_by uuid NOT NULL REFERENCES public.user_profiles(id),
 requested_starts_at timestamptz NOT NULL,
 requested_ends_at timestamptz NOT NULL,
 reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 8 AND 500),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid REFERENCES public.user_profiles(id), reviewed_at timestamptz, decision_reason text,
 CHECK(requested_ends_at>requested_starts_at)
);
CREATE UNIQUE INDEX one_pending_schedule_change ON public.schedule_change_requests(class_id) WHERE status='PENDING';
CREATE INDEX schedule_by_teacher ON public.scheduled_classes(teacher_id,starts_at);
ALTER TABLE public.schedule_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schedule_change_requests,public.scheduled_classes,public.attendance_sessions,public.attendance_records
 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.scheduled_classes,public.attendance_sessions,public.attendance_records TO service_role;
GRANT INSERT ON public.attendance_records TO service_role;

CREATE FUNCTION accountio_academic.assigned(who uuid,bid uuid,perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT EXISTS(SELECT FROM public.teacher_assignments t JOIN public.batches b ON b.id=t.batch_id AND b.course_id=t.course_id
 JOIN public.batch_organizations a ON a.batch_id=b.id
 WHERE t.teacher_id=who AND t.is_active AND b.id=bid AND b.status='ACTIVE'
 AND public.active_lms_role(who,'TEACHER',a.organization_id) AND permitted(who,perm,a.organization_id))
 AND NOT EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=bid
  AND public.active_lms_role(who,'TEACHER',a.organization_id) AND NOT permitted(who,perm,a.organization_id))
$$;

CREATE FUNCTION accountio_academic.class_access(who uuid,s public.scheduled_classes,perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT batch_access(who,s.batch_id,perm)
 OR (s.teacher_id=who AND assigned(who,s.batch_id,CASE WHEN perm='attendance.correct' THEN 'attendance.start' ELSE perm END))
 OR EXISTS(SELECT FROM public.batch_organizations a WHERE a.batch_id=s.batch_id
  AND public.is_org_coordinator(a.organization_id,who) AND permitted(who,'courses.read',a.organization_id))
 OR EXISTS(SELECT FROM public.enrollments e WHERE e.student_id=who AND e.batch_id=s.batch_id AND student_access(who,e))
$$;

CREATE FUNCTION public.academic_schedules(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic SET timezone='Asia/Karachi' AS $$
DECLARE
 op text:=payload->>'action'; kind public.app_role_code; bid uuid:=(payload->>'batchId')::uuid;
 b public.batches; s public.scheduled_classes; r public.schedule_change_requests;
 from_at timestamptz:=(payload->>'startsAt')::timestamptz; to_at timestamptz:=(payload->>'endsAt')::timestamptz;
 amount int:=coalesce((payload->>'recurrenceWeeks')::int,1); result jsonb:='[]'; review boolean; verb text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor AND account_status='ACTIVE' AND email_verified AND archived_at IS NULL;
 IF op='list' THEN
  RETURN (WITH visible AS MATERIALIZED (
    SELECT k.* FROM public.scheduled_classes k WHERE class_access(actor,k,'schedules.manage')
   ), options AS MATERIALIZED (
    SELECT k.id,k.name,k.course_id AS "courseId",c.title AS "courseName",
     coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'lectureNumber',l.lecture_number) ORDER BY l.lecture_number)
       FROM public.lectures l WHERE l.course_id=c.id AND l.status='PUBLISHED'),'[]') AS lectures,
     coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name)) FROM public.user_profiles p
       JOIN public.teacher_assignments t ON p.id=t.teacher_id WHERE t.batch_id=k.id AND t.is_active
       AND (kind<>'TEACHER' OR p.id=actor) AND assigned(p.id,k.id,'courses.read')),'[]') AS teachers
    FROM public.batches k JOIN public.courses c ON c.id=k.course_id WHERE k.status='ACTIVE' AND c.status='PUBLISHED'
     AND (batch_access(actor,k.id,'schedules.manage') OR assigned(actor,k.id,'schedules.manage'))
   )
   SELECT jsonb_build_object('mode','supabase','timezone','Asia/Karachi','canManage',EXISTS(SELECT FROM options),
    'canReviewRequests',kind IN ('ADMIN','SUPER_ADMIN') AND EXISTS(SELECT FROM options),
    'batches',coalesce((SELECT jsonb_agg(options ORDER BY name) FROM options),'[]'),
    'classes',coalesce((SELECT jsonb_agg(x ORDER BY x."startsAt") FROM (
      SELECT k.id,k.title,k.status,k.batch_id AS "batchId",k.course_id AS "courseId",k.lecture_id AS "lectureId",
       k.teacher_id AS "teacherId",k.starts_at AS "startsAt",k.ends_at AS "endsAt",k.delivery_mode AS "deliveryMode",
       coalesce(k.classroom_location,'') AS "classroomLocation",c.title AS "courseName",b0.name AS "batchName",
       l.title AS "lectureTitle",p.full_name AS "teacherName",
       (k.teacher_id=actor AND assigned(actor,k.batch_id,'attendance.start')) AS "canStartAttendance"
      FROM visible k JOIN public.courses c ON c.id=k.course_id JOIN public.batches b0 ON b0.id=k.batch_id
      LEFT JOIN public.lectures l ON l.id=k.lecture_id LEFT JOIN public.user_profiles p ON p.id=k.teacher_id) x),'[]'),
    'scheduleChangeRequests',coalesce((SELECT jsonb_agg(x) FROM (
     SELECT h.id,h.class_id AS "classId",k.title AS "classTitle",p.full_name AS "requesterName",h.reason,h.status,
      h.requested_starts_at AS "requestedStartsAt",h.requested_ends_at AS "requestedEndsAt",h.decision_reason AS "decisionReason"
     FROM public.schedule_change_requests h JOIN visible k ON k.id=h.class_id JOIN public.user_profiles p ON p.id=h.requested_by
     WHERE h.requested_by=actor OR batch_access(actor,k.batch_id,'schedules.manage') ORDER BY h.requested_at DESC) x),'[]')));
 END IF;
 IF kind NOT IN ('ADMIN','SUPER_ADMIN','TEACHER') THEN RAISE insufficient_privilege; END IF;
 IF op<>'create' THEN SELECT batch_id INTO STRICT bid FROM public.scheduled_classes WHERE id=(payload->>'classId')::uuid; END IF;
 SELECT * INTO STRICT b FROM public.batches WHERE id=bid AND status='ACTIVE' FOR SHARE;
 review:=batch_access(actor,bid,'schedules.manage');
 IF NOT review AND NOT assigned(actor,bid,'schedules.manage') THEN RAISE insufficient_privilege; END IF;
 IF op='create' THEN
  s.teacher_id:=CASE WHEN kind='TEACHER' THEN actor ELSE (payload->>'teacherId')::uuid END;
  s.lecture_id:=(payload->>'lectureId')::uuid;
  IF amount NOT BETWEEN 1 AND 12 OR NOT assigned(s.teacher_id,bid,'courses.read') OR NOT EXISTS(
    SELECT FROM public.lectures l JOIN public.courses c ON c.id=l.course_id
     WHERE l.id=s.lecture_id AND l.status='PUBLISHED' AND c.status='PUBLISHED' AND c.id=b.course_id) THEN RAISE check_violation; END IF;
  verb:='CREATED';
 ELSE
  SELECT * INTO STRICT s FROM public.scheduled_classes WHERE id=(payload->>'classId')::uuid AND batch_id=bid FOR UPDATE;
  IF NOT review AND (s.teacher_id IS DISTINCT FROM actor OR op NOT IN ('request_reschedule','complete')) THEN RAISE insufficient_privilege; END IF;
  IF s.status<>'SCHEDULED' AND NOT (op='complete' AND s.status='IN_PROGRESS') THEN RAISE serialization_failure; END IF;
  IF op='request_reschedule' THEN
   IF kind<>'TEACHER' OR s.teacher_id<>actor THEN RAISE insufficient_privilege; END IF;
   INSERT INTO public.schedule_change_requests(class_id,requested_by,requested_starts_at,requested_ends_at,reason)
    VALUES(s.id,actor,from_at,to_at,payload->>'reason') RETURNING * INTO r;
   PERFORM log_change(actor,NULL,'CLASS_RESCHEDULE_REQUESTED','schedule_change_requests',r.id,jsonb_build_object('classId',s.id));
   RETURN jsonb_build_object('requestId',r.id);
  ELSIF op='review_reschedule' THEN
   UPDATE public.schedule_change_requests SET status=payload->>'decision',reviewed_by=actor,reviewed_at=now(),decision_reason=payload->>'reason'
    WHERE id=(payload->>'requestId')::uuid AND class_id=s.id AND status='PENDING' AND requested_by=s.teacher_id AND requested_by<>actor RETURNING * INTO r;
   IF NOT FOUND THEN RAISE serialization_failure; END IF;
   PERFORM log_change(actor,NULL,'CLASS_RESCHEDULE_'||r.status,'schedule_change_requests',r.id,jsonb_build_object('classId',s.id));
   INSERT INTO public.notifications(recipient_user_id,category,title,body) VALUES(r.requested_by,'ACADEMIC','Reschedule '||lower(r.status),r.decision_reason);
   IF r.status='REJECTED' THEN RETURN jsonb_build_object('requestId',r.id); END IF;
   from_at:=r.requested_starts_at; to_at:=r.requested_ends_at;
  ELSIF op NOT IN ('update','cancel','complete') THEN RAISE check_violation;
  END IF;
  UPDATE public.schedule_change_requests SET status='REJECTED',reviewed_by=actor,reviewed_at=now(),decision_reason='Class changed before review.'
   WHERE class_id=s.id AND status='PENDING';
  IF op IN ('cancel','complete') THEN
   UPDATE public.scheduled_classes SET status=CASE WHEN op='cancel' THEN 'CANCELLED' ELSE 'COMPLETED' END WHERE id=s.id RETURNING * INTO s;
   UPDATE public.attendance_sessions SET status=CASE WHEN op='cancel' THEN 'CANCELLED' ELSE 'CLOSED' END,closed_at=now()
    WHERE scheduled_class_id=s.id AND status='ACTIVE';
   verb:=s.status;
  ELSE
   verb:='UPDATED';
   from_at:=coalesce(from_at,s.starts_at); to_at:=coalesce(to_at,s.ends_at);
  END IF;
 END IF;
 s.title:=coalesce(payload->>'title',s.title);
 s.delivery_mode:=coalesce(payload->>'deliveryMode',s.delivery_mode);
 s.classroom_location:=coalesce(payload->>'classroomLocation',s.classroom_location,'');
 IF verb IN ('CREATED','UPDATED') THEN
  -- One lock order for teacher and room reservations, including a recurring series.
  PERFORM pg_advisory_xact_lock(9019,1);
 END IF;
 FOR i IN 1..amount LOOP
  IF verb IN ('CREATED','UPDATED') THEN
   IF from_at IS NULL OR to_at IS NULL OR from_at>=to_at OR from_at::date<b.start_date OR to_at::date>b.end_date THEN RAISE EXCEPTION 'INVALID_CLASS_TIME'; END IF;
   IF EXISTS(SELECT FROM public.scheduled_classes k WHERE k.status<>'CANCELLED' AND (op='create' OR k.id<>s.id)
    AND k.starts_at<to_at AND from_at<k.ends_at AND (k.batch_id=bid OR k.teacher_id=s.teacher_id OR
      (trim(s.classroom_location)<>'' AND lower(trim(k.classroom_location))=lower(trim(s.classroom_location))
      AND EXISTS(SELECT FROM public.batch_organizations x JOIN public.batch_organizations y USING(organization_id)
       WHERE x.batch_id=bid AND y.batch_id=k.batch_id)))) THEN RAISE EXCEPTION 'SCHEDULE_CONFLICT'; END IF;
   IF op='create' THEN
    INSERT INTO public.scheduled_classes(batch_id,course_id,lecture_id,teacher_id,title,starts_at,ends_at,session_date,delivery_mode,classroom_location)
     VALUES(bid,b.course_id,s.lecture_id,s.teacher_id,s.title,from_at,to_at,from_at::date,s.delivery_mode,s.classroom_location) RETURNING * INTO s;
   ELSE
    UPDATE public.scheduled_classes SET title=s.title,starts_at=from_at,ends_at=to_at,session_date=from_at::date,delivery_mode=s.delivery_mode,
     classroom_location=s.classroom_location WHERE id=s.id RETURNING * INTO s;
   END IF;
   from_at:=from_at+interval '7 days'; to_at:=to_at+interval '7 days';
  END IF;
  INSERT INTO public.notifications(recipient_user_id,category,title,body,action_url)
   SELECT e.student_id,'ACADEMIC','Class '||lower(verb),s.title||' · '||to_char(s.starts_at,'DD Mon YYYY HH24:MI')||' PKT','/dashboard/student/schedules'
   FROM public.enrollments e WHERE e.batch_id=bid AND student_access(e.student_id,e);
  PERFORM log_change(actor,NULL,'SCHEDULED_CLASS_'||verb,'scheduled_classes',s.id,jsonb_build_object('batchId',bid,'reason',payload->>'reason'));
  result:=result||jsonb_build_object('id',s.id);
 END LOOP;
 RETURN jsonb_build_object('classes',result);
END $$;

-- The existing QR endpoint validates the signature. Recheck the session and enrollment at insert time.
CREATE FUNCTION accountio_academic.check_scan() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE v public.attendance_sessions;
BEGIN
 IF new.check_in_method<>'QR_SCAN' THEN RETURN new; END IF;
 SELECT * INTO STRICT v FROM public.attendance_sessions WHERE id=new.session_id FOR SHARE;
 IF v.status<>'ACTIVE' OR v.expires_at<=clock_timestamp() OR v.started_at>now() OR new.recorded_by IS DISTINCT FROM new.student_id
    OR new.qr_token_hash IS NULL OR NOT assigned(v.teacher_id,v.batch_id,'attendance.start') THEN RAISE insufficient_privilege; END IF;
 PERFORM 1 FROM public.enrollments e WHERE e.batch_id=v.batch_id AND e.course_id=v.course_id
  AND e.organization_id IS NOT DISTINCT FROM new.organization_id AND student_access(new.student_id,e) FOR SHARE;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 RETURN new;
END $$;
CREATE TRIGGER check_class_scan BEFORE INSERT ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION accountio_academic.check_scan();

CREATE FUNCTION public.academic_attendance(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; kind public.app_role_code; s public.scheduled_classes; v public.attendance_sessions;
 e public.enrollments; rec public.attendance_records; mins int; rotation int; grace int; org uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor AND account_status='ACTIVE' AND email_verified AND archived_at IS NULL;
 IF op='list' THEN
  RETURN (WITH visible AS MATERIALIZED (
   SELECT k.id,k.title,k.status,k.batch_id AS "batchId",k.course_id AS "courseId",k.lecture_id AS "lectureId",
    k.starts_at AS "startsAt",k.ends_at AS "endsAt",c.title AS "courseName",b.name AS "batchName",l.title AS "lectureTitle"
   FROM public.scheduled_classes k JOIN public.courses c ON c.id=k.course_id JOIN public.batches b ON b.id=k.batch_id
    LEFT JOIN public.lectures l ON l.id=k.lecture_id WHERE class_access(actor,k,'attendance.correct')
  ), roster AS MATERIALIZED (
   SELECT DISTINCT n.batch_id,n.student_id,n.organization_id FROM public.enrollments n
    WHERE n.status='ACTIVE' AND n.batch_id IN (SELECT "batchId" FROM visible)
    AND (n.student_id=actor OR batch_access(actor,n.batch_id,'attendance.correct') OR
     (public.is_org_coordinator(n.organization_id,actor) AND permitted(actor,'courses.read',n.organization_id))
     OR (assigned(actor,n.batch_id,'attendance.start') AND public.active_lms_role(actor,'TEACHER',n.organization_id)))
  ), sessions AS MATERIALIZED (
   SELECT a.id,a.scheduled_class_id AS "scheduledClassId",a.batch_id AS "batchId",a.course_id AS "courseId",
    a.lecture_id AS "lectureId",a.teacher_id AS "teacherId",k."courseName",k."batchName",k."lectureTitle",
    CASE WHEN kind IN ('TEACHER','SUPER_ADMIN','ADMIN') THEN a.session_code END AS "sessionCode",
    CASE WHEN a.status='ACTIVE' AND a.expires_at<=now() THEN 'EXPIRED' ELSE a.status END AS status,
    a.started_at AS "startedAt",a.expires_at AS "expiresAt",a.closed_at AS "closedAt",a.rotation_seconds AS "rotationSeconds",a.window_minutes AS "windowMinutes",
    (SELECT count(*) FROM roster r WHERE r.batch_id=a.batch_id) AS "eligibleCount",
    (SELECT count(*) FROM public.attendance_records d JOIN roster r ON r.batch_id=a.batch_id AND r.student_id=d.student_id
     AND r.organization_id IS NOT DISTINCT FROM d.organization_id WHERE d.session_id=a.id AND d.status IN ('PRESENT','LATE','MANUAL_PRESENT')) AS "presentCount"
   FROM public.attendance_sessions a JOIN visible k ON k.id=a.scheduled_class_id AND a.batch_id=k."batchId" AND a.course_id=k."courseId"
    WHERE kind<>'TEACHER' OR a.teacher_id=actor
  )
  SELECT jsonb_build_object('mode','supabase','simulated',false,
    'classes',coalesce((SELECT jsonb_agg(visible ORDER BY "startsAt") FROM visible),'[]'),
    'sessions',coalesce((SELECT jsonb_agg(sessions ORDER BY "startedAt" DESC) FROM sessions),'[]'),
    'canManage',kind IN ('SUPER_ADMIN','ADMIN','TEACHER') AND EXISTS(SELECT FROM visible),
    'canCorrect',kind IN ('ADMIN','SUPER_ADMIN') AND EXISTS(SELECT FROM visible),
    'records',coalesce((SELECT jsonb_agg(x) FROM (
     SELECT d.id,d.session_id AS "sessionId",d.student_id AS "studentId",d.status,d.checked_in_at AS "checkedInAt",d.check_in_method AS "checkInMethod",
      p.full_name AS "studentName",to_jsonb(a) AS session FROM sessions a JOIN public.attendance_records d ON d.session_id=a.id
      JOIN roster r ON r.batch_id=a."batchId" AND r.student_id=d.student_id AND r.organization_id IS NOT DISTINCT FROM d.organization_id
      JOIN public.user_profiles p ON p.id=d.student_id ORDER BY a."startedAt" DESC) x),'[]')));
 END IF;
 IF op='start_session' THEN
  SELECT * INTO STRICT s FROM public.scheduled_classes WHERE id=(payload->>'scheduledClassId')::uuid FOR UPDATE;
  IF s.teacher_id IS DISTINCT FROM actor OR NOT assigned(actor,s.batch_id,'attendance.start') THEN RAISE insufficient_privilege; END IF;
  IF s.status<>'SCHEDULED' OR now()<s.starts_at OR now()>=s.ends_at OR NOT EXISTS(
    SELECT FROM public.courses c JOIN public.lectures l ON l.course_id=c.id WHERE c.id=s.course_id AND c.status='PUBLISHED' AND l.id=s.lecture_id AND l.status='PUBLISHED')
    THEN RAISE EXCEPTION 'CLASS_UNAVAILABLE'; END IF;
  SELECT CASE WHEN count(*)=1 THEN (array_agg(organization_id))[1] END INTO org FROM public.batch_organizations WHERE batch_id=s.batch_id;
  SELECT effective_value::int INTO mins FROM public.resolve_effective_policy('attendance.qr_window_minutes',org,s.course_id,s.batch_id,s.lecture_id,NULL,actor);
  SELECT effective_value::int INTO rotation FROM public.resolve_effective_policy('attendance.qr_rotation_seconds',org,s.course_id,s.batch_id,s.lecture_id,NULL,actor);
  SELECT effective_value::int INTO grace FROM public.resolve_effective_policy('attendance.late_grace_minutes',org,s.course_id,s.batch_id,s.lecture_id,NULL,actor);
  INSERT INTO public.attendance_sessions(scheduled_class_id,batch_id,course_id,lecture_id,teacher_id,window_minutes,rotation_seconds,late_grace_minutes,expires_at)
   VALUES(s.id,s.batch_id,s.course_id,s.lecture_id,actor,mins,rotation,grace,least(now()+make_interval(mins=>mins),s.ends_at)) RETURNING * INTO v;
  UPDATE public.scheduled_classes SET status='IN_PROGRESS' WHERE id=s.id;
  PERFORM log_change(actor,org,'ATTENDANCE_SESSION_STARTED','attendance_sessions',v.id,jsonb_build_object('classId',s.id));
 ELSIF op IN ('close_session','correct_record','issue_qr') THEN
  SELECT * INTO STRICT v FROM public.attendance_sessions WHERE id=(payload->>'sessionId')::uuid FOR UPDATE;
  IF NOT batch_access(actor,v.batch_id,'attendance.correct') AND NOT
    (v.teacher_id=actor AND op<>'correct_record' AND assigned(actor,v.batch_id,'attendance.start')) THEN RAISE insufficient_privilege; END IF;
  IF op='issue_qr' THEN
   IF v.status<>'ACTIVE' OR v.expires_at<=now() THEN RAISE serialization_failure; END IF;
   RETURN jsonb_build_object('allowed',true);
  ELSIF op='close_session' THEN
   IF v.status<>'ACTIVE' THEN RAISE serialization_failure; END IF;
   UPDATE public.attendance_sessions SET status='CLOSED',closed_at=now() WHERE id=v.id;
   PERFORM log_change(actor,NULL,'ATTENDANCE_SESSION_CLOSED','attendance_sessions',v.id);
  ELSE
   IF v.status='CANCELLED' OR length(trim(coalesce(payload->>'reason','')))<5 THEN RAISE check_violation; END IF;
   SELECT * INTO STRICT e FROM public.enrollments WHERE batch_id=v.batch_id AND course_id=v.course_id AND student_id=(payload->>'studentId')::uuid AND status='ACTIVE' FOR SHARE;
   INSERT INTO public.attendance_records(session_id,student_id,organization_id,status,recorded_by,check_in_method)
    VALUES(v.id,e.student_id,e.organization_id,(payload->>'status')::public.attendance_status,actor,'MANUAL')
    ON CONFLICT(session_id,student_id) DO UPDATE SET status=excluded.status,recorded_by=actor,check_in_method='MANUAL' RETURNING * INTO rec;
   PERFORM log_change(actor,e.organization_id,'ATTENDANCE_CORRECTED','attendance_records',rec.id,jsonb_build_object('status',rec.status,'reason',payload->>'reason'));
   RETURN jsonb_build_object('recordId',rec.id);
  END IF;
 ELSE RAISE check_violation; END IF;
 RETURN jsonb_build_object('session',jsonb_build_object('id',v.id));
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA accountio_academic FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.academic_schedules(uuid,jsonb),public.academic_attendance(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.academic_schedules(uuid,jsonb),public.academic_attendance(uuid,jsonb) TO service_role;
COMMIT;
