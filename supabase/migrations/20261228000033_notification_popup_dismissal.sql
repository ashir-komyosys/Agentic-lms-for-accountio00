-- One-time floating alert / announcement popup tracking (independent of Notification Bell read status).

BEGIN;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS popup_dismissed_at TIMESTAMPTZ;

GRANT UPDATE (popup_dismissed_at) ON public.notifications TO service_role;

CREATE INDEX IF NOT EXISTS idx_notifications_popup_pending
  ON public.notifications (recipient_user_id, created_at DESC)
  WHERE popup_dismissed_at IS NULL AND category IN ('ANNOUNCEMENT', 'ALERT');

CREATE OR REPLACE FUNCTION public.announcement_workspace(actor uuid, payload jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
 a public.announcements;
 kind public.app_role_code;
 org uuid;
 op text:=payload->>'action';
 targets jsonb;
 feed jsonb;
 notif_cat text:=CASE WHEN upper(coalesce(payload->>'category',''))='ALERT' THEN 'ALERT' ELSE 'ANNOUNCEMENT' END;
BEGIN
 SELECT primary_role_code INTO STRICT kind FROM public.user_profiles WHERE id=actor;
 SELECT organization_id INTO org FROM public.organization_memberships WHERE user_id=actor AND status='ACTIVE' ORDER BY is_primary DESC LIMIT 1;
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.active_lms_role(actor,kind,org) THEN RAISE insufficient_privilege; END IF;
 IF op IS NULL THEN
   WITH allowed AS (
     SELECT o.id,o.name FROM public.organizations o WHERE o.status='ACTIVE' AND o.archived_at IS NULL AND
      public.active_lms_role(actor,kind,o.id) AND
      ((kind IN ('SUPER_ADMIN','ADMIN','ORGANIZATION_COORDINATOR') AND public.has_permission('announcements.manage',o.id,actor))
       OR (kind='TEACHER' AND public.has_permission('announcements.publish',o.id,actor) AND EXISTS (
         SELECT FROM public.teacher_assignments t JOIN public.batch_organizations bo USING(batch_id)
         JOIN public.batches b ON t.batch_id=b.id WHERE t.teacher_id=actor AND t.is_active AND bo.organization_id=o.id AND b.status='ACTIVE')))
   ), groups AS (
     SELECT b.id,b.name,b.course_id,c.title,jsonb_agg(o.id) ids FROM public.batches b JOIN public.courses c ON c.id=b.course_id
      JOIN public.batch_organizations bo ON bo.batch_id=b.id JOIN allowed o ON o.id=bo.organization_id WHERE b.status='ACTIVE'
      AND (kind<>'TEACHER' OR EXISTS (SELECT FROM public.teacher_assignments WHERE batch_id=b.id AND teacher_id=actor AND is_active))
      GROUP BY b.id,c.title
   ) SELECT jsonb_build_object('canCreate',EXISTS(SELECT FROM allowed) OR (kind IN ('SUPER_ADMIN','ADMIN') AND public.has_permission('announcements.manage',null,actor)),
     'organizations',coalesce((SELECT jsonb_agg(o) FROM allowed o),'[]'),
     'courses',coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('id',course_id,'title',title)) FROM groups),'[]'),
     'batches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'courseId',course_id,'courseName',title,'organizationIds',ids)) FROM groups),'[]'))
   INTO targets;
   SELECT jsonb_agg(jsonb_build_object('id',n.id,'authorId',n.author_id,'authorName',p.full_name,'title',n.title,'body',n.body_markdown,
    'organizationId',n.organization_id,'organizationName',o.name,'courseId',n.course_id,'courseName',c.title,'batchId',n.batch_id,'batchName',b.name,
    'targetScope',n.target_scope,'status',n.status,'publishedAt',n.published_at,'scheduledAt',n.scheduled_at,'createdAt',n.created_at,
    'updatedAt',n.updated_at,'canEdit',public.announcement_access(actor,n,true)) ORDER BY n.created_at DESC)
    INTO feed FROM public.announcements n JOIN public.user_profiles p ON p.id=n.author_id LEFT JOIN public.organizations o ON o.id=n.organization_id
    LEFT JOIN public.courses c ON c.id=n.course_id LEFT JOIN public.batches b ON b.id=n.batch_id WHERE public.announcement_access(actor,n,false);
   RETURN jsonb_build_object('targets',targets,'announcements',coalesce(feed,'[]'));
 END IF;
 IF op='create' THEN
   a.author_id:=actor;
   a.organization_id:=(payload->>'organizationId')::uuid;
   a.target_scope:=payload->>'targetScope';
   a.batch_id:=(payload->>'batchId')::uuid;
   a.course_id:=(payload->>'courseId')::uuid;
   IF a.target_scope IN ('COURSE','BATCH') THEN
     SELECT b.course_id INTO STRICT a.course_id FROM public.batches b JOIN public.batch_organizations bo ON bo.batch_id=b.id
     WHERE bo.organization_id=a.organization_id AND b.status='ACTIVE'
      AND ((a.target_scope='COURSE' AND b.course_id=a.course_id) OR (a.target_scope='BATCH' AND b.id=a.batch_id)) LIMIT 1;
   END IF;
   IF payload->>'mode'='SCHEDULE' THEN RAISE EXCEPTION 'Scheduling unavailable' USING ERRCODE='0A000'; END IF;
   IF NOT public.announcement_access(actor,a,true) THEN RAISE insufficient_privilege; END IF;
   INSERT INTO public.announcements(author_id,organization_id,target_scope,course_id,batch_id,title,body_markdown,status,published_at)
   VALUES(actor,a.organization_id,a.target_scope,a.course_id,a.batch_id,payload->>'title',payload->>'body',
    CASE WHEN payload->>'mode'='PUBLISH_NOW' THEN 'PUBLISHED' ELSE 'DRAFT' END,
    CASE WHEN payload->>'mode'='PUBLISH_NOW' THEN now() END) RETURNING * INTO a;
 ELSE
   SELECT * INTO STRICT a FROM public.announcements WHERE id=(payload->>'announcementId')::uuid FOR UPDATE;
   IF NOT public.announcement_access(actor,a,true) OR (op='publish' AND a.status NOT IN ('DRAFT','SCHEDULED')) THEN RAISE insufficient_privilege; END IF;
   UPDATE public.announcements SET status=CASE WHEN op='publish' THEN 'PUBLISHED' ELSE 'ARCHIVED' END,
    scheduled_at=null,published_at=CASE WHEN op='publish' THEN now() ELSE published_at END WHERE id=a.id RETURNING * INTO a;
 END IF;
 IF a.status='PUBLISHED' THEN
   INSERT INTO public.notifications(recipient_user_id,category,title,body,action_url,idempotency_key)
   SELECT p.id,notif_cat,a.title,a.body_markdown,'/dashboard/'||
     CASE WHEN p.primary_role_code='ORGANIZATION_COORDINATOR' THEN 'organization' ELSE replace(lower(p.primary_role_code::text),'_','-') END||'/announcements#announcement-'||a.id,
     'announcement:'||a.id||':'||p.id
   FROM public.user_profiles p WHERE p.id<>actor AND p.account_status='ACTIVE' AND p.email_verified AND public.announcement_access(p.id,a,false)
   ON CONFLICT(idempotency_key) DO NOTHING;
 END IF;
 INSERT INTO public.audit_logs(actor_user_id,actor_role,organization_id,action,resource_type,resource_id)
 VALUES(actor,kind,a.organization_id,'ANNOUNCEMENT_'||a.status,'announcements',a.id);
 RETURN jsonb_build_object('announcement',jsonb_build_object('id',a.id,'status',a.status));
END $$;

COMMIT;
