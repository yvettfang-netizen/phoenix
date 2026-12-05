-- Gate C forward candidate: bounded ASKWISE persistence on Canonical Academy data.
-- This file is intentionally unnumbered and must never be copied into formal
-- migrations without a separate Founder gate.
BEGIN;

DO $candidate_guard$
DECLARE
  v_ledger_count integer;
  v_last_migration text;
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_askwise_candidate', true) IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_CANDIDATE_REQUIRES_DISPOSABLE_PG_CLUSTER';
  END IF;

  IF to_regclass('canonical_migrations.applied') IS NULL THEN
    RAISE EXCEPTION 'CANONICAL_MIGRATION_LEDGER_MISSING';
  END IF;
  SELECT count(*), max(migration_name)
    INTO v_ledger_count, v_last_migration
    FROM canonical_migrations.applied;
  IF v_ledger_count <> 37
     OR v_last_migration <> '0037_scoped_public_id_projection_read_audit.sql' THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_REQUIRES_EXACT_0001_0037_BASELINE';
  END IF;

  -- Gate C is downstream of the #92 identity/context candidate. These
  -- checks prevent a second identity, roster or parent-view implementation.
  IF to_regclass('learning.academy_staff_grants') IS NULL
     OR to_regprocedure('auth.can_open_parent_view(uuid)') IS NULL
     OR to_regprocedure('learning.has_learning_consent_for_subject(uuid,uuid)') IS NULL
     OR to_regprocedure('learning.teacher_has_class_access(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_REQUIRES_IDENTITY_CONTEXT_CANDIDATE';
  END IF;

  IF to_regnamespace('academy') IS NOT NULL
     OR to_regclass('academy.askwise_exercise') IS NOT NULL
     OR to_regprocedure('academy.publish_askwise_exercise(uuid,uuid,uuid,uuid,uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'ACADEMIC_ASKWISE_OBJECTS_ALREADY_PRESENT';
  END IF;
END
$candidate_guard$;

CREATE SCHEMA academy;

-- ASKWISE owns its exercise/attempt evidence, but every roster identity and
-- course relationship below remains a foreign key to Canonical Learning.
CREATE TABLE academy.askwise_exercise (
  exercise_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(exercise_id)),
  course_version_id uuid NOT NULL REFERENCES learning.course_version,
  exercise_key text NOT NULL CHECK (length(btrim(exercise_key)) BETWEEN 1 AND 200),
  created_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (course_version_id, exercise_key),
  UNIQUE (exercise_id, course_version_id)
);

CREATE TABLE academy.askwise_exercise_version (
  exercise_version_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(exercise_version_id)),
  exercise_id uuid NOT NULL,
  course_version_id uuid NOT NULL,
  version_no integer NOT NULL CHECK (version_no >= 1),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  -- prompt_payload is private source content. It may contain an answer key,
  -- rubric or other engine-only material and is never returned to students.
  prompt_payload jsonb NOT NULL CHECK (jsonb_typeof(prompt_payload) = 'object'),
  student_prompt_payload jsonb NOT NULL CHECK (jsonb_typeof(student_prompt_payload) = 'object'),
  content_digest text NOT NULL CHECK (length(btrim(content_digest)) BETWEEN 1 AND 128),
  created_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (exercise_id, course_version_id)
    REFERENCES academy.askwise_exercise(exercise_id, course_version_id),
  UNIQUE (exercise_id, version_no),
  UNIQUE (exercise_version_id, course_version_id)
);

-- Review is an append-only event. A version is publishable only after at
-- least one such event exists; no mutable reviewed flag can be forged.
CREATE TABLE academy.askwise_exercise_version_review (
  review_event_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(review_event_id)),
  exercise_version_id uuid NOT NULL REFERENCES academy.askwise_exercise_version,
  request_id uuid NOT NULL CHECK (core.is_uuid_v7(request_id)),
  reviewer_principal_id uuid NOT NULL REFERENCES auth.principals,
  reviewer_person_id uuid NOT NULL REFERENCES core.people,
  review_note text NOT NULL CHECK (length(btrim(review_note)) BETWEEN 1 AND 2000),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (exercise_version_id, request_id)
);

CREATE TABLE academy.askwise_assignment (
  assignment_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(assignment_id)),
  exercise_version_id uuid NOT NULL,
  course_version_id uuid NOT NULL,
  class_id uuid NOT NULL,
  enrollment_id uuid NOT NULL,
  family_id uuid NOT NULL REFERENCES core.families,
  student_person_id uuid NOT NULL REFERENCES core.student_profiles(person_id),
  status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status = 'PUBLISHED'),
  publish_request_id uuid NOT NULL CHECK (core.is_uuid_v7(publish_request_id)),
  published_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (exercise_version_id, course_version_id)
    REFERENCES academy.askwise_exercise_version(exercise_version_id, course_version_id),
  FOREIGN KEY (class_id, course_version_id)
    REFERENCES learning.class(class_id, course_version_id),
  FOREIGN KEY (enrollment_id, family_id, student_person_id, course_version_id)
    REFERENCES learning.enrollment(enrollment_id, family_id, student_person_id, course_version_id),
  FOREIGN KEY (enrollment_id, class_id)
    REFERENCES learning.enrollment_class(enrollment_id, class_id),
  UNIQUE (assignment_id, exercise_version_id, family_id, student_person_id),
  UNIQUE (exercise_version_id, enrollment_id),
  UNIQUE (publish_request_id)
);

-- Raw answers are stored only here. There is no direct app/reader privilege
-- and no API below returns this column to a guardian or Family OS.
CREATE TABLE academy.askwise_attempt (
  attempt_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(attempt_id)),
  assignment_id uuid NOT NULL,
  exercise_version_id uuid NOT NULL,
  family_id uuid NOT NULL REFERENCES core.families,
  student_person_id uuid NOT NULL REFERENCES core.student_profiles(person_id),
  request_id uuid NOT NULL CHECK (core.is_uuid_v7(request_id)),
  answer_payload jsonb NOT NULL,
  answer_digest text NOT NULL CHECK (length(answer_digest) = 32),
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status = 'SUBMITTED'),
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (assignment_id, exercise_version_id, family_id, student_person_id)
    REFERENCES academy.askwise_assignment(assignment_id, exercise_version_id, family_id, student_person_id),
  UNIQUE (attempt_id, assignment_id, exercise_version_id),
  UNIQUE (assignment_id, request_id)
);

CREATE TABLE academy.askwise_official_review (
  review_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(review_id)),
  attempt_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  exercise_version_id uuid NOT NULL,
  family_id uuid NOT NULL,
  student_person_id uuid NOT NULL,
  request_id uuid NOT NULL CHECK (core.is_uuid_v7(request_id)),
  reviewer_principal_id uuid NOT NULL REFERENCES auth.principals,
  reviewer_person_id uuid NOT NULL REFERENCES core.people,
  decision text NOT NULL CHECK (decision IN ('CORRECT','NEEDS_REVISION','INCORRECT')),
  official_summary text NOT NULL CHECK (length(btrim(official_summary)) BETWEEN 1 AND 4000),
  mistake_reason text CHECK (mistake_reason IS NULL OR (
    decision IN ('NEEDS_REVISION','INCORRECT')
    AND length(mistake_reason)<=500 AND mistake_reason ~ '[^[:space:]]'
  )),
  points integer,
  max_points integer,
  CHECK ((points IS NULL AND max_points IS NULL)
    OR (points IS NOT NULL AND max_points IS NOT NULL
      AND max_points BETWEEN 1 AND 1000 AND points BETWEEN 0 AND max_points)),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (attempt_id, assignment_id, exercise_version_id)
    REFERENCES academy.askwise_attempt(attempt_id, assignment_id, exercise_version_id),
  UNIQUE (review_id, attempt_id, assignment_id, exercise_version_id, family_id, student_person_id),
  UNIQUE (attempt_id, request_id)
);

CREATE TABLE academy.askwise_review_publication (
  publication_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(publication_id)),
  review_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  exercise_version_id uuid NOT NULL,
  family_id uuid NOT NULL,
  student_person_id uuid NOT NULL,
  request_id uuid NOT NULL CHECK (core.is_uuid_v7(request_id)),
  published_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (review_id, attempt_id, assignment_id, exercise_version_id, family_id, student_person_id)
    REFERENCES academy.askwise_official_review(
      review_id, attempt_id, assignment_id, exercise_version_id, family_id, student_person_id),
  UNIQUE (review_id),
  UNIQUE (publication_id, review_id),
  UNIQUE (request_id)
);

CREATE TABLE academy.askwise_suggestion (
  suggestion_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(suggestion_id)),
  attempt_id uuid NOT NULL,
  assignment_id uuid NOT NULL,
  exercise_version_id uuid NOT NULL,
  family_id uuid NOT NULL,
  student_person_id uuid NOT NULL,
  request_id uuid NOT NULL CHECK (core.is_uuid_v7(request_id)),
  suggestion_kind text NOT NULL CHECK (length(btrim(suggestion_kind)) BETWEEN 1 AND 60),
  suggestion_payload jsonb NOT NULL CHECK (jsonb_typeof(suggestion_payload) IN ('object','array')),
  suggestion_digest text NOT NULL CHECK (length(suggestion_digest) = 32),
  rule_version text NOT NULL CHECK (length(btrim(rule_version)) BETWEEN 1 AND 120),
  source_kind text NOT NULL CHECK (source_kind IN ('INTERNAL','TEACHER')),
  generated_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (attempt_id, assignment_id, exercise_version_id)
    REFERENCES academy.askwise_attempt(attempt_id, assignment_id, exercise_version_id),
  UNIQUE (suggestion_id, attempt_id),
  UNIQUE (attempt_id, request_id)
);

CREATE INDEX askwise_assignment_student_idx
  ON academy.askwise_assignment(student_person_id, published_at DESC);
CREATE INDEX askwise_assignment_class_idx
  ON academy.askwise_assignment(class_id, published_at DESC);
CREATE INDEX askwise_attempt_assignment_idx
  ON academy.askwise_attempt(assignment_id, submitted_at DESC);
CREATE INDEX askwise_review_student_idx
  ON academy.askwise_official_review(student_person_id, reviewed_at DESC);
CREATE INDEX askwise_review_publication_assignment_idx
  ON academy.askwise_review_publication(assignment_id, exercise_version_id, attempt_id, published_at DESC, publication_id DESC);
CREATE INDEX askwise_suggestion_attempt_idx
  ON academy.askwise_suggestion(attempt_id, created_at DESC);

CREATE FUNCTION academy.reject_append_only_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
BEGIN
  RAISE EXCEPTION 'ACADEMY_ASKWISE_APPEND_ONLY';
END
$fn$;

CREATE TRIGGER askwise_exercise_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_exercise
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_exercise_version_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_exercise_version
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_version_review_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_exercise_version_review
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_assignment_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_assignment
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_attempt_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_attempt
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_official_review_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_official_review
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_review_publication_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_review_publication
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();
CREATE TRIGGER askwise_suggestion_immutable
BEFORE UPDATE OR DELETE ON academy.askwise_suggestion
FOR EACH ROW EXECUTE FUNCTION academy.reject_append_only_change();

CREATE FUNCTION academy.teacher_can_manage_course_version(p_course_version_id uuid)
RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, learning, academy
RETURN coalesce(
  auth.write_context_is_live()
  AND auth.current_channel() = 'STAFF'
  AND learning.current_staff_kind() = 'TEACHER'
  AND EXISTS (
    SELECT 1
    FROM auth.principals p
    JOIN learning.teacher t ON t.teacher_person_id = p.person_id
    JOIN learning.teacher_assignment ta ON ta.teacher_person_id = t.teacher_person_id
    JOIN learning.class c ON c.class_id = ta.class_id
    JOIN learning.course_version cv ON cv.course_version_id = c.course_version_id
    JOIN learning.course co ON co.course_id = cv.course_id
    WHERE p.principal_id = auth.current_principal_id()
      AND p.person_id = auth.current_actor_person_id()
      AND p.status = 'ACTIVE'
      AND t.status = 'ACTIVE'
      AND ta.status = 'ACTIVE'
      AND ta.revoked_at IS NULL
      AND ta.valid_from <= clock_timestamp()
      AND ta.valid_until > clock_timestamp()
      AND c.status IN ('OPEN','RUNNING')
      AND cv.course_version_id = p_course_version_id
      AND cv.status = 'ACTIVE'
      AND cv.effective_from <= clock_timestamp()
      AND (cv.effective_until IS NULL OR cv.effective_until > clock_timestamp())
      AND co.status = 'PUBLISHED'
  ), false);

-- Student projection is an allow-list, not a subtraction of known secret keys.
-- This keeps an unexpected `expected_answer`, `solution`, rubric or nested
-- engine field out of the student API by construction.
CREATE FUNCTION academy.project_classroom_plan(p_plan jsonb,p_question text)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog
AS $fn$
DECLARE
  entry jsonb;
  body text;
  remainder text := p_question;
  offset_in_prompt integer;
  minutes integer;
  total_minutes integer := 0;
  goals jsonb := '[]'::jsonb;
  sections jsonb := '[]'::jsonb;
BEGIN
  IF p_question IS NULL OR length(p_question)>5000
    OR jsonb_typeof(p_plan) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan->'goals') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_plan->'sections') IS DISTINCT FROM 'array' THEN
    RETURN NULL;
  END IF;
  IF jsonb_array_length(p_plan->'goals') NOT BETWEEN 1 AND 8
    OR jsonb_array_length(p_plan->'sections') NOT BETWEEN 1 AND 12 THEN
    RETURN NULL;
  END IF;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_plan->'goals') LOOP
    IF jsonb_typeof(entry)<>'string' OR length(btrim(entry#>>'{}'))=0 OR length(entry#>>'{}')>300 THEN
      RETURN NULL;
    END IF;
    goals := goals || jsonb_build_array(entry);
  END LOOP;
  FOR entry IN SELECT value FROM jsonb_array_elements(p_plan->'sections') LOOP
    IF jsonb_typeof(entry)<>'object'
      OR jsonb_typeof(entry->'title') IS DISTINCT FROM 'string'
      OR length(btrim(entry->>'title'))=0 OR length(entry->>'title')>160
      OR jsonb_typeof(entry->'body') IS DISTINCT FROM 'string'
      OR length(btrim(entry->>'body'))=0 OR length(entry->>'body')>5000
      OR jsonb_typeof(entry->'minutes') IS DISTINCT FROM 'number'
      OR (entry->>'minutes') !~ '^[1-9][0-9]?$' THEN
      RETURN NULL;
    END IF;
    minutes := (entry->>'minutes')::integer;
    total_minutes := total_minutes+minutes;
    body := entry->>'body';
    offset_in_prompt := strpos(remainder,body);
    IF minutes>90 OR total_minutes>180 OR offset_in_prompt=0 THEN RETURN NULL; END IF;
    remainder := substr(remainder,offset_in_prompt+length(body));
    sections := sections || jsonb_build_array(jsonb_build_object('title',entry->>'title','minutes',minutes,'body',body));
  END LOOP;
  RETURN jsonb_build_object('goals',goals,'sections',sections);
END
$fn$;

CREATE FUNCTION academy.project_student_prompt(p_prompt_payload jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY DEFINER
SET search_path = pg_catalog
RETURN CASE
  WHEN jsonb_typeof(p_prompt_payload)='object' THEN
    jsonb_strip_nulls(jsonb_build_object(
      'question', CASE WHEN jsonb_typeof(p_prompt_payload->'question')='string'
        THEN p_prompt_payload->'question' END,
      'lessonPlan', CASE WHEN jsonb_typeof(p_prompt_payload->'question')='string' THEN
        academy.project_classroom_plan(p_prompt_payload->'lessonPlan',p_prompt_payload->>'question') END,
      'instructions', CASE WHEN jsonb_typeof(p_prompt_payload->'instructions')='string'
        THEN p_prompt_payload->'instructions' END,
      'choices', CASE
        WHEN jsonb_typeof(p_prompt_payload->'choices')='array'
         AND NOT EXISTS (
           SELECT 1
           FROM jsonb_array_elements(p_prompt_payload->'choices') AS item(value)
           WHERE jsonb_typeof(item.value)<>'string'
         )
        THEN p_prompt_payload->'choices'
      END
    ))
  ELSE '{}'::jsonb
END;

CREATE FUNCTION academy.list_askwise_student_assignments()
RETURNS TABLE(
  assignment_id uuid,
  exercise_id uuid,
  exercise_version_id uuid,
  version_no integer,
  exercise_key text,
  title text,
  student_prompt_payload jsonb,
  class_id uuid,
  published_at timestamptz,
  latest_attempt_id uuid
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_allowed boolean;
BEGIN
  v_allowed := coalesce(
    auth.write_context_is_live()
    AND auth.current_channel()='STUDENT'
    AND auth.current_family_id() IS NULL
    AND EXISTS (
      SELECT 1 FROM auth.principals p
      JOIN core.student_profiles s ON s.person_id=p.person_id
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.status='ACTIVE'
        AND s.person_id=auth.current_actor_person_id()
    ), false);
  PERFORM audit.record_access_event('LIST','ASKWISE_ASSIGNMENT',NULL,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'STUDENT_SELF_PUBLISHED_ASSIGNMENTS' ELSE 'STUDENT_CONTEXT_DENIED' END);
  IF v_allowed THEN
    RETURN QUERY
    SELECT a.assignment_id,e.exercise_id,v.exercise_version_id,v.version_no,
      e.exercise_key,v.title,v.student_prompt_payload,a.class_id,a.published_at,
      latest.attempt_id
    FROM academy.askwise_assignment a
    JOIN academy.askwise_exercise_version v
      ON v.exercise_version_id=a.exercise_version_id
     AND v.course_version_id=a.course_version_id
    JOIN academy.askwise_exercise e
      ON e.exercise_id=v.exercise_id AND e.course_version_id=v.course_version_id
    JOIN learning.enrollment en
      ON en.enrollment_id=a.enrollment_id
     AND en.family_id=a.family_id
     AND en.student_person_id=a.student_person_id
     AND en.course_version_id=a.course_version_id
    JOIN learning.enrollment_class ec
      ON ec.enrollment_id=a.enrollment_id AND ec.class_id=a.class_id
    LEFT JOIN LATERAL (
      SELECT at.attempt_id
      FROM academy.askwise_attempt at
      WHERE at.assignment_id=a.assignment_id
        AND at.exercise_version_id=a.exercise_version_id
        AND at.family_id=a.family_id
        AND at.student_person_id=a.student_person_id
        AND at.status='SUBMITTED'
      ORDER BY at.submitted_at DESC,at.attempt_id DESC
      LIMIT 1
    ) latest ON true
    WHERE a.student_person_id=auth.current_actor_person_id()
      AND a.status='PUBLISHED'
      AND en.status='ACTIVE'
      AND ec.status='ACTIVE'
    ORDER BY a.published_at DESC, a.assignment_id;
  END IF;
END
$fn$;

CREATE FUNCTION academy.read_askwise_assignment(p_assignment_id uuid)
RETURNS TABLE(
  assignment_id uuid,
  exercise_id uuid,
  exercise_version_id uuid,
  version_no integer,
  exercise_key text,
  title text,
  student_prompt_payload jsonb,
  class_id uuid,
  published_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_allowed boolean;
BEGIN
  v_allowed := coalesce(
    core.is_uuid_v7(p_assignment_id)
    AND auth.write_context_is_live()
    AND auth.current_channel()='STUDENT'
    AND auth.current_family_id() IS NULL
    AND EXISTS (
      SELECT 1 FROM academy.askwise_assignment a
      JOIN learning.enrollment en
        ON en.enrollment_id=a.enrollment_id
       AND en.family_id=a.family_id
       AND en.student_person_id=a.student_person_id
       AND en.course_version_id=a.course_version_id
      JOIN learning.enrollment_class ec
        ON ec.enrollment_id=a.enrollment_id AND ec.class_id=a.class_id
      JOIN auth.principals p ON p.person_id=a.student_person_id
      JOIN core.student_profiles s ON s.person_id=a.student_person_id
      WHERE a.assignment_id=p_assignment_id
        AND a.student_person_id=auth.current_actor_person_id()
        AND a.status='PUBLISHED'
        AND en.status='ACTIVE'
        AND ec.status='ACTIVE'
        AND p.principal_id=auth.current_principal_id()
        AND p.status='ACTIVE'
        AND s.person_id=auth.current_actor_person_id()
    ), false);
  PERFORM audit.record_access_event('READ','ASKWISE_ASSIGNMENT',p_assignment_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'STUDENT_SELF_PUBLISHED_ASSIGNMENT' ELSE 'STUDENT_ASSIGNMENT_SCOPE_DENIED' END);
  IF v_allowed THEN
    RETURN QUERY
    SELECT a.assignment_id,e.exercise_id,v.exercise_version_id,v.version_no,
      e.exercise_key,v.title,v.student_prompt_payload,a.class_id,a.published_at
    FROM academy.askwise_assignment a
    JOIN academy.askwise_exercise_version v
      ON v.exercise_version_id=a.exercise_version_id
     AND v.course_version_id=a.course_version_id
    JOIN academy.askwise_exercise e
      ON e.exercise_id=v.exercise_id AND e.course_version_id=v.course_version_id
    WHERE a.assignment_id=p_assignment_id;
  END IF;
END
$fn$;

CREATE FUNCTION academy.askwise_rubric_max_points(p_rubric jsonb)
RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog
RETURN CASE
  WHEN jsonb_typeof(p_rubric->'maxPoints')='number'
    AND (p_rubric->>'maxPoints') ~ '^[0-9]{1,4}$'
  THEN (p_rubric->>'maxPoints')::integer
END;

CREATE FUNCTION academy.list_askwise_teacher_exercises(p_course_version_id uuid)
RETURNS TABLE(
  exercise_id uuid, exercise_version_id uuid, version_no integer,
  exercise_key text, title text, question text, rubric jsonb, lesson_plan jsonb
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog
AS $fn$
DECLARE
  v_allowed boolean := academy.teacher_can_manage_course_version(p_course_version_id);
BEGIN
  PERFORM audit.record_access_event('READ','ASKWISE_TEACHER_EXERCISES',p_course_version_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'TEACHER_OWN_EXERCISES' ELSE 'TEACHER_COURSE_SCOPE_DENIED' END);
  IF NOT v_allowed THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT e.exercise_id,v.exercise_version_id,v.version_no,e.exercise_key,v.title,
    v.student_prompt_payload->>'question',v.prompt_payload->'rubric',v.student_prompt_payload->'lessonPlan'
  FROM academy.askwise_exercise e
  CROSS JOIN LATERAL (
    SELECT ver.* FROM academy.askwise_exercise_version ver
    WHERE ver.exercise_id=e.exercise_id ORDER BY ver.version_no DESC LIMIT 1
  ) v
  WHERE e.course_version_id=p_course_version_id
    AND e.created_by_principal_id=auth.current_principal_id()
  ORDER BY v.created_at DESC,e.exercise_id
  LIMIT 100;
END
$fn$;

CREATE FUNCTION academy.create_askwise_exercise_version(
  p_exercise_id uuid,
  p_exercise_version_id uuid,
  p_course_version_id uuid,
  p_exercise_key text,
  p_version_no integer,
  p_title text,
  p_prompt_payload jsonb,
  p_content_digest text
) RETURNS TABLE(
  outcome text,
  exercise_id uuid,
  exercise_version_id uuid,
  version_no integer,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_allowed boolean;
  v_reason text;
  v_exercise academy.askwise_exercise%ROWTYPE;
  v_latest integer;
BEGIN
  v_allowed := coalesce(
    core.is_uuid_v7(p_exercise_id)
    AND core.is_uuid_v7(p_exercise_version_id)
    AND core.is_uuid_v7(p_course_version_id)
    AND p_version_no >= 1
    AND length(btrim(p_exercise_key)) BETWEEN 1 AND 200
    AND length(btrim(p_title)) BETWEEN 1 AND 300
    AND p_prompt_payload IS NOT NULL
    AND jsonb_typeof(p_prompt_payload) IN ('object','array')
    AND (NOT (p_prompt_payload ? 'lessonPlan')
      OR (jsonb_typeof(p_prompt_payload->'question')='string'
        AND academy.project_classroom_plan(p_prompt_payload->'lessonPlan',p_prompt_payload->>'question') IS NOT NULL))
    AND (NOT coalesce((p_prompt_payload->'rubric') ? 'maxPoints',false)
      OR academy.askwise_rubric_max_points(p_prompt_payload->'rubric') BETWEEN 1 AND 1000)
    AND length(btrim(p_content_digest)) BETWEEN 1 AND 128
    AND academy.teacher_can_manage_course_version(p_course_version_id), false);
  IF NOT v_allowed THEN
    v_reason := 'TEACHER_COURSE_VERSION_OR_INPUT_DENIED';
    PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::integer,'DENIED';
    RETURN;
  END IF;

  -- Serialize replays for the same supplied exercise ID. The original payload
  -- and author must match before an existing version can be returned.
  PERFORM pg_advisory_xact_lock(hashtextextended('academy-exercise:'||p_exercise_id::text,0));
  IF EXISTS (
    SELECT 1 FROM academy.askwise_exercise e
    JOIN academy.askwise_exercise_version v ON v.exercise_id=e.exercise_id
    WHERE e.exercise_id=p_exercise_id AND e.course_version_id=p_course_version_id
      AND e.exercise_key=p_exercise_key AND e.created_by_principal_id=auth.current_principal_id()
      AND v.exercise_version_id=p_exercise_version_id AND v.version_no=p_version_no
      AND v.title=p_title AND v.prompt_payload=p_prompt_payload AND v.content_digest=p_content_digest
  ) THEN
    PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,true,'IDEMPOTENT_REPLAY');
    RETURN QUERY SELECT 'REPLAY',p_exercise_id,p_exercise_version_id,p_version_no,'IDEMPOTENT_REPLAY';
    RETURN;
  END IF;

  SELECT e.* INTO v_exercise FROM academy.askwise_exercise e WHERE e.exercise_id=p_exercise_id;
  IF FOUND THEN
    IF v_exercise.course_version_id<>p_course_version_id OR v_exercise.exercise_key<>p_exercise_key
       OR v_exercise.created_by_principal_id<>auth.current_principal_id() THEN
      PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,
        'EXERCISE_OWNER_OR_KEY_DENIED');
      RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::integer,'DENIED';
      RETURN;
    END IF;
    SELECT max(v.version_no) INTO v_latest FROM academy.askwise_exercise_version v WHERE v.exercise_id=p_exercise_id;
    IF p_version_no::bigint<>v_latest::bigint+1 THEN
      PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,
        'EXERCISE_REVISION_MUST_FOLLOW_LATEST');
      RETURN QUERY SELECT 'VERSION_CONFLICT',p_exercise_id,p_exercise_version_id,p_version_no,
        'EXERCISE_REVISION_MUST_FOLLOW_LATEST';
      RETURN;
    END IF;
  ELSE
    IF p_version_no<>1 THEN
      PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,
        'EXERCISE_FIRST_VERSION_REQUIRED');
      RETURN QUERY SELECT 'VERSION_CONFLICT',p_exercise_id,p_exercise_version_id,p_version_no,
        'EXERCISE_FIRST_VERSION_REQUIRED';
      RETURN;
    END IF;
    INSERT INTO academy.askwise_exercise(
      exercise_id,course_version_id,exercise_key,created_by_principal_id)
    VALUES(p_exercise_id,p_course_version_id,p_exercise_key,auth.current_principal_id());
  END IF;

  INSERT INTO academy.askwise_exercise_version(
    exercise_version_id,exercise_id,course_version_id,version_no,title,
    prompt_payload,student_prompt_payload,content_digest,created_by_principal_id)
  VALUES(p_exercise_version_id,p_exercise_id,p_course_version_id,p_version_no,
    p_title,p_prompt_payload,academy.project_student_prompt(p_prompt_payload),
    p_content_digest,auth.current_principal_id());

  PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,true,
    'TEACHER_DRAFT_VERSION_CREATED');
  RETURN QUERY SELECT 'CREATED',p_exercise_id,p_exercise_version_id,p_version_no,'TEACHER_DRAFT_VERSION_CREATED';
EXCEPTION WHEN unique_violation THEN
  PERFORM audit.record_write_decision('CREATE','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,
    'EXERCISE_VERSION_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',p_exercise_id,p_exercise_version_id,p_version_no,'EXERCISE_VERSION_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.review_askwise_exercise_version(
  p_review_event_id uuid,
  p_exercise_version_id uuid,
  p_request_id uuid,
  p_review_note text
) RETURNS TABLE(
  outcome text,
  exercise_version_id uuid,
  review_event_id uuid,
  reviewed_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_version academy.askwise_exercise_version%ROWTYPE;
  v_existing academy.askwise_exercise_version_review%ROWTYPE;
  v_allowed boolean;
  v_at timestamptz;
  v_reason text;
BEGIN
  SELECT * INTO v_version
    FROM academy.askwise_exercise_version v
    WHERE v.exercise_version_id=p_exercise_version_id;
  v_allowed := coalesce(
    FOUND
    AND core.is_uuid_v7(p_review_event_id)
    AND core.is_uuid_v7(p_exercise_version_id)
    AND core.is_uuid_v7(p_request_id)
    AND length(btrim(p_review_note)) BETWEEN 1 AND 2000
    AND academy.teacher_can_manage_course_version(v_version.course_version_id), false);
  IF NOT v_allowed THEN
    v_reason := 'TEACHER_VERSION_OR_INPUT_DENIED';
    PERFORM audit.record_write_decision('REVIEW','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  SELECT * INTO v_existing
    FROM academy.askwise_exercise_version_review r
    WHERE r.exercise_version_id=p_exercise_version_id AND r.request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.review_note = p_review_note THEN
      PERFORM audit.record_write_decision('REVIEW','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,true,
        'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',p_exercise_version_id,v_existing.review_event_id,
        v_existing.reviewed_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('REVIEW','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,
        'IDEMPOTENCY_CONFLICT');
      RETURN QUERY SELECT 'CONFLICT',p_exercise_version_id,v_existing.review_event_id,
        v_existing.reviewed_at,'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN;
  END IF;

  INSERT INTO academy.askwise_exercise_version_review(
    review_event_id,exercise_version_id,request_id,reviewer_principal_id,
    reviewer_person_id,review_note)
  VALUES(p_review_event_id,p_exercise_version_id,p_request_id,auth.current_principal_id(),
    auth.current_actor_person_id(),p_review_note)
  RETURNING academy.askwise_exercise_version_review.reviewed_at INTO v_at;
  PERFORM audit.record_write_decision('REVIEW','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,true,
    'TEACHER_VERSION_REVIEWED');
  RETURN QUERY SELECT 'REVIEWED',p_exercise_version_id,p_review_event_id,v_at,'TEACHER_VERSION_REVIEWED';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing
    FROM academy.askwise_exercise_version_review r
    WHERE r.exercise_version_id=p_exercise_version_id AND r.request_id=p_request_id;
  PERFORM audit.record_write_decision('REVIEW','ASKWISE_EXERCISE_VERSION',p_exercise_version_id,false,
    'EXERCISE_VERSION_REVIEW_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',p_exercise_version_id,
    coalesce(v_existing.review_event_id,p_review_event_id),v_existing.reviewed_at,
    'EXERCISE_VERSION_REVIEW_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.publish_askwise_exercise(
  p_assignment_id uuid,
  p_exercise_version_id uuid,
  p_class_id uuid,
  p_enrollment_id uuid,
  p_request_id uuid
) RETURNS TABLE(
  outcome text,
  assignment_id uuid,
  exercise_version_id uuid,
  enrollment_id uuid,
  student_person_id uuid,
  version_no integer,
  published_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_version academy.askwise_exercise_version%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_family_id uuid;
  v_student_person_id uuid;
  v_course_version_id uuid;
  v_allowed boolean;
  v_at timestamptz;
  v_reason text;
BEGIN
  SELECT * INTO v_version
    FROM academy.askwise_exercise_version v
    WHERE v.exercise_version_id=p_exercise_version_id;
  SELECT e.family_id,e.student_person_id,e.course_version_id
    INTO v_family_id,v_student_person_id,v_course_version_id
    FROM learning.enrollment e
    JOIN learning.enrollment_class ec
      ON ec.enrollment_id=e.enrollment_id
     AND ec.family_id=e.family_id
     AND ec.student_person_id=e.student_person_id
     AND ec.course_version_id=e.course_version_id
    JOIN learning.class c
      ON c.class_id=ec.class_id AND c.course_version_id=ec.course_version_id
    WHERE e.enrollment_id=p_enrollment_id
      AND ec.class_id=p_class_id
      AND e.status='ACTIVE'
      AND ec.status='ACTIVE'
      AND c.status IN ('OPEN','RUNNING');

  v_allowed := coalesce(
    FOUND
    AND v_version.exercise_version_id IS NOT NULL
    AND core.is_uuid_v7(p_assignment_id)
    AND core.is_uuid_v7(p_exercise_version_id)
    AND core.is_uuid_v7(p_class_id)
    AND core.is_uuid_v7(p_enrollment_id)
    AND core.is_uuid_v7(p_request_id)
    AND v_course_version_id=v_version.course_version_id
    AND EXISTS (
      SELECT 1 FROM academy.askwise_exercise_version_review r
      WHERE r.exercise_version_id=v_version.exercise_version_id
    )
    AND learning.teacher_has_class_access(p_class_id,v_student_person_id), false);
  IF NOT v_allowed THEN
    v_reason := CASE
      WHEN v_version.exercise_version_id IS NULL THEN 'EXERCISE_VERSION_NOT_FOUND'
      WHEN v_course_version_id IS DISTINCT FROM v_version.course_version_id THEN 'ROSTER_VERSION_MISMATCH'
      WHEN NOT EXISTS (SELECT 1 FROM academy.askwise_exercise_version_review r
        WHERE r.exercise_version_id=v_version.exercise_version_id) THEN 'EXERCISE_VERSION_NOT_REVIEWED'
      ELSE 'TEACHER_ROSTER_CONSENT_OR_INPUT_DENIED'
    END;
    PERFORM audit.record_write_decision('PUBLISH','ASKWISE_ASSIGNMENT',p_assignment_id,false,v_reason);
    -- Do not disclose whether the version, roster or review existed. The
    -- detailed reason remains in audit.access_events only.
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::uuid,
      NULL::uuid,NULL::integer,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  SELECT * INTO v_assignment
    FROM academy.askwise_assignment a
    WHERE a.exercise_version_id=p_exercise_version_id AND a.enrollment_id=p_enrollment_id;
  IF FOUND THEN
    IF v_assignment.publish_request_id=p_request_id THEN
      PERFORM audit.record_write_decision('PUBLISH','ASKWISE_ASSIGNMENT',p_assignment_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_assignment.assignment_id,v_assignment.exercise_version_id,
        v_assignment.enrollment_id,v_assignment.student_person_id,v_version.version_no,
        v_assignment.published_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('PUBLISH','ASKWISE_ASSIGNMENT',p_assignment_id,false,'ASSIGNMENT_ALREADY_EXISTS');
      RETURN QUERY SELECT 'CONFLICT',v_assignment.assignment_id,v_assignment.exercise_version_id,
        v_assignment.enrollment_id,v_assignment.student_person_id,v_version.version_no,
        v_assignment.published_at,'ASSIGNMENT_ALREADY_EXISTS';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM academy.askwise_assignment a WHERE a.assignment_id=p_assignment_id) THEN
    PERFORM audit.record_write_decision('PUBLISH','ASKWISE_ASSIGNMENT',p_assignment_id,false,'ASSIGNMENT_ID_ALREADY_EXISTS');
    RETURN QUERY SELECT 'CONFLICT',p_assignment_id,p_exercise_version_id,p_enrollment_id,
      v_student_person_id,v_version.version_no,NULL::timestamptz,'ASSIGNMENT_ID_ALREADY_EXISTS';
    RETURN;
  END IF;

  INSERT INTO academy.askwise_assignment(
    assignment_id,exercise_version_id,course_version_id,class_id,enrollment_id,
    family_id,student_person_id,publish_request_id,published_by_principal_id)
  VALUES(p_assignment_id,p_exercise_version_id,v_version.course_version_id,p_class_id,p_enrollment_id,
    v_family_id,v_student_person_id,p_request_id,auth.current_principal_id())
  RETURNING academy.askwise_assignment.published_at INTO v_at;
  PERFORM audit.record_write_decision('PUBLISH','ASKWISE_ASSIGNMENT',p_assignment_id,true,
    'TEACHER_REVIEWED_VERSION_PUBLISHED_TO_ENROLLED_STUDENT');
  RETURN QUERY SELECT 'PUBLISHED',p_assignment_id,p_exercise_version_id,p_enrollment_id,
    v_student_person_id,v_version.version_no,v_at,'TEACHER_REVIEWED_VERSION_PUBLISHED_TO_ENROLLED_STUDENT';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_assignment
    FROM academy.askwise_assignment a
    WHERE a.exercise_version_id=p_exercise_version_id AND a.enrollment_id=p_enrollment_id;
  PERFORM audit.record_write_decision('PUBLISH','ASKWISE_ASSIGNMENT',p_assignment_id,false,
    'ASSIGNMENT_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',coalesce(v_assignment.assignment_id,p_assignment_id),
    p_exercise_version_id,p_enrollment_id,coalesce(v_assignment.student_person_id,v_student_person_id),
    v_version.version_no,v_assignment.published_at,'ASSIGNMENT_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.submit_askwise_attempt(
  p_attempt_id uuid,
  p_assignment_id uuid,
  p_exercise_version_id uuid,
  p_request_id uuid,
  p_answer_payload jsonb,
  p_previous_attempt_id uuid DEFAULT NULL
) RETURNS TABLE(
  outcome text,
  attempt_id uuid,
  assignment_id uuid,
  exercise_version_id uuid,
  attempt_status text,
  submitted_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_existing academy.askwise_attempt%ROWTYPE;
  v_actor_valid boolean;
  v_roster_valid boolean;
  v_digest text;
  v_at timestamptz;
  v_reason text;
  v_latest_attempt_id uuid;
  v_request_predecessor_id uuid;
BEGIN
  v_actor_valid := coalesce(
    auth.write_context_is_live()
    AND auth.current_channel()='STUDENT'
    AND auth.current_family_id() IS NULL
    AND core.is_uuid_v7(p_attempt_id)
    AND core.is_uuid_v7(p_assignment_id)
    AND core.is_uuid_v7(p_exercise_version_id)
    AND core.is_uuid_v7(p_request_id)
    AND (p_previous_attempt_id IS NULL OR core.is_uuid_v7(p_previous_attempt_id))
    AND p_answer_payload IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM auth.principals p
      JOIN core.student_profiles s ON s.person_id=p.person_id
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.status='ACTIVE'
        AND s.person_id=auth.current_actor_person_id()
    ), false);
  IF NOT v_actor_valid THEN
    v_reason := 'STUDENT_SELF_CONTEXT_OR_INPUT_DENIED';
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::uuid,
      NULL::text,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  SELECT * INTO v_assignment FROM academy.askwise_assignment a WHERE a.assignment_id=p_assignment_id;
  IF NOT FOUND THEN
    v_reason := 'ASSIGNMENT_NOT_FOUND';
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::uuid,
      NULL::text,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  v_roster_valid := EXISTS (
    SELECT 1
    FROM learning.enrollment e
    JOIN learning.enrollment_class ec
      ON ec.enrollment_id=e.enrollment_id
     AND ec.family_id=e.family_id
     AND ec.student_person_id=e.student_person_id
     AND ec.course_version_id=e.course_version_id
    WHERE e.enrollment_id=v_assignment.enrollment_id
      AND e.family_id=v_assignment.family_id
      AND e.student_person_id=v_assignment.student_person_id
      AND e.status='ACTIVE'
      AND ec.class_id=v_assignment.class_id
      AND ec.status='ACTIVE'
  );
  -- Ownership and active Canonical roster are checked before comparing the
  -- submitted version, preventing cross-student version-conflict probing.
  IF NOT v_roster_valid OR auth.current_actor_person_id()<>v_assignment.student_person_id THEN
    v_reason := 'ASSIGNMENT_ROSTER_OR_STUDENT_DENIED';
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::uuid,
      NULL::text,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  IF v_assignment.exercise_version_id<>p_exercise_version_id THEN
    v_reason := 'ASSIGNMENT_VERSION_CONFLICT';
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,v_reason);
    RETURN QUERY SELECT 'VERSION_CONFLICT',p_attempt_id,p_assignment_id,NULL::uuid,
      NULL::text,NULL::timestamptz,'VERSION_CONFLICT';
    RETURN;
  END IF;

  -- Submissions and hint recording share this lock for an assignment, so a
  -- new attempt cannot overtake a hint being committed for the latest one.
  PERFORM pg_advisory_xact_lock(hashtextextended('academy.askwise.hint.'||p_assignment_id::text,0));
  IF NOT EXISTS (SELECT 1 FROM academy.read_askwise_assignment(p_assignment_id)) THEN
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,'STUDENT_SCOPE_CHANGED');
    RETURN QUERY SELECT 'DENIED',p_attempt_id,p_assignment_id,NULL::uuid,
      NULL::text,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;
  v_digest := md5(p_answer_payload::text);
  SELECT * INTO v_existing
    FROM academy.askwise_attempt a
    WHERE a.assignment_id=p_assignment_id AND a.request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.exercise_version_id=p_exercise_version_id AND v_existing.answer_digest=v_digest THEN
      -- Replay is checked against the predecessor that immediately preceded
      -- the retained request row, not against the current head. This keeps an
      -- exact retry idempotent even after a later independent attempt exists.
      SELECT previous_attempt.attempt_id
        INTO v_request_predecessor_id
        FROM academy.askwise_attempt previous_attempt
        WHERE previous_attempt.assignment_id=v_existing.assignment_id
          AND previous_attempt.exercise_version_id=v_existing.exercise_version_id
          AND previous_attempt.family_id=v_existing.family_id
          AND previous_attempt.student_person_id=v_existing.student_person_id
          AND (previous_attempt.submitted_at,previous_attempt.attempt_id)
            < (v_existing.submitted_at,v_existing.attempt_id)
          AND previous_attempt.status='SUBMITTED'
        ORDER BY previous_attempt.submitted_at DESC,previous_attempt.attempt_id DESC
        LIMIT 1;
      IF v_request_predecessor_id IS DISTINCT FROM p_previous_attempt_id THEN
        PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,'ATTEMPT_CHANGED');
        RETURN QUERY SELECT 'CONFLICT',p_attempt_id,p_assignment_id,p_exercise_version_id,
          NULL::text,NULL::timestamptz,'ATTEMPT_CHANGED';
        RETURN;
      END IF;
      PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',v_existing.attempt_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_existing.attempt_id,v_existing.assignment_id,
        v_existing.exercise_version_id,v_existing.status,v_existing.submitted_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,'IDEMPOTENCY_CONFLICT');
      RETURN QUERY SELECT 'CONFLICT',p_attempt_id,p_assignment_id,p_exercise_version_id,
        NULL::text,NULL::timestamptz,'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN;
  END IF;

  -- A new request key must name the current latest submitted attempt as its
  -- predecessor. NULL is the only valid predecessor for the initial lane.
  SELECT latest_attempt.attempt_id
    INTO v_latest_attempt_id
    FROM academy.askwise_attempt latest_attempt
    WHERE latest_attempt.assignment_id=p_assignment_id
      AND latest_attempt.exercise_version_id=p_exercise_version_id
      AND latest_attempt.family_id=v_assignment.family_id
      AND latest_attempt.student_person_id=v_assignment.student_person_id
      AND latest_attempt.status='SUBMITTED'
    ORDER BY latest_attempt.submitted_at DESC,latest_attempt.attempt_id DESC
    LIMIT 1;
  IF v_latest_attempt_id IS DISTINCT FROM p_previous_attempt_id THEN
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,'ATTEMPT_CHANGED');
    RETURN QUERY SELECT 'CONFLICT',p_attempt_id,p_assignment_id,p_exercise_version_id,
      NULL::text,NULL::timestamptz,'ATTEMPT_CHANGED';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM academy.askwise_attempt a WHERE a.attempt_id=p_attempt_id) THEN
    PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,'ATTEMPT_ID_ALREADY_EXISTS');
    RETURN QUERY SELECT 'CONFLICT',p_attempt_id,p_assignment_id,p_exercise_version_id,
      NULL::text,NULL::timestamptz,'ATTEMPT_ID_ALREADY_EXISTS';
    RETURN;
  END IF;

  INSERT INTO academy.askwise_attempt(
    attempt_id,assignment_id,exercise_version_id,family_id,student_person_id,
    request_id,answer_payload,answer_digest)
  VALUES(p_attempt_id,p_assignment_id,p_exercise_version_id,v_assignment.family_id,
    v_assignment.student_person_id,p_request_id,p_answer_payload,v_digest)
  RETURNING academy.askwise_attempt.submitted_at INTO v_at;
  PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,true,
    'STUDENT_SELF_SUBMISSION_ACCEPTED');
  RETURN QUERY SELECT 'SUBMITTED',p_attempt_id,p_assignment_id,p_exercise_version_id,
    'SUBMITTED',v_at,'STUDENT_SELF_SUBMISSION_ACCEPTED';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM academy.askwise_attempt a
    WHERE a.assignment_id=p_assignment_id AND a.request_id=p_request_id;
  PERFORM audit.record_write_decision('SUBMIT','ASKWISE_ATTEMPT',p_attempt_id,false,'ATTEMPT_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',coalesce(v_existing.attempt_id,p_attempt_id),p_assignment_id,
    p_exercise_version_id,NULL::text,NULL::timestamptz,'ATTEMPT_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.read_askwise_attempt_for_teacher(p_attempt_id uuid)
RETURNS TABLE(
  attempt_id uuid,
  assignment_id uuid,
  exercise_version_id uuid,
  student_person_id uuid,
  raw_answer jsonb,
  reviewed_rubric jsonb,
  submitted_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_version academy.askwise_exercise_version%ROWTYPE;
  v_allowed boolean;
BEGIN
  SELECT * INTO v_attempt FROM academy.askwise_attempt a WHERE a.attempt_id=p_attempt_id;
  SELECT * INTO v_assignment FROM academy.askwise_assignment
    WHERE academy.askwise_assignment.assignment_id=v_attempt.assignment_id;
  SELECT * INTO v_version FROM academy.askwise_exercise_version v
    WHERE v.exercise_version_id=v_attempt.exercise_version_id;
  v_allowed := coalesce(
    v_attempt.attempt_id IS NOT NULL
    AND v_assignment.assignment_id IS NOT NULL
    AND auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND learning.teacher_has_class_access(v_assignment.class_id,v_assignment.student_person_id), false);
  PERFORM audit.record_access_event('READ','ASKWISE_RAW_ATTEMPT',p_attempt_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'ASSIGNED_TEACHER_ONLY' ELSE 'TEACHER_ASSIGNMENT_OR_CONTEXT_DENIED' END);
  IF v_allowed THEN
    RETURN QUERY SELECT v_attempt.attempt_id,v_attempt.assignment_id,v_attempt.exercise_version_id,
      v_attempt.student_person_id,v_attempt.answer_payload,v_version.prompt_payload->'rubric',
      v_attempt.submitted_at;
  END IF;
END
$fn$;

CREATE FUNCTION academy.review_askwise_attempt(
  p_review_id uuid,
  p_attempt_id uuid,
  p_request_id uuid,
  p_exercise_version_id uuid,
  p_decision text,
  p_official_summary text,
  p_points integer DEFAULT NULL,
  p_mistake_reason text DEFAULT NULL
) RETURNS TABLE(
  outcome text,
  review_id uuid,
  attempt_id uuid,
  assignment_id uuid,
  exercise_version_id uuid,
  decision text,
  reviewed_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_existing academy.askwise_official_review%ROWTYPE;
  v_max_points integer;
  v_allowed boolean;
  v_at timestamptz;
  v_reason text;
BEGIN
  SELECT * INTO v_attempt FROM academy.askwise_attempt a WHERE a.attempt_id=p_attempt_id;
  SELECT * INTO v_assignment FROM academy.askwise_assignment
    WHERE academy.askwise_assignment.assignment_id=v_attempt.assignment_id;
  v_allowed := coalesce(
    v_attempt.attempt_id IS NOT NULL
    AND v_assignment.assignment_id IS NOT NULL
    AND core.is_uuid_v7(p_review_id)
    AND core.is_uuid_v7(p_attempt_id)
    AND core.is_uuid_v7(p_request_id)
    AND core.is_uuid_v7(p_exercise_version_id)
    AND v_assignment.exercise_version_id=p_exercise_version_id
    AND p_decision IN ('CORRECT','NEEDS_REVISION','INCORRECT')
    AND length(btrim(p_official_summary)) BETWEEN 1 AND 4000
    AND (p_mistake_reason IS NULL OR (p_decision IN ('NEEDS_REVISION','INCORRECT')
      AND length(p_mistake_reason)<=500 AND p_mistake_reason ~ '[^[:space:]]'))
    AND auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND learning.teacher_has_class_access(v_assignment.class_id,v_assignment.student_person_id), false);
  IF NOT v_allowed THEN
    v_reason := CASE WHEN v_attempt.attempt_id IS NULL THEN 'ATTEMPT_NOT_FOUND'
      WHEN v_assignment.assignment_id IS NULL THEN 'ASSIGNMENT_NOT_FOUND'
      WHEN v_attempt.exercise_version_id<>p_exercise_version_id THEN 'ATTEMPT_VERSION_CONFLICT'
      ELSE 'TEACHER_REVIEW_OR_INPUT_DENIED' END;
    PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',p_review_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::uuid,
      NULL::uuid,NULL::text,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  -- Resolve from the immutable submitted version, never from the most
  -- recent revision of the exercise or a client-supplied maximum.
  SELECT academy.askwise_rubric_max_points(v.prompt_payload->'rubric')
    INTO v_max_points
    FROM academy.askwise_exercise_version v
    WHERE v.exercise_version_id=v_attempt.exercise_version_id;
  IF (v_max_points IS NULL AND p_points IS NOT NULL)
    OR (v_max_points IS NOT NULL AND (p_points IS NULL OR p_points NOT BETWEEN 0 AND v_max_points)) THEN
    PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',p_review_id,false,
      'ATTEMPT_POINTS_OUTSIDE_VERSION_RUBRIC');
    RETURN QUERY SELECT 'SCORE_CONFLICT',NULL::uuid,NULL::uuid,NULL::uuid,
      NULL::uuid,NULL::text,NULL::timestamptz,'ATTEMPT_POINTS_OUTSIDE_VERSION_RUBRIC';
    RETURN;
  END IF;

  SELECT * INTO v_existing FROM academy.askwise_official_review
    WHERE academy.askwise_official_review.attempt_id=p_attempt_id
      AND academy.askwise_official_review.request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.exercise_version_id=p_exercise_version_id
       AND v_existing.decision=p_decision
       AND v_existing.official_summary=p_official_summary
       AND v_existing.points IS NOT DISTINCT FROM p_points
       AND v_existing.mistake_reason IS NOT DISTINCT FROM p_mistake_reason THEN
      PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',v_existing.review_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_existing.review_id,v_existing.attempt_id,v_existing.assignment_id,
        v_existing.exercise_version_id,v_existing.decision,v_existing.reviewed_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',p_review_id,false,'IDEMPOTENCY_CONFLICT');
      RETURN QUERY SELECT 'CONFLICT',p_review_id,p_attempt_id,v_assignment.assignment_id,
        p_exercise_version_id,p_decision,NULL::timestamptz,'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM academy.askwise_official_review r WHERE r.review_id=p_review_id) THEN
    PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',p_review_id,false,'REVIEW_ID_ALREADY_EXISTS');
    RETURN QUERY SELECT 'CONFLICT',p_review_id,p_attempt_id,v_assignment.assignment_id,
      p_exercise_version_id,p_decision,NULL::timestamptz,'REVIEW_ID_ALREADY_EXISTS';
    RETURN;
  END IF;

  INSERT INTO academy.askwise_official_review(
    review_id,attempt_id,assignment_id,exercise_version_id,family_id,student_person_id,
    request_id,reviewer_principal_id,reviewer_person_id,decision,official_summary,points,max_points,mistake_reason)
  VALUES(p_review_id,p_attempt_id,v_assignment.assignment_id,v_assignment.exercise_version_id,
    v_assignment.family_id,v_assignment.student_person_id,p_request_id,auth.current_principal_id(),
    auth.current_actor_person_id(),p_decision,p_official_summary,p_points,v_max_points,p_mistake_reason)
  RETURNING academy.askwise_official_review.reviewed_at INTO v_at;
  PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',p_review_id,true,
    'TEACHER_OFFICIAL_REVIEW_RECORDED');
  RETURN QUERY SELECT 'REVIEWED',p_review_id,p_attempt_id,v_assignment.assignment_id,
    p_exercise_version_id,p_decision,v_at,'TEACHER_OFFICIAL_REVIEW_RECORDED';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM academy.askwise_official_review r
    WHERE r.attempt_id=p_attempt_id AND r.request_id=p_request_id;
  PERFORM audit.record_write_decision('REVIEW','ASKWISE_OFFICIAL_REVIEW',p_review_id,false,'REVIEW_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',coalesce(v_existing.review_id,p_review_id),p_attempt_id,
    v_assignment.assignment_id,p_exercise_version_id,p_decision,v_existing.reviewed_at,'REVIEW_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.publish_askwise_review(
  p_publication_id uuid,
  p_review_id uuid,
  p_request_id uuid
) RETURNS TABLE(
  outcome text,
  publication_id uuid,
  review_id uuid,
  published_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_review academy.askwise_official_review%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_existing academy.askwise_review_publication%ROWTYPE;
  v_allowed boolean;
  v_at timestamptz;
  v_reason text;
BEGIN
  SELECT * INTO v_review FROM academy.askwise_official_review r WHERE r.review_id=p_review_id;
  SELECT * INTO v_assignment FROM academy.askwise_assignment a WHERE a.assignment_id=v_review.assignment_id;
  v_allowed := coalesce(
    v_review.review_id IS NOT NULL
    AND v_assignment.assignment_id IS NOT NULL
    AND core.is_uuid_v7(p_publication_id)
    AND core.is_uuid_v7(p_review_id)
    AND core.is_uuid_v7(p_request_id)
    AND auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND learning.teacher_has_class_access(v_assignment.class_id,v_assignment.student_person_id), false);
  IF NOT v_allowed THEN
    v_reason := CASE WHEN v_review.review_id IS NULL THEN 'OFFICIAL_REVIEW_NOT_FOUND'
      ELSE 'TEACHER_REVIEW_PUBLICATION_DENIED' END;
    PERFORM audit.record_write_decision('PUBLISH','ASKWISE_REVIEW_PUBLICATION',p_publication_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  SELECT * INTO v_existing FROM academy.askwise_review_publication p WHERE p.review_id=p_review_id;
  IF FOUND THEN
    IF v_existing.request_id=p_request_id THEN
      PERFORM audit.record_write_decision('PUBLISH','ASKWISE_REVIEW_PUBLICATION',v_existing.publication_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_existing.publication_id,v_existing.review_id,v_existing.published_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('PUBLISH','ASKWISE_REVIEW_PUBLICATION',p_publication_id,false,'REVIEW_ALREADY_PUBLISHED');
      RETURN QUERY SELECT 'CONFLICT',v_existing.publication_id,v_existing.review_id,v_existing.published_at,'REVIEW_ALREADY_PUBLISHED';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM academy.askwise_review_publication p WHERE p.publication_id=p_publication_id) THEN
    PERFORM audit.record_write_decision('PUBLISH','ASKWISE_REVIEW_PUBLICATION',p_publication_id,false,'PUBLICATION_ID_ALREADY_EXISTS');
    RETURN QUERY SELECT 'CONFLICT',p_publication_id,p_review_id,NULL::timestamptz,'PUBLICATION_ID_ALREADY_EXISTS';
    RETURN;
  END IF;

  INSERT INTO academy.askwise_review_publication(
    publication_id,review_id,attempt_id,assignment_id,exercise_version_id,
    family_id,student_person_id,request_id,published_by_principal_id)
  VALUES(p_publication_id,p_review_id,v_review.attempt_id,v_review.assignment_id,
    v_review.exercise_version_id,v_review.family_id,v_review.student_person_id,
    p_request_id,auth.current_principal_id())
  RETURNING academy.askwise_review_publication.published_at INTO v_at;
  PERFORM audit.record_write_decision('PUBLISH','ASKWISE_REVIEW_PUBLICATION',p_publication_id,true,
    'TEACHER_OFFICIAL_REVIEW_PUBLISHED');
  RETURN QUERY SELECT 'PUBLISHED',p_publication_id,p_review_id,v_at,'TEACHER_OFFICIAL_REVIEW_PUBLISHED';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM academy.askwise_review_publication p WHERE p.review_id=p_review_id;
  PERFORM audit.record_write_decision('PUBLISH','ASKWISE_REVIEW_PUBLICATION',p_publication_id,false,'PUBLICATION_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',coalesce(v_existing.publication_id,p_publication_id),p_review_id,
    v_existing.published_at,'PUBLICATION_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.read_askwise_published_review(p_review_id uuid)
RETURNS TABLE(
  review_id uuid,
  attempt_id uuid,
  assignment_id uuid,
  exercise_version_id uuid,
  student_person_id uuid,
  decision text,
  official_summary text,
  published_at timestamptz,
  points integer,
  max_points integer
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_review academy.askwise_official_review%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_published_at timestamptz;
  v_allowed boolean;
BEGIN
  SELECT * INTO v_review FROM academy.askwise_official_review r WHERE r.review_id=p_review_id;
  SELECT * INTO v_assignment FROM academy.askwise_assignment a WHERE a.assignment_id=v_review.assignment_id;
  SELECT p.published_at INTO v_published_at
    FROM academy.askwise_review_publication p
    WHERE p.review_id=p_review_id;
  v_allowed := coalesce(
    v_review.review_id IS NOT NULL
    AND v_assignment.assignment_id IS NOT NULL
    AND v_published_at IS NOT NULL
    AND CASE auth.current_channel()
      WHEN 'STUDENT' THEN EXISTS (SELECT FROM academy.read_askwise_assignment(v_assignment.assignment_id))
      WHEN 'FAMILY' THEN auth.can_open_parent_view(v_review.family_id)
        AND learning.can_read_sensitive(v_review.family_id,v_review.student_person_id,v_assignment.class_id)
      ELSE false
    END, false);
  PERFORM audit.record_access_event('READ','ASKWISE_PUBLISHED_REVIEW',p_review_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'PUBLISHED_REVIEW_STUDENT_OR_GUARDIAN_ALLOW' ELSE 'PUBLISHED_REVIEW_SCOPE_OR_CONTEXT_DENIED' END);
  IF v_allowed THEN
    RETURN QUERY SELECT v_review.review_id,v_review.attempt_id,v_review.assignment_id,
      v_review.exercise_version_id,v_review.student_person_id,v_review.decision,
      v_review.official_summary,v_published_at,v_review.points,v_review.max_points;
  END IF;
END
$fn$;

CREATE FUNCTION academy.list_askwise_published_for_family()
RETURNS TABLE(
  student_ref text,
  student_name text,
  course_title text,
  practice_title text,
  official_summary text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, integration, academy, audit
AS $fn$
DECLARE
  v_family_id uuid;
  v_allowed boolean;
BEGIN
  v_family_id := auth.current_family_id();
  v_allowed := coalesce(
    auth.write_context_is_live()
    AND auth.current_channel()='FAMILY'
    AND v_family_id IS NOT NULL
    AND auth.can_open_parent_view(v_family_id), false);
  PERFORM audit.record_access_event('LIST','ASKWISE_FAMILY_SUMMARY',NULL,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'PUBLISHED_FAMILY_SUMMARY_CONTEXT_ALLOW' ELSE 'FAMILY_PARENT_VIEW_OR_CONTEXT_DENIED' END);
  IF v_allowed THEN
    -- One latest published official review per Canonical assignment, with a
    -- hard response bound. The public student reference is resolved only
    -- through the existing opaque integration.public_ids contract.
    RETURN QUERY
    SELECT x.student_ref,x.student_name,x.course_title,x.practice_title,x.official_summary
    FROM (
      SELECT DISTINCT ON (a.assignment_id)
        integration.lookup_projection_public_id('STUDENT_PROFILE',a.student_person_id) AS student_ref,
        person.display_name AS student_name,
        course.title AS course_title,
        version.title AS practice_title,
        review.official_summary,
        publication.published_at,
        a.assignment_id,
        a.class_id,
        a.family_id,
        a.student_person_id
      FROM academy.askwise_assignment a
      JOIN academy.askwise_attempt attempt ON attempt.assignment_id=a.assignment_id
      JOIN academy.askwise_official_review review
        ON review.attempt_id=attempt.attempt_id
       AND review.assignment_id=a.assignment_id
       AND review.exercise_version_id=a.exercise_version_id
      JOIN academy.askwise_review_publication publication
        ON publication.review_id=review.review_id
      JOIN academy.askwise_exercise_version version
        ON version.exercise_version_id=a.exercise_version_id
       AND version.course_version_id=a.course_version_id
      JOIN learning.course_version course_version
        ON course_version.course_version_id=a.course_version_id
      JOIN learning.course course ON course.course_id=course_version.course_id
      JOIN core.people person ON person.person_id=a.student_person_id
      WHERE a.family_id=v_family_id
        AND a.status='PUBLISHED'
        AND learning.can_read_sensitive(a.family_id,a.student_person_id,a.class_id)
        AND integration.lookup_projection_public_id('STUDENT_PROFILE',a.student_person_id) IS NOT NULL
      ORDER BY a.assignment_id,publication.published_at DESC,publication.publication_id DESC
    ) x
    ORDER BY x.published_at DESC,x.assignment_id
    LIMIT 50;
  END IF;
END
$fn$;

CREATE FUNCTION academy.append_askwise_suggestion(
  p_suggestion_id uuid,
  p_attempt_id uuid,
  p_request_id uuid,
  p_suggestion_kind text,
  p_suggestion_payload jsonb,
  p_rule_version text
) RETURNS TABLE(
  outcome text,
  suggestion_id uuid,
  attempt_id uuid,
  suggestion_kind text,
  rule_version text,
  created_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, academy, audit
AS $fn$
DECLARE
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_existing academy.askwise_suggestion%ROWTYPE;
  v_allowed boolean;
  v_digest text;
  v_at timestamptz;
  v_reason text;
BEGIN
  SELECT * INTO v_attempt FROM academy.askwise_attempt a WHERE a.attempt_id=p_attempt_id;
  v_allowed := coalesce(
    auth.is_internal_service()
    AND v_attempt.attempt_id IS NOT NULL
    AND core.is_uuid_v7(p_suggestion_id)
    AND core.is_uuid_v7(p_attempt_id)
    AND core.is_uuid_v7(p_request_id)
    AND length(btrim(p_suggestion_kind)) BETWEEN 1 AND 60
    AND p_suggestion_payload IS NOT NULL
    AND jsonb_typeof(p_suggestion_payload) IN ('object','array')
    AND length(btrim(p_rule_version)) BETWEEN 1 AND 120
    AND (auth.current_family_id() IS NULL OR auth.current_family_id()=v_attempt.family_id), false);
  IF NOT v_allowed THEN
    v_reason := 'INTERNAL_SERVICE_ATTEMPT_OR_INPUT_DENIED';
    PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::text,NULL::text,
      NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  v_digest := md5(p_suggestion_payload::text);
  SELECT * INTO v_existing FROM academy.askwise_suggestion
    WHERE academy.askwise_suggestion.attempt_id=p_attempt_id
      AND academy.askwise_suggestion.request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.suggestion_kind=p_suggestion_kind
       AND v_existing.suggestion_digest=v_digest
       AND v_existing.rule_version=p_rule_version THEN
      PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',v_existing.suggestion_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_existing.suggestion_id,v_existing.attempt_id,
        v_existing.suggestion_kind,v_existing.rule_version,v_existing.created_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,'IDEMPOTENCY_CONFLICT');
      RETURN QUERY SELECT 'CONFLICT',p_suggestion_id,p_attempt_id,p_suggestion_kind,p_rule_version,
        NULL::timestamptz,'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM academy.askwise_suggestion s WHERE s.suggestion_id=p_suggestion_id) THEN
    PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,'SUGGESTION_ID_ALREADY_EXISTS');
    RETURN QUERY SELECT 'CONFLICT',p_suggestion_id,p_attempt_id,p_suggestion_kind,p_rule_version,
      NULL::timestamptz,'SUGGESTION_ID_ALREADY_EXISTS';
    RETURN;
  END IF;

  INSERT INTO academy.askwise_suggestion(
    suggestion_id,attempt_id,assignment_id,exercise_version_id,family_id,student_person_id,
    request_id,suggestion_kind,suggestion_payload,suggestion_digest,rule_version,source_kind,
    generated_by_principal_id)
  VALUES(p_suggestion_id,v_attempt.attempt_id,v_attempt.assignment_id,v_attempt.exercise_version_id,
    v_attempt.family_id,v_attempt.student_person_id,p_request_id,p_suggestion_kind,p_suggestion_payload,
    v_digest,p_rule_version,'INTERNAL',auth.current_principal_id())
  RETURNING academy.askwise_suggestion.created_at INTO v_at;
  PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,true,
    'INTERNAL_SUGGESTION_APPENDED');
  RETURN QUERY SELECT 'APPENDED',p_suggestion_id,p_attempt_id,p_suggestion_kind,p_rule_version,
    v_at,'INTERNAL_SUGGESTION_APPENDED';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM academy.askwise_suggestion s
    WHERE s.attempt_id=p_attempt_id AND s.request_id=p_request_id;
  PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,'SUGGESTION_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',coalesce(v_existing.suggestion_id,p_suggestion_id),p_attempt_id,
    p_suggestion_kind,p_rule_version,v_existing.created_at,'SUGGESTION_UNIQUE_CONFLICT';
END
$fn$;

CREATE FUNCTION academy.read_askwise_suggestions_for_teacher(p_attempt_id uuid)
RETURNS TABLE(
  suggestion_id uuid,
  attempt_id uuid,
  suggestion_kind text,
  suggestion_payload jsonb,
  rule_version text,
  source_kind text,
  created_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, learning, academy, audit
AS $fn$
DECLARE
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_allowed boolean;
BEGIN
  SELECT * INTO v_attempt FROM academy.askwise_attempt a WHERE a.attempt_id=p_attempt_id;
  SELECT * INTO v_assignment FROM academy.askwise_assignment a WHERE a.assignment_id=v_attempt.assignment_id;
  v_allowed := coalesce(
    v_attempt.attempt_id IS NOT NULL
    AND v_assignment.assignment_id IS NOT NULL
    AND auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND learning.teacher_has_class_access(v_assignment.class_id,v_assignment.student_person_id), false);
  PERFORM audit.record_access_event('LIST','ASKWISE_SUGGESTION',p_attempt_id,
    CASE WHEN v_allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN v_allowed THEN 'ASSIGNED_TEACHER_SUGGESTION_READ' ELSE 'TEACHER_ASSIGNMENT_OR_CONTEXT_DENIED' END);
  IF v_allowed THEN
    RETURN QUERY
    SELECT s.suggestion_id,s.attempt_id,s.suggestion_kind,s.suggestion_payload,
      s.rule_version,s.source_kind,s.created_at
    FROM academy.askwise_suggestion s
    WHERE s.attempt_id=p_attempt_id
    ORDER BY s.created_at,s.suggestion_id;
  END IF;
END
$fn$;

-- Teacher-authored suggestions are separate from INTERNAL engine suggestions.
-- They are still append-only and never become official review/publication data.
CREATE FUNCTION academy.append_askwise_teacher_suggestion(
  p_suggestion_id uuid,
  p_attempt_id uuid,
  p_request_id uuid,
  p_suggestion_kind text,
  p_suggestion_payload jsonb,
  p_rule_version text
) RETURNS TABLE(
  outcome text,
  suggestion_id uuid,
  attempt_id uuid,
  suggestion_kind text,
  rule_version text,
  created_at timestamptz,
  reason_code text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, auth, core, learning, academy, audit
AS $fn$
DECLARE
  v_attempt academy.askwise_attempt%ROWTYPE;
  v_assignment academy.askwise_assignment%ROWTYPE;
  v_existing academy.askwise_suggestion%ROWTYPE;
  v_allowed boolean;
  v_digest text;
  v_at timestamptz;
  v_reason text;
BEGIN
  SELECT * INTO v_attempt FROM academy.askwise_attempt a WHERE a.attempt_id=p_attempt_id;
  SELECT * INTO v_assignment FROM academy.askwise_assignment a WHERE a.assignment_id=v_attempt.assignment_id;
  v_allowed := coalesce(
    v_attempt.attempt_id IS NOT NULL
    AND v_assignment.assignment_id IS NOT NULL
    AND core.is_uuid_v7(p_suggestion_id)
    AND core.is_uuid_v7(p_attempt_id)
    AND core.is_uuid_v7(p_request_id)
    AND length(btrim(p_suggestion_kind)) BETWEEN 1 AND 60
    AND p_suggestion_payload IS NOT NULL
    AND jsonb_typeof(p_suggestion_payload) IN ('object','array')
    AND length(btrim(p_rule_version)) BETWEEN 1 AND 120
    AND auth.write_context_is_live()
    AND auth.current_channel()='STAFF'
    AND learning.teacher_has_class_access(v_assignment.class_id,v_assignment.student_person_id), false);
  IF NOT v_allowed THEN
    v_reason := 'TEACHER_ASSIGNMENT_OR_INPUT_DENIED';
    PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,v_reason);
    RETURN QUERY SELECT 'DENIED',NULL::uuid,NULL::uuid,NULL::text,NULL::text,
      NULL::timestamptz,'DENIED';
    RETURN;
  END IF;

  v_digest := md5(p_suggestion_payload::text);
  SELECT * INTO v_existing FROM academy.askwise_suggestion
    WHERE academy.askwise_suggestion.attempt_id=p_attempt_id
      AND academy.askwise_suggestion.request_id=p_request_id;
  IF FOUND THEN
    IF v_existing.source_kind='TEACHER'
       AND v_existing.suggestion_kind=p_suggestion_kind
       AND v_existing.suggestion_digest=v_digest
       AND v_existing.rule_version=p_rule_version THEN
      PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',v_existing.suggestion_id,true,'IDEMPOTENT_REPLAY');
      RETURN QUERY SELECT 'REPLAY',v_existing.suggestion_id,v_existing.attempt_id,
        v_existing.suggestion_kind,v_existing.rule_version,v_existing.created_at,'IDEMPOTENT_REPLAY';
    ELSE
      PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,'IDEMPOTENCY_CONFLICT');
      RETURN QUERY SELECT 'CONFLICT',p_suggestion_id,p_attempt_id,p_suggestion_kind,p_rule_version,
        NULL::timestamptz,'IDEMPOTENCY_CONFLICT';
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM academy.askwise_suggestion s WHERE s.suggestion_id=p_suggestion_id) THEN
    PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,'SUGGESTION_ID_ALREADY_EXISTS');
    RETURN QUERY SELECT 'CONFLICT',p_suggestion_id,p_attempt_id,p_suggestion_kind,p_rule_version,
      NULL::timestamptz,'SUGGESTION_ID_ALREADY_EXISTS';
    RETURN;
  END IF;

  INSERT INTO academy.askwise_suggestion(
    suggestion_id,attempt_id,assignment_id,exercise_version_id,family_id,student_person_id,
    request_id,suggestion_kind,suggestion_payload,suggestion_digest,rule_version,source_kind,
    generated_by_principal_id)
  VALUES(p_suggestion_id,v_attempt.attempt_id,v_attempt.assignment_id,v_attempt.exercise_version_id,
    v_attempt.family_id,v_attempt.student_person_id,p_request_id,p_suggestion_kind,p_suggestion_payload,
    v_digest,p_rule_version,'TEACHER',auth.current_principal_id())
  RETURNING academy.askwise_suggestion.created_at INTO v_at;
  PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,true,
    'TEACHER_SUGGESTION_APPENDED');
  RETURN QUERY SELECT 'APPENDED',p_suggestion_id,p_attempt_id,p_suggestion_kind,p_rule_version,
    v_at,'TEACHER_SUGGESTION_APPENDED';
EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_existing FROM academy.askwise_suggestion s
    WHERE s.attempt_id=p_attempt_id AND s.request_id=p_request_id;
  PERFORM audit.record_write_decision('APPEND','ASKWISE_SUGGESTION',p_suggestion_id,false,'SUGGESTION_UNIQUE_CONFLICT');
  RETURN QUERY SELECT 'CONFLICT',coalesce(v_existing.suggestion_id,p_suggestion_id),p_attempt_id,
    p_suggestion_kind,p_rule_version,v_existing.created_at,'SUGGESTION_UNIQUE_CONFLICT';
END
$fn$;

-- All records are forced-RLS and inaccessible directly to application/reader
-- roles. SECURITY DEFINER APIs above are the only supported boundary.
ALTER TABLE academy.askwise_exercise ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_exercise FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_exercise_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_exercise_version FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_exercise_version_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_exercise_version_review FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_assignment FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_attempt FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_official_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_official_review FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_review_publication ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_review_publication FORCE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_suggestion ENABLE ROW LEVEL SECURITY;
ALTER TABLE academy.askwise_suggestion FORCE ROW LEVEL SECURITY;

CREATE POLICY askwise_exercise_no_direct_access
  ON academy.askwise_exercise FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_exercise_version_no_direct_access
  ON academy.askwise_exercise_version FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_version_review_no_direct_access
  ON academy.askwise_exercise_version_review FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_assignment_no_direct_access
  ON academy.askwise_assignment FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_attempt_no_direct_access
  ON academy.askwise_attempt FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_official_review_no_direct_access
  ON academy.askwise_official_review FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_review_publication_no_direct_access
  ON academy.askwise_review_publication FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);
CREATE POLICY askwise_suggestion_no_direct_access
  ON academy.askwise_suggestion FOR ALL
  TO phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder
  USING (false) WITH CHECK (false);

REVOKE ALL ON SCHEMA academy FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT USAGE ON SCHEMA academy TO phoenix_canonical_app,phoenix_canonical_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA academy FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA academy FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA academy FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;

GRANT EXECUTE ON FUNCTION academy.create_askwise_exercise_version(uuid,uuid,uuid,text,integer,text,jsonb,text),
  academy.review_askwise_exercise_version(uuid,uuid,uuid,text),
  academy.publish_askwise_exercise(uuid,uuid,uuid,uuid,uuid),
  academy.list_askwise_student_assignments(),
  academy.read_askwise_assignment(uuid),
  academy.submit_askwise_attempt(uuid,uuid,uuid,uuid,jsonb,uuid),
  academy.read_askwise_attempt_for_teacher(uuid),
  academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text),
  academy.list_askwise_teacher_exercises(uuid),
  academy.publish_askwise_review(uuid,uuid,uuid),
  academy.read_askwise_published_review(uuid),
  academy.list_askwise_published_for_family(),
  academy.append_askwise_suggestion(uuid,uuid,uuid,text,jsonb,text),
  academy.read_askwise_suggestions_for_teacher(uuid),
  academy.append_askwise_teacher_suggestion(uuid,uuid,uuid,text,jsonb,text)
TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION academy.read_askwise_published_review(uuid)
TO phoenix_canonical_reader;
GRANT EXECUTE ON FUNCTION academy.list_askwise_published_for_family()
TO phoenix_canonical_reader;

REVOKE EXECUTE ON FUNCTION academy.reject_append_only_change(),
  academy.teacher_can_manage_course_version(uuid),
  academy.project_student_prompt(jsonb),
  academy.project_classroom_plan(jsonb,text),
  academy.askwise_rubric_max_points(jsonb)
FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;

COMMIT;
