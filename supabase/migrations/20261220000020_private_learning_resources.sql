BEGIN;
-- Prevent browser storage policies from bypassing course and progression checks.
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM storage.buckets WHERE id='lecture-materials' AND NOT public) THEN
  RAISE EXCEPTION 'Expected the private lecture-materials bucket';
 END IF;
END $$;
CREATE POLICY learning_materials_server_only ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (bucket_id<>'lecture-materials') WITH CHECK (bucket_id<>'lecture-materials');
INSERT INTO public.permissions(key,category,description) VALUES('resources.manage','Academics','Manage course resources') ON CONFLICT(key) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p WHERE r.is_system AND r.code IN ('ADMIN','TEACHER') AND p.key='resources.manage'
 ON CONFLICT DO NOTHING;
INSERT INTO public.policies(key,category,name,description,value_type,default_value,is_security_invariant,allow_lower_scope_override)
 VALUES('resource.max_upload_mb','ASSIGNMENT','Maximum resource upload size','Learning material upload size in MB','INTEGER','20',false,true)
 ON CONFLICT(key) DO NOTHING;

CREATE TABLE public.learning_resources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid NOT NULL REFERENCES public.courses(id),
 module_id uuid REFERENCES public.modules(id), lecture_id uuid REFERENCES public.lectures(id),
 assignment_id uuid REFERENCES public.assignments(id), week_number integer CHECK(week_number BETWEEN 1 AND 52),
 owner_id uuid NOT NULL REFERENCES public.user_profiles(id), category text NOT NULL, description text,
 resource_type text NOT NULL CHECK(resource_type IN ('FILE','URL','NOTE')),
 resource_url text, note_content text,
 publication_status text NOT NULL CHECK(publication_status IN ('DRAFT','PUBLISHED')),
 archived_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(module_id,lecture_id,assignment_id,week_number)<=1),
 CHECK((resource_type='URL')=(resource_url IS NOT NULL) AND (resource_type='NOTE')=(note_content IS NOT NULL))
);
CREATE INDEX resources_by_course ON public.learning_resources(course_id,publication_status);
CREATE TABLE public.learning_resource_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid NOT NULL REFERENCES public.courses(id),
 resource_id uuid REFERENCES public.learning_resources(id), version integer CHECK(version>0),
 uploader_id uuid NOT NULL REFERENCES public.user_profiles(id), object_name text NOT NULL UNIQUE,
 file_name text NOT NULL, mime_type text NOT NULL, size_bytes bigint NOT NULL CHECK(size_bytes>0),
 checksum text NOT NULL CHECK(checksum~'^[0-9a-f]{64}$'), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(resource_id,version),CHECK((resource_id IS NULL)=(version IS NULL))
);
CREATE INDEX pending_resource_uploads ON public.learning_resource_files(created_at) WHERE resource_id IS NULL;
ALTER TABLE public.learning_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_resource_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_resources,public.learning_resource_files FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION accountio_academic.upload_limit(who uuid,c public.courses)
RETURNS int LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT greatest(0,least(50,coalesce(effective_value::int,0))) FROM public.resolve_effective_policy(
 'resource.max_upload_mb',c.owner_organization_id,c.id,NULL,NULL,NULL,who)
$$;

CREATE FUNCTION accountio_academic.material_visible(who uuid,r public.learning_resources,paths jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,accountio_academic AS $$
DECLARE route jsonb; a public.assignments; lid uuid:=r.lecture_id; visible boolean;
BEGIN
 IF r.archived_at IS NOT NULL OR r.publication_status<>'PUBLISHED' THEN RETURN false; END IF;
 IF r.assignment_id IS NOT NULL THEN
  SELECT * INTO a FROM public.assignments WHERE id=r.assignment_id AND course_id=r.course_id AND status IN ('PUBLISHED','CLOSED');
  IF NOT FOUND THEN RETURN false; END IF;
  lid:=a.lecture_id;
 END IF;
 FOR route IN SELECT value FROM jsonb_array_elements(paths) WHERE value->>'id'=r.course_id::text LOOP
  IF a.batch_id IS NOT NULL AND NOT EXISTS(SELECT FROM public.enrollments WHERE id=(route->>'enrollmentId')::uuid
     AND batch_id=a.batch_id AND student_id=who) THEN CONTINUE; END IF;
  IF lid IS NULL AND r.module_id IS NULL AND r.week_number IS NULL THEN RETURN true; END IF;
  SELECT bool_and((t->>'unlocked')::boolean) INTO visible FROM jsonb_array_elements(route->'modules') m,
    jsonb_array_elements(m->'lectures') t JOIN public.lectures l ON l.id=(t->>'id')::uuid
    WHERE (lid IS NULL OR l.id=lid) AND (r.module_id IS NULL OR l.module_id=r.module_id) AND (r.week_number IS NULL OR l.week_number=r.week_number);
  IF visible THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END $$;

CREATE FUNCTION public.academic_resources(actor uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,accountio_academic AS $$
DECLARE
 op text:=payload->>'action'; cid uuid:=(payload->>'courseId')::uuid; rid uuid:=(payload->>'resourceId')::uuid;
 entity uuid:=(payload->>'entityId')::uuid; parent text:=payload->>'entityType'; kind public.app_role_code;
 c public.courses; r public.learning_resources; f public.learning_resource_files; paths jsonb:='[]';
 targets jsonb; items jsonb; n int; filename text; max_mb int;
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
     FROM public.assignments a WHERE a.course_id=k.id AND a.status<>'ARCHIVED'),'[]')) ORDER BY k.title),'[]') INTO targets
   FROM public.courses k WHERE k.archived_at IS NULL AND k.status<>'ARCHIVED' AND controls(actor,k,'resources.manage');
  SELECT coalesce(jsonb_agg(x ORDER BY x."updatedAt" DESC),'[]') INTO items FROM (
    SELECT t.id,t.course_id AS "courseId",t.resource_type AS "resourceType",t.resource_url AS "resourceUrl",
     t.note_content AS "noteContent",t.week_number AS "weekNumber",t.category,t.description,t.publication_status AS "publicationStatus",
     t.archived_at IS NOT NULL AS "isArchived",t.created_at AS "createdAt",t.updated_at AS "updatedAt",
     CASE WHEN t.assignment_id IS NOT NULL THEN 'ASSIGNMENT' WHEN t.lecture_id IS NOT NULL THEN 'LECTURE'
       WHEN t.module_id IS NOT NULL THEN 'MODULE' WHEN t.week_number IS NOT NULL THEN 'WEEK' ELSE 'COURSE' END AS "entityType",
     coalesce(t.assignment_id,t.lecture_id,t.module_id,t.course_id) AS "entityId",
     coalesce((SELECT max(version) FROM public.learning_resource_files WHERE resource_id=t.id),0) AS "currentVersion",
     coalesce((SELECT jsonb_agg(jsonb_build_object('version',v.version,'fileName',v.file_name,'mimeType',v.mime_type,'sizeBytes',v.size_bytes,
       'createdAt',v.created_at,'checksumSha256',v.checksum) ORDER BY v.version) FROM public.learning_resource_files v WHERE v.resource_id=t.id
       AND (kind<>'STUDENT' OR v.version=(SELECT max(version) FROM public.learning_resource_files WHERE resource_id=t.id))),'[]') AS versions,
     CASE WHEN t.resource_type='FILE' THEN '/api/v1/resources?download='||t.id END AS "downloadUrl",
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
   category,description,publication_status,owner_id) VALUES(cid,CASE WHEN parent='MODULE' THEN entity END,CASE WHEN parent='LECTURE' THEN entity END,
   CASE WHEN parent='ASSIGNMENT' THEN entity END,CASE WHEN parent='WEEK' THEN (payload->>'weekNumber')::int END,
   CASE op WHEN 'create_link' THEN 'URL' WHEN 'create_note' THEN 'NOTE' ELSE 'FILE' END,payload->>'url',payload->>'content',
   payload->>'category',payload->>'description',payload->>'publicationStatus',actor) RETURNING * INTO r;
 ELSIF op='replace' AND r.resource_type='FILE' THEN
  UPDATE public.learning_resources SET updated_at=now() WHERE id=rid RETURNING * INTO r;
 ELSIF op IN ('set_status','archive','restore','edit_link','edit_note') AND rid IS NOT NULL THEN
  IF (op='edit_link' AND r.resource_type<>'URL') OR (op='edit_note' AND r.resource_type<>'NOTE') OR (op='restore' AND r.archived_at IS NULL)
   THEN RAISE check_violation; END IF;
  UPDATE public.learning_resources SET updated_at=now(),resource_url=coalesce(payload->>'url',resource_url),
   note_content=coalesce(payload->>'content',note_content),category=coalesce(payload->>'category',category),description=coalesce(payload->>'description',description),
   publication_status=coalesce(payload->>'publicationStatus',publication_status),
   archived_at=CASE WHEN op='archive' THEN now() END WHERE id=rid RETURNING * INTO r;
 ELSE RAISE check_violation; END IF;
 IF f.id IS NOT NULL THEN
  SELECT coalesce(max(version),0)+1 INTO n FROM public.learning_resource_files WHERE resource_id=r.id;
  UPDATE public.learning_resource_files SET resource_id=r.id,version=n WHERE id=f.id;
 END IF;
 PERFORM log_change(actor,c.owner_organization_id,'RESOURCE_'||upper(op),'learning_resources',r.id,jsonb_build_object('courseId',cid,'version',n));
 RETURN jsonb_build_object('mode','supabase','resource',jsonb_build_object('id',r.id,'currentVersion',n,'versions','[]'::jsonb));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA accountio_academic FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.academic_resources(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.academic_resources(uuid,jsonb) TO service_role;
COMMIT;
