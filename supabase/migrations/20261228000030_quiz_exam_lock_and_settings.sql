-- Quiz Exam Lock & Per-Quiz Settings / Direct Reset:
-- 1. Register quizzes.settings.manage (toggleable by Super Admin for Teacher/Admin).
-- 2. Add per-quiz nullable overrides: passing_percentage, max_attempts.
-- 3. Update quiz_view, attempt_view, and academic_quizzes to support update_quiz, direct_reset, and per-quiz limits.

BEGIN;

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES (
  'quizzes.settings.manage',
  'Quizzes',
  'Edit quiz time limit, passing percentage, and retry limits',
  FALSE
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'quizzes.settings.manage'
WHERE r.is_system = TRUE AND r.code IN ('ADMIN', 'TEACHER')
ON CONFLICT DO NOTHING;

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS passing_percentage NUMERIC(5,2) CHECK (passing_percentage BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS max_attempts INTEGER CHECK (max_attempts BETWEEN 1 AND 100);

CREATE OR REPLACE FUNCTION accountio_academic.quiz_view(z public.quizzes, who uuid, org uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT jsonb_build_object(
  'id',z.id,'courseId',z.course_id,'batchId',z.batch_id,'lectureId',z.lecture_id,'title',z.title,
  'instructions',z.description,'status',z.status,'timeLimitMinutes',z.time_limit_minutes,'isMandatory',z.is_mandatory,
  'passingPercentage',coalesce(z.passing_percentage,quiz_limit(who,z,org,'passing_percentage')),
  'maxAttempts',coalesce(z.max_attempts,quiz_limit(who,z,org,'max_attempts')::int),
  'availableFrom',z.available_from,'availableUntil',z.available_until,
  'canManage',z.created_by=who OR batch_access(who,z.batch_id,'quizzes.create'),
  'canManageSettings',batch_access(who,z.batch_id,'quizzes.settings.manage') OR assigned(who,z.batch_id,'quizzes.settings.manage'),
  'questionIds',ARRAY(SELECT question_id FROM public.quiz_questions WHERE quiz_id=z.id ORDER BY sort_order),
  'effectiveAttemptLimit',coalesce(z.max_attempts,quiz_limit(who,z,org,'max_attempts')::int)+coalesce((SELECT sum(granted_attempts) FROM public.quiz_attempt_grants
   WHERE quiz_id=z.id AND student_id=who AND grant_type<>'INITIAL_POLICY'),0)
 )
$$;

CREATE OR REPLACE FUNCTION accountio_academic.attempt_view(t public.quiz_attempts, review boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT jsonb_build_object(
  'id',t.id,'quizId',t.quiz_id,'studentId',t.student_id,
  'studentName',(SELECT full_name FROM public.user_profiles WHERE id=t.student_id),
  'studentEmail',(SELECT email FROM public.user_profiles WHERE id=t.student_id),
  'status',t.status,'attemptNumber',t.attempt_number,
  'quizTitle',(SELECT title FROM public.quizzes WHERE id=t.quiz_id),'totalMarks',t.total_marks,'startedAt',t.started_at,
  'expiresAt',t.expires_at,'submittedAt',t.submitted_at,'passingPercentageSnapshot',t.passing_percentage_snapshot,
  'teacherFeedback',t.review_feedback,'answers',coalesce((SELECT jsonb_object_agg(question_id,answer_payload->>'answer') FROM public.quiz_answers WHERE attempt_id=t.id),'{}'),
  'scorePercentage',CASE WHEN t.status='GRADED' THEN t.score_percentage END,
  'earnedMarks',CASE WHEN t.status='GRADED' THEN t.earned_marks END,'passed',CASE WHEN t.status='GRADED' THEN t.passed END
 )
 ||CASE WHEN review THEN jsonb_build_object('questions',(SELECT jsonb_agg(question_view(q,false)||jsonb_build_object('answer',r.answer_payload->>'answer'))
  FROM public.quiz_answers r JOIN public.questions q ON q.id=r.question_id WHERE r.attempt_id=t.id)) ELSE '{}'::jsonb END
$$;

CREATE OR REPLACE FUNCTION public.academic_quizzes(actor uuid, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid; bid uuid:=(payload->>'batchId')::uuid;
 zid uuid:=(payload->>'quizId')::uuid; qid uuid:=(payload->>'questionId')::uuid; tid uuid:=(payload->>'attemptId')::uuid;
 kind public.app_role_code; org uuid; bank uuid; opts jsonb; ids uuid[]; paths jsonb:='[]'; visible uuid[]; batches uuid[];
 q public.questions; z public.quizzes; t public.quiz_attempts; e public.enrollments; req public.approval_requests; rr public.quiz_reset_requests;
 allowance int; used int; answers jsonb; answer text; award numeric; earned numeric:=0; correct boolean; manual boolean:=false; expired boolean:=false;
 threshold numeric; result jsonb; now_at timestamptz; target_student uuid:=(payload->>'studentId')::uuid; extra_attempts int;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor AND account_status='ACTIVE' AND email_verified AND archived_at IS NULL;
 IF kind='STUDENT' THEN paths:=public.academic_roadmap(actor,'{}')->'courses'; END IF;
 IF op='list' THEN
  batches:=ARRAY(SELECT b.id FROM public.batches b JOIN public.courses c ON c.id=b.course_id WHERE b.status='ACTIVE' AND c.status='PUBLISHED'
   AND (work_access(actor,b.id,'quizzes.create') OR work_access(actor,b.id,'quizzes.settings.manage') OR work_access(actor,b.id,'quizzes.reset.approve')
    OR EXISTS(SELECT FROM public.enrollments n WHERE n.batch_id=b.id AND student_access(actor,n))));
  visible:=ARRAY(SELECT k.id FROM public.quizzes k JOIN public.batches b ON b.id=k.batch_id AND b.course_id=k.course_id
   WHERE b.id=ANY(batches) AND k.status<>'ARCHIVED' AND (work_access(actor,k.batch_id,'quizzes.create') OR work_access(actor,k.batch_id,'quizzes.settings.manage') OR work_access(actor,k.batch_id,'quizzes.reset.approve')
   OR (k.status='PUBLISHED' AND EXISTS(SELECT FROM jsonb_array_elements(paths) p JOIN public.enrollments n ON n.id=(p->>'enrollmentId')::uuid,
    jsonb_array_elements(p->'modules') m,jsonb_array_elements(m->'lectures') l
    WHERE n.batch_id=k.batch_id AND (l->>'id')::uuid=k.lecture_id AND (l->>'unlocked')::boolean))));
  RETURN jsonb_build_object('source','supabase',
   'canManageSettings',kind='SUPER_ADMIN' OR EXISTS(SELECT FROM public.batches b WHERE b.id=ANY(batches) AND work_access(actor,b.id,'quizzes.settings.manage')),
   'canReset',kind='SUPER_ADMIN' OR EXISTS(SELECT FROM public.batches b WHERE b.id=ANY(batches) AND work_access(actor,b.id,'quizzes.reset.approve')),
   'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'courseId',b.course_id,'name',b.name,'code',b.code))
    FROM public.batches b WHERE b.id=ANY(batches)),'[]'),
   'courses',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title)) FROM public.courses c
    WHERE EXISTS(SELECT FROM public.batches b WHERE b.id=ANY(batches) AND b.course_id=c.id)),'[]'),
   'lectures',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'lectureNumber',l.lecture_number,'courseId',l.course_id))
    FROM public.lectures l WHERE l.status='PUBLISHED' AND EXISTS(SELECT FROM public.batches b WHERE b.id=ANY(batches) AND b.course_id=l.course_id
     AND work_access(actor,b.id,'quizzes.create'))),'[]'),
   'quizzes',coalesce((SELECT jsonb_agg(quiz_view(k,actor,(SELECT n.organization_id FROM public.enrollments n WHERE n.batch_id=k.batch_id AND student_access(actor,n) LIMIT 1))
    ORDER BY k.created_at DESC) FROM public.quizzes k WHERE k.id=ANY(visible)),'[]'),
   'questions',coalesce((SELECT jsonb_agg(question_view(h,true) ORDER BY h.created_at DESC) FROM public.questions h
    JOIN public.question_banks j ON j.id=h.question_bank_id WHERE (kind IN ('SUPER_ADMIN','ADMIN') OR h.author_id=actor) AND h.review_status='APPROVED'
     AND EXISTS(SELECT FROM public.batches b WHERE b.course_id=j.course_id AND b.id=ANY(batches) AND work_access(actor,b.id,'quizzes.create'))),'[]'),
   'attempts',coalesce((SELECT jsonb_agg(attempt_view(a,a.student_id<>actor) ORDER BY a.started_at DESC) FROM public.quiz_attempts a
    JOIN public.quizzes k ON k.id=a.quiz_id WHERE k.id=ANY(visible) AND (a.student_id=actor OR (a.status IN ('SUBMITTED','GRADED')
     AND (quiz_reviewer(actor,k,a.organization_id) OR work_access(actor,k.batch_id,'quizzes.reset.approve'))))),'[]'));
 END IF;

 IF op IN ('create_question','edit_question','duplicate_question','archive_question') THEN
  IF qid IS NOT NULL THEN
   SELECT * INTO STRICT q FROM public.questions WHERE id=qid AND (kind IN ('SUPER_ADMIN','ADMIN') OR author_id=actor) AND review_status='APPROVED' FOR UPDATE;
   SELECT course_id INTO STRICT cid FROM public.question_banks WHERE id=q.question_bank_id;
   IF payload?'courseId' AND (payload->>'courseId')::uuid<>cid THEN RAISE check_violation; END IF;
  END IF;
  SELECT owner_organization_id INTO STRICT org FROM public.courses WHERE id=cid AND status='PUBLISHED';
  IF NOT EXISTS(SELECT FROM public.batches b WHERE b.course_id=cid AND b.status='ACTIVE' AND work_access(actor,b.id,'quizzes.create'))
   THEN RAISE insufficient_privilege; END IF;
  IF op='archive_question' THEN
   UPDATE public.questions SET review_status='ARCHIVED' WHERE id=qid RETURNING * INTO q;
  ELSE
   IF op='duplicate_question' THEN payload:=question_view(q,true); END IF;
   opts:=payload->'options';
   IF payload->>'questionType' IN ('MULTIPLE_MCQ','TRUE_FALSE','SINGLE_MCQ') AND (
    jsonb_array_length(opts)<2 OR (payload->>'questionType'='TRUE_FALSE' AND jsonb_array_length(opts)<>2)
    OR NOT EXISTS(SELECT FROM jsonb_array_elements(opts) j WHERE (j->>'isCorrect')::boolean)
    OR EXISTS(SELECT FROM jsonb_array_elements(opts) j WHERE j->>'key' !~ '^[a-zA-Z0-9_-]+$')
    OR (payload->>'questionType'<>'MULTIPLE_MCQ' AND (SELECT count(*) FROM jsonb_array_elements(opts) j WHERE (j->>'isCorrect')::boolean)<>1))
    THEN RAISE check_violation; END IF;
   IF payload->>'questionType'='NUMERICAL' AND (payload->>'correctAnswer') !~ '^-?[0-9]+([.][0-9]+)?$' THEN RAISE check_violation; END IF;
   IF op='edit_question' THEN
    IF EXISTS(SELECT FROM public.quiz_questions WHERE question_id=qid) THEN RAISE EXCEPTION 'QUESTION_IN_USE'; END IF;
    DELETE FROM public.question_options WHERE question_id=qid;
   ELSE
    SELECT id INTO bank FROM public.question_banks WHERE course_id=cid AND created_by=actor LIMIT 1;
    IF bank IS NULL THEN INSERT INTO public.question_banks(course_id,title,created_by) VALUES(cid,'Course questions',actor) RETURNING id INTO bank; END IF;
    INSERT INTO public.questions(question_bank_id,question_type,topic,prompt_markdown,author_id)
     VALUES(bank,'SUBJECTIVE',payload->>'topic',payload->>'prompt',actor) RETURNING id INTO qid;
   END IF;
   UPDATE public.questions SET question_type=CASE WHEN payload->>'questionType'='MULTIPLE_MCQ' THEN 'MULTI_MCQ' ELSE payload->>'questionType' END,
    difficulty=payload->>'difficulty',topic=payload->>'topic',prompt_markdown=payload->>'prompt',marks=(payload->>'marks')::numeric,
    learning_objective=payload->>'learningObjective',explanation_markdown=payload->>'explanation',
    correct_answer_payload=jsonb_build_object('answer',payload->>'correctAnswer') WHERE id=qid RETURNING * INTO q;
   INSERT INTO public.question_options(question_id,option_key,option_text,is_correct,sort_order)
    SELECT qid,j->>'key',j->>'text',(j->>'isCorrect')::boolean,ord FROM jsonb_array_elements(opts) WITH ORDINALITY o(j,ord);
  END IF;
  result:=question_view(q,true);
  INSERT INTO public.question_versions(question_id,version_number,snapshot,created_by)
   SELECT qid,coalesce(max(version_number),0)+1,result,actor FROM public.question_versions WHERE question_id=qid;
  PERFORM log_change(actor,org,upper(op),'questions',qid);
  RETURN jsonb_build_object('question',result);
 END IF;

 IF op='create_quiz' THEN
  SELECT c.owner_organization_id INTO STRICT org FROM public.courses c JOIN public.batches b ON b.course_id=c.id
   JOIN public.lectures l ON l.course_id=c.id AND l.status='PUBLISHED'
   WHERE c.id=cid AND c.status='PUBLISHED' AND b.id=bid AND b.status='ACTIVE' AND l.id=(payload->>'lectureId')::uuid FOR SHARE;
  IF NOT work_access(actor,bid,'quizzes.create') THEN RAISE insufficient_privilege; END IF;
  IF (payload?'passingPercentage' OR payload?'maxAttempts') AND NOT (kind='SUPER_ADMIN' OR work_access(actor,bid,'quizzes.settings.manage')) THEN
   RAISE insufficient_privilege;
  END IF;
  ids:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(payload->'questionIds'));
  PERFORM h.id FROM public.questions h JOIN public.question_banks j ON h.question_bank_id=j.id
   WHERE j.course_id=cid AND h.id=ANY(ids) AND (kind IN ('SUPER_ADMIN','ADMIN') OR h.author_id=actor) AND h.review_status='APPROVED' ORDER BY h.id FOR SHARE;
  GET DIAGNOSTICS used=ROW_COUNT;
  IF used<>cardinality(ids) OR used=0 OR (SELECT sum(marks) FROM public.questions WHERE id=ANY(ids))>9999.99 THEN RAISE check_violation; END IF;
  INSERT INTO public.quizzes(course_id,batch_id,lecture_id,title,description,created_by,time_limit_minutes,passing_percentage,max_attempts,is_mandatory,status,available_from,available_until)
   VALUES(cid,bid,(payload->>'lectureId')::uuid,payload->>'title',payload->>'instructions',actor,(payload->>'timeLimitMinutes')::int,
     (payload->>'passingPercentage')::numeric,(payload->>'maxAttempts')::int,
     (payload->>'isMandatory')::boolean,coalesce(payload->>'status','PUBLISHED'),(payload->>'availableFrom')::timestamptz,
     (payload->>'availableUntil')::timestamptz) RETURNING * INTO z;
  INSERT INTO public.quiz_questions(quiz_id,question_id,sort_order) SELECT z.id,i,n FROM unnest(ids) WITH ORDINALITY r(i,n);
 ELSE
  IF op='review_reset' THEN
   SELECT * INTO STRICT req FROM public.approval_requests WHERE id=(payload->>'requestId')::uuid AND request_type='QUIZ_RESET' FOR UPDATE;
   SELECT * INTO STRICT rr FROM public.quiz_reset_requests WHERE approval_request_id=req.id AND id=req.target_entity_id FOR UPDATE;
   zid:=rr.quiz_id;
  END IF;
  IF tid IS NOT NULL THEN SELECT quiz_id INTO STRICT zid FROM public.quiz_attempts WHERE id=tid; END IF;
  IF op IN ('publish_quiz','archive_quiz','update_quiz') THEN
   SELECT * INTO STRICT z FROM public.quizzes WHERE id=zid AND status<>'ARCHIVED' FOR UPDATE;
  ELSE
   SELECT * INTO STRICT z FROM public.quizzes WHERE id=zid AND status<>'ARCHIVED' FOR SHARE;
  END IF;
  bid:=z.batch_id;
  SELECT c.owner_organization_id INTO STRICT org FROM public.courses c JOIN public.batches b ON b.course_id=c.id
   WHERE c.id=z.course_id AND b.id=bid AND c.status='PUBLISHED' AND b.status='ACTIVE';
 END IF;

 IF op='update_quiz' THEN
  IF NOT (kind='SUPER_ADMIN' OR work_access(actor,bid,'quizzes.settings.manage')) THEN RAISE insufficient_privilege; END IF;
  UPDATE public.quizzes SET
   title=coalesce(nullif(trim(payload->>'title'),''),title),
   description=coalesce(payload->>'instructions',description),
   time_limit_minutes=coalesce((payload->>'timeLimitMinutes')::int,time_limit_minutes),
   passing_percentage=CASE WHEN payload?'passingPercentage' THEN (payload->>'passingPercentage')::numeric ELSE passing_percentage END,
   max_attempts=CASE WHEN payload?'maxAttempts' THEN (payload->>'maxAttempts')::int ELSE max_attempts END,
   is_mandatory=coalesce((payload->>'isMandatory')::boolean,is_mandatory)
  WHERE id=z.id RETURNING * INTO z;
  result:=quiz_view(z,actor,org);
  INSERT INTO public.quiz_versions(quiz_id,version_number,snapshot) SELECT z.id,coalesce(max(version_number),0)+1,result FROM public.quiz_versions WHERE quiz_id=z.id;
  PERFORM log_change(actor,org,'QUIZ_SETTINGS_UPDATED','quizzes',z.id,jsonb_build_object('timeLimitMinutes',z.time_limit_minutes,'passingPercentage',z.passing_percentage,'maxAttempts',z.max_attempts));
  RETURN jsonb_build_object('quiz',result);
 END IF;

 IF op='direct_reset' THEN
  IF NOT (kind='SUPER_ADMIN' OR work_access(actor,bid,'quizzes.reset.approve')) OR target_student=actor THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO STRICT e FROM public.enrollments n WHERE n.batch_id=bid AND n.student_id=target_student AND n.status='ACTIVE' FOR SHARE;
  extra_attempts:=greatest(1,least(20,coalesce((payload->>'grantedAttempts')::int,1)));
  IF length(trim(coalesce(payload->>'reason','')))<5 THEN RAISE check_violation; END IF;
  INSERT INTO public.quiz_attempt_grants(quiz_id,student_id,granted_attempts,grant_type,granted_by,reason)
   VALUES(z.id,target_student,extra_attempts,'STAFF_DIRECT_RESET',actor,payload->>'reason');
  INSERT INTO public.notifications(recipient_user_id,category,title,body)
   VALUES(target_student,'ACADEMIC','Quiz attempt reset granted',z.title||' · +'||extra_attempts||' attempt(s)');
  PERFORM log_change(actor,e.organization_id,'QUIZ_DIRECT_RESET','quizzes',z.id,jsonb_build_object('studentId',target_student,'grantedAttempts',extra_attempts,'reason',payload->>'reason'));
  RETURN jsonb_build_object('grantedAttempts',extra_attempts);
 END IF;

 IF op IN ('create_quiz','publish_quiz','archive_quiz') THEN
  IF NOT work_access(actor,bid,'quizzes.create') OR (kind='TEACHER' AND z.created_by IS DISTINCT FROM actor) THEN RAISE insufficient_privilege; END IF;
  IF op='publish_quiz' THEN
   IF z.status<>'DRAFT' OR NOT EXISTS(SELECT FROM public.lectures WHERE id=z.lecture_id AND status='PUBLISHED')
    THEN RAISE check_violation; END IF;
   UPDATE public.quizzes SET status='PUBLISHED' WHERE id=z.id RETURNING * INTO z;
  ELSIF op='archive_quiz' THEN
   IF EXISTS(SELECT FROM public.quiz_attempts WHERE quiz_id=z.id AND status IN ('IN_PROGRESS','SUBMITTED'))
    OR EXISTS(SELECT FROM public.quiz_reset_requests WHERE quiz_id=z.id AND status='PENDING') THEN RAISE serialization_failure; END IF;
   UPDATE public.quizzes SET status='ARCHIVED' WHERE id=z.id RETURNING * INTO z;
  END IF;
  IF z.status='PUBLISHED' THEN
   IF z.available_until<=now() THEN RAISE check_violation; END IF;
   INSERT INTO public.notifications(recipient_user_id,category,title,body) SELECT n.student_id,'ACADEMIC','Quiz published',z.title
    FROM public.enrollments n WHERE n.batch_id=bid AND student_access(n.student_id,n);
  END IF;
  result:=quiz_view(z,actor,org);
  INSERT INTO public.quiz_versions(quiz_id,version_number,snapshot) SELECT z.id,coalesce(max(version_number),0)+1,result FROM public.quiz_versions WHERE quiz_id=z.id;
  PERFORM log_change(actor,org,upper(op),'quizzes',z.id);
  RETURN jsonb_build_object('quiz',result);
 END IF;

 IF z.status<>'PUBLISHED' THEN RAISE insufficient_privilege; END IF;
 IF op='review_reset' THEN
  IF NOT (kind='SUPER_ADMIN' OR manager(actor,'quizzes.reset.approve',rr.organization_id) OR assigned(actor,bid,'quizzes.reset.approve')) OR actor=rr.student_id OR req.applicant_user_id<>rr.student_id
   OR rr.organization_id IS DISTINCT FROM req.organization_id OR payload->>'decision' NOT IN ('APPROVED','REJECTED')
   OR NOT EXISTS(SELECT FROM public.enrollments n WHERE n.student_id=rr.student_id AND n.batch_id=bid AND n.organization_id IS NOT DISTINCT FROM rr.organization_id AND student_access(rr.student_id,n))
   THEN RAISE insufficient_privilege; END IF;
  IF req.version IS DISTINCT FROM (payload->>'expectedVersion')::int OR req.status<>'PENDING' OR rr.status<>'PENDING' THEN RAISE serialization_failure; END IF;
  allowance:=0;
  IF payload->>'decision'='APPROVED' THEN
   allowance:=quiz_limit(rr.student_id,z,rr.organization_id,'reset_additional_attempts');
   IF allowance IS NULL OR allowance<=0 THEN RAISE check_violation; END IF;
   INSERT INTO public.quiz_attempt_grants(quiz_id,student_id,granted_attempts,grant_type,reset_request_id,granted_by,reason)
    VALUES(z.id,rr.student_id,allowance,'RESET_APPROVAL',rr.id,actor,payload->>'reason');
  END IF;
  UPDATE public.approval_requests SET status=(payload->>'decision')::public.approval_status,decision_reason=payload->>'reason',
   decided_by=actor,decided_at=now(),version=version+1 WHERE id=req.id RETURNING * INTO req;
  UPDATE public.quiz_reset_requests SET status=req.status,decision_reason=req.decision_reason,reviewed_by=actor,reviewed_at=now(),
   additional_attempts_granted=allowance WHERE id=rr.id;
  INSERT INTO public.approval_history(approval_request_id,from_status,to_status,actor_user_id,comment)
   VALUES(req.id,'PENDING',req.status,actor,req.decision_reason);
  INSERT INTO public.notifications(recipient_user_id,category,title,body) VALUES(rr.student_id,'ACADEMIC','Quiz reset '||lower(req.status::text),req.decision_reason);
  PERFORM log_change(actor,rr.organization_id,'QUIZ_RESET_'||req.status,'quiz_reset_requests',rr.id,jsonb_build_object('additionalAttempts',allowance));
  RETURN jsonb_build_object('request',jsonb_build_object('id',req.id,'status',req.status,'version',req.version));
 END IF;

 IF op='grade_attempt' THEN
  SELECT * INTO STRICT t FROM public.quiz_attempts WHERE id=tid FOR UPDATE;
  IF t.student_id=actor OR NOT quiz_reviewer(actor,z,t.organization_id) THEN RAISE insufficient_privilege; END IF;
  IF t.status<>'SUBMITTED' OR NOT t.needs_manual_review THEN RAISE serialization_failure; END IF;
  org:=t.organization_id;
 ELSE
  SELECT * INTO STRICT e FROM public.enrollments n WHERE n.batch_id=bid AND n.student_id=actor AND student_access(actor,n) FOR UPDATE;
  org:=e.organization_id;
  IF kind<>'STUDENT' OR NOT EXISTS(SELECT FROM jsonb_array_elements(paths) p,jsonb_array_elements(p->'modules') m,
    jsonb_array_elements(m->'lectures') l WHERE p->>'enrollmentId'=e.id::text AND l->>'id'=z.lecture_id::text AND (l->>'unlocked')::boolean)
    THEN RAISE EXCEPTION 'LECTURE_LOCKED'; END IF;
  now_at:=clock_timestamp();
  IF op IN ('start_attempt','request_reset') THEN
   allowance:=(quiz_view(z,actor,org)->>'effectiveAttemptLimit')::int;
   SELECT count(*) INTO used FROM public.quiz_attempts WHERE quiz_id=z.id AND student_id=actor;
   IF allowance IS NULL OR allowance<=0 OR EXISTS(SELECT FROM public.quiz_attempts WHERE quiz_id=z.id AND student_id=actor
     AND (status IN ('IN_PROGRESS','SUBMITTED') OR passed)) THEN RAISE serialization_failure; END IF;
   IF op='request_reset' THEN
    IF used<allowance OR EXISTS(SELECT FROM public.quiz_reset_requests WHERE quiz_id=z.id AND student_id=actor AND status='PENDING') THEN RAISE serialization_failure; END IF;
    INSERT INTO public.quiz_reset_requests(quiz_id,student_id,organization_id,course_id,best_score_percentage,lifetime_attempts_at_request,reason)
     SELECT z.id,actor,org,z.course_id,coalesce(max(score_percentage),0),used,payload->>'reason' FROM public.quiz_attempts WHERE quiz_id=z.id AND student_id=actor RETURNING * INTO rr;
    INSERT INTO public.approval_requests(request_type,applicant_user_id,organization_id,target_entity_type,target_entity_id,related_course_id,title,reason,assigned_reviewer_role)
     VALUES('QUIZ_RESET',actor,org,'quiz_reset_requests',rr.id,z.course_id,'Quiz reset · '||z.title,rr.reason,'ADMIN') RETURNING * INTO req;
    UPDATE public.quiz_reset_requests SET approval_request_id=req.id WHERE id=rr.id;
    PERFORM log_change(actor,org,'QUIZ_RESET_REQUESTED','quiz_reset_requests',rr.id);
    RETURN jsonb_build_object('request',jsonb_build_object('id',rr.id),'approval',jsonb_build_object('id',req.id,'version',req.version));
   END IF;
   IF used>=allowance OR now_at<z.available_from OR now_at>=z.available_until THEN RAISE EXCEPTION 'QUIZ_UNAVAILABLE'; END IF;
   threshold:=coalesce(z.passing_percentage,quiz_limit(actor,z,org,'passing_percentage'));
   IF threshold IS NULL OR threshold NOT BETWEEN 0 AND 100 THEN RAISE check_violation; END IF;
   INSERT INTO public.quiz_attempts(quiz_id,student_id,organization_id,attempt_number,question_order,total_marks,passing_percentage_snapshot,started_at,expires_at)
    SELECT z.id,actor,org,used+1,jsonb_agg(h.id ORDER BY CASE WHEN z.randomize_questions THEN random() ELSE link.sort_order END),
     sum(h.marks),threshold,now_at,least(now_at+make_interval(mins=>z.time_limit_minutes),z.available_until)
    FROM public.quiz_questions link JOIN public.questions h ON h.id=link.question_id WHERE link.quiz_id=z.id RETURNING * INTO t;
   tid:=t.id;
   PERFORM log_change(actor,org,'QUIZ_STARTED','quiz_attempts',tid);
  ELSE
   SELECT * INTO STRICT t FROM public.quiz_attempts WHERE id=tid AND student_id=actor AND organization_id IS NOT DISTINCT FROM org FOR UPDATE;
   IF t.status<>'IN_PROGRESS' THEN RAISE serialization_failure; END IF;
  END IF;
  expired:=clock_timestamp()>=t.expires_at;
  IF op IN ('save_answers','submit_attempt') AND NOT expired THEN
   answers:=payload->'answers';
   IF EXISTS(SELECT FROM jsonb_object_keys(answers) k WHERE NOT (t.question_order ? k)) THEN RAISE check_violation; END IF;
   INSERT INTO public.quiz_answers(attempt_id,question_id,answer_payload)
    SELECT tid,key::uuid,jsonb_build_object('answer',value) FROM jsonb_each_text(answers)
    ON CONFLICT(attempt_id,question_id) DO UPDATE SET answer_payload=excluded.answer_payload,answered_at=now();
  END IF;
  IF op IN ('start_attempt','resume_attempt','save_answers') THEN
   RETURN jsonb_build_object('attempt',attempt_view(t,false),'remainingSeconds',greatest(0,ceil(extract(epoch FROM t.expires_at-clock_timestamp()))),
    'questions',(SELECT jsonb_agg(question_view(h,false) ORDER BY ord) FROM jsonb_array_elements_text(t.question_order) WITH ORDINALITY arr(i,ord)
      JOIN public.questions h ON h.id=i::uuid));
  END IF;
 END IF;

 IF op NOT IN ('grade_attempt','submit_attempt') THEN RAISE check_violation; END IF;
 FOR q IN SELECT h.* FROM public.questions h JOIN public.quiz_questions link ON h.id=link.question_id WHERE link.quiz_id=z.id LOOP
  SELECT answer_payload->>'answer' INTO answer FROM public.quiz_answers WHERE attempt_id=tid AND question_id=q.id;
  correct:=false;
  IF q.question_type IN ('SHORT_ANSWER','SUBJECTIVE','CODING') THEN
   IF op='grade_attempt' THEN
    award:=(payload->'scores'->>q.id::text)::numeric;
    IF award IS NULL OR award NOT BETWEEN 0 AND q.marks THEN RAISE check_violation; END IF;
   ELSE manual:=true; award:=0; END IF;
   correct:=NULL;
  ELSE
   IF q.question_type='NUMERICAL' THEN
    IF answer ~ '^-?[0-9]+([.][0-9]+)?$' THEN correct:=answer::numeric=(q.correct_answer_payload->>'answer')::numeric; END IF;
   ELSE
    correct:=ARRAY(SELECT trim(k) FROM unnest(string_to_array(answer,',')) k ORDER BY trim(k))
      =ARRAY(SELECT option_key FROM public.question_options WHERE question_id=q.id AND is_correct ORDER BY option_key);
   END IF;
   award:=CASE WHEN correct THEN q.marks ELSE 0 END;
  END IF;
  earned:=earned+award;
  INSERT INTO public.quiz_answers(attempt_id,question_id,answer_payload,is_correct,marks_awarded)
   VALUES(tid,q.id,jsonb_build_object('answer',coalesce(answer,'')),correct,award)
   ON CONFLICT(attempt_id,question_id) DO UPDATE SET is_correct=excluded.is_correct,marks_awarded=excluded.marks_awarded;
 END LOOP;
 UPDATE public.quiz_attempts SET earned_marks=earned,score_percentage=round(100*earned/total_marks,2),
  passed=NOT manual AND earned*100>=passing_percentage_snapshot*total_marks,needs_manual_review=manual,
  status=CASE WHEN manual THEN 'SUBMITTED' ELSE 'GRADED' END::public.quiz_attempt_status,
  submitted_at=coalesce(submitted_at,now()),reviewed_by=CASE WHEN op='grade_attempt' THEN actor END,
  reviewed_at=CASE WHEN op='grade_attempt' THEN now() END,review_feedback=payload->>'feedback' WHERE id=tid RETURNING * INTO t;
 result:=attempt_view(t,false);
 IF NOT manual THEN INSERT INTO public.notifications(recipient_user_id,category,title,body) VALUES(t.student_id,'ACADEMIC','Quiz graded',z.title); END IF;
 PERFORM log_change(actor,org,CASE WHEN manual THEN 'QUIZ_SUBMITTED' ELSE 'QUIZ_GRADED' END,'quiz_attempts',tid,jsonb_build_object('expired',expired));
 RETURN jsonb_build_object('attempt',result,'reviewRequired',manual,'timeExpired',expired,'result',CASE WHEN NOT manual THEN
  jsonb_build_object('scorePercentage',t.score_percentage,'earnedMarks',earned,'totalMarks',t.total_marks,'passingPercentage',t.passing_percentage_snapshot,'passed',t.passed) END);
END $$;

COMMIT;
