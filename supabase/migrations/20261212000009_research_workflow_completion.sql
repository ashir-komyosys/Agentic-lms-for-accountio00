-- ============================================================================
-- Migration 009: Research task, assignment and contribution history workflow
-- Additive preparation only; this migration has not been applied to a live DB.
-- ============================================================================

CREATE TABLE public.research_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 4 AND 160),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 10 AND 4000),
  due_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'ARCHIVED')),
  created_by UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_research_tasks_updated_at
  BEFORE UPDATE ON public.research_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_research_tasks_org_status ON public.research_tasks(organization_id, status, due_at);
CREATE INDEX idx_research_tasks_project ON public.research_tasks(project_id, created_at DESC);

CREATE TABLE public.research_task_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.research_tasks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assignment_role TEXT NOT NULL CHECK (assignment_role IN ('CONTRIBUTOR', 'REVIEWER')),
  assigned_by UUID NOT NULL REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (task_id, user_id, assignment_role)
);

CREATE INDEX idx_research_task_assignments_user ON public.research_task_assignments(user_id, assignment_role);

ALTER TABLE public.research_contributions
  ADD COLUMN task_id UUID REFERENCES public.research_tasks(id) ON DELETE SET NULL,
  ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number > 0);

CREATE INDEX idx_research_contributions_task ON public.research_contributions(task_id, review_status, created_at DESC);
CREATE INDEX idx_research_contributions_org ON public.research_contributions(organization_id, review_status);

ALTER TABLE public.research_artifacts
  ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number > 0),
  ADD CONSTRAINT research_artifacts_storage_path_unique UNIQUE (storage_bucket, storage_path);

CREATE TABLE public.research_contribution_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contribution_id UUID NOT NULL REFERENCES public.research_contributions(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  title TEXT NOT NULL,
  dataset_version TEXT NOT NULL,
  annotation_format TEXT,
  evaluation_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_by UUID NOT NULL REFERENCES public.user_profiles(id),
  contribution_terms_accepted BOOLEAN NOT NULL,
  contribution_terms_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (contribution_id, version_number)
);

CREATE INDEX idx_research_contribution_versions_history ON public.research_contribution_versions(contribution_id, version_number DESC);

-- Keep review and usage authorization as distinct, independently auditable permissions.
INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('research.manage', 'Research', 'Manage research projects and organization-scoped tasks', FALSE),
  ('research.review', 'Research', 'Review assigned research contributions and artifacts', FALSE),
  ('research.contribute', 'Research', 'Submit research contributions for eligible tasks', FALSE),
  ('research.usage.authorize', 'Research', 'Authorize or revoke a specific research-use scope', TRUE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM (VALUES
  ('ADMIN', 'research.manage'),
  ('ADMIN', 'research.review'),
  ('ADMIN', 'research.usage.authorize'),
  ('ORGANIZATION_COORDINATOR', 'research.manage'),
  ('ORGANIZATION_COORDINATOR', 'research.review'),
  ('TEACHER', 'research.review'),
  ('STUDENT', 'research.contribute')
) AS grant_rows(role_code, permission_key)
JOIN public.roles r ON r.code = grant_rows.role_code
JOIN public.permissions p ON p.key = grant_rows.permission_key
ON CONFLICT DO NOTHING;

ALTER TABLE public.research_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_task_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_contribution_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "research_projects_read_active_scope" ON public.research_projects
  FOR SELECT TO authenticated USING (
    status = 'ACTIVE'
    AND (
      NOT is_private
      OR public.has_permission('research.manage', NULL)
      OR EXISTS (
        SELECT 1 FROM public.research_tasks task
        JOIN public.organization_memberships membership
          ON membership.organization_id = task.organization_id
        WHERE task.project_id = research_projects.id
          AND task.status = 'OPEN'
          AND membership.user_id = auth.uid()
          AND membership.status = 'ACTIVE'
      )
      OR EXISTS (
        SELECT 1 FROM public.research_contributions contribution
        WHERE contribution.project_id = research_projects.id
          AND contribution.contributor_id = auth.uid()
      )
    )
  );

CREATE POLICY "research_projects_manage" ON public.research_projects
  FOR ALL TO authenticated
  USING (public.has_permission('research.manage', NULL))
  WITH CHECK (public.has_permission('research.manage', NULL));

CREATE POLICY "research_tasks_read_members" ON public.research_tasks
  FOR SELECT TO authenticated USING (
    public.has_permission('research.manage', organization_id)
    OR (public.is_org_coordinator(organization_id) AND public.has_permission('research.manage', organization_id))
    OR EXISTS (
      SELECT 1 FROM public.research_task_assignments assignment
      WHERE assignment.task_id = research_tasks.id AND assignment.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.organization_memberships membership
      WHERE membership.organization_id = research_tasks.organization_id
        AND membership.user_id = auth.uid() AND membership.status = 'ACTIVE'
    )
  );

CREATE POLICY "research_tasks_manage_scoped" ON public.research_tasks
  FOR ALL TO authenticated
  USING (public.has_permission('research.manage', organization_id))
  WITH CHECK (public.has_permission('research.manage', organization_id));

CREATE POLICY "research_task_assignments_read_scoped" ON public.research_task_assignments
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_platform_staff()
    OR EXISTS (
      SELECT 1 FROM public.research_tasks task
      WHERE task.id = research_task_assignments.task_id
      AND public.is_org_coordinator(task.organization_id)
      AND public.has_permission('research.manage', task.organization_id)
    )
  );

CREATE POLICY "research_task_assignments_manage_scoped" ON public.research_task_assignments
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.research_tasks task
    WHERE task.id = research_task_assignments.task_id
      AND public.has_permission('research.manage', task.organization_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.research_tasks task
    WHERE task.id = research_task_assignments.task_id
      AND public.has_permission('research.manage', task.organization_id)
  ));

CREATE POLICY "research_contributions_read_scope" ON public.research_contributions
  FOR SELECT TO authenticated USING (
    contributor_id = auth.uid()
    OR public.has_permission('research.manage', organization_id)
    OR EXISTS (
      SELECT 1 FROM public.research_task_assignments assignment
      WHERE assignment.task_id = research_contributions.task_id
        AND assignment.user_id = auth.uid()
        AND assignment.assignment_role = 'REVIEWER'
        AND public.has_permission('research.review', organization_id)
    )
  );

CREATE POLICY "research_contributions_submit_own" ON public.research_contributions
  FOR INSERT TO authenticated WITH CHECK (
    contributor_id = auth.uid()
    AND contribution_terms_accepted = TRUE
    AND usage_authorized = FALSE
    AND public.has_permission('research.contribute', organization_id)
    AND EXISTS (
      SELECT 1 FROM public.research_tasks task
      JOIN public.organization_memberships membership
        ON membership.organization_id = task.organization_id
      WHERE task.id = research_contributions.task_id
        AND task.organization_id = research_contributions.organization_id
        AND task.project_id = research_contributions.project_id
        AND task.status = 'OPEN'
        AND (task.due_at IS NULL OR task.due_at >= NOW())
        AND membership.user_id = auth.uid()
        AND membership.status = 'ACTIVE'
    )
  );

CREATE POLICY "research_reviews_read_related" ON public.research_reviews
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.research_contributions contribution
      WHERE contribution.id = research_reviews.contribution_id
        AND (
          contribution.contributor_id = auth.uid()
          OR public.has_permission('research.manage', contribution.organization_id)
          OR EXISTS (
            SELECT 1 FROM public.research_task_assignments assignment
            WHERE assignment.task_id = contribution.task_id
              AND assignment.user_id = auth.uid()
              AND assignment.assignment_role = 'REVIEWER'
              AND public.has_permission('research.review', contribution.organization_id)
          )
        )
    )
  );

CREATE POLICY "research_reviews_insert_reviewers" ON public.research_reviews
  FOR INSERT TO authenticated WITH CHECK (
    reviewer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.research_contributions contribution
      WHERE contribution.id = research_reviews.contribution_id
        AND contribution.contributor_id <> auth.uid()
        AND public.has_permission('research.review', contribution.organization_id)
        AND (
          public.has_permission('research.manage', contribution.organization_id)
          OR EXISTS (
            SELECT 1 FROM public.research_task_assignments assignment
            WHERE assignment.task_id = contribution.task_id
              AND assignment.user_id = auth.uid()
              AND assignment.assignment_role = 'REVIEWER'
          )
        )
    )
  );

CREATE POLICY "research_artifacts_read_related" ON public.research_artifacts
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.research_contributions contribution
      WHERE contribution.id = research_artifacts.contribution_id
        AND (
          contribution.contributor_id = auth.uid()
          OR public.has_permission('research.manage', contribution.organization_id)
          OR EXISTS (
            SELECT 1 FROM public.research_task_assignments assignment
            WHERE assignment.task_id = contribution.task_id
              AND assignment.user_id = auth.uid()
              AND assignment.assignment_role = 'REVIEWER'
              AND public.has_permission('research.review', contribution.organization_id)
          )
        )
    )
  );

CREATE POLICY "research_versions_read_related" ON public.research_contribution_versions
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.research_contributions contribution
      WHERE contribution.id = research_contribution_versions.contribution_id
        AND (
          contribution.contributor_id = auth.uid()
          OR public.has_permission('research.manage', contribution.organization_id)
          OR EXISTS (
            SELECT 1 FROM public.research_task_assignments assignment
            WHERE assignment.task_id = contribution.task_id
              AND assignment.user_id = auth.uid()
              AND assignment.assignment_role = 'REVIEWER'
              AND public.has_permission('research.review', contribution.organization_id)
          )
        )
    )
  );

-- Research files remain in the existing private bucket. Application-side reviewer
-- downloads should use a short-lived signed URL after the same scoped authorization.
DROP POLICY IF EXISTS "storage_staff_full_access" ON storage.objects;
CREATE POLICY "storage_staff_non_research_full_access" ON storage.objects
  FOR ALL TO authenticated
  USING (public.is_platform_staff() AND bucket_id <> 'research')
  WITH CHECK (public.is_platform_staff() AND bucket_id <> 'research');

CREATE POLICY "research_owner_upload_private_artifact" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'research'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.has_permission('research.contribute', NULL)
  );

CREATE POLICY "research_owner_read_private_artifact" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'research'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.has_permission('research.contribute', NULL)
  );

-- AI sessions are per-user and organization-scoped. Tool execution writes must
-- pass through a server-side authorization check and cannot be made by a client.
ALTER TABLE public.ai_tool_executions
  DROP CONSTRAINT IF EXISTS ai_tool_executions_execution_status_check;
ALTER TABLE public.ai_tool_executions
  ADD CONSTRAINT ai_tool_executions_execution_status_check
  CHECK (execution_status IN ('PENDING_CONFIRMATION', 'EXECUTED', 'DRAFT_SAVED', 'DENIED', 'FAILED'));

CREATE POLICY "ai_sessions_read_owner" ON public.ai_agent_sessions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    AND public.has_permission('agents.execute', organization_id)
  );

CREATE POLICY "ai_sessions_insert_owner" ON public.ai_agent_sessions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid()
    AND role_code = (SELECT profile.primary_role_code FROM public.user_profiles profile WHERE profile.id = auth.uid())
    AND public.has_permission('agents.execute', organization_id)
  );

CREATE POLICY "ai_sessions_update_owner" ON public.ai_agent_sessions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.has_permission('agents.execute', organization_id))
  WITH CHECK (user_id = auth.uid() AND public.has_permission('agents.execute', organization_id));

CREATE POLICY "ai_messages_read_session_owner" ON public.ai_agent_messages
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.ai_agent_sessions session
      WHERE session.id = ai_agent_messages.session_id
        AND session.user_id = auth.uid()
        AND public.has_permission('agents.execute', session.organization_id)
    )
  );

CREATE POLICY "ai_user_messages_insert_session_owner" ON public.ai_agent_messages
  FOR INSERT TO authenticated WITH CHECK (
    sender = 'USER'
    AND EXISTS (
      SELECT 1 FROM public.ai_agent_sessions session
      WHERE session.id = ai_agent_messages.session_id
        AND session.user_id = auth.uid()
        AND public.has_permission('agents.execute', session.organization_id)
    )
  );

CREATE POLICY "ai_tool_executions_read_owner" ON public.ai_tool_executions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.ai_agent_sessions session
      WHERE session.id = ai_tool_executions.session_id
        AND session.user_id = auth.uid()
        AND public.has_permission('agents.execute', session.organization_id)
    )
  );

CREATE POLICY "ai_usage_records_self_or_configurator" ON public.ai_usage_records
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.has_permission('agents.configure', organization_id)
  );
