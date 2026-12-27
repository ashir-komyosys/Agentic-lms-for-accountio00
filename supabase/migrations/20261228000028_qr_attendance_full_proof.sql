-- Full-Proof QR Attendance:
-- 1. Register attendance.duration.customize (toggleable by Super Admin for Teacher/Admin).
-- 2. Add device_digest on attendance_records for same-device proxy protection.
-- 3. Update academic_attendance to support custom duration, Super Admin extend_session,
--    full enrolled roster listing, and bulk manual marking (defaulting to LATE).

BEGIN;

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES (
  'attendance.duration.customize',
  'Attendance',
  'Set custom duration minutes when starting a live QR attendance session',
  FALSE
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'attendance.duration.customize'
WHERE r.is_system = TRUE AND r.code IN ('ADMIN', 'TEACHER')
ON CONFLICT DO NOTHING;

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS device_digest TEXT;

CREATE INDEX IF NOT EXISTS idx_attendance_records_session_device
  ON public.attendance_records (session_id, device_digest)
  WHERE device_digest IS NOT NULL;

CREATE OR REPLACE FUNCTION public.academic_attendance(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; kind public.app_role_code; s public.scheduled_classes; v public.attendance_sessions;
 e public.enrollments; rec public.attendance_records; mins int; rotation int; grace int; org uuid;
 custom_mins int; sid uuid; req_status public.attendance_status; marked_count int:=0;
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
    'canCorrect',(kind='SUPER_ADMIN' OR EXISTS(SELECT FROM visible v WHERE batch_access(actor,v."batchId",'attendance.correct') OR assigned(actor,v."batchId",'attendance.correct'))),
    'canCustomizeDuration',(kind='SUPER_ADMIN' OR EXISTS(SELECT FROM visible v WHERE batch_access(actor,v."batchId",'attendance.duration.customize') OR assigned(actor,v."batchId",'attendance.duration.customize'))),
    'roster',CASE WHEN kind='STUDENT' THEN '[]'::jsonb ELSE coalesce((SELECT jsonb_agg(jsonb_build_object(
      'batchId',r.batch_id,'studentId',r.student_id,'studentName',p.full_name,'studentEmail',p.email) ORDER BY p.full_name)
      FROM (SELECT DISTINCT batch_id,student_id FROM roster) r JOIN public.user_profiles p ON p.id=r.student_id),'[]') END,
    'records',coalesce((SELECT jsonb_agg(x) FROM (
     SELECT d.id,d.session_id AS "sessionId",d.student_id AS "studentId",d.status,d.checked_in_at AS "checkedInAt",d.check_in_method AS "checkInMethod",
      p.full_name AS "studentName",to_jsonb(a) AS session FROM sessions a JOIN public.attendance_records d ON d.session_id=a.id
      JOIN roster r ON r.batch_id=a."batchId" AND r.student_id=d.student_id AND r.organization_id IS NOT DISTINCT FROM d.organization_id
      JOIN public.user_profiles p ON p.id=d.student_id ORDER BY a."startedAt" DESC) x),'[]')));
 END IF;

 IF op='start_session' THEN
  SELECT * INTO STRICT s FROM public.scheduled_classes WHERE id=(payload->>'scheduledClassId')::uuid FOR UPDATE;
  IF NOT (kind='SUPER_ADMIN' OR batch_access(actor,s.batch_id,'attendance.correct') OR (s.teacher_id=actor AND assigned(actor,s.batch_id,'attendance.start'))) THEN
    RAISE insufficient_privilege;
  END IF;
  IF s.status<>'SCHEDULED' OR now()<s.starts_at OR now()>=s.ends_at OR NOT EXISTS(
    SELECT FROM public.courses c JOIN public.lectures l ON l.course_id=c.id WHERE c.id=s.course_id AND c.status='PUBLISHED' AND l.id=s.lecture_id AND l.status='PUBLISHED')
    THEN RAISE EXCEPTION 'CLASS_UNAVAILABLE'; END IF;
  SELECT CASE WHEN count(*)=1 THEN (array_agg(organization_id))[1] END INTO org FROM public.batch_organizations WHERE batch_id=s.batch_id;
  SELECT effective_value::int INTO mins FROM public.resolve_effective_policy('attendance.qr_window_minutes',org,s.course_id,s.batch_id,s.lecture_id,NULL,actor);
  IF payload?'durationMinutes' AND payload->>'durationMinutes' IS NOT NULL THEN
   custom_mins:=(payload->>'durationMinutes')::int;
   IF custom_mins<1 OR custom_mins>120 THEN RAISE check_violation; END IF;
   IF NOT (kind='SUPER_ADMIN' OR batch_access(actor,s.batch_id,'attendance.duration.customize') OR assigned(actor,s.batch_id,'attendance.duration.customize')) THEN
    RAISE insufficient_privilege;
   END IF;
   mins:=custom_mins;
  END IF;
  SELECT effective_value::int INTO rotation FROM public.resolve_effective_policy('attendance.qr_rotation_seconds',org,s.course_id,s.batch_id,s.lecture_id,NULL,actor);
  SELECT effective_value::int INTO grace FROM public.resolve_effective_policy('attendance.late_grace_minutes',org,s.course_id,s.batch_id,s.lecture_id,NULL,actor);
  INSERT INTO public.attendance_sessions(scheduled_class_id,batch_id,course_id,lecture_id,teacher_id,window_minutes,rotation_seconds,late_grace_minutes,expires_at)
   VALUES(s.id,s.batch_id,s.course_id,s.lecture_id,actor,mins,rotation,grace,least(now()+make_interval(mins=>mins),s.ends_at)) RETURNING * INTO v;
  UPDATE public.scheduled_classes SET status='IN_PROGRESS' WHERE id=s.id;
  PERFORM log_change(actor,org,'ATTENDANCE_SESSION_STARTED','attendance_sessions',v.id,jsonb_build_object('classId',s.id,'windowMinutes',mins));

 ELSIF op='extend_session' THEN
  SELECT * INTO STRICT v FROM public.attendance_sessions WHERE id=(payload->>'sessionId')::uuid FOR UPDATE;
  IF NOT (kind='SUPER_ADMIN' OR batch_access(actor,v.batch_id,'attendance.correct')) THEN RAISE insufficient_privilege; END IF;
  custom_mins:=(payload->>'durationMinutes')::int;
  IF custom_mins<1 OR custom_mins>180 THEN RAISE check_violation; END IF;
  UPDATE public.attendance_sessions
   SET expires_at=now()+make_interval(mins=>custom_mins),
       window_minutes=greatest(1,round(extract(epoch FROM (now()+make_interval(mins=>custom_mins)-started_at))/60)::int),
       status='ACTIVE',
       closed_at=NULL
   WHERE id=v.id RETURNING * INTO v;
  PERFORM log_change(actor,NULL,'ATTENDANCE_SESSION_EXTENDED','attendance_sessions',v.id,jsonb_build_object('addedMinutes',custom_mins));

 ELSIF op='bulk_mark' THEN
  SELECT * INTO STRICT v FROM public.attendance_sessions WHERE id=(payload->>'sessionId')::uuid FOR UPDATE;
  IF NOT (kind='SUPER_ADMIN' OR batch_access(actor,v.batch_id,'attendance.correct') OR (v.teacher_id=actor AND assigned(actor,v.batch_id,'attendance.correct'))) THEN
    RAISE insufficient_privilege;
  END IF;
  IF v.status='CANCELLED' OR length(trim(coalesce(payload->>'reason','')))<5 THEN RAISE check_violation; END IF;
  req_status:=coalesce(nullif(payload->>'status',''),'LATE')::public.attendance_status;
  FOR sid IN SELECT (jsonb_array_elements_text(payload->'studentIds'))::uuid LOOP
   SELECT * INTO e FROM public.enrollments WHERE batch_id=v.batch_id AND course_id=v.course_id AND student_id=sid AND status='ACTIVE' FOR SHARE;
   IF FOUND THEN
    INSERT INTO public.attendance_records(session_id,student_id,organization_id,status,recorded_by,check_in_method,checked_in_at)
     VALUES(v.id,e.student_id,e.organization_id,req_status,actor,'MANUAL',CASE WHEN req_status='ABSENT' THEN NULL ELSE now() END)
     ON CONFLICT(session_id,student_id) DO UPDATE
      SET status=excluded.status,
          recorded_by=actor,
          check_in_method='MANUAL',
          checked_in_at=CASE WHEN excluded.status='ABSENT' THEN NULL ELSE coalesce(attendance_records.checked_in_at,now()) END
     RETURNING * INTO rec;
    marked_count:=marked_count+1;
    PERFORM log_change(actor,e.organization_id,'ATTENDANCE_BULK_MARKED','attendance_records',rec.id,jsonb_build_object('status',rec.status,'reason',payload->>'reason'));
   END IF;
  END LOOP;
  RETURN jsonb_build_object('markedCount',marked_count);

 ELSIF op IN ('close_session','correct_record','issue_qr') THEN
  SELECT * INTO STRICT v FROM public.attendance_sessions WHERE id=(payload->>'sessionId')::uuid FOR UPDATE;
  IF NOT (kind='SUPER_ADMIN' OR batch_access(actor,v.batch_id,'attendance.correct') OR
    (v.teacher_id=actor AND assigned(actor,v.batch_id,CASE WHEN op='correct_record' THEN 'attendance.correct' ELSE 'attendance.start' END))) THEN
    RAISE insufficient_privilege;
  END IF;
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
   INSERT INTO public.attendance_records(session_id,student_id,organization_id,status,recorded_by,check_in_method,checked_in_at)
    VALUES(v.id,e.student_id,e.organization_id,(payload->>'status')::public.attendance_status,actor,'MANUAL',CASE WHEN (payload->>'status')='ABSENT' THEN NULL ELSE now() END)
    ON CONFLICT(session_id,student_id) DO UPDATE SET status=excluded.status,recorded_by=actor,check_in_method='MANUAL',checked_in_at=CASE WHEN excluded.status='ABSENT' THEN NULL ELSE coalesce(attendance_records.checked_in_at,now()) END RETURNING * INTO rec;
   PERFORM log_change(actor,e.organization_id,'ATTENDANCE_CORRECTED','attendance_records',rec.id,jsonb_build_object('status',rec.status,'reason',payload->>'reason'));
   RETURN jsonb_build_object('recordId',rec.id);
  END IF;
 ELSE RAISE check_violation; END IF;
 RETURN jsonb_build_object('session',jsonb_build_object('id',v.id));
END $$;

COMMIT;
