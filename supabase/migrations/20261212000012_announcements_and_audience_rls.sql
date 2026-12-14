-- Scoped, scheduled announcements. Prepared only; apply after review in an isolated project.

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('announcements.manage', 'Announcements', 'Create and manage announcements within authorized scope', FALSE),
  ('announcements.publish', 'Announcements', 'Publish announcements to assigned batches', FALSE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'announcements.manage'
WHERE r.code IN ('ADMIN', 'ORGANIZATION_COORDINATOR')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'announcements.publish'
WHERE r.code = 'TEACHER'
ON CONFLICT DO NOTHING;

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.announcements
  ALTER COLUMN published_at DROP NOT NULL,
  ALTER COLUMN published_at DROP DEFAULT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'announcements_scope_shape_check'
      AND conrelid = 'public.announcements'::regclass
  ) THEN
    ALTER TABLE public.announcements
      ADD CONSTRAINT announcements_scope_shape_check CHECK (
        (target_scope = 'PLATFORM' AND organization_id IS NULL AND course_id IS NULL AND batch_id IS NULL)
        OR (target_scope = 'ORGANIZATION' AND organization_id IS NOT NULL AND course_id IS NULL AND batch_id IS NULL)
        OR (target_scope = 'COURSE' AND organization_id IS NOT NULL AND course_id IS NOT NULL AND batch_id IS NULL)
        OR (target_scope = 'BATCH' AND organization_id IS NOT NULL AND course_id IS NOT NULL AND batch_id IS NOT NULL)
      );
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'announcements_status_check'
      AND conrelid = 'public.announcements'::regclass
  ) THEN
    ALTER TABLE public.announcements
      ADD CONSTRAINT announcements_status_check CHECK (status IN ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'));
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_announcements_updated_at ON public.announcements;
CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS announcements_audience_read ON public.announcements;
CREATE POLICY announcements_audience_read ON public.announcements
  FOR SELECT USING (
    author_id = auth.uid()
    OR public.has_permission('announcements.manage', organization_id)
    OR (
      status = 'PUBLISHED'
      AND published_at IS NOT NULL
      AND published_at <= NOW()
      AND (
        target_scope = 'PLATFORM'
        OR (target_scope = 'ORGANIZATION' AND organization_id IS NOT NULL AND public.is_org_coordinator(organization_id))
        OR (target_scope = 'ORGANIZATION' AND EXISTS (
          SELECT 1 FROM public.organization_memberships om
          WHERE om.user_id = auth.uid()
            AND om.organization_id = announcements.organization_id
            AND om.status = 'ACTIVE'
        ))
        OR EXISTS (
          SELECT 1 FROM public.enrollments e
          JOIN public.batch_organizations bo ON bo.batch_id = e.batch_id
          WHERE e.student_id = auth.uid()
            AND e.status = 'ACTIVE'
            AND bo.organization_id = announcements.organization_id
            AND ((announcements.target_scope = 'BATCH' AND e.batch_id = announcements.batch_id AND e.course_id = announcements.course_id)
              OR (announcements.target_scope = 'COURSE' AND e.course_id = announcements.course_id))
        )
        OR EXISTS (
          SELECT 1 FROM public.teacher_assignments ta
          JOIN public.batch_organizations bo ON bo.batch_id = ta.batch_id
          WHERE ta.teacher_id = auth.uid()
            AND ta.is_active = TRUE
            AND bo.organization_id = announcements.organization_id
            AND ((announcements.target_scope = 'BATCH' AND ta.batch_id = announcements.batch_id AND ta.course_id = announcements.course_id)
              OR (announcements.target_scope = 'COURSE' AND ta.course_id = announcements.course_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS announcements_scoped_create ON public.announcements;
CREATE POLICY announcements_scoped_create ON public.announcements
  FOR INSERT WITH CHECK (
    author_id = auth.uid()
    AND (
      (target_scope = 'PLATFORM' AND organization_id IS NULL AND course_id IS NULL AND batch_id IS NULL)
      OR (target_scope = 'ORGANIZATION' AND organization_id IS NOT NULL AND course_id IS NULL AND batch_id IS NULL)
      OR (target_scope = 'COURSE' AND organization_id IS NOT NULL AND course_id IS NOT NULL AND batch_id IS NULL
        AND EXISTS (
          SELECT 1 FROM public.batches b
          JOIN public.batch_organizations bo ON bo.batch_id = b.id
          WHERE b.course_id = announcements.course_id AND bo.organization_id = announcements.organization_id
        ))
      OR (target_scope = 'BATCH' AND organization_id IS NOT NULL AND course_id IS NOT NULL AND batch_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.batches b
          JOIN public.batch_organizations bo ON bo.batch_id = b.id
          WHERE b.id = announcements.batch_id AND b.course_id = announcements.course_id
            AND bo.organization_id = announcements.organization_id
        ))
    )
    AND (
      public.has_permission('announcements.manage', organization_id)
      OR (
        target_scope = 'BATCH'
        AND organization_id IS NOT NULL
        AND batch_id IS NOT NULL
        AND public.has_permission('announcements.publish', organization_id)
        AND EXISTS (
          SELECT 1 FROM public.teacher_assignments ta
          JOIN public.batch_organizations bo ON bo.batch_id = ta.batch_id
          WHERE ta.teacher_id = auth.uid()
            AND ta.batch_id = announcements.batch_id
            AND ta.is_active = TRUE
            AND bo.organization_id = announcements.organization_id
        )
      )
    )
  );

DROP POLICY IF EXISTS announcements_scoped_update ON public.announcements;
CREATE POLICY announcements_scoped_update ON public.announcements
  FOR UPDATE USING (
    public.has_permission('announcements.manage', organization_id)
    OR (
      author_id = auth.uid()
      AND target_scope = 'BATCH'
      AND public.has_permission('announcements.publish', organization_id)
      AND EXISTS (
        SELECT 1 FROM public.teacher_assignments ta
        JOIN public.batch_organizations bo ON bo.batch_id = ta.batch_id
        WHERE ta.teacher_id = auth.uid()
          AND ta.batch_id = announcements.batch_id
          AND ta.course_id = announcements.course_id
          AND ta.is_active = TRUE
          AND bo.organization_id = announcements.organization_id
      )
    )
  ) WITH CHECK (
    public.has_permission('announcements.manage', organization_id)
    OR (
      author_id = auth.uid()
      AND target_scope = 'BATCH'
      AND public.has_permission('announcements.publish', organization_id)
      AND EXISTS (
        SELECT 1 FROM public.teacher_assignments ta
        JOIN public.batch_organizations bo ON bo.batch_id = ta.batch_id
        WHERE ta.teacher_id = auth.uid()
          AND ta.batch_id = announcements.batch_id
          AND ta.course_id = announcements.course_id
          AND ta.is_active = TRUE
          AND bo.organization_id = announcements.organization_id
      )
    )
  );
