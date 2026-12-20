BEGIN;
CREATE POLICY coursework_server_only ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (bucket_id NOT IN ('assignments','submissions')) WITH CHECK(bucket_id NOT IN ('assignments','submissions'));
INSERT INTO public.policies(key,category,name,description,value_type,default_value,is_security_invariant,allow_lower_scope_override)
 VALUES('assignment.max_upload_mb','ASSIGNMENT','Assignment file size','Maximum size per file in MB','INTEGER','10',false,true)
 ON CONFLICT(key) DO NOTHING;
INSERT INTO public.permissions(key,category,description) VALUES('assignments.submit','Assignments','Submit work for an enrolled batch') ON CONFLICT(key) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p WHERE r.is_system AND r.code='STUDENT' AND p.key='assignments.submit'
 ON CONFLICT DO NOTHING;
ALTER TABLE public.assignment_reference_files ADD COLUMN sha256_checksum text;
ALTER TABLE public.assignment_reference_files ADD COLUMN archived_at timestamptz;
ALTER TABLE public.submissions ADD COLUMN revision_feedback text;
ALTER TABLE public.assignment_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_reference_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_rubrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_history ENABLE ROW LEVEL SECURITY;
CREATE TABLE accountio_academic.grade_drafts (
 submission_id uuid REFERENCES public.submissions(id) NOT NULL,
 grader_id uuid REFERENCES public.user_profiles(id) NOT NULL,
 version_number int NOT NULL, score numeric(6,2) NOT NULL, feedback text NOT NULL, rubric jsonb NOT NULL,
 PRIMARY KEY(submission_id,grader_id)
);
REVOKE ALL ON accountio_academic.grade_drafts FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.coursework_uploads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL REFERENCES public.user_profiles(id),
 batch_id uuid NOT NULL REFERENCES public.batches(id), assignment_id uuid REFERENCES public.assignments(id),
 bucket text NOT NULL CHECK(bucket IN ('assignments','submissions')), object_name text UNIQUE NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), finalized_at timestamptz
);
ALTER TABLE public.coursework_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coursework_uploads,public.assignments,public.assignment_versions,public.assignment_reference_files,
 public.assignment_deliverables,public.submissions,public.submission_versions,public.submission_files,public.grading_rubrics,
 public.grades,public.grading_history FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION accountio_academic.work_access(who uuid,bid uuid,perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT batch_access(who,bid,perm) OR assigned(who,bid,perm)
$$;

CREATE FUNCTION accountio_academic.review_scope(who uuid,s public.submissions,perm text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,accountio_academic AS $$
 SELECT (manager(who,perm,s.organization_id) AND (s.organization_id IS NOT NULL OR batch_access(who,s.batch_id,perm)))
 OR (assigned(who,s.batch_id,perm) AND public.active_lms_role(who,'TEACHER',s.organization_id) AND permitted(who,perm,s.organization_id))
$$;

CREATE FUNCTION accountio_academic.assignment_view(a public.assignments) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',a.id,'title',a.title,'courseId',a.course_id,'lectureId',a.lecture_id,'batchId',a.batch_id,
 'status',a.status,'maxMarks',a.max_marks,'dueAt',a.due_at,'instructionsMarkdown',a.instructions_markdown,
 'isMandatory',a.is_mandatory,'allowResubmission',a.allow_resubmission,'allowLateSubmissions',a.late_policy<>'DISALLOW',
 'deliverables',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'fieldKey',d.field_key,'label',d.label,'allowedExtensions',d.allowed_extensions,
    'maxFileSizeMb',d.max_file_size_mb,'isRequired',d.is_required) ORDER BY d.sort_order) FROM public.assignment_deliverables d WHERE d.assignment_id=a.id),'[]'),
 'rubricCriteria',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'criterion',r.criterion_title,'maxScore',r.max_marks)
    ORDER BY r.sort_order) FROM public.grading_rubrics r WHERE r.assignment_id=a.id),'[]'),
 'referenceFiles',coalesce((SELECT jsonb_agg(jsonb_build_object('name',f.file_name,'sizeBytes',f.file_size_bytes,'sizeLabel',f.file_size_bytes||' bytes',
    'downloadUrl','/api/v1/assignments?reference='||f.id)) FROM public.assignment_reference_files f WHERE f.assignment_id=a.id AND f.archived_at IS NULL),'[]'))
$$;

CREATE FUNCTION accountio_academic.assignment_open(who uuid,a public.assignments,paths jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT a.status IN ('PUBLISHED','CLOSED') AND EXISTS(
  SELECT FROM jsonb_array_elements(paths) path JOIN public.enrollments e ON e.id=(path->>'enrollmentId')::uuid,
  jsonb_array_elements(path->'modules') m,jsonb_array_elements(m->'lectures') l
  WHERE e.batch_id=a.batch_id AND e.student_id=who AND e.course_id=a.course_id AND (l->>'id')::uuid=a.lecture_id AND (l->>'unlocked')::boolean)
$$;

CREATE FUNCTION public.academic_assignments(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; kind public.app_role_code; aid uuid:=(payload->>'assignmentId')::uuid;
 bid uuid:=(payload->>'batchId')::uuid; sid uuid:=(payload->>'submissionId')::uuid;
 a public.assignments; b public.batches; s public.submissions; e public.enrollments; d public.assignment_deliverables;
 v public.submission_versions; g public.grades; paths jsonb:='[]'; files jsonb:=coalesce(payload->'files','[]');
 part jsonb; n int; points numeric; late boolean; draft boolean:=op='save_draft'; limit_mb int;
 bucket text; key_name text; slots jsonb:='[]'; org uuid; ref public.assignment_reference_files; sf public.submission_files;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor AND account_status='ACTIVE' AND email_verified AND archived_at IS NULL;
 IF kind='STUDENT' THEN paths:=public.academic_roadmap(actor,'{}')->'courses'; END IF;
 IF op='list' THEN
  RETURN (WITH visible AS MATERIALIZED (
    SELECT k.* FROM public.batches k JOIN public.courses c ON c.id=k.course_id
    WHERE k.status='ACTIVE' AND c.status='PUBLISHED' AND (work_access(actor,k.id,'assignments.create') OR work_access(actor,k.id,'assignments.grade')
      OR EXISTS(SELECT FROM public.enrollments z WHERE z.batch_id=k.id AND student_access(actor,z)))
   ), work AS MATERIALIZED (
    SELECT t.* FROM public.assignments t JOIN visible k ON k.id=t.batch_id AND k.course_id=t.course_id
    WHERE t.status<>'ARCHIVED' AND (assignment_open(actor,t,paths) OR work_access(actor,k.id,'assignments.create')
       OR (t.status<>'DRAFT' AND work_access(actor,k.id,'assignments.grade')))
   )
   SELECT jsonb_build_object('source','supabase','maxUploadMb',25,
    'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',k.id,'name',k.name,'code',k.code,'courseId',k.course_id)) FROM visible k),'[]'),
    'courses',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title)) FROM public.courses c WHERE c.id IN (SELECT course_id FROM visible)),'[]'),
    'lectures',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'courseId',l.course_id,'lectureNumber',l.lecture_number)
      ORDER BY l.lecture_number) FROM public.lectures l WHERE kind<>'STUDENT' AND l.status='PUBLISHED' AND l.course_id IN (SELECT course_id FROM visible)),'[]'),
    'assignments',coalesce((SELECT jsonb_agg(assignment_view(t::public.assignments)||jsonb_build_object('canManage',work_access(actor,t.batch_id,'assignments.create') AND (kind<>'TEACHER' OR t.created_by=actor)) ORDER BY t.created_at DESC) FROM work t),'[]'),
    'submissions',coalesce((SELECT jsonb_agg(jsonb_build_object('id',z.id,'assignmentId',z.assignment_id,'studentId',z.student_id,
      'status',z.status,'currentVersion',z.current_version_number,'maxMarks',t.max_marks,'score',gr.score,'feedback',coalesce(z.revision_feedback,gr.feedback_markdown),
      'gradeDraft',(SELECT jsonb_build_object('score',x.score,'feedback',x.feedback,'rubric',x.rubric)
       FROM accountio_academic.grade_drafts x WHERE x.submission_id=z.id AND x.grader_id=actor
       AND x.version_number=z.current_version_number AND z.status IN ('SUBMITTED','LATE_SUBMITTED') AND z.student_id<>actor),
      'rubricBreakdown',coalesce(gr.rubric_breakdown,'[]'),'versions',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'versionNumber',sv.version_number,'submittedAt',coalesce(sv.submitted_at,sv.created_at),'notes',sv.notes,'isDraft',sv.is_draft,
        'files',coalesce((SELECT jsonb_agg(jsonb_build_object('fileName',f.original_filename,'sizeBytes',f.file_size_bytes,'fieldKey',dd.field_key,
          'downloadUrl','/api/v1/assignments?file='||f.id)) FROM public.submission_files f JOIN public.assignment_deliverables dd ON dd.id=f.deliverable_id
          WHERE f.submission_version_id=sv.id AND f.scan_status NOT IN ('REJECTED','QUARANTINED')),'[]')) ORDER BY sv.version_number)
        FROM public.submission_versions sv WHERE sv.submission_id=z.id AND (actor=z.student_id OR NOT sv.is_draft)),'[]')) ORDER BY z.updated_at DESC)
      FROM work t JOIN public.submissions z ON z.assignment_id=t.id AND z.batch_id=t.batch_id LEFT JOIN public.grades gr ON gr.submission_id=z.id
      WHERE z.student_id=actor OR (z.status<>'DRAFT' AND review_scope(actor,z,'assignments.grade'))),'[]')));
 END IF;
 IF op='download' THEN
  IF payload?'reference' THEN
   SELECT * INTO STRICT ref FROM public.assignment_reference_files WHERE id=(payload->>'reference')::uuid AND archived_at IS NULL;
   SELECT * INTO STRICT a FROM public.assignments WHERE id=ref.assignment_id AND status<>'ARCHIVED';
   IF NOT (assignment_open(actor,a,paths) OR work_access(actor,a.batch_id,'assignments.create') OR work_access(actor,a.batch_id,'assignments.grade'))
   THEN RAISE insufficient_privilege; END IF;
   bucket:='assignments'; key_name:=ref.storage_path;
  ELSE
   SELECT * INTO STRICT sf FROM public.submission_files WHERE id=(payload->>'file')::uuid AND scan_status NOT IN ('REJECTED','QUARANTINED');
   SELECT * INTO STRICT v FROM public.submission_versions WHERE id=sf.submission_version_id;
   SELECT * INTO STRICT s FROM public.submissions WHERE id=v.submission_id;
   SELECT * INTO STRICT a FROM public.assignments WHERE id=s.assignment_id AND batch_id=s.batch_id AND status<>'ARCHIVED';
   IF NOT ((s.student_id=actor AND assignment_open(actor,a,paths)) OR (NOT v.is_draft AND review_scope(actor,s,'submissions.download')))
    THEN RAISE insufficient_privilege; END IF;
   bucket:='submissions'; key_name:=sf.storage_path;
  END IF;
  PERFORM log_change(actor,s.organization_id,'COURSEWORK_DOWNLOAD_AUTHORIZED',bucket,coalesce(ref.id,sf.id));
  RETURN jsonb_build_object('bucket',bucket,'objectName',key_name,'fileName',coalesce(ref.file_name,sf.original_filename),'checksum',coalesce(ref.sha256_checksum,sf.sha256_checksum));
 END IF;
 IF sid IS NOT NULL THEN SELECT assignment_id INTO STRICT aid FROM public.submissions WHERE id=sid; END IF;
 IF aid IS NOT NULL THEN
  SELECT * INTO STRICT a FROM public.assignments WHERE id=aid FOR UPDATE;
  IF bid IS NOT NULL AND bid<>a.batch_id THEN RAISE insufficient_privilege; END IF;
  bid:=a.batch_id;
 END IF;
 SELECT * INTO STRICT b FROM public.batches WHERE id=bid AND status='ACTIVE' FOR SHARE;
 IF NOT EXISTS(SELECT FROM public.courses WHERE id=b.course_id AND status='PUBLISHED') THEN RAISE insufficient_privilege; END IF;
 IF op IN ('grade','save_grade','request_revision') THEN
  SELECT * INTO STRICT s FROM public.submissions WHERE id=sid AND batch_id=bid FOR UPDATE;
  IF NOT review_scope(actor,s,'assignments.grade') OR s.student_id=actor THEN RAISE insufficient_privilege; END IF;
  IF s.status NOT IN ('SUBMITTED','LATE_SUBMITTED') OR a.status NOT IN ('PUBLISHED','CLOSED')
   OR s.current_version_number IS DISTINCT FROM (payload->>'version')::int THEN RAISE serialization_failure; END IF;
  IF op='request_revision' THEN
   IF NOT a.allow_resubmission THEN RAISE check_violation; END IF;
   UPDATE public.submissions SET status='REVISION_REQUESTED',resubmission_allowed=true,revision_feedback=payload->>'feedback',teacher_approved_for_progression=false WHERE id=s.id;
  ELSE
   points:=(payload->>'score')::numeric;
   IF points<0 OR points>a.max_marks OR jsonb_array_length(payload->'rubric')<>(SELECT count(*) FROM public.grading_rubrics WHERE assignment_id=aid)
    OR EXISTS(SELECT FROM public.grading_rubrics h WHERE h.assignment_id=aid AND NOT EXISTS(
     SELECT FROM jsonb_array_elements(payload->'rubric') j WHERE j->>'criterion'=h.criterion_title AND (j->>'maxScore')::numeric=h.max_marks
      AND (j->>'score')::numeric BETWEEN 0 AND h.max_marks))
    OR (jsonb_array_length(payload->'rubric')>0 AND points<>(SELECT sum((j->>'score')::numeric) FROM jsonb_array_elements(payload->'rubric') j))
    THEN RAISE check_violation; END IF;
   IF op='save_grade' THEN
    INSERT INTO accountio_academic.grade_drafts VALUES(s.id,actor,s.current_version_number,points,payload->>'feedback',payload->'rubric')
     ON CONFLICT(submission_id,grader_id) DO UPDATE SET version_number=excluded.version_number,score=excluded.score,
      feedback=excluded.feedback,rubric=excluded.rubric;
    PERFORM log_change(actor,s.organization_id,'GRADE_DRAFT_SAVED','submissions',s.id);
    RETURN jsonb_build_object('submissionId',s.id);
   END IF;
   INSERT INTO public.grades(submission_id,score,max_marks,rubric_breakdown,feedback_markdown,graded_by)
    VALUES(s.id,points,a.max_marks,payload->'rubric',payload->>'feedback',actor) RETURNING * INTO g;
   INSERT INTO public.grading_history(grade_id,new_score,feedback_snapshot,changed_by,change_reason)
    VALUES(g.id,points,g.feedback_markdown,actor,'Initial grade');
   UPDATE public.submissions SET status='GRADED',teacher_approved_for_progression=true WHERE id=s.id;
  END IF;
  DELETE FROM accountio_academic.grade_drafts WHERE submission_id=s.id;
  INSERT INTO public.notifications(recipient_user_id,category,title,body) VALUES(s.student_id,'ACADEMIC',
   CASE WHEN op='grade' THEN 'Assignment graded' ELSE 'Revision requested' END,a.title);
  PERFORM log_change(actor,s.organization_id,'SUBMISSION_'||upper(op),'submissions',s.id,jsonb_build_object('version',s.current_version_number,'score',points));
  RETURN jsonb_build_object('submissionId',s.id);
 END IF;
 SELECT owner_organization_id INTO org FROM public.courses WHERE id=b.course_id;
 IF kind='STUDENT' THEN
  IF op NOT IN ('prepare','save_draft','submit') OR a.status IS DISTINCT FROM 'PUBLISHED'
    OR NOT assignment_open(actor,a,paths) THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO STRICT e FROM public.enrollments z WHERE z.batch_id=bid AND student_access(actor,z) FOR SHARE;
  org:=e.organization_id;
  IF NOT permitted(actor,'assignments.submit',org) THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO s FROM public.submissions WHERE assignment_id=aid AND student_id=actor FOR UPDATE;
  IF FOUND AND (s.status NOT IN ('DRAFT','REVISION_REQUESTED') OR s.organization_id IS DISTINCT FROM org OR s.batch_id IS DISTINCT FROM bid)
    THEN RAISE serialization_failure; END IF;
  late:=coalesce(clock_timestamp()>a.due_at,false);
  IF late AND a.late_policy='DISALLOW' AND NOT coalesce(s.resubmission_allowed,false) THEN RAISE EXCEPTION 'DEADLINE_PASSED'; END IF;
  bucket:='submissions';
 ELSE
  IF NOT work_access(actor,bid,'assignments.create') OR op NOT IN ('prepare','create','publish','edit_draft','archive')
   OR (aid IS NOT NULL AND kind='TEACHER' AND a.created_by IS DISTINCT FROM actor)
   THEN RAISE insufficient_privilege; END IF;
  IF (op='create' AND aid IS NOT NULL) OR (op IN ('publish','archive','edit_draft') AND aid IS NULL)
   OR (aid IS NOT NULL AND (a.status='ARCHIVED' OR (op<>'archive' AND a.status<>'DRAFT'))) THEN RAISE serialization_failure; END IF;
  bucket:='assignments';
 END IF;
 IF jsonb_array_length(files)>0 THEN
  IF NOT EXISTS(SELECT FROM storage.buckets WHERE id=bucket AND NOT public) THEN RAISE insufficient_privilege; END IF;
  SELECT least(25,coalesce(effective_value::int,0)) INTO STRICT limit_mb FROM public.resolve_effective_policy(
    'assignment.max_upload_mb',org,b.course_id,bid,a.lecture_id,aid,actor);
  FOR part IN SELECT value FROM jsonb_array_elements(files) LOOP
   IF (part->>'sizeBytes')::bigint NOT BETWEEN 1 AND limit_mb*1048576 THEN RAISE EXCEPTION 'FILE_TOO_LARGE'; END IF;
   IF kind='STUDENT' THEN
    SELECT * INTO STRICT d FROM public.assignment_deliverables WHERE assignment_id=aid AND field_key=part->>'fieldKey';
    IF NOT (lower(substring(part->>'fileName' from '\.[^.]+$'))=ANY(d.allowed_extensions))
     OR (part->>'sizeBytes')::bigint>d.max_file_size_mb::bigint*1048576 THEN RAISE check_violation; END IF;
   END IF;
   IF op='prepare' THEN
    key_name:=bid||'/'||actor||'/'||gen_random_uuid();
    INSERT INTO public.coursework_uploads(actor_id,batch_id,assignment_id,bucket,object_name)
     VALUES(actor,bid,aid,bucket,key_name) RETURNING slots||jsonb_build_array(jsonb_build_object('id',id,'bucket',coursework_uploads.bucket,'objectName',key_name)) INTO slots;
   ELSE
    UPDATE public.coursework_uploads u SET finalized_at=now()
     WHERE u.id=(part->>'uploadId')::uuid AND u.actor_id=actor AND u.batch_id=bid AND u.assignment_id IS NOT DISTINCT FROM aid
      AND u.bucket=CASE WHEN kind='STUDENT' THEN 'submissions' ELSE 'assignments' END AND u.finalized_at IS NULL
      AND u.created_at>now()-interval '1 hour' AND EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id=u.bucket AND o.name=u.object_name);
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
   END IF;
  END LOOP;
 END IF;
 IF op='prepare' THEN RETURN jsonb_build_object('uploads',slots); END IF;
 IF kind='STUDENT' THEN
  IF (NOT draft AND EXISTS(SELECT FROM public.assignment_deliverables h WHERE h.assignment_id=aid AND h.is_required
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(files) f WHERE f->>'fieldKey'=h.field_key)))
   OR EXISTS(SELECT FROM jsonb_array_elements(files) f GROUP BY f->>'fieldKey' HAVING count(*)>1) THEN RAISE check_violation; END IF;
  IF s.id IS NULL THEN
   INSERT INTO public.submissions(assignment_id,batch_id,student_id,organization_id)
     VALUES(aid,bid,actor,org) RETURNING * INTO s;
  ELSE
   s.current_version_number:=s.current_version_number+1;
  END IF;
  UPDATE public.submissions SET current_version_number=s.current_version_number,
    status=(CASE WHEN draft THEN 'DRAFT' WHEN late THEN 'LATE_SUBMITTED' ELSE 'SUBMITTED' END)::public.submission_status,
    submitted_at=CASE WHEN NOT draft THEN now() END,is_late=late AND NOT draft,resubmission_allowed=draft AND s.resubmission_allowed,
    revision_feedback=CASE WHEN draft THEN s.revision_feedback END WHERE id=s.id RETURNING * INTO s;
  INSERT INTO public.submission_versions(submission_id,version_number,notes,is_draft,submitted_at)
    VALUES(s.id,s.current_version_number,payload->>'notes',draft,s.submitted_at) RETURNING * INTO v;
  INSERT INTO public.submission_files(submission_version_id,deliverable_id,original_filename,storage_path,mime_type,file_size_bytes,sha256_checksum)
   SELECT v.id,h.id,f->>'fileName',u.object_name,f->>'mime',(f->>'sizeBytes')::bigint,f->>'checksum'
    FROM jsonb_array_elements(files) f JOIN public.coursework_uploads u ON u.id=(f->>'uploadId')::uuid
    JOIN public.assignment_deliverables h ON h.assignment_id=aid AND h.field_key=f->>'fieldKey';
  IF NOT draft AND a.created_by IS NOT NULL AND review_scope(a.created_by,s,'assignments.grade') THEN
   INSERT INTO public.notifications(recipient_user_id,category,title,body) VALUES(a.created_by,'ACADEMIC','New submission',a.title);
  END IF;
  PERFORM log_change(actor,org,'SUBMISSION_'||upper(op),'submissions',s.id,jsonb_build_object('version',v.version_number));
  RETURN jsonb_build_object('submissionId',s.id,'version',v.version_number,'submittedAt',s.submitted_at,'status',s.status);
 END IF;
 IF op IN ('create','edit_draft') THEN
  IF (payload->>'courseId')::uuid<>b.course_id OR NOT EXISTS(SELECT FROM public.lectures WHERE course_id=b.course_id
    AND id=(payload->>'lectureId')::uuid AND status='PUBLISHED') OR (payload->>'maxMarks')::numeric>9999.99
   OR (jsonb_array_length(payload->'rubricCriteria')>0 AND (
    (SELECT sum((j->>'maxScore')::numeric) FROM jsonb_array_elements(payload->'rubricCriteria') j)<>(payload->>'maxMarks')::numeric
    OR EXISTS(SELECT FROM jsonb_array_elements(payload->'rubricCriteria') j GROUP BY j->>'criterion' HAVING count(*)>1)))
   THEN RAISE check_violation; END IF;
  IF op='create' THEN
   INSERT INTO public.assignments(course_id,batch_id,title,instructions_markdown,created_by,status)
    VALUES(b.course_id,bid,payload->>'title',payload->>'instructionsMarkdown',actor,payload->>'status') RETURNING id INTO aid;
  ELSE
   DELETE FROM public.assignment_deliverables WHERE assignment_id=aid;
   DELETE FROM public.grading_rubrics WHERE assignment_id=aid;
   IF coalesce((payload->>'removeReferences')::boolean,false) THEN
    UPDATE public.assignment_reference_files SET archived_at=now() WHERE assignment_id=aid AND archived_at IS NULL;
   END IF;
  END IF;
  UPDATE public.assignments SET title=payload->>'title',instructions_markdown=payload->>'instructionsMarkdown',
   lecture_id=(payload->>'lectureId')::uuid,max_marks=(payload->>'maxMarks')::numeric,due_at=(payload->>'dueAt')::timestamptz,
   late_policy=CASE WHEN (payload->>'allowLateSubmissions')::boolean THEN 'ALLOW_NO_PENALTY' ELSE 'DISALLOW' END,
   allow_resubmission=(payload->>'allowResubmission')::boolean,is_mandatory=(payload->>'isMandatory')::boolean
   WHERE id=aid RETURNING * INTO a;
  INSERT INTO public.assignment_deliverables(assignment_id,field_key,label,allowed_extensions,is_required,max_file_size_mb,sort_order)
   SELECT aid,j->>'fieldKey',j->>'label',ARRAY(SELECT jsonb_array_elements_text(j->'allowedExtensions')),
    (j->>'isRequired')::boolean,(j->>'maxFileSizeMb')::int,ord FROM jsonb_array_elements(payload->'deliverables') WITH ORDINALITY arr(j,ord);
  INSERT INTO public.grading_rubrics(assignment_id,criterion_title,max_marks,sort_order)
   SELECT aid,j->>'criterion',(j->>'maxScore')::numeric,ord FROM jsonb_array_elements(payload->'rubricCriteria') WITH ORDINALITY arr(j,ord);
  INSERT INTO public.assignment_reference_files(assignment_id,file_name,storage_path,mime_type,file_size_bytes,uploaded_by,sha256_checksum)
   SELECT aid,f->>'fileName',u.object_name,f->>'mime',(f->>'sizeBytes')::bigint,actor,f->>'checksum'
   FROM jsonb_array_elements(files) f JOIN public.coursework_uploads u ON u.id=(f->>'uploadId')::uuid;
  IF (SELECT count(*) FROM public.assignment_reference_files WHERE assignment_id=aid AND archived_at IS NULL)>8 THEN RAISE check_violation; END IF;
 ELSE
  UPDATE public.assignments SET status=CASE WHEN op='publish' THEN 'PUBLISHED' ELSE 'ARCHIVED' END WHERE id=aid RETURNING * INTO a;
 END IF;
 IF a.status='PUBLISHED' THEN
  IF a.due_at<=now() OR NOT EXISTS(SELECT FROM public.lectures WHERE id=a.lecture_id AND course_id=a.course_id AND status='PUBLISHED')
    THEN RAISE check_violation; END IF;
  INSERT INTO public.notifications(recipient_user_id,category,title,body)
   SELECT z.student_id,'ACADEMIC','Assignment published',a.title FROM public.enrollments z WHERE z.batch_id=bid AND student_access(z.student_id,z);
 END IF;
 SELECT coalesce(max(version_number),0)+1 INTO n FROM public.assignment_versions WHERE assignment_id=aid;
 INSERT INTO public.assignment_versions(assignment_id,version_number,snapshot,created_by) VALUES(aid,n,assignment_view(a),actor);
 PERFORM log_change(actor,org,'ASSIGNMENT_'||upper(op),'assignments',aid,jsonb_build_object('version',n,'status',a.status));
 RETURN jsonb_build_object('assignment',assignment_view(a));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA accountio_academic FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.academic_assignments(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.academic_assignments(uuid,jsonb) TO service_role;
COMMIT;
