-- Gate C minimum persistent Hint/Retry candidate.
-- Unnumbered, isolated-only, and conditional on askwise-assignments.sql.
-- Formal migration tables are intentionally untouched.
BEGIN;

DO $candidate_guard$
DECLARE
  v_ledger_count integer;
  v_last_migration text;
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_askwise_hints_candidate', true) IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_HINTS_CANDIDATE_REQUIRES_DISPOSABLE_PG_CLUSTER';
  END IF;

  IF to_regclass('canonical_migrations.applied') IS NULL THEN
    RAISE EXCEPTION 'CANONICAL_MIGRATION_LEDGER_MISSING';
  END IF;
  SELECT count(*), max(migration_name)
    INTO v_ledger_count, v_last_migration
    FROM canonical_migrations.applied;
  IF v_ledger_count <> 37
     OR v_last_migration <> '0037_scoped_public_id_projection_read_audit.sql' THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_HINTS_REQUIRES_EXACT_0001_0037_BASELINE';
  END IF;

  -- This candidate must follow askwise-assignments.sql and reuse its
  -- canonical attempt/version tables and existing student-only scope API.
  IF to_regclass('academy.askwise_assignment') IS NULL
     OR to_regclass('academy.askwise_attempt') IS NULL
     OR to_regclass('academy.askwise_exercise_version') IS NULL
     OR to_regprocedure('academy.read_askwise_assignment(uuid)') IS NULL
     OR to_regprocedure('academy.reject_append_only_change()') IS NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_HINTS_REQUIRES_ASKWISE_ASSIGNMENTS_CANDIDATE';
  END IF;
  IF to_regclass('academy.askwise_hint') IS NOT NULL
     OR to_regprocedure('academy.read_askwise_hint_basis(uuid)') IS NOT NULL
     OR to_regprocedure('academy.record_askwise_hint(uuid,uuid,integer,integer,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_HINTS_OBJECTS_ALREADY_PRESENT';
  END IF;
END
$candidate_guard$;

-- The rubric contract is deliberately narrow and matches the existing
-- application candidate: no free-form or nested rubric is hint-eligible.
CREATE FUNCTION academy.askwise_valid_historical_topic_rubric(p_rubric jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE SECURITY DEFINER
SET search_path = pg_catalog
RETURN coalesce(
  jsonb_typeof(p_rubric)='object'
  AND p_rubric->>'kind'='historical-topic'
  AND p_rubric->>'exercise' IN ('ELLIPSE_VIETA','POLITICS_CONCEPT_COMPARISON')
  AND p_rubric = jsonb_build_object('kind','historical-topic','exercise',p_rubric->>'exercise'),
  false);

-- Exactly one immutable H1-H5 event belongs to an independently submitted
-- attempt. H0 is represented by no row.
CREATE TABLE academy.askwise_hint (
  hint_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(hint_id)),
  attempt_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  exercise_version_id uuid NOT NULL,
  previous_level integer NOT NULL CHECK (previous_level BETWEEN 0 AND 5),
  hint_level integer NOT NULL CHECK (hint_level BETWEEN 1 AND 5),
  hint_text text NOT NULL CHECK (length(btrim(hint_text)) BETWEEN 1 AND 4000),
  recorded_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (attempt_id, assignment_id, exercise_version_id)
    REFERENCES academy.askwise_attempt(attempt_id, assignment_id, exercise_version_id),
  UNIQUE (attempt_id)
);

CREATE INDEX askwise_hint_assignment_idx
  ON academy.askwise_hint(assignment_id, recorded_at DESC);

CREATE TRIGGER askwise_hint_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_hint
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();

CREATE FUNCTION academy.read_askwise_hint_basis(p_attempt_id uuid)
RETURNS TABLE(
  assignment_id uuid,
  exercise text,
  response text,
  previous_level integer,
  existing_level integer,
  existing_hint text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_assignment_id uuid;
  v_scope record;
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_latest academy.askwise_attempt%ROWTYPE;
  v_version academy.askwise_exercise_version%ROWTYPE;
  v_hint academy.askwise_hint%ROWTYPE;
  v_rubric jsonb;
  v_exercise text;
  v_previous_level integer := 0;
  v_scope_authorized boolean := false;
  v_allowed boolean := false;
  v_reason text := 'HINT_BASIS_DENIED';
BEGIN
  -- Resolve the assignment from the attempt, then re-run the existing
  -- student-only assignment projection for every request. This avoids a
  -- stale hint replay or a role change bypassing assignment authorization.
  SELECT a.assignment_id INTO v_assignment_id
    FROM academy.askwise_attempt a
    WHERE a.attempt_id=p_attempt_id;
  IF FOUND THEN
    SELECT * INTO v_scope
      FROM academy.read_askwise_assignment(v_assignment_id);
    v_scope_authorized := FOUND;
  END IF;

  IF v_scope_authorized THEN
    SELECT * INTO v_attempt
      FROM academy.askwise_attempt a
      WHERE a.attempt_id=p_attempt_id
        AND a.assignment_id=v_assignment_id
        AND a.status='SUBMITTED';
    SELECT * INTO v_latest
      FROM academy.askwise_attempt a
      WHERE a.assignment_id=v_assignment_id AND a.status='SUBMITTED'
      ORDER BY a.submitted_at DESC,a.attempt_id DESC
      LIMIT 1;

    IF v_attempt.attempt_id IS NOT NULL
       AND v_latest.attempt_id=v_attempt.attempt_id THEN
      SELECT * INTO v_version
        FROM academy.askwise_exercise_version v
        WHERE v.exercise_version_id=v_attempt.exercise_version_id;
      v_rubric := v_version.prompt_payload->'rubric';
      v_exercise := v_rubric->>'exercise';
      SELECT * INTO v_hint
        FROM academy.askwise_hint h
        WHERE h.attempt_id=v_attempt.attempt_id;
      SELECT h.hint_level INTO v_previous_level
        FROM academy.askwise_hint h
        JOIN academy.askwise_attempt previous_attempt
          ON previous_attempt.attempt_id=h.attempt_id
        WHERE previous_attempt.assignment_id=v_assignment_id
          AND (previous_attempt.submitted_at,previous_attempt.attempt_id)
                < (v_attempt.submitted_at,v_attempt.attempt_id)
        ORDER BY previous_attempt.submitted_at DESC,previous_attempt.attempt_id DESC
        LIMIT 1;
      v_previous_level := coalesce(v_previous_level,0);
      v_allowed := academy.askwise_valid_historical_topic_rubric(v_rubric)
        AND jsonb_typeof(v_attempt.answer_payload)='object'
        AND length(btrim(v_attempt.answer_payload->>'response')) BETWEEN 1 AND 5000;
      IF NOT v_allowed THEN
        v_reason := 'HISTORICAL_TOPIC_RUBRIC_OR_RESPONSE_DENIED';
      ELSE
        v_reason := 'STUDENT_LATEST_ATTEMPT_HINT_BASIS_ALLOW';
      END IF;
    ELSE
      v_reason := 'ATTEMPT_NOT_CURRENT_LATEST';
    END IF;
  ELSE
    v_reason := 'STUDENT_ASSIGNMENT_SCOPE_DENIED';
  END IF;

  PERFORM audit.record_access_event('READ','ASKWISE_HINT_BASIS',p_attempt_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,v_reason);
  IF v_allowed THEN
    RETURN QUERY SELECT v_assignment_id,v_exercise,v_attempt.answer_payload->>'response',
      v_previous_level,
      CASE WHEN v_hint.hint_id IS NULL THEN NULL::integer ELSE v_hint.hint_level END,
      CASE WHEN v_hint.hint_id IS NULL THEN NULL::text ELSE v_hint.hint_text END;
  END IF;
END
$fn$;

CREATE FUNCTION academy.record_askwise_hint(
  p_hint_id uuid,
  p_attempt_id uuid,
  p_expected_previous_level integer,
  p_hint_level integer,
  p_hint_text text
) RETURNS TABLE(
  outcome text,
  hint_level integer,
  hint_text text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_assignment_id uuid;
  v_scope record;
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_latest academy.askwise_attempt%ROWTYPE;
  v_version academy.askwise_exercise_version%ROWTYPE;
  v_existing academy.askwise_hint%ROWTYPE;
  v_rubric jsonb;
  v_previous_level integer := 0;
  v_next_level integer;
  v_scope_authorized boolean := false;
  v_allowed boolean := false;
  v_reason text := 'HINT_RECORD_DENIED';
BEGIN
  SELECT a.assignment_id INTO v_assignment_id
    FROM academy.askwise_attempt a
    WHERE a.attempt_id=p_attempt_id;
  IF FOUND THEN
    -- Authorization is intentionally repeated on the write path, not
    -- inherited from a prior basis read.
    SELECT * INTO v_scope
      FROM academy.read_askwise_assignment(v_assignment_id);
    v_scope_authorized := FOUND;
  END IF;
  IF NOT v_scope_authorized THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
      'STUDENT_ASSIGNMENT_SCOPE_DENIED');
    RETURN QUERY SELECT 'DENIED',NULL::integer,NULL::text;
    RETURN;
  END IF;

  -- Serialize hint progression per Canonical assignment. The latest-attempt
  -- check below is repeated after this lock and is therefore atomic with the
  -- one-row insert.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('academy.askwise.hint.'||v_assignment_id::text,0));

  -- The assignment authorization may have been revoked while waiting for
  -- the same lock used by submission. Re-run the existing scoped read API
  -- after the wait; never return REPLAY or record on stale authorization.
  SELECT * INTO v_scope
    FROM academy.read_askwise_assignment(v_assignment_id);
  IF NOT FOUND THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
      'STUDENT_ASSIGNMENT_SCOPE_REVOKED_AFTER_LOCK');
    RETURN QUERY SELECT 'DENIED',NULL::integer,NULL::text;
    RETURN;
  END IF;
  IF v_scope.assignment_id IS DISTINCT FROM v_assignment_id THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
      'STUDENT_ASSIGNMENT_SCOPE_REVOKED_AFTER_LOCK');
    RETURN QUERY SELECT 'DENIED',NULL::integer,NULL::text;
    RETURN;
  END IF;

  SELECT * INTO v_attempt
    FROM academy.askwise_attempt a
    WHERE a.attempt_id=p_attempt_id
      AND a.assignment_id=v_assignment_id
      AND a.status='SUBMITTED';
  SELECT * INTO v_latest
    FROM academy.askwise_attempt a
    WHERE a.assignment_id=v_assignment_id AND a.status='SUBMITTED'
    ORDER BY a.submitted_at DESC,a.attempt_id DESC
    LIMIT 1;
  IF v_attempt.attempt_id IS NULL OR v_latest.attempt_id<>v_attempt.attempt_id THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
      'ATTEMPT_NOT_CURRENT_LATEST');
    RETURN QUERY SELECT 'DENIED',NULL::integer,NULL::text;
    RETURN;
  END IF;

  IF p_hint_level=0 THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,'H0_NOT_PERSISTED');
    RETURN QUERY SELECT 'DENIED',NULL::integer,NULL::text;
    RETURN;
  END IF;

  SELECT * INTO v_version
    FROM academy.askwise_exercise_version v
    WHERE v.exercise_version_id=v_attempt.exercise_version_id;
  v_rubric := v_version.prompt_payload->'rubric';
  SELECT h.hint_level INTO v_previous_level
    FROM academy.askwise_hint h
    JOIN academy.askwise_attempt previous_attempt
      ON previous_attempt.attempt_id=h.attempt_id
    WHERE previous_attempt.assignment_id=v_assignment_id
      AND (previous_attempt.submitted_at,previous_attempt.attempt_id)
            < (v_attempt.submitted_at,v_attempt.attempt_id)
    ORDER BY previous_attempt.submitted_at DESC,previous_attempt.attempt_id DESC
    LIMIT 1;
  v_previous_level := coalesce(v_previous_level,0);

  SELECT * INTO v_existing
    FROM academy.askwise_hint h
    WHERE h.attempt_id=p_attempt_id;
  IF FOUND THEN
    IF v_existing.hint_id=p_hint_id
       AND v_existing.previous_level=p_expected_previous_level
       AND v_existing.hint_level=p_hint_level
       AND v_existing.hint_text=p_hint_text THEN
      PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_existing.hint_level,v_existing.hint_text;
    ELSE
      PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
        'IMMUTABLE_ATTEMPT_HINT_CONFLICT');
      RETURN QUERY SELECT 'CONFLICT',NULL::integer,NULL::text;
    END IF;
    RETURN;
  END IF;

  IF coalesce(core.is_uuid_v7(p_hint_id),false) IS NOT TRUE
     OR coalesce(core.is_uuid_v7(p_attempt_id),false) IS NOT TRUE
     OR p_expected_previous_level IS NULL
     OR p_expected_previous_level NOT BETWEEN 0 AND 5
     OR p_hint_level IS NULL
     OR p_hint_level NOT BETWEEN 1 AND 5
     OR p_hint_text IS NULL
     OR length(btrim(p_hint_text)) NOT BETWEEN 1 AND 4000
     OR NOT academy.askwise_valid_historical_topic_rubric(v_rubric)
     OR jsonb_typeof(v_attempt.answer_payload)<>'object'
     OR v_attempt.answer_payload->>'response' IS NULL
     OR length(btrim(v_attempt.answer_payload->>'response')) NOT BETWEEN 1 AND 5000 THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
      'HISTORICAL_TOPIC_RUBRIC_OR_INPUT_DENIED');
    RETURN QUERY SELECT 'DENIED',NULL::integer,NULL::text;
    RETURN;
  END IF;

  v_next_level := least(v_previous_level+1,5);
  IF p_expected_previous_level<>v_previous_level OR p_hint_level<>v_next_level THEN
    PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
      'HINT_PROGRESSION_OR_EXPECTED_PREVIOUS_CONFLICT');
    RETURN QUERY SELECT 'CONFLICT',NULL::integer,NULL::text;
    RETURN;
  END IF;

  INSERT INTO academy.askwise_hint(
    hint_id,attempt_id,assignment_id,exercise_version_id,previous_level,hint_level,
    hint_text,recorded_by_principal_id)
  VALUES(p_hint_id,p_attempt_id,v_assignment_id,v_attempt.exercise_version_id,
    v_previous_level,p_hint_level,p_hint_text,auth.current_principal_id());
  PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,true,'HINT_RECORDED');
  RETURN QUERY SELECT 'RECORDED',p_hint_level,p_hint_text;
EXCEPTION WHEN unique_violation THEN
  PERFORM audit.record_write_decision('RECORD','ASKWISE_HINT',p_hint_id,false,
    'IMMUTABLE_HINT_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',NULL::integer,NULL::text;
END
$fn$;

ALTER TABLE academy.askwise_hint ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_hint FORCE ROW LEVEL SECURITY;
CREATE POLICY askwise_hint_no_direct_access
  ON academy.askwise_hint FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);

REVOKE ALL ON academy.askwise_hint
  FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION academy.askwise_valid_historical_topic_rubric(jsonb),
  academy.read_askwise_hint_basis(uuid),
  academy.record_askwise_hint(uuid,uuid,integer,integer,text)
FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT EXECUTE ON FUNCTION academy.read_askwise_hint_basis(uuid),
  academy.record_askwise_hint(uuid,uuid,integer,integer,text)
TO phoenix_canonical_app;

COMMIT;
