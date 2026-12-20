BEGIN;
-- One authorized enrollment set drives both the filters and the returned rows.
CREATE FUNCTION public.academic_reports(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 kind public.app_role_code; report text:=payload->>'reportType'; exporting boolean:=payload->>'action'='export';
 cid uuid:=(payload->>'courseId')::uuid; bid uuid:=(payload->>'batchId')::uuid; sid uuid:=(payload->>'studentId')::uuid;
 start_date date:=(payload->>'dateFrom')::date; end_date date:=(payload->>'dateTo')::date;
 result jsonb; history jsonb; request_id uuid:=gen_random_uuid();
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor AND account_status='ACTIVE' AND email_verified AND archived_at IS NULL;
 IF (kind='STUDENT' AND (report='students' OR sid<>actor)) OR report NOT IN ('progress','students','attendance','assignments','quiz-attempts','certificates')
  OR (exporting AND payload->>'format' NOT IN ('XLSX','CSV')) THEN RAISE insufficient_privilege; END IF;
 WITH scope AS MATERIALIZED (
  SELECT n.id,n.batch_id,n.student_id,n.course_id,n.organization_id,n.enrolled_at,u.full_name,b.name,c.title
  FROM public.enrollments n JOIN public.batches b ON b.id=n.batch_id AND b.course_id=n.course_id
  JOIN public.courses c ON c.id=n.course_id JOIN public.user_profiles u ON u.id=n.student_id
  WHERE n.status='ACTIVE' AND permitted(actor,'reports.export',n.organization_id)
   AND (manager(actor,'reports.export',n.organization_id)
    OR (kind='ORGANIZATION_COORDINATOR' AND public.is_org_coordinator(n.organization_id,actor))
    OR (kind='TEACHER' AND assigned(actor,b.id,'reports.export') AND public.active_lms_role(actor,'TEACHER',n.organization_id))
    OR (kind='STUDENT' AND student_access(actor,n)))
 ), filtered AS MATERIALIZED (
  SELECT * FROM scope n WHERE (sid IS NULL OR n.student_id=sid) AND (bid IS NULL OR n.batch_id=bid) AND (cid IS NULL OR n.course_id=cid)
 ), records AS (
  SELECT n.id,n.enrolled_at AS stamp,jsonb_build_object('status','ACTIVE') AS item FROM filtered n WHERE report='students'
  UNION ALL
  SELECT n.id,coalesce(r.checked_in_at,r.created_at),jsonb_build_object('status',r.status,'session',r.session_id)
   FROM filtered n JOIN public.attendance_records r ON r.student_id=n.student_id AND r.organization_id IS NOT DISTINCT FROM n.organization_id
   JOIN public.attendance_sessions a ON a.id=r.session_id AND a.batch_id=n.batch_id WHERE report='attendance'
  UNION ALL
  SELECT n.id,s.submitted_at,jsonb_build_object('assignment',a.title,'status',s.status,'marks',g.score,'maximum',a.max_marks)
   FROM filtered n JOIN public.submissions s ON s.student_id=n.student_id AND s.batch_id=n.batch_id AND s.organization_id IS NOT DISTINCT FROM n.organization_id
   JOIN public.assignments a ON a.id=s.assignment_id AND a.course_id=n.course_id LEFT JOIN public.grades g ON g.submission_id=s.id
   WHERE report='assignments' AND s.status<>'DRAFT'
  UNION ALL
  SELECT n.id,t.submitted_at,jsonb_build_object('quiz',z.title,'attempt',t.attempt_number,'status',t.status,'percentage',
    CASE WHEN t.status='GRADED' THEN t.score_percentage END)
   FROM filtered n JOIN public.quiz_attempts t ON t.student_id=n.student_id AND t.organization_id IS NOT DISTINCT FROM n.organization_id
   JOIN public.quizzes z ON z.id=t.quiz_id AND z.batch_id=n.batch_id AND z.course_id=n.course_id
   WHERE report='quiz-attempts' AND t.status IN ('SUBMITTED','GRADED')
  UNION ALL
  SELECT n.id,cert.issued_at,jsonb_build_object('status',cert.status,'completed',cert.completion_date)
   FROM filtered n JOIN public.certificates cert ON cert.student_id=n.student_id AND cert.batch_id=n.batch_id AND cert.course_id=n.course_id
    AND cert.organization_id IS NOT DISTINCT FROM n.organization_id
   WHERE report='certificates' AND cert.issued_at IS NOT NULL AND (kind<>'STUDENT' OR cert.released_to_student_at IS NOT NULL)
    AND (kind<>'ORGANIZATION_COORDINATOR' OR cert.allocated_to_org_at IS NOT NULL)
  UNION ALL
  SELECT n.id,n.enrolled_at,jsonb_build_object('completed',v.finished,'lectures',v.total,
   'percentage',round(v.finished*100.0/nullif(v.total,0),1))
   FROM filtered n CROSS JOIN LATERAL (
    SELECT count(*) AS total,count(*) FILTER(WHERE (l->>'completed')::boolean) AS finished
    FROM jsonb_array_elements(public.academic_roadmap(n.student_id,jsonb_build_object('enrollmentId',n.id))->'courses') p,
     jsonb_array_elements(p->'modules') m,jsonb_array_elements(m->'lectures') l
   ) v WHERE report='progress' AND v.total>0
 ), dated AS (
  SELECT jsonb_build_object('student',n.full_name,'studentId',n.student_id,'batch',n.name,'course',n.title,
   'date',(r.stamp AT TIME ZONE 'UTC')::date)||r.item AS row_data,
   row_number() OVER(ORDER BY r.stamp DESC,n.id,r.item) AS seq
   FROM records r JOIN filtered n USING(id)
   WHERE (start_date IS NULL OR r.stamp>=start_date::timestamp AT TIME ZONE 'UTC')
    AND (end_date IS NULL OR r.stamp<(end_date+1)::timestamp AT TIME ZONE 'UTC')
 )
 SELECT jsonb_build_object('mode','supabase','simulated',false,'reportType',report,
  'total',count(*),'rows',coalesce(jsonb_agg(row_data ORDER BY seq) FILTER(WHERE seq<=CASE WHEN exporting THEN 5000 ELSE 100 END),'[]'),
  'options',jsonb_build_object(
   'students',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',student_id,'fullName',full_name)) FROM scope),'[]'),
   'courses',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',course_id,'title',title)) FROM scope),'[]'),
   'batches',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',batch_id,'name',name)) FROM scope),'[]')))
 INTO result FROM dated;
 IF exporting THEN
  IF (result->>'total')::int>5000 THEN RAISE EXCEPTION 'REPORT_TOO_LARGE'; END IF;
  PERFORM log_change(actor,NULL,'REPORT_EXPORT_AUTHORIZED','reports',request_id,
   jsonb_build_object('report',report,'format',payload->>'format','count',result->'total'));
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',j.id,'fileName',j.details->>'report'||' · '||(j.details->>'format'),
    'createdAt',j.created_at,'status','AUTHORIZED') ORDER BY j.created_at DESC),'[]') INTO history
 FROM (SELECT id,details,created_at FROM public.audit_logs WHERE actor_user_id=actor AND action='REPORT_EXPORT_AUTHORIZED'
  ORDER BY created_at DESC LIMIT 10) j;
 RETURN result||jsonb_build_object('exportHistory',history);
END $$;
REVOKE ALL ON FUNCTION public.academic_reports(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.academic_reports(uuid,jsonb) TO service_role;
COMMIT;
