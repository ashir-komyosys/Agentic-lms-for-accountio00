-- Organization-scoped group projects, collaboration records, submissions and grading.
-- Prepared for review only; this migration has not been applied to a database.

ALTER TABLE public.batches
  ADD CONSTRAINT batches_id_course_unique UNIQUE (id, course_id);

CREATE TABLE public.group_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 4 AND 160),
  instructions TEXT NOT NULL CHECK (char_length(trim(instructions)) BETWEEN 20 AND 10000),
  due_at TIMESTAMPTZ NOT NULL,
  max_marks NUMERIC(8,2) NOT NULL CHECK (max_marks BETWEEN 1 AND 10000),
  group_size SMALLINT NOT NULL CHECK (group_size BETWEEN 2 AND 8),
  allow_late_submission BOOLEAN NOT NULL DEFAULT FALSE,
  individual_marks BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (batch_id, course_id) REFERENCES public.batches(id, course_id) ON DELETE CASCADE,
  UNIQUE (id, batch_id, course_id)
);

CREATE INDEX idx_group_projects_batch_status_due ON public.group_projects(batch_id, status, due_at);
CREATE INDEX idx_group_projects_course_updated ON public.group_projects(course_id, updated_at DESC);

CREATE TABLE public.project_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.group_projects(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL,
  course_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  leader_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, project_id),
  UNIQUE (id, project_id, batch_id, course_id),
  UNIQUE (project_id, name),
  FOREIGN KEY (project_id, batch_id, course_id)
    REFERENCES public.group_projects(id, batch_id, course_id) ON DELETE CASCADE
);

CREATE TABLE public.project_group_members (
  group_id UUID NOT NULL,
  project_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  membership_role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (membership_role IN ('LEADER', 'MEMBER')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, user_id),
  UNIQUE (group_id, project_id, user_id),
  UNIQUE (project_id, user_id),
  FOREIGN KEY (group_id, project_id)
    REFERENCES public.project_groups(id, project_id) ON DELETE CASCADE
);

-- A deferred composite FK keeps each group's designated leader in its member list,
-- while allowing the group and its members to be created in one transaction.
ALTER TABLE public.project_groups
  ADD CONSTRAINT project_groups_leader_is_member
  FOREIGN KEY (id, project_id, leader_user_id)
  REFERENCES public.project_group_members(group_id, project_id, user_id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE UNIQUE INDEX idx_project_group_single_leader
  ON public.project_group_members(group_id) WHERE membership_role = 'LEADER';
CREATE INDEX idx_project_group_members_user ON public.project_group_members(user_id, project_id);

CREATE TABLE public.project_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL,
  group_id UUID NOT NULL,
  batch_id UUID NOT NULL,
  course_id UUID NOT NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  assigned_to UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE')),
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (group_id, project_id, batch_id, course_id)
    REFERENCES public.project_groups(id, project_id, batch_id, course_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, project_id, assigned_to)
    REFERENCES public.project_group_members(group_id, project_id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_project_tasks_group_status ON public.project_tasks(group_id, status, created_at DESC);
CREATE INDEX idx_project_tasks_assignee ON public.project_tasks(assigned_to, status);

CREATE TABLE public.project_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL,
  group_id UUID NOT NULL,
  batch_id UUID NOT NULL,
  course_id UUID NOT NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  kind TEXT NOT NULL CHECK (kind IN ('LINK', 'NOTE')),
  url TEXT CHECK (url IS NULL OR (char_length(url) <= 2000 AND url ~* '^https?://')),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 4000),
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (group_id, project_id, batch_id, course_id)
    REFERENCES public.project_groups(id, project_id, batch_id, course_id) ON DELETE CASCADE,
  CHECK ((kind = 'LINK' AND url IS NOT NULL AND note IS NULL)
      OR (kind = 'NOTE' AND note IS NOT NULL AND url IS NULL))
);

CREATE INDEX idx_project_resources_group_created ON public.project_resources(group_id, created_at DESC);

CREATE TABLE public.project_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL,
  group_id UUID NOT NULL,
  batch_id UUID NOT NULL,
  course_id UUID NOT NULL,
  user_id UUID NOT NULL,
  summary TEXT NOT NULL CHECK (char_length(trim(summary)) BETWEEN 10 AND 2000),
  artifact_url TEXT CHECK (artifact_url IS NULL OR (char_length(artifact_url) <= 2000 AND artifact_url ~* '^https?://')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (group_id, project_id, batch_id, course_id)
    REFERENCES public.project_groups(id, project_id, batch_id, course_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, project_id, user_id)
    REFERENCES public.project_group_members(group_id, project_id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_project_contributions_group_created ON public.project_contributions(group_id, created_at DESC);

CREATE TABLE public.group_project_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL,
  group_id UUID NOT NULL,
  batch_id UUID NOT NULL,
  course_id UUID NOT NULL,
  submitted_by UUID NOT NULL,
  summary TEXT NOT NULL CHECK (char_length(trim(summary)) BETWEEN 20 AND 10000),
  artifact_url TEXT CHECK (artifact_url IS NULL OR (char_length(artifact_url) <= 2000 AND artifact_url ~* '^https?://')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'REVISION_REQUESTED', 'GRADED')),
  score NUMERIC(8,2) CHECK (score IS NULL OR score >= 0),
  feedback TEXT CHECK (feedback IS NULL OR char_length(feedback) <= 5000),
  graded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ,
  UNIQUE (project_id, group_id),
  UNIQUE (id, project_id, group_id),
  FOREIGN KEY (group_id, project_id, batch_id, course_id)
    REFERENCES public.project_groups(id, project_id, batch_id, course_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, project_id, submitted_by)
    REFERENCES public.project_group_members(group_id, project_id, user_id) ON DELETE RESTRICT,
  CHECK ((status = 'GRADED' AND score IS NOT NULL AND graded_by IS NOT NULL AND graded_at IS NOT NULL)
      OR (status <> 'GRADED' AND score IS NULL AND graded_by IS NULL AND graded_at IS NULL)),
  CHECK (status = 'SUBMITTED' OR feedback IS NOT NULL)
);

CREATE INDEX idx_group_project_submissions_review ON public.group_project_submissions(status, submitted_at DESC);

CREATE TABLE public.group_project_individual_scores (
  submission_id UUID NOT NULL,
  project_id UUID NOT NULL,
  group_id UUID NOT NULL,
  student_id UUID NOT NULL,
  score NUMERIC(8,2) NOT NULL CHECK (score >= 0),
  feedback TEXT CHECK (feedback IS NULL OR char_length(feedback) <= 2000),
  graded_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (submission_id, student_id),
  FOREIGN KEY (submission_id, project_id, group_id)
    REFERENCES public.group_project_submissions(id, project_id, group_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, project_id, student_id)
    REFERENCES public.project_group_members(group_id, project_id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_group_project_scores_student ON public.group_project_individual_scores(student_id, graded_at DESC);

CREATE OR REPLACE FUNCTION public.group_project_scope_access(
  p_project_id UUID,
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
    FROM public.group_projects gp
    JOIN public.batches b ON b.id = gp.batch_id AND b.course_id = gp.course_id AND b.status = 'ACTIVE'
    JOIN public.batch_organizations bo ON bo.batch_id = b.id
    WHERE gp.id = p_project_id
      AND public.has_permission(p_permission, bo.organization_id, p_user_id)
      AND (gp.status <> 'DRAFT' OR NOT EXISTS (
        SELECT 1 FROM public.project_group_members draft_member
        WHERE draft_member.project_id = gp.id AND draft_member.user_id = p_user_id
      ))
      AND (
        public.is_super_admin(p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p_user_id AND ur.is_active AND r.code = 'ADMIN'
            AND (ur.organization_id IS NULL OR ur.organization_id = bo.organization_id)
        )
        OR public.is_org_coordinator(bo.organization_id, p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.teacher_assignments ta
          WHERE ta.batch_id = b.id AND ta.course_id = gp.course_id
            AND ta.teacher_id = p_user_id AND ta.is_active
        )
        OR EXISTS (
          SELECT 1 FROM public.project_groups pg
          JOIN public.project_group_members gm ON gm.group_id = pg.id AND gm.project_id = pg.project_id
          JOIN public.enrollments e ON e.student_id = gm.user_id AND e.batch_id = b.id AND e.course_id = gp.course_id
          WHERE pg.project_id = gp.id AND gm.user_id = p_user_id
            AND e.organization_id = bo.organization_id AND e.status = 'ACTIVE'
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.group_project_group_access(
  p_group_id UUID,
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
    FROM public.project_groups pg
    JOIN public.group_projects gp ON gp.id = pg.project_id
    JOIN public.batches b ON b.id = gp.batch_id AND b.status = 'ACTIVE'
    JOIN public.batch_organizations bo ON bo.batch_id = b.id
    WHERE pg.id = p_group_id
      AND public.has_permission(p_permission, bo.organization_id, p_user_id)
      AND (gp.status <> 'DRAFT' OR NOT EXISTS (
        SELECT 1 FROM public.project_group_members draft_member
        WHERE draft_member.group_id = pg.id AND draft_member.project_id = gp.id AND draft_member.user_id = p_user_id
      ))
      AND (
        public.is_super_admin(p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p_user_id AND ur.is_active AND r.code = 'ADMIN'
            AND (ur.organization_id IS NULL OR ur.organization_id = bo.organization_id)
        )
        OR public.is_org_coordinator(bo.organization_id, p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.teacher_assignments ta
          WHERE ta.batch_id = b.id AND ta.course_id = gp.course_id
            AND ta.teacher_id = p_user_id AND ta.is_active
        )
        OR EXISTS (
          SELECT 1 FROM public.project_group_members gm
          JOIN public.enrollments e ON e.student_id = gm.user_id AND e.batch_id = b.id AND e.course_id = gp.course_id
          WHERE gm.group_id = pg.id AND gm.project_id = gp.id AND gm.user_id = p_user_id
            AND e.organization_id = bo.organization_id AND e.status = 'ACTIVE'
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.group_project_create_scope(
  p_batch_id UUID,
  p_course_id UUID,
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.batches b
    JOIN public.batch_organizations bo ON bo.batch_id = b.id
    WHERE b.id = p_batch_id AND b.course_id = p_course_id AND b.status = 'ACTIVE'
      AND public.has_permission('group_projects.manage', bo.organization_id, p_user_id)
      AND (
        public.is_super_admin(p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
          WHERE ur.user_id = p_user_id AND ur.is_active AND r.code = 'ADMIN'
            AND (ur.organization_id IS NULL OR ur.organization_id = bo.organization_id)
        )
        OR public.is_org_coordinator(bo.organization_id, p_user_id)
        OR EXISTS (
          SELECT 1 FROM public.teacher_assignments ta
          WHERE ta.batch_id = b.id AND ta.course_id = b.course_id
            AND ta.teacher_id = p_user_id AND ta.is_active
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.group_project_member_enrollment_scope(
  p_group_id UUID,
  p_student_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_groups pg
    JOIN public.group_projects gp ON gp.id = pg.project_id
    JOIN public.enrollments e ON e.batch_id = gp.batch_id AND e.course_id = gp.course_id
      AND e.student_id = p_student_id AND e.status = 'ACTIVE'
    JOIN public.batch_organizations bo ON bo.batch_id = e.batch_id AND bo.organization_id = e.organization_id
    WHERE pg.id = p_group_id
      AND NOT EXISTS (
        SELECT 1 FROM public.project_group_members gm
        JOIN public.enrollments existing ON existing.batch_id = gp.batch_id
          AND existing.course_id = gp.course_id AND existing.student_id = gm.user_id AND existing.status = 'ACTIVE'
        WHERE gm.group_id = pg.id AND existing.organization_id <> e.organization_id
      )
      AND (SELECT count(*) FROM public.project_group_members members WHERE members.group_id = pg.id) < gp.group_size
  );
$$;

CREATE OR REPLACE FUNCTION public.guard_group_project_workflow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_project public.group_projects%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'group_projects' THEN
    IF TG_OP = 'UPDATE' THEN
      IF NEW.course_id IS DISTINCT FROM OLD.course_id OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
         OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Group project academic scope and creator are immutable';
      END IF;
      NEW.updated_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'project_groups' THEN
    IF TG_OP = 'UPDATE' AND (
      NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
      OR NEW.course_id IS DISTINCT FROM OLD.course_id OR NEW.leader_user_id IS DISTINCT FROM OLD.leader_user_id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Project group scope and designated leader are immutable';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'project_group_members' AND TG_OP IN ('INSERT', 'UPDATE') THEN
    IF (NEW.membership_role = 'LEADER') <> (NEW.user_id = (SELECT leader_user_id FROM public.project_groups WHERE id = NEW.group_id)) THEN
      RAISE EXCEPTION 'Group leader role must match the designated group leader';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'project_tasks' THEN
    IF TG_OP = 'UPDATE' THEN
      IF NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.group_id IS DISTINCT FROM OLD.group_id
         OR NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.course_id IS DISTINCT FROM OLD.course_id
         OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to OR NEW.created_by IS DISTINCT FROM OLD.created_by
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Task scope, assignee and creator are immutable';
      END IF;
      NEW.updated_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'group_project_submissions' THEN
    SELECT * INTO v_project FROM public.group_projects WHERE id = NEW.project_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Group project does not exist'; END IF;
    IF TG_OP = 'INSERT' THEN
      IF v_actor IS NOT NULL AND (NEW.submitted_by <> v_actor OR NEW.status <> 'SUBMITTED'
         OR NEW.score IS NOT NULL OR NEW.graded_by IS NOT NULL OR NEW.graded_at IS NOT NULL) THEN
        RAISE EXCEPTION 'New group submissions must be ungraded and owned by the submitting member';
      END IF;
      IF v_actor IS NOT NULL AND NOT v_project.allow_late_submission AND v_project.due_at < NOW() THEN
        RAISE EXCEPTION 'Group project submission deadline has passed';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.group_id IS DISTINCT FROM OLD.group_id
       OR NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.course_id IS DISTINCT FROM OLD.course_id THEN
      RAISE EXCEPTION 'Submission academic scope is immutable';
    END IF;
    IF v_actor IS NULL THEN RETURN NEW; END IF;
    IF public.group_project_group_access(OLD.group_id, 'group_projects.grade', v_actor) THEN
      IF OLD.status <> 'SUBMITTED' THEN
        RAISE EXCEPTION 'Only submissions awaiting review may be graded or returned';
      END IF;
      NEW.graded_by := v_actor;
      NEW.graded_at := NOW();
      IF NEW.submitted_by IS DISTINCT FROM OLD.submitted_by OR NEW.summary IS DISTINCT FROM OLD.summary
         OR NEW.artifact_url IS DISTINCT FROM OLD.artifact_url OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
         OR NEW.status NOT IN ('GRADED', 'REVISION_REQUESTED')
         OR (NEW.status = 'GRADED' AND NEW.score IS NULL) OR (NEW.status = 'REVISION_REQUESTED' AND NEW.score IS NOT NULL)
         OR (NEW.score IS NOT NULL AND NEW.score > v_project.max_marks) THEN
        RAISE EXCEPTION 'Reviewer may only grade or request a revision for the submitted work';
      END IF;
      IF NEW.status = 'REVISION_REQUESTED' THEN
        DELETE FROM public.group_project_individual_scores WHERE submission_id = OLD.id;
      END IF;
      RETURN NEW;
    END IF;
    IF OLD.status = 'REVISION_REQUESTED'
       AND public.group_project_group_access(OLD.group_id, 'group_projects.contribute', v_actor)
       AND NEW.submitted_by = v_actor AND NEW.status = 'SUBMITTED'
       AND NEW.score IS NULL AND NEW.feedback IS NULL AND NEW.graded_by IS NULL AND NEW.graded_at IS NULL THEN
      IF NOT v_project.allow_late_submission AND v_project.due_at < NOW() THEN
        RAISE EXCEPTION 'Group project submission deadline has passed';
      END IF;
      DELETE FROM public.group_project_individual_scores WHERE submission_id = OLD.id;
      NEW.submitted_at := NOW();
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Submission update is outside the grading workflow';
  END IF;

  IF TG_TABLE_NAME = 'group_project_individual_scores' THEN
    SELECT gp.* INTO v_project FROM public.group_projects gp WHERE gp.id = NEW.project_id;
    IF NOT FOUND OR NOT v_project.individual_marks OR NEW.score > v_project.max_marks THEN
      RAISE EXCEPTION 'Individual score is not allowed or exceeds the project maximum';
    END IF;
    IF v_actor IS NOT NULL AND NOT public.group_project_group_access(NEW.group_id, 'group_projects.grade', v_actor) THEN
      RAISE EXCEPTION 'Only an authorized project grader may record individual marks';
    END IF;
    IF v_actor IS NOT NULL THEN
      NEW.graded_by := v_actor;
      NEW.graded_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.group_project_scope_access(UUID, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.group_project_group_access(UUID, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.group_project_create_scope(UUID, UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.group_project_member_enrollment_scope(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_group_project_workflow() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.group_project_scope_access(UUID, TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.group_project_group_access(UUID, TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.group_project_create_scope(UUID, UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.group_project_member_enrollment_scope(UUID, UUID) TO authenticated, service_role;

CREATE TRIGGER trg_guard_group_project_workflow
  BEFORE UPDATE ON public.group_projects
  FOR EACH ROW EXECUTE FUNCTION public.guard_group_project_workflow();
CREATE TRIGGER trg_guard_project_group_members
  BEFORE INSERT OR UPDATE ON public.project_group_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_group_project_workflow();
CREATE TRIGGER trg_guard_project_groups
  BEFORE UPDATE ON public.project_groups
  FOR EACH ROW EXECUTE FUNCTION public.guard_group_project_workflow();
CREATE TRIGGER trg_guard_project_tasks
  BEFORE UPDATE ON public.project_tasks
  FOR EACH ROW EXECUTE FUNCTION public.guard_group_project_workflow();
CREATE TRIGGER trg_guard_group_project_submissions
  BEFORE INSERT OR UPDATE ON public.group_project_submissions
  FOR EACH ROW EXECUTE FUNCTION public.guard_group_project_workflow();
CREATE TRIGGER trg_guard_group_project_individual_scores
  BEFORE INSERT OR UPDATE ON public.group_project_individual_scores
  FOR EACH ROW EXECUTE FUNCTION public.guard_group_project_workflow();

ALTER TABLE public.group_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_project_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_project_individual_scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "group_projects_read_scoped" ON public.group_projects
  FOR SELECT TO authenticated
  USING (public.group_project_scope_access(id, 'group_projects.view'));
CREATE POLICY "group_projects_create_scoped" ON public.group_projects
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.group_project_create_scope(batch_id, course_id));
CREATE POLICY "group_projects_update_scoped" ON public.group_projects
  FOR UPDATE TO authenticated
  USING (public.group_project_scope_access(id, 'group_projects.manage'))
  WITH CHECK (public.group_project_scope_access(id, 'group_projects.manage'));

CREATE POLICY "project_groups_read_scoped" ON public.project_groups
  FOR SELECT TO authenticated
  USING (public.group_project_group_access(id, 'group_projects.view'));
CREATE POLICY "project_groups_create_scoped" ON public.project_groups
  FOR INSERT TO authenticated
  WITH CHECK (public.group_project_scope_access(project_id, 'group_projects.manage'));
CREATE POLICY "project_groups_update_scoped" ON public.project_groups
  FOR UPDATE TO authenticated
  USING (public.group_project_scope_access(project_id, 'group_projects.manage'))
  WITH CHECK (public.group_project_scope_access(project_id, 'group_projects.manage'));

CREATE POLICY "project_group_members_read_scoped" ON public.project_group_members
  FOR SELECT TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.view'));
CREATE POLICY "project_group_members_manage_scoped" ON public.project_group_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.group_project_scope_access(project_id, 'group_projects.manage')
    AND public.group_project_member_enrollment_scope(group_id, user_id)
  );
CREATE POLICY "project_tasks_read_group" ON public.project_tasks
  FOR SELECT TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.view'));
CREATE POLICY "project_tasks_create_group" ON public.project_tasks
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND (public.group_project_scope_access(project_id, 'group_projects.manage')
      OR public.group_project_group_access(group_id, 'group_projects.contribute'))
  );
CREATE POLICY "project_tasks_update_group" ON public.project_tasks
  FOR UPDATE TO authenticated
  USING (public.group_project_scope_access(project_id, 'group_projects.manage')
    OR (assigned_to = auth.uid() AND public.group_project_group_access(group_id, 'group_projects.contribute')))
  WITH CHECK (public.group_project_scope_access(project_id, 'group_projects.manage')
    OR (assigned_to = auth.uid() AND public.group_project_group_access(group_id, 'group_projects.contribute')));
CREATE POLICY "project_tasks_delete_managers" ON public.project_tasks
  FOR DELETE TO authenticated
  USING (public.group_project_scope_access(project_id, 'group_projects.manage'));

CREATE POLICY "project_resources_read_group" ON public.project_resources
  FOR SELECT TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.view'));
CREATE POLICY "project_resources_create_group" ON public.project_resources
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND (
    public.group_project_scope_access(project_id, 'group_projects.manage')
    OR public.group_project_group_access(group_id, 'group_projects.contribute')));
CREATE POLICY "project_resources_delete_managers" ON public.project_resources
  FOR DELETE TO authenticated
  USING (public.group_project_scope_access(project_id, 'group_projects.manage'));

CREATE POLICY "project_contributions_read_group" ON public.project_contributions
  FOR SELECT TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.view'));
CREATE POLICY "project_contributions_create_member" ON public.project_contributions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.group_project_group_access(group_id, 'group_projects.contribute'));

CREATE POLICY "group_project_submissions_read_group" ON public.group_project_submissions
  FOR SELECT TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.view'));
CREATE POLICY "group_project_submissions_create_member" ON public.group_project_submissions
  FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = auth.uid() AND status = 'SUBMITTED'
    AND public.group_project_group_access(group_id, 'group_projects.contribute')
  );
CREATE POLICY "group_project_submissions_update_reviewer_or_revision" ON public.group_project_submissions
  FOR UPDATE TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.grade')
    OR (status = 'REVISION_REQUESTED' AND public.group_project_group_access(group_id, 'group_projects.contribute')))
  WITH CHECK (public.group_project_group_access(group_id, 'group_projects.grade')
    OR (status = 'SUBMITTED' AND submitted_by = auth.uid()
      AND public.group_project_group_access(group_id, 'group_projects.contribute')));

CREATE POLICY "group_project_scores_read_owner_or_grader" ON public.group_project_individual_scores
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.group_project_group_access(group_id, 'group_projects.grade'));
CREATE POLICY "group_project_scores_grade_scoped" ON public.group_project_individual_scores
  FOR INSERT TO authenticated
  WITH CHECK (graded_by = auth.uid() AND public.group_project_group_access(group_id, 'group_projects.grade'));
CREATE POLICY "group_project_scores_update_scoped" ON public.group_project_individual_scores
  FOR UPDATE TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.grade'))
  WITH CHECK (graded_by = auth.uid() AND public.group_project_group_access(group_id, 'group_projects.grade'));
CREATE POLICY "group_project_scores_delete_scoped" ON public.group_project_individual_scores
  FOR DELETE TO authenticated
  USING (public.group_project_group_access(group_id, 'group_projects.grade'));

INSERT INTO public.permissions (key, category, description, is_security_sensitive)
VALUES
  ('group_projects.view', 'Group Projects', 'View group projects and collaboration records in authorized course and organization scope', FALSE),
  ('group_projects.manage', 'Group Projects', 'Create and manage projects and team allocation in authorized scope', TRUE),
  ('group_projects.grade', 'Group Projects', 'Grade group submissions and record individual marks in assigned scope', TRUE),
  ('group_projects.contribute', 'Group Projects', 'Contribute to assigned group work and submit project deliverables', FALSE)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.key IN ('group_projects.view', 'group_projects.manage', 'group_projects.grade')
WHERE r.code IN ('ADMIN', 'TEACHER')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.key = 'group_projects.view'
WHERE r.code = 'ORGANIZATION_COORDINATOR'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
  ON p.key IN ('group_projects.view', 'group_projects.contribute')
WHERE r.code = 'STUDENT'
ON CONFLICT DO NOTHING;
