-- Unnumbered isolated candidate. Media bytes stay in a private store keyed by
-- (attempt_id, sha256); Canonical stores only the immutable server-authored
-- reference inside academy.askwise_attempt.answer_payload.
BEGIN;

DO $candidate_guard$
DECLARE
  v_ledger_count integer;
  v_last_migration text;
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_attempt_media_candidate', true)
          IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'ACADEMIC_ATTEMPT_MEDIA_REQUIRES_DISPOSABLE_PG_CLUSTER';
  END IF;

  IF to_regclass('canonical_migrations.applied') IS NULL THEN
    RAISE EXCEPTION 'CANONICAL_MIGRATION_LEDGER_MISSING';
  END IF;
  SELECT count(*), max(migration_name)
    INTO v_ledger_count, v_last_migration
    FROM canonical_migrations.applied;
  IF v_ledger_count <> 37
     OR v_last_migration <> '0037_scoped_public_id_projection_read_audit.sql'
     OR NOT EXISTS (
       SELECT FROM canonical_migrations.applied
       WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql'
     ) THEN
    RAISE EXCEPTION 'ACADEMIC_ATTEMPT_MEDIA_REQUIRES_EXACT_CANONICAL_0037';
  END IF;

  IF to_regclass('academy.askwise_attempt') IS NULL
     OR to_regclass('academy.askwise_assignment') IS NULL
     OR to_regprocedure('academy.submit_askwise_attempt(uuid,uuid,uuid,uuid,jsonb,uuid)') IS NULL
     OR to_regprocedure('academy.read_askwise_assignment(uuid)') IS NULL
     OR to_regprocedure('auth.write_context_is_live()') IS NULL
     OR to_regprocedure('learning.current_staff_kind()') IS NULL
     OR to_regprocedure('learning.teacher_has_class_access(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ATTEMPT_MEDIA_REQUIRES_ASKWISE_ASSIGNMENTS_AND_LIVE_AUTH';
  END IF;

  IF to_regprocedure('academy.can_access_askwise_attempt_media_assignment(uuid)') IS NOT NULL
     OR to_regprocedure('academy.submit_askwise_attempt_media(uuid,uuid,uuid,uuid,text,text,text,integer,uuid)') IS NOT NULL
     OR to_regprocedure('academy.read_askwise_attempt_media(uuid)') IS NOT NULL
     OR to_regprocedure('academy.list_askwise_student_media(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'ACADEMY_ATTEMPT_MEDIA_OBJECTS_ALREADY_PRESENT';
  END IF;
END
$candidate_guard$;

-- This helper deliberately routes student authorization through the existing
-- current signed assignment projection. It is internal to the SECURITY DEFINER
-- functions below and is not granted to the application role.
CREATE FUNCTION academy.can_access_askwise_attempt_media_assignment(
  p_assignment_id uuid
) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
  SELECT coalesce(
    core.is_uuid_v7(p_assignment_id)
    AND auth.write_context_is_live()
    AND auth.current_channel()='STUDENT'
    AND auth.current_family_id() IS NULL
    AND EXISTS (
      SELECT FROM academy.read_askwise_assignment(p_assignment_id)
    ), false
  )
$fn$;

-- The wrapper validates only media-specific input and then delegates the
-- assignment, roster, version, request-id and replay authorization to the
-- existing signed submit function. In particular, it does not pre-query an
-- assignment or exercise version, so version existence is not a side channel.
CREATE FUNCTION academy.submit_askwise_attempt_media(
  p_attempt_id uuid,
  p_assignment_id uuid,
  p_exercise_version_id uuid,
  p_request_id uuid,
  p_response text,
  p_sha256 text,
  p_media_type text,
  p_byte_length integer,
  p_previous_attempt_id uuid DEFAULT NULL
) RETURNS TABLE(
  outcome text,
  attempt_id uuid,
  assignment_id uuid,
  exercise_version_id uuid,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_actor_valid boolean;
  v_input_valid boolean;
  saved record;
BEGIN
  -- Keep non-student and family callers on the same denied path before any
  -- media validation. The delegated function remains the authority for the
  -- assignment, roster and version checks.
  v_actor_valid := coalesce(
    auth.write_context_is_live()
    AND auth.current_channel()='STUDENT'
    AND auth.current_family_id() IS NULL
    AND EXISTS (
      SELECT 1
      FROM auth.principals p
      JOIN core.student_profiles s ON s.person_id=p.person_id
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.status='ACTIVE'
        AND s.person_id=auth.current_actor_person_id()
    ), false
  );
  IF NOT v_actor_valid THEN
    PERFORM audit.record_write_decision(
      'SUBMIT','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,false,
      'STUDENT_SELF_CONTEXT_DENIED'
    );
    RETURN QUERY SELECT 'DENIED'::text,NULL::uuid,NULL::uuid,NULL::uuid,'DENIED'::text;
    RETURN;
  END IF;

  v_input_valid := coalesce(
    core.is_uuid_v7(p_attempt_id)
    AND core.is_uuid_v7(p_assignment_id)
    AND core.is_uuid_v7(p_exercise_version_id)
    AND core.is_uuid_v7(p_request_id)
    AND (p_previous_attempt_id IS NULL OR core.is_uuid_v7(p_previous_attempt_id))
    AND p_response IS NOT NULL
    AND length(p_response) <= 5000
    AND p_sha256 IS NOT NULL
    AND p_sha256 ~ '^[a-f0-9]{64}$'
    AND p_media_type IN ('audio/wav','image/png','image/jpeg')
    AND p_byte_length BETWEEN 1 AND 8388608,
    false
  );
  IF NOT v_input_valid THEN
    PERFORM audit.record_write_decision(
      'SUBMIT','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,false,
      'MEDIA_INPUT_INVALID'
    );
    RETURN QUERY SELECT 'INVALID'::text,NULL::uuid,NULL::uuid,NULL::uuid,'MEDIA_INPUT_INVALID'::text;
    RETURN;
  END IF;

  SELECT * INTO saved
  FROM academy.submit_askwise_attempt(
    p_attempt_id,
    p_assignment_id,
    p_exercise_version_id,
    p_request_id,
    jsonb_build_object(
      'response',p_response,
      'media',jsonb_build_object(
        'sha256',p_sha256,
        'mediaType',p_media_type,
        'byteLength',p_byte_length
      )
    ),
    p_previous_attempt_id
  );

  RETURN QUERY SELECT saved.outcome::text,saved.attempt_id,
    saved.assignment_id,saved.exercise_version_id,saved.reason_code;
END
$fn$;

CREATE FUNCTION academy.read_askwise_attempt_media(p_attempt_id uuid)
RETURNS TABLE(
  attempt_id uuid,
  sha256 text,
  media_type text,
  byte_length integer
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_media jsonb;
  v_allowed boolean := false;
  v_sha256 text;
  v_media_type text;
  v_byte_length integer;
  v_reason text := 'ASKWISE_ATTEMPT_MEDIA_SCOPE_DENIED';
BEGIN
  IF p_attempt_id IS NULL OR NOT core.is_uuid_v7(p_attempt_id) THEN
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',
      'ASKWISE_ATTEMPT_MEDIA_INPUT_DENIED'
    );
    RETURN;
  END IF;

  SELECT * INTO v_attempt
  FROM academy.askwise_attempt a
  WHERE a.attempt_id=p_attempt_id;
  IF NOT FOUND THEN
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',
      'ASKWISE_ATTEMPT_MEDIA_NOT_FOUND'
    );
    RETURN;
  END IF;

  SELECT * INTO v_assignment
  FROM academy.askwise_assignment a
  WHERE a.assignment_id=v_attempt.assignment_id;

  -- Students must pass the existing current signed assignment reader by ID.
  -- A family context is rejected explicitly even if it carries a related ID.
  IF auth.current_channel()='STUDENT'
     AND auth.current_family_id() IS NULL
     AND academy.can_access_askwise_attempt_media_assignment(
       v_assignment.assignment_id
     ) THEN
    v_allowed := true;
  ELSIF auth.current_channel()='STAFF'
     AND auth.current_family_id() IS NULL
     AND auth.write_context_is_live()
     AND learning.current_staff_kind()='TEACHER'
     AND v_assignment.assignment_id IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM academy.askwise_assignment a
       JOIN learning.enrollment e
         ON e.enrollment_id=a.enrollment_id
        AND e.family_id=a.family_id
        AND e.student_person_id=a.student_person_id
        AND e.course_version_id=a.course_version_id
       JOIN learning.enrollment_class ec
         ON ec.enrollment_id=a.enrollment_id
        AND ec.class_id=a.class_id
        AND ec.family_id=a.family_id
        AND ec.student_person_id=a.student_person_id
        AND ec.course_version_id=a.course_version_id
       JOIN learning.class c
         ON c.class_id=a.class_id
        AND c.course_version_id=a.course_version_id
       WHERE a.assignment_id=v_attempt.assignment_id
         AND a.exercise_version_id=v_attempt.exercise_version_id
         AND a.family_id=v_attempt.family_id
         AND a.student_person_id=v_attempt.student_person_id
         AND a.status='PUBLISHED'
         AND e.status='ACTIVE'
         AND ec.status='ACTIVE'
         AND c.status IN ('OPEN','RUNNING')
         AND learning.has_learning_consent_for_subject(
           a.family_id,a.student_person_id
         )
         AND learning.teacher_has_class_access(
           a.class_id,a.student_person_id
         )
     ) THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;

  -- Parse the server-authored contract defensively. Legacy text payloads,
  -- extra keys, non-integer lengths and other malformed records return no row
  -- instead of raising or exposing a partial reference.
  IF jsonb_typeof(v_attempt.answer_payload) IS DISTINCT FROM 'object' THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(v_attempt.answer_payload)) <> 2
     OR NOT (v_attempt.answer_payload ? 'response')
     OR NOT (v_attempt.answer_payload ? 'media') THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;
  IF jsonb_typeof(v_attempt.answer_payload->'response') IS DISTINCT FROM 'string'
     OR length(v_attempt.answer_payload->>'response') > 5000 THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;

  v_media := v_attempt.answer_payload->'media';
  IF jsonb_typeof(v_media) IS DISTINCT FROM 'object' THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(v_media)) <> 3
     OR NOT (v_media ? 'sha256')
     OR NOT (v_media ? 'mediaType')
     OR NOT (v_media ? 'byteLength') THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;
  IF jsonb_typeof(v_media->'sha256') IS DISTINCT FROM 'string'
     OR jsonb_typeof(v_media->'mediaType') IS DISTINCT FROM 'string'
     OR jsonb_typeof(v_media->'byteLength') IS DISTINCT FROM 'number' THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;

  v_sha256 := v_media->>'sha256';
  v_media_type := v_media->>'mediaType';
  IF v_sha256 !~ '^[a-f0-9]{64}$'
     OR v_media_type NOT IN ('audio/wav','image/png','image/jpeg') THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;
  IF (v_media->>'byteLength') !~ '^[0-9]+$'
     OR length(v_media->>'byteLength') > 7 THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;
  v_byte_length := (v_media->>'byteLength')::integer;
  IF v_byte_length NOT BETWEEN 1 AND 8388608 THEN
    v_reason := 'ASKWISE_ATTEMPT_MEDIA_PAYLOAD_INVALID';
    PERFORM audit.record_access_event(
      'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'DENY',v_reason
    );
    RETURN;
  END IF;

  PERFORM audit.record_access_event(
    'READ','ASKWISE_ATTEMPT_MEDIA',p_attempt_id,'ALLOW',
    'ASKWISE_ATTEMPT_MEDIA_CURRENT_SCOPE'
  );
  RETURN QUERY SELECT p_attempt_id,v_sha256,v_media_type,v_byte_length;
END
$fn$;

-- Student history is kept as a narrow projection. It calls the same scoped
-- reader for each attempt, so malformed legacy payloads are omitted rather
-- than turned into partially trusted attachment records.
CREATE FUNCTION academy.list_askwise_student_media(p_assignment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_allowed boolean;
BEGIN
  v_allowed := academy.can_access_askwise_attempt_media_assignment(p_assignment_id);
  PERFORM audit.record_access_event(
    'LIST','ASKWISE_ATTEMPT_MEDIA',p_assignment_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'STUDENT_SELF_MEDIA_HISTORY'
      ELSE 'STUDENT_ASSIGNMENT_SCOPE_DENIED' END
  );
  IF NOT v_allowed THEN
    RETURN NULL;
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'attemptId',entry.attempt_id,
        'byteLength',entry.byte_length,
        'mediaType',entry.media_type,
        'submittedAt',entry.submitted_at
      ) ORDER BY entry.submitted_at DESC,entry.attempt_id DESC
    ),'[]'::jsonb)
    FROM (
      SELECT a.attempt_id,a.submitted_at,media.media_type,media.byte_length
      FROM academy.askwise_attempt a
      CROSS JOIN LATERAL academy.read_askwise_attempt_media(a.attempt_id) media
      WHERE a.assignment_id=p_assignment_id
        AND a.answer_payload ? 'media'
      ORDER BY a.submitted_at DESC,a.attempt_id DESC
      LIMIT 20
    ) entry
  );
END
$fn$;

REVOKE ALL ON FUNCTION
  academy.can_access_askwise_attempt_media_assignment(uuid),
  academy.submit_askwise_attempt_media(uuid,uuid,uuid,uuid,text,text,text,integer,uuid),
  academy.read_askwise_attempt_media(uuid),
  academy.list_askwise_student_media(uuid)
FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,
  phoenix_canonical_context_binder;

GRANT EXECUTE ON FUNCTION
  academy.submit_askwise_attempt_media(uuid,uuid,uuid,uuid,text,text,text,integer,uuid),
  academy.read_askwise_attempt_media(uuid),
  academy.list_askwise_student_media(uuid)
TO phoenix_canonical_app;

COMMIT;
