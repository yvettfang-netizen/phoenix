-- Isolated read projection over Canonical assignments and official publications.
BEGIN;

DO $guard$
BEGIN
  IF current_database()<>'phoenix_canonical_dev'
    OR current_setting('phoenix.academic_student_feedback_candidate',true) IS DISTINCT FROM 'isolated'
    OR (SELECT count(*) FROM canonical_migrations.applied)<>37
    OR NOT EXISTS (SELECT FROM canonical_migrations.applied
      WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql')
    OR to_regprocedure('academy.read_askwise_assignment(uuid)') IS NULL
    OR to_regprocedure('academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text)') IS NULL THEN
    RAISE EXCEPTION 'ASKWISE_STUDENT_FEEDBACK_REQUIRES_ISOLATED_CANONICAL_0037';
  END IF;
END
$guard$;

CREATE FUNCTION academy.list_askwise_student_feedback(p_assignment uuid)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
BEGIN
  -- The existing assignment reader checks the current student's identity,
  -- active enrolment, class membership and ownership, and audits the decision.
  IF NOT EXISTS (SELECT FROM academy.read_askwise_assignment(p_assignment)) THEN
    RETURN NULL;
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg((jsonb_strip_nulls(jsonb_build_object(
      'attemptId',entry.attempt_id,'decision',entry.decision,'summary',entry.official_summary,
      'mistakeReason',entry.mistake_reason,'publishedAt',entry.published_at
    )) || CASE WHEN entry.points IS NOT NULL THEN jsonb_build_object(
      'score',jsonb_build_object('points',entry.points,'maxPoints',entry.max_points))
    ELSE '{}'::jsonb END) ORDER BY entry.published_at DESC,entry.attempt_id DESC),'[]'::jsonb)
    FROM (
      SELECT latest.* FROM (
        SELECT DISTINCT ON (p.attempt_id)
          p.attempt_id,p.published_at,r.decision,r.official_summary,r.mistake_reason,r.points,r.max_points
        FROM academy.askwise_review_publication p
        JOIN academy.askwise_official_review r USING (review_id,attempt_id,assignment_id,exercise_version_id)
        WHERE p.assignment_id=p_assignment
        ORDER BY p.attempt_id,p.published_at DESC,p.publication_id DESC
      ) latest
      ORDER BY latest.published_at DESC,latest.attempt_id DESC
      LIMIT 20
    ) entry
  );
END
$fn$;

CREATE FUNCTION academy.list_askwise_student_mistakes()
RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'assignmentId',item.assignment_id,'title',item.title,'version',item.version_no,
    'attemptId',item.attempt_id,'decision',item.decision,'summary',item.official_summary,
    'mistakeReason',item.mistake_reason,'publishedAt',item.published_at
  )) ORDER BY item.published_at DESC,item.assignment_id),'[]'::jsonb)
  FROM (
    SELECT a.assignment_id,a.title,a.version_no,reviewed.*
    FROM academy.list_askwise_student_assignments() a
    CROSS JOIN LATERAL (
      SELECT p.attempt_id,p.published_at,r.decision,r.official_summary,r.mistake_reason
      FROM academy.askwise_review_publication p
      JOIN academy.askwise_official_review r USING (review_id,attempt_id,assignment_id,exercise_version_id)
      JOIN academy.askwise_attempt attempt USING (attempt_id,assignment_id,exercise_version_id)
      WHERE p.assignment_id=a.assignment_id AND p.exercise_version_id=a.exercise_version_id
      ORDER BY attempt.submitted_at DESC,p.attempt_id DESC,p.published_at DESC,p.publication_id DESC
      LIMIT 1
    ) reviewed
    -- Assess the newest officially reviewed attempt first, then decide if it still needs work.
    WHERE reviewed.decision IN ('NEEDS_REVISION','INCORRECT')
    ORDER BY reviewed.published_at DESC,a.assignment_id
    LIMIT 20
  ) item
$fn$;

REVOKE ALL ON FUNCTION academy.list_askwise_student_feedback(uuid),academy.list_askwise_student_mistakes()
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT EXECUTE ON FUNCTION academy.list_askwise_student_feedback(uuid),academy.list_askwise_student_mistakes()
  TO phoenix_canonical_app;
COMMIT;
