-- Student portfolio drafts, review lifecycle, organization visibility and private evidence.
-- Prepared for review only; this migration has not been applied to a Supabase project.

ALTER TABLE public.portfolios
  ADD COLUMN review_status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (review_status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  ADD COLUMN visibility TEXT NOT NULL DEFAULT 'PRIVATE'
    CHECK (visibility IN ('PRIVATE', 'ORGANIZATION', 'PUBLIC')),
  ADD COLUMN reviewed_by UUID REFERENCES public.user_profiles(id),
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN review_notes TEXT CHECK (review_notes IS NULL OR char_length(review_notes) <= 1200);

UPDATE public.portfolios
SET review_status = CASE WHEN is_approved THEN 'APPROVED' ELSE 'DRAFT' END,
    visibility = CASE WHEN is_approved AND is_public THEN 'PUBLIC'
                      WHEN is_approved THEN 'ORGANIZATION'
                      ELSE 'PRIVATE' END,
    is_public = is_approved AND is_public,
    reviewed_by = approved_by,
    reviewed_at = CASE WHEN is_approved THEN updated_at ELSE NULL END;

ALTER TABLE public.portfolios
  ADD CONSTRAINT portfolios_approval_state_consistent
    CHECK (is_approved = (review_status = 'APPROVED')),
  ADD CONSTRAINT portfolios_public_state_consistent
    CHECK (is_public = (is_approved AND visibility = 'PUBLIC'));

CREATE INDEX idx_portfolios_student_updated ON public.portfolios(student_id, updated_at DESC);
CREATE INDEX idx_portfolios_review_scope ON public.portfolios(review_status, course_id, student_id);

CREATE OR REPLACE FUNCTION public.student_course_organization_id(p_student_id UUID, p_course_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.organization_id
  FROM public.enrollments e
  WHERE e.student_id = p_student_id AND e.course_id = p_course_id
    AND e.status IN ('ACTIVE', 'COMPLETED')
  ORDER BY CASE WHEN e.status = 'ACTIVE' THEN 0 ELSE 1 END, e.updated_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.portfolio_organization_id(p_portfolio_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT public.student_course_organization_id(p.student_id, p.course_id)
     FROM public.portfolios p WHERE p.id = p_portfolio_id),
    (SELECT om.organization_id
     FROM public.portfolios p
     JOIN public.organization_memberships om ON om.user_id = p.student_id
     WHERE p.id = p_portfolio_id AND om.membership_role = 'STUDENT'
       AND om.status = 'ACTIVE' AND om.is_primary
     LIMIT 1)
  );
$$;

REVOKE ALL ON FUNCTION public.student_course_organization_id(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.portfolio_organization_id(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_course_organization_id(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.portfolio_organization_id(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.portfolio_review_scope(
  p_portfolio_id UUID,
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
    FROM public.portfolios p
    CROSS JOIN LATERAL (SELECT public.portfolio_organization_id(p.id) AS organization_id) scope
    WHERE p.id = p_portfolio_id
      AND scope.organization_id IS NOT NULL
      AND public.has_permission('portfolios.review', scope.organization_id, p_user_id)
      AND (
        public.is_super_admin(p_user_id)
        OR EXISTS (
          SELECT 1
          FROM public.user_roles ur
          JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p_user_id AND ur.is_active = TRUE AND r.code = 'ADMIN'
            AND (ur.organization_id IS NULL OR ur.organization_id = scope.organization_id)
        )
        OR public.is_org_coordinator(scope.organization_id, p_user_id)
        OR EXISTS (
          SELECT 1
          FROM public.enrollments e
          JOIN public.teacher_assignments ta ON ta.batch_id = e.batch_id AND ta.course_id = e.course_id
          WHERE e.student_id = p.student_id AND e.course_id = p.course_id
            AND e.organization_id = scope.organization_id
            AND e.status IN ('ACTIVE', 'COMPLETED')
            AND ta.teacher_id = p_user_id AND ta.is_active = TRUE
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.portfolio_review_scope(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.portfolio_review_scope(UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_portfolio_review_workflow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_is_reviewer BOOLEAN;
BEGIN
  -- Trusted server-side service-role migrations/imports may operate without a user JWT.
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.student_id <> v_actor OR NEW.review_status <> 'DRAFT'
       OR NEW.is_approved OR NEW.is_public OR NEW.visibility <> 'PRIVATE' THEN
      RAISE EXCEPTION 'Portfolio entries must begin as private student-owned drafts';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.student_id <> OLD.student_id OR NEW.course_id IS DISTINCT FROM OLD.course_id
     AND OLD.review_status NOT IN ('DRAFT', 'REJECTED') THEN
    RAISE EXCEPTION 'Portfolio owner and submitted course cannot be changed during review';
  END IF;

  v_is_reviewer := public.portfolio_review_scope(OLD.id, v_actor);
  IF v_is_reviewer AND OLD.review_status = 'PENDING_REVIEW' THEN
    IF NEW.review_status NOT IN ('APPROVED', 'REJECTED')
       OR NEW.student_id <> OLD.student_id
       OR NEW.course_id IS DISTINCT FROM OLD.course_id
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.summary IS DISTINCT FROM OLD.summary
       OR NEW.repository_url IS DISTINCT FROM OLD.repository_url
       OR NEW.demo_url IS DISTINCT FROM OLD.demo_url
       OR NEW.verified_skills IS DISTINCT FROM OLD.verified_skills
       OR NEW.visibility IS DISTINCT FROM OLD.visibility THEN
      RAISE EXCEPTION 'Reviewers may only approve or return a pending portfolio entry';
    END IF;
    NEW.is_approved := NEW.review_status = 'APPROVED';
    NEW.is_public := NEW.is_approved AND NEW.visibility = 'PUBLIC';
    NEW.reviewed_by := v_actor;
    NEW.reviewed_at := NOW();
    NEW.approved_by := CASE WHEN NEW.is_approved THEN v_actor ELSE NULL END;
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF OLD.student_id = v_actor AND OLD.review_status IN ('DRAFT', 'REJECTED') THEN
    IF NEW.review_status <> 'DRAFT' OR NEW.is_approved OR NEW.is_public
       OR NEW.visibility <> 'PRIVATE' OR NEW.reviewed_by IS NOT NULL
       OR NEW.reviewed_at IS NOT NULL OR NEW.review_notes IS NOT NULL THEN
      RAISE EXCEPTION 'Students cannot approve, publish or submit a portfolio entry directly';
    END IF;
    NEW.approved_by := NULL;
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Portfolio update is outside the current review workflow';
END;
$$;

CREATE TRIGGER trg_guard_portfolio_review_workflow
  BEFORE INSERT OR UPDATE ON public.portfolios
  FOR EACH ROW EXECUTE FUNCTION public.guard_portfolio_review_workflow();

REVOKE ALL ON FUNCTION public.guard_portfolio_review_workflow() FROM PUBLIC;

CREATE TABLE public.portfolio_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES public.portfolios(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL UNIQUE CHECK (storage_path !~ '(^/|\.\.)'),
  file_name TEXT NOT NULL CHECK (file_name !~ '[/\\\\]'),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 1 AND 8388608),
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  uploaded_by UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_portfolio_artifacts_portfolio ON public.portfolio_artifacts(portfolio_id, created_at);
ALTER TABLE public.portfolio_artifacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "portfolios_read_owner_reviewers_and_approved_audience"
  ON public.portfolios FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR (review_status = 'PENDING_REVIEW' AND public.portfolio_review_scope(id))
    OR (review_status = 'APPROVED' AND is_approved AND is_public)
    OR (review_status = 'APPROVED' AND visibility = 'ORGANIZATION'
        AND EXISTS (
          SELECT 1 FROM public.organization_memberships om
          WHERE om.organization_id = public.portfolio_organization_id(id)
            AND om.user_id = auth.uid() AND om.status = 'ACTIVE'
        ))
  );

CREATE POLICY "portfolio_students_insert_private_drafts"
  ON public.portfolios FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid() AND review_status = 'DRAFT' AND NOT is_approved
    AND NOT is_public AND visibility = 'PRIVATE'
    AND public.has_permission('portfolios.manage', public.student_course_organization_id(student_id, course_id))
    AND public.is_student_enrolled_in_course(course_id)
  );

CREATE POLICY "portfolio_students_update_unsubmitted_drafts"
  ON public.portfolios FOR UPDATE TO authenticated
  USING (student_id = auth.uid() AND review_status IN ('DRAFT', 'REJECTED')
    AND public.has_permission('portfolios.manage', public.portfolio_organization_id(id)))
  WITH CHECK (student_id = auth.uid() AND review_status = 'DRAFT' AND NOT is_approved AND NOT is_public AND visibility = 'PRIVATE'
    AND public.has_permission('portfolios.manage', public.student_course_organization_id(student_id, course_id))
    AND public.is_student_enrolled_in_course(course_id));

CREATE POLICY "portfolio_reviewers_decide_pending_entries"
  ON public.portfolios FOR UPDATE TO authenticated
  USING (review_status = 'PENDING_REVIEW' AND public.portfolio_review_scope(id))
  WITH CHECK (review_status IN ('APPROVED', 'REJECTED') AND public.portfolio_review_scope(id));

CREATE POLICY "portfolio_students_delete_unsubmitted_drafts"
  ON public.portfolios FOR DELETE TO authenticated
  USING (student_id = auth.uid() AND review_status IN ('DRAFT', 'REJECTED')
    AND public.has_permission('portfolios.manage', public.portfolio_organization_id(id)));

CREATE POLICY "portfolio_artifacts_read_authorized_entries"
  ON public.portfolio_artifacts FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.portfolios p
      WHERE p.id = portfolio_id
        AND (
          p.student_id = auth.uid()
          OR (p.review_status = 'PENDING_REVIEW' AND public.portfolio_review_scope(p.id))
          OR (p.review_status = 'APPROVED' AND p.is_public)
          OR (p.review_status = 'APPROVED' AND p.visibility = 'ORGANIZATION'
              AND EXISTS (
                SELECT 1 FROM public.organization_memberships om
                WHERE om.organization_id = public.portfolio_organization_id(p.id)
                  AND om.user_id = auth.uid() AND om.status = 'ACTIVE'
              ))
        )
    )
  );

CREATE POLICY "portfolio_students_upload_private_evidence"
  ON public.portfolio_artifacts FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.portfolios p
      WHERE p.id = portfolio_id AND p.student_id = auth.uid()
        AND p.review_status IN ('DRAFT', 'REJECTED')
        AND public.has_permission('portfolios.manage', public.student_course_organization_id(p.student_id, p.course_id))
    )
  );

CREATE POLICY "portfolio_students_delete_private_evidence"
  ON public.portfolio_artifacts FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.portfolios p
      WHERE p.id = portfolio_id AND p.student_id = auth.uid()
        AND p.review_status IN ('DRAFT', 'REJECTED')
        AND public.has_permission('portfolios.manage', public.student_course_organization_id(p.student_id, p.course_id))
    )
  );

-- Objects remain private and are served by a scoped server-side download handler.
-- Client roles receive no direct storage.objects policy for this bucket.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('portfolio-artifacts', 'portfolio-artifacts', FALSE, 8388608,
        ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 8388608,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('portfolios.manage', 'Portfolios', 'Create and manage owned student portfolio drafts', TRUE),
  ('portfolios.review', 'Portfolios', 'Review portfolios within authorized organization and teaching scope', TRUE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'portfolios.review'
WHERE r.code IN ('ADMIN', 'ORGANIZATION_COORDINATOR', 'TEACHER')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'portfolios.manage'
WHERE r.code = 'STUDENT'
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.portfolio_artifacts IS
  'Private portfolio evidence metadata; bytes are stored in private Storage and downloaded only after application authorization.';
