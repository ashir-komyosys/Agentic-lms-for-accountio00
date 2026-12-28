-- Transactional RPC for creating a group project and its balanced organization-scoped teams
-- in a single PostgreSQL transaction (satisfying DEFERRABLE INITIALLY DEFERRED leader FK).

BEGIN;

CREATE OR REPLACE FUNCTION public.create_group_project_with_teams(
  p_actor_user_id UUID,
  p_payload JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_project_id UUID;
  v_course_id UUID := (p_payload->>'courseId')::uuid;
  v_batch_id UUID := (p_payload->>'batchId')::uuid;
  v_team JSONB;
  v_group_id UUID;
  v_leader_id UUID;
  v_member_id UUID;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE insufficient_privilege;
  END IF;

  INSERT INTO public.group_projects (
    course_id, batch_id, created_by, title, instructions, due_at,
    max_marks, group_size, allow_late_submission, individual_marks, status
  ) VALUES (
    v_course_id,
    v_batch_id,
    p_actor_user_id,
    p_payload->>'title',
    p_payload->>'instructions',
    (p_payload->>'dueAt')::timestamptz,
    (p_payload->>'maxMarks')::numeric,
    (p_payload->>'groupSize')::smallint,
    COALESCE((p_payload->>'allowLateSubmission')::boolean, FALSE),
    COALESCE((p_payload->>'individualMarks')::boolean, FALSE),
    'PUBLISHED'
  )
  RETURNING id INTO v_project_id;

  FOR v_team IN SELECT value FROM jsonb_array_elements(p_payload->'teams') LOOP
    v_leader_id := (v_team->>'leaderUserId')::uuid;

    INSERT INTO public.project_groups (
      project_id, batch_id, course_id, name, leader_user_id
    ) VALUES (
      v_project_id, v_batch_id, v_course_id, v_team->>'name', v_leader_id
    )
    RETURNING id INTO v_group_id;

    FOR v_member_id IN SELECT (value)::uuid FROM jsonb_array_elements_text(v_team->'memberUserIds') LOOP
      INSERT INTO public.project_group_members (
        group_id, project_id, user_id, membership_role
      ) VALUES (
        v_group_id, v_project_id, v_member_id,
        CASE WHEN v_member_id = v_leader_id THEN 'LEADER' ELSE 'MEMBER' END
      );
    END LOOP;
  END LOOP;

  RETURN v_project_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_group_project_with_teams(UUID, JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_group_project_with_teams(UUID, JSONB) TO service_role;

COMMIT;
