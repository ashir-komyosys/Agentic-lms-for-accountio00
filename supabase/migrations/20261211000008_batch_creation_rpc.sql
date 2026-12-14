-- Atomic batch setup for the admin API.
CREATE OR REPLACE FUNCTION public.create_batch_with_allocations(
  p_course_id UUID,
  p_code TEXT,
  p_name TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_organization_ids UUID[],
  p_teacher_ids UUID[],
  p_created_by UUID
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch_id UUID;
  v_course_version_id UUID;
BEGIN
  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'INVALID_DATE_RANGE';
  END IF;
  IF COALESCE(cardinality(p_organization_ids), 0) = 0 THEN
    RAISE EXCEPTION 'ORGANIZATION_REQUIRED';
  END IF;
  IF COALESCE(cardinality(p_teacher_ids), 0) = 0 THEN
    RAISE EXCEPTION 'TEACHER_REQUIRED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM courses WHERE id = p_course_id AND status = 'PUBLISHED' AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'COURSE_NOT_PUBLISHED';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_organization_ids) AS requested(id)
    WHERE NOT EXISTS (SELECT 1 FROM organizations o WHERE o.id = requested.id AND o.status = 'ACTIVE' AND o.archived_at IS NULL)
  ) THEN
    RAISE EXCEPTION 'ORGANIZATION_NOT_ACTIVE';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_teacher_ids) AS requested(id)
    WHERE NOT EXISTS (SELECT 1 FROM user_profiles u WHERE u.id = requested.id AND u.primary_role_code = 'TEACHER' AND u.account_status = 'ACTIVE')
  ) THEN
    RAISE EXCEPTION 'TEACHER_NOT_ACTIVE';
  END IF;

  SELECT id INTO v_course_version_id FROM course_versions
  WHERE course_id = p_course_id AND is_current = TRUE ORDER BY version_number DESC LIMIT 1;

  INSERT INTO batches (course_id, course_version_id, code, name, is_multi_organization, start_date, end_date, status, created_by)
  VALUES (p_course_id, v_course_version_id, p_code, p_name, cardinality(p_organization_ids) > 1, p_start_date, p_end_date, 'PLANNED', p_created_by)
  RETURNING id INTO v_batch_id;

  INSERT INTO batch_organizations (batch_id, organization_id)
  SELECT v_batch_id, requested.id FROM unnest(p_organization_ids) AS requested(id);

  INSERT INTO teacher_assignments (batch_id, course_id, teacher_id, is_lead, assigned_by)
  SELECT v_batch_id, p_course_id, requested.id, requested.ordinality = 1, p_created_by
  FROM unnest(p_teacher_ids) WITH ORDINALITY AS requested(id, ordinality);

  RETURN v_batch_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_batch_with_allocations(UUID, TEXT, TEXT, DATE, DATE, UUID[], UUID[], UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_batch_with_allocations(UUID, TEXT, TEXT, DATE, DATE, UUID[], UUID[], UUID) TO service_role;
