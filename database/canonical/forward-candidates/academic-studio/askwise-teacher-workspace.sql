-- Gate C forward candidate: bounded teacher ASKWISE workspace reads.
-- Unnumbered and isolated-only. Formal migrations and ASKWISE tables remain
-- untouched; this candidate is conditional on the existing assignments schema.
BEGIN;

DO $candidate_guard$
DECLARE
  v_ledger_count integer;
  v_last_migration text;
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_askwise_teacher_workspace_candidate', true)
          IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_TEACHER_WORKSPACE_REQUIRES_DISPOSABLE_PG_CLUSTER';
  END IF;

  IF to_regclass('canonical_migrations.applied') IS NULL THEN
    RAISE EXCEPTION 'CANONICAL_MIGRATION_LEDGER_MISSING';
  END IF;
  SELECT count(*), max(migration_name)
    INTO v_ledger_count, v_last_migration
    FROM canonical_migrations.applied;
  IF v_ledger_count <> 37
     OR v_last_migration <> '0037_scoped_public_id_projection_read_audit.sql' THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_TEACHER_WORKSPACE_REQUIRES_EXACT_0001_0037_BASELINE';
  END IF;

  -- This candidate follows askwise-assignments.sql. It reads the existing
  -- Canonical roster/consent records and never creates a parallel identity or
  -- workspace table.
  IF to_regnamespace('academy') IS NULL
     OR to_regclass('academy.askwise_assignment') IS NULL
     OR to_regclass('academy.askwise_attempt') IS NULL
     OR to_regclass('academy.askwise_exercise_version') IS NULL
     OR to_regclass('academy.askwise_review_publication') IS NULL
     OR to_regprocedure('learning.teacher_has_class_access(uuid,uuid)') IS NULL
     OR to_regprocedure('learning.has_learning_consent_for_subject(uuid,uuid)') IS NULL
     OR to_regprocedure('learning.current_staff_kind()') IS NULL
     OR to_regprocedure('academy.read_askwise_assignment(uuid)') IS NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_TEACHER_WORKSPACE_REQUIRES_ASKWISE_ASSIGNMENTS_CANDIDATE';
  END IF;

  IF to_regprocedure('academy.list_askwise_teacher_roster()') IS NOT NULL
     OR to_regprocedure('academy.list_askwise_teacher_work()') IS NOT NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_TEACHER_WORKSPACE_OBJECTS_ALREADY_PRESENT';
  END IF;
END
$candidate_guard$;

-- Human teacher STAFF sessions only. current_staff_kind() proves that the
-- live actor is an active Canonical teacher; the principal check excludes a
-- service principal linked to a person. Row predicates below re-check current
-- teacher assignment and current learning consent for every returned student.
CREATE FUNCTION academy.list_askwise_teacher_roster()
RETURNS TABLE(
  class_id uuid,
  class_label text,
  course_version_id uuid,
  enrollment_id uuid,
  student_name text,
  scheduling_candidate boolean
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_allowed boolean;
  v_count integer := 0;
BEGIN
  v_allowed := coalesce(
    auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND auth.current_family_id() IS NULL
    AND learning.current_staff_kind()='TEACHER'
    AND EXISTS (
      SELECT 1
      FROM auth.principals p
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.person_id IS NOT NULL
        AND p.principal_kind<>'SERVICE'
        AND p.status='ACTIVE'
    ), false);

  IF NOT v_allowed THEN
    PERFORM audit.record_access_event(
      'LIST','ASKWISE_TEACHER_ROSTER',NULL,'DENY',
      'TEACHER_STAFF_CONTEXT_DENIED');
    RETURN;
  END IF;

  RETURN QUERY
  SELECT c.class_id,
    c.class_code AS class_label,
    c.course_version_id,
    e.enrollment_id,
    person.display_name AS student_name,
    (c.capacity=1 AND ta.role='LEAD' AND NOT EXISTS (
      SELECT 1
      FROM learning.enrollment_class other_class
      JOIN learning.enrollment other_enrollment
        ON other_enrollment.enrollment_id=other_class.enrollment_id
       AND other_enrollment.status='ACTIVE'
      WHERE other_class.class_id=c.class_id
        AND other_class.status='ACTIVE'
        AND other_class.enrollment_id<>ec.enrollment_id
    )) AS scheduling_candidate
  FROM learning.teacher_assignment ta
  JOIN learning.class c
    ON c.class_id=ta.class_id
  JOIN learning.course_version cv
    ON cv.course_version_id=c.course_version_id
   AND cv.status='ACTIVE'
   AND cv.effective_from<=clock_timestamp()
   AND (cv.effective_until IS NULL OR cv.effective_until>clock_timestamp())
  JOIN learning.course course
    ON course.course_id=cv.course_id
   AND course.status='PUBLISHED'
  JOIN learning.enrollment_class ec
    ON ec.class_id=c.class_id
   AND ec.course_version_id=c.course_version_id
   AND ec.status='ACTIVE'
  JOIN learning.enrollment e
    ON e.enrollment_id=ec.enrollment_id
   AND e.family_id=ec.family_id
   AND e.student_person_id=ec.student_person_id
   AND e.course_version_id=ec.course_version_id
   AND e.status='ACTIVE'
  JOIN core.people person
    ON person.person_id=e.student_person_id
  WHERE ta.teacher_person_id=auth.current_actor_person_id()
    AND ta.status='ACTIVE'
    AND ta.revoked_at IS NULL
    AND ta.valid_from<=clock_timestamp()
    AND ta.valid_until>clock_timestamp()
    AND c.status IN ('OPEN','RUNNING')
    AND learning.has_learning_consent_for_subject(e.family_id,e.student_person_id)
    AND learning.teacher_has_class_access(c.class_id,e.student_person_id)
  ORDER BY c.class_code,c.class_id,person.display_name,e.enrollment_id
  LIMIT 100;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- The audit record contains only the bounded count, never a student or
  -- attempt identifier and never any private answer/content field.
  PERFORM audit.record_access_event(
    'LIST','ASKWISE_TEACHER_ROSTER',NULL,'ALLOW',
    'TEACHER_ROSTER_COUNT_'||v_count::text);
END
$fn$;

-- Return one latest submitted attempt per current assignment when that latest
-- attempt has not yet reached official publication. Raw answer_payload and all
-- review/suggestion content stay inside the SECURITY DEFINER query only.
CREATE FUNCTION academy.list_askwise_teacher_work()
RETURNS TABLE(
  attempt_id uuid,
  course_title text,
  exercise_title text,
  student_name text,
  submitted_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_allowed boolean;
  v_count integer := 0;
BEGIN
  v_allowed := coalesce(
    auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND auth.current_family_id() IS NULL
    AND learning.current_staff_kind()='TEACHER'
    AND EXISTS (
      SELECT 1
      FROM auth.principals p
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.person_id IS NOT NULL
        AND p.principal_kind<>'SERVICE'
        AND p.status='ACTIVE'
    ), false);

  IF NOT v_allowed THEN
    PERFORM audit.record_access_event(
      'LIST','ASKWISE_TEACHER_WORK',NULL,'DENY',
      'TEACHER_STAFF_CONTEXT_DENIED');
    RETURN;
  END IF;

  RETURN QUERY
  WITH latest_attempt AS (
    SELECT DISTINCT ON (a.assignment_id)
      attempt.attempt_id,
      attempt.assignment_id,
      attempt.exercise_version_id,
      attempt.family_id,
      attempt.student_person_id,
      attempt.submitted_at
    FROM academy.askwise_attempt attempt
    JOIN academy.askwise_assignment a
      ON a.assignment_id=attempt.assignment_id
     AND a.exercise_version_id=attempt.exercise_version_id
     AND a.family_id=attempt.family_id
     AND a.student_person_id=attempt.student_person_id
    WHERE a.status='PUBLISHED'
      AND attempt.status='SUBMITTED'
    ORDER BY a.assignment_id,attempt.submitted_at DESC,attempt.attempt_id DESC
  )
  SELECT latest.attempt_id,
    course.title AS course_title,
    version.title AS exercise_title,
    person.display_name AS student_name,
    latest.submitted_at
  FROM latest_attempt latest
  JOIN academy.askwise_assignment a
    ON a.assignment_id=latest.assignment_id
   AND a.exercise_version_id=latest.exercise_version_id
   AND a.family_id=latest.family_id
   AND a.student_person_id=latest.student_person_id
  JOIN academy.askwise_exercise_version version
    ON version.exercise_version_id=latest.exercise_version_id
   AND version.course_version_id=a.course_version_id
  JOIN learning.class c
    ON c.class_id=a.class_id
   AND c.course_version_id=a.course_version_id
  JOIN learning.course_version cv
    ON cv.course_version_id=a.course_version_id
   AND cv.status='ACTIVE'
   AND cv.effective_from<=clock_timestamp()
   AND (cv.effective_until IS NULL OR cv.effective_until>clock_timestamp())
  JOIN learning.course course
    ON course.course_id=cv.course_id
   AND course.status='PUBLISHED'
  JOIN learning.enrollment_class ec
    ON ec.enrollment_id=a.enrollment_id
   AND ec.class_id=a.class_id
   AND ec.family_id=a.family_id
   AND ec.student_person_id=a.student_person_id
   AND ec.course_version_id=a.course_version_id
   AND ec.status='ACTIVE'
  JOIN learning.enrollment e
    ON e.enrollment_id=a.enrollment_id
   AND e.family_id=a.family_id
   AND e.student_person_id=a.student_person_id
   AND e.course_version_id=a.course_version_id
   AND e.status='ACTIVE'
  JOIN core.people person
    ON person.person_id=a.student_person_id
  WHERE c.status IN ('OPEN','RUNNING')
    AND learning.has_learning_consent_for_subject(a.family_id,a.student_person_id)
    AND learning.teacher_has_class_access(c.class_id,a.student_person_id)
    AND NOT EXISTS (
      SELECT 1
      FROM academy.askwise_review_publication publication
      WHERE publication.attempt_id=latest.attempt_id
        AND publication.assignment_id=latest.assignment_id
        AND publication.exercise_version_id=latest.exercise_version_id
    )
  ORDER BY latest.submitted_at DESC,latest.attempt_id
  LIMIT 100;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- Only the bounded result count is placed in the audit reason; no private
  -- answer, rubric, suggestion, or student/attempt identifier is logged.
  PERFORM audit.record_access_event(
    'LIST','ASKWISE_TEACHER_WORK',NULL,'ALLOW',
    'TEACHER_WORK_COUNT_'||v_count::text);
END
$fn$;

-- Direct table access is not introduced by this read-only candidate. The two
-- narrow audited projections are the only application boundary and are
-- intentionally unavailable to reader/binder roles.
REVOKE EXECUTE ON FUNCTION academy.list_askwise_teacher_roster(),
  academy.list_askwise_teacher_work()
FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT EXECUTE ON FUNCTION academy.list_askwise_teacher_roster(),
  academy.list_askwise_teacher_work()
TO phoenix_canonical_app;

COMMIT;
