-- Scoped course discussions, instructor responses, reports and moderation.
-- Discussion scope uses the normalized batch_organizations join table.

CREATE TABLE public.discussion_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  author_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 6 AND 160),
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 20 AND 4000),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'ARCHIVED')),
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (batch_id IS NULL OR organization_id IS NOT NULL)
);

CREATE INDEX idx_discussion_topics_scope_activity ON public.discussion_topics(organization_id, course_id, batch_id, status, is_pinned, updated_at DESC);
CREATE INDEX idx_discussion_topics_lecture ON public.discussion_topics(lecture_id) WHERE lecture_id IS NOT NULL;

CREATE TABLE public.discussion_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.discussion_topics(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 2 AND 3000),
  is_instructor_response BOOLEAN NOT NULL DEFAULT FALSE,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (topic_id, id)
);

CREATE INDEX idx_discussion_replies_topic_created ON public.discussion_replies(topic_id, created_at);

CREATE TABLE public.discussion_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.discussion_topics(id) ON DELETE CASCADE,
  reply_id UUID,
  reported_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 8 AND 500),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DISMISSED', 'ACTIONED')),
  reviewed_by UUID REFERENCES public.user_profiles(id),
  reviewed_at TIMESTAMPTZ,
  resolution_note TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (topic_id, reply_id) REFERENCES public.discussion_replies(topic_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_discussion_reports_open_unique_target
  ON public.discussion_reports(topic_id, COALESCE(reply_id, '00000000-0000-0000-0000-000000000000'::uuid), reported_by)
  WHERE status = 'OPEN';
CREATE INDEX idx_discussion_reports_moderation_queue ON public.discussion_reports(status, created_at DESC);

CREATE OR REPLACE FUNCTION public.discussion_scope_access(
  p_topic_id UUID,
  p_permission TEXT,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.discussion_topics d
    WHERE d.id = p_topic_id
      AND public.has_permission(p_permission, d.organization_id, p_user_id)
      AND (
        public.is_super_admin(p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p_user_id AND ur.is_active = TRUE AND r.code = 'ADMIN'
            AND (ur.organization_id IS NULL OR ur.organization_id = d.organization_id)
        )
        OR public.is_org_coordinator(d.organization_id, p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.teacher_assignments ta
          JOIN public.batches b ON b.id = ta.batch_id
          WHERE ta.teacher_id = p_user_id AND ta.course_id = d.course_id AND ta.is_active = TRUE
            AND b.status = 'ACTIVE' AND b.course_id = d.course_id
            AND EXISTS (
              SELECT 1 FROM public.batch_organizations bo
              WHERE bo.batch_id = b.id AND bo.organization_id = d.organization_id
            )
            AND (d.batch_id IS NULL OR d.batch_id = ta.batch_id)
        )
        OR EXISTS (
          SELECT 1 FROM public.enrollments e
          WHERE e.student_id = p_user_id AND e.course_id = d.course_id
            AND e.organization_id = d.organization_id AND e.status IN ('ACTIVE', 'COMPLETED')
            AND (d.batch_id IS NULL OR d.batch_id = e.batch_id)
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.discussion_scope_access(UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.discussion_scope_access(UUID, TEXT, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.discussion_create_scope(
  p_course_id UUID,
  p_batch_id UUID,
  p_organization_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_organization_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = p_course_id AND c.status = 'PUBLISHED')
    AND EXISTS (
      SELECT 1 FROM public.batches b
      WHERE b.course_id = p_course_id AND b.status = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM public.batch_organizations bo
          WHERE bo.batch_id = b.id AND bo.organization_id = p_organization_id
        )
        AND (p_batch_id IS NULL OR p_batch_id = b.id)
    )
    AND public.has_permission('discussions.create', p_organization_id, p_user_id)
    AND (
      public.is_super_admin(p_user_id)
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = p_user_id AND ur.is_active = TRUE AND r.code = 'ADMIN'
          AND (ur.organization_id IS NULL OR ur.organization_id = p_organization_id)
      )
      OR public.is_org_coordinator(p_organization_id, p_user_id)
      OR EXISTS (
        SELECT 1 FROM public.teacher_assignments ta JOIN public.batches b ON b.id = ta.batch_id
        WHERE ta.teacher_id = p_user_id AND ta.course_id = p_course_id AND ta.is_active = TRUE
          AND b.status = 'ACTIVE' AND b.course_id = p_course_id
          AND EXISTS (
            SELECT 1 FROM public.batch_organizations bo
            WHERE bo.batch_id = b.id AND bo.organization_id = p_organization_id
          )
          AND (p_batch_id IS NULL OR p_batch_id = ta.batch_id)
      )
      OR EXISTS (
        SELECT 1 FROM public.enrollments e
        WHERE e.student_id = p_user_id AND e.course_id = p_course_id
          AND e.organization_id = p_organization_id AND e.status IN ('ACTIVE', 'COMPLETED')
          AND (p_batch_id IS NULL OR p_batch_id = e.batch_id)
      )
    );
$$;

REVOKE ALL ON FUNCTION public.discussion_create_scope(UUID, UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.discussion_create_scope(UUID, UUID, UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_discussion_topic_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.batch_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.batches b
    WHERE b.id = NEW.batch_id AND b.course_id = NEW.course_id AND b.status = 'ACTIVE'
      AND EXISTS (
        SELECT 1 FROM public.batch_organizations bo
        WHERE bo.batch_id = b.id AND bo.organization_id = NEW.organization_id
      )
  ) THEN
    RAISE EXCEPTION 'Discussion batch must match its course and organization';
  END IF;
  IF NEW.lecture_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.lectures l
    WHERE l.id = NEW.lecture_id AND l.course_id = NEW.course_id AND l.status = 'PUBLISHED'
  ) THEN
    RAISE EXCEPTION 'Lecture discussion must refer to a published lecture in the selected course';
  END IF;
  IF NEW.batch_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.batches b
    WHERE b.course_id = NEW.course_id AND b.status = 'ACTIVE'
      AND EXISTS (
        SELECT 1 FROM public.batch_organizations bo
        WHERE bo.batch_id = b.id AND bo.organization_id = NEW.organization_id
      )
  ) THEN
    RAISE EXCEPTION 'Course discussion must belong to an active organization batch';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_discussion_topic_scope
  BEFORE INSERT OR UPDATE ON public.discussion_topics
  FOR EACH ROW EXECUTE FUNCTION public.guard_discussion_topic_scope();
REVOKE ALL ON FUNCTION public.guard_discussion_topic_scope() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.guard_discussion_moderation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NOT public.discussion_scope_access(OLD.id, 'discussions.moderate', auth.uid())
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.course_id IS DISTINCT FROM OLD.course_id
     OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
     OR NEW.lecture_id IS DISTINCT FROM OLD.lecture_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only authorized moderators may update discussion status and pin state';
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_discussion_moderation
  BEFORE UPDATE ON public.discussion_topics
  FOR EACH ROW EXECUTE FUNCTION public.guard_discussion_moderation();
REVOKE ALL ON FUNCTION public.guard_discussion_moderation() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.guard_discussion_reply_moderation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NOT public.discussion_scope_access(OLD.topic_id, 'discussions.moderate', auth.uid())
     OR NEW.topic_id IS DISTINCT FROM OLD.topic_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.is_instructor_response IS DISTINCT FROM OLD.is_instructor_response
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only authorized moderators may hide a discussion reply';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_discussion_reply_moderation
  BEFORE UPDATE ON public.discussion_replies
  FOR EACH ROW EXECUTE FUNCTION public.guard_discussion_reply_moderation();
REVOKE ALL ON FUNCTION public.guard_discussion_reply_moderation() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.guard_discussion_reply_instructor_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.is_instructor_response := EXISTS (
      SELECT 1 FROM public.discussion_topics d
      JOIN public.teacher_assignments ta ON ta.teacher_id = auth.uid() AND ta.course_id = d.course_id AND ta.is_active = TRUE
      JOIN public.batches b ON b.id = ta.batch_id AND b.status = 'ACTIVE'
      WHERE d.id = NEW.topic_id
        AND EXISTS (
          SELECT 1 FROM public.batch_organizations bo
          WHERE bo.batch_id = b.id AND bo.organization_id = d.organization_id
        )
        AND (d.batch_id IS NULL OR d.batch_id = ta.batch_id)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_discussion_reply_instructor_flag
  BEFORE INSERT ON public.discussion_replies
  FOR EACH ROW EXECUTE FUNCTION public.guard_discussion_reply_instructor_flag();
REVOKE ALL ON FUNCTION public.guard_discussion_reply_instructor_flag() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.guard_discussion_report_resolution()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NOT public.discussion_scope_access(OLD.topic_id, 'discussions.moderate', auth.uid())
     OR NEW.topic_id IS DISTINCT FROM OLD.topic_id
     OR NEW.reply_id IS DISTINCT FROM OLD.reply_id
     OR NEW.reported_by IS DISTINCT FROM OLD.reported_by
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only scoped moderators may resolve a discussion report';
  END IF;
  NEW.reviewed_by := auth.uid();
  NEW.reviewed_at := NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_discussion_report_resolution
  BEFORE UPDATE ON public.discussion_reports
  FOR EACH ROW EXECUTE FUNCTION public.guard_discussion_report_resolution();
REVOKE ALL ON FUNCTION public.guard_discussion_report_resolution() FROM PUBLIC;

ALTER TABLE public.discussion_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "discussion_topics_read_scoped" ON public.discussion_topics
  FOR SELECT TO authenticated
  USING (public.discussion_scope_access(id, 'discussions.view'));

CREATE POLICY "discussion_topics_create_scoped" ON public.discussion_topics
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid() AND status = 'OPEN' AND NOT is_pinned
    AND public.discussion_create_scope(course_id, batch_id, organization_id)
  );

CREATE POLICY "discussion_topics_moderate_scoped" ON public.discussion_topics
  FOR UPDATE TO authenticated
  USING (public.discussion_scope_access(id, 'discussions.moderate'))
  WITH CHECK (public.discussion_scope_access(id, 'discussions.moderate'));

CREATE POLICY "discussion_replies_read_scoped" ON public.discussion_replies
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.discussion_topics d
      WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.view')
        AND (NOT is_hidden OR public.discussion_scope_access(d.id, 'discussions.moderate'))
    )
  );

CREATE POLICY "discussion_replies_create_scoped" ON public.discussion_replies
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.discussion_topics d
      WHERE d.id = topic_id AND d.status = 'OPEN'
        AND public.discussion_scope_access(d.id, 'discussions.reply')
    )
  );

CREATE POLICY "discussion_replies_moderate_scoped" ON public.discussion_replies
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.moderate')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.moderate')));

CREATE POLICY "discussion_reports_read_reporter_or_moderator" ON public.discussion_reports
  FOR SELECT TO authenticated
  USING (
    reported_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.moderate'))
  );

CREATE POLICY "discussion_reports_create_scoped" ON public.discussion_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    reported_by = auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND d.author_id = auth.uid())
    AND (reply_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.discussion_replies r WHERE r.id = reply_id AND r.author_id = auth.uid()))
    AND EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.report'))
  );

CREATE POLICY "discussion_reports_moderator_resolution" ON public.discussion_reports
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.moderate')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.discussion_topics d WHERE d.id = topic_id AND public.discussion_scope_access(d.id, 'discussions.moderate')));

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('discussions.view', 'Discussions', 'View course and batch discussions in authorized academic scope', FALSE),
  ('discussions.create', 'Discussions', 'Create course, batch and lecture discussion topics in authorized scope', FALSE),
  ('discussions.reply', 'Discussions', 'Reply to open discussions in authorized academic scope', FALSE),
  ('discussions.moderate', 'Discussions', 'Pin, resolve, archive and moderate reports within assigned scope', TRUE),
  ('discussions.report', 'Discussions', 'Report inappropriate discussion content in authorized scope', FALSE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.key IN ('discussions.view', 'discussions.create', 'discussions.reply', 'discussions.moderate', 'discussions.report')
WHERE r.code IN ('ADMIN', 'ORGANIZATION_COORDINATOR', 'TEACHER')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.key IN ('discussions.view', 'discussions.create', 'discussions.reply', 'discussions.report')
WHERE r.code = 'STUDENT'
ON CONFLICT DO NOTHING;
