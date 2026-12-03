-- Academic Studio Gate B online scheduling pilot, UNNUMBERED ISOLATED FORWARD CANDIDATE.
-- Bounded extension of B0: one active student, one LEAD teacher, Tencent Meeting HTTPS,
-- 60/90-minute slot, live scoped read/join, attendance completion, cancellation and
-- pre-start rescheduling. Do not promote, merge or install in shared/production DBs.
BEGIN;

DO $guard$
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_scheduling_online_candidate', true)
          IS DISTINCT FROM 'isolated'
  THEN
    RAISE EXCEPTION 'ACADEMY_ONLINE_PILOT_DISPOSABLE_CLUSTER_REQUIRED';
  END IF;

  IF (SELECT count(*) FROM canonical_migrations.applied) <> 37
     OR (SELECT max(migration_name) FROM canonical_migrations.applied)
          <> '0037_scoped_public_id_projection_read_audit.sql'
  THEN
    RAISE EXCEPTION 'ACADEMY_ONLINE_PILOT_FORMAL_BASELINE_REQUIRED';
  END IF;

  IF to_regclass('learning.schedule_slot_participant') IS NULL
     OR to_regclass('learning.schedule_slot_event') IS NULL
     OR to_regprocedure('learning.teacher_can_schedule_slot(uuid)') IS NULL
     OR to_regprocedure('learning.set_slot_delivery(uuid,text,uuid,text,uuid,text)') IS NULL
     OR to_regprocedure('learning.assign_slot_participant(uuid,uuid,uuid,text,uuid,text)') IS NULL
     OR to_regprocedure('learning.finalize_slot_delivery(uuid,uuid,text)') IS NULL
     OR to_regprocedure('learning.has_learning_consent_for_subject(uuid,uuid)') IS NULL
  THEN
    RAISE EXCEPTION 'ACADEMY_ONLINE_PILOT_B0_REQUIRED';
  END IF;

  IF to_regclass('learning.online_pilot_detail') IS NOT NULL
     OR to_regclass('learning.online_pilot_teacher_availability') IS NOT NULL
  THEN
    RAISE EXCEPTION 'ACADEMY_ONLINE_PILOT_ALREADY_PRESENT';
  END IF;
END $guard$;

-- The link is deliberately opaque to direct table readers. The pilot validates the
-- manually entered HTTPS origin/path shape; it does not call Tencent or claim that a
-- meeting exists at the URL.
CREATE TABLE learning.online_pilot_detail (
  slot_id uuid PRIMARY KEY REFERENCES learning.schedule_slot(slot_id),
  provider text NOT NULL CHECK (provider='TENCENT_MEETING'),
  meeting_url text NOT NULL,
  created_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (
    length(meeting_url) BETWEEN 30 AND 2048
    AND meeting_url ~ E'^https://meeting\\.tencent\\.com/[A-Za-z0-9][^[:space:]]*$'
  )
);

ALTER TABLE learning.online_pilot_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.online_pilot_detail FORCE ROW LEVEL SECURITY;
CREATE POLICY online_pilot_detail_no_direct_access
  ON learning.online_pilot_detail
  FOR ALL TO phoenix_canonical_app,phoenix_canonical_reader
  USING (false) WITH CHECK (false);
REVOKE ALL ON learning.online_pilot_detail
  FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;

-- Availability is a teacher-owned, global window. The slot APIs still require a
-- live LEAD assignment for the target class; this table only supplies the second
-- half of the scheduling authority: the teacher must have explicitly opened the
-- entire requested lesson window.
CREATE TABLE learning.online_pilot_teacher_availability (
  availability_id uuid PRIMARY KEY CHECK (core.is_uuid_v7(availability_id)),
  teacher_person_id uuid NOT NULL REFERENCES learning.teacher(teacher_person_id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  set_by_principal_id uuid NOT NULL REFERENCES auth.principals,
  set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (ends_at>starts_at),
  EXCLUDE USING gist (
    teacher_person_id WITH =,tstzrange(starts_at,ends_at,'[)') WITH &&
  )
);

ALTER TABLE learning.online_pilot_teacher_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.online_pilot_teacher_availability FORCE ROW LEVEL SECURITY;
CREATE POLICY online_pilot_teacher_availability_no_direct_access
  ON learning.online_pilot_teacher_availability
  FOR ALL TO phoenix_canonical_app,phoenix_canonical_reader
  USING (false) WITH CHECK (false);
REVOKE ALL ON learning.online_pilot_teacher_availability
  FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;

CREATE FUNCTION learning.set_online_pilot_availability(
  p_availability_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_failure_reason text := 'ONLINE_PILOT_AVAILABILITY_FAILED';
BEGIN
  BEGIN
    IF (auth.write_context_is_live() AND auth.current_channel()='STAFF') IS NOT TRUE
       OR core.is_uuid_v7(p_availability_id) IS NOT TRUE
       OR p_starts_at IS NULL
       OR p_ends_at IS NULL
       OR p_ends_at<=p_starts_at
       OR p_ends_at<=clock_timestamp()
    THEN
      v_failure_reason := 'ONLINE_PILOT_AVAILABILITY_CONTEXT_OR_INPUT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_AVAILABILITY_INPUT_DENIED';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM auth.principals p
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.person_id IS NOT NULL
        AND p.status='ACTIVE'
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_AVAILABILITY_PRINCIPAL_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_AVAILABILITY_PRINCIPAL_DENIED';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM learning.teacher t
      JOIN learning.teacher_assignment a
        ON a.teacher_person_id=t.teacher_person_id
      WHERE t.teacher_person_id=auth.current_actor_person_id()
        AND t.status='ACTIVE'
        AND a.role='LEAD'
        AND a.status='ACTIVE'
        AND a.revoked_at IS NULL
        AND a.valid_from<=clock_timestamp()
        AND a.valid_until>clock_timestamp()
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_AVAILABILITY_LEAD_REQUIRED';
      RAISE EXCEPTION 'ONLINE_PILOT_AVAILABILITY_LEAD_DENIED';
    END IF;

    INSERT INTO learning.online_pilot_teacher_availability(
      availability_id,teacher_person_id,starts_at,ends_at,set_by_principal_id
    ) VALUES (
      p_availability_id,auth.current_actor_person_id(),p_starts_at,p_ends_at,
      auth.current_principal_id()
    );
    RETURN audit.record_write_decision(
      'SET','LEARNING_ONLINE_PILOT_AVAILABILITY',p_availability_id,true,
      'TEACHER_AVAILABILITY_SET'
    );
  EXCEPTION WHEN exclusion_violation OR unique_violation THEN
    RETURN audit.record_write_decision(
      'SET','LEARNING_ONLINE_PILOT_AVAILABILITY',p_availability_id,false,
      'AVAILABILITY_OVERLAP_OR_DUPLICATE'
    );
  WHEN OTHERS THEN
    RETURN audit.record_write_decision(
      'SET','LEARNING_ONLINE_PILOT_AVAILABILITY',p_availability_id,false,
      v_failure_reason
    );
  END;
END
$fn$;

CREATE FUNCTION learning.create_online_pilot_slot(
  p_slot_id uuid,
  p_class_id uuid,
  p_starts_at timestamptz,
  p_timezone text,
  p_meeting_url text,
  p_mode_event_id uuid,
  p_participant_id uuid,
  p_participant_event_id uuid,
  p_finalize_event_id uuid,
  p_reason text,
  p_duration_minutes integer DEFAULT 90
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_class learning.class%ROWTYPE;
  v_ends_at timestamptz := p_starts_at + make_interval(mins => p_duration_minutes);
  v_student_count integer;
  v_enrollment_id uuid;
  v_family_id uuid;
  v_student_person_id uuid;
  v_failure_reason text := 'ONLINE_PILOT_CREATE_FAILED';
  v_ok boolean;
BEGIN
  BEGIN
    IF (auth.write_context_is_live() AND auth.current_channel()='STAFF') IS NOT TRUE
       OR p_starts_at IS NULL
       OR p_starts_at <= clock_timestamp()
       OR p_duration_minutes IS NULL OR p_duration_minutes NOT IN (60,90)
       OR p_timezone IS NULL
       OR NOT EXISTS (
         SELECT 1 FROM pg_catalog.pg_timezone_names z WHERE z.name=p_timezone
       )
       OR p_meeting_url IS NULL
       OR length(p_meeting_url) NOT BETWEEN 30 AND 2048
       OR p_meeting_url !~ E'^https://meeting\\.tencent\\.com/[A-Za-z0-9][^[:space:]]*$'
       OR length(btrim(p_reason)) NOT BETWEEN 1 AND 100
       OR core.is_uuid_v7(p_slot_id) IS NOT TRUE
       OR core.is_uuid_v7(p_mode_event_id) IS NOT TRUE
       OR core.is_uuid_v7(p_participant_id) IS NOT TRUE
       OR core.is_uuid_v7(p_participant_event_id) IS NOT TRUE
       OR core.is_uuid_v7(p_finalize_event_id) IS NOT TRUE
    THEN
      v_failure_reason := 'ONLINE_PILOT_CONTEXT_OR_INPUT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_INPUT_DENIED';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM auth.principals p
      WHERE p.principal_id=auth.current_principal_id()
        AND p.person_id=auth.current_actor_person_id()
        AND p.person_id IS NOT NULL
        AND p.status='ACTIVE'
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_PRINCIPAL_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_PRINCIPAL_DENIED';
    END IF;

    SELECT c.* INTO v_class
    FROM learning.class c
    WHERE c.class_id=p_class_id
    FOR UPDATE;
    IF NOT FOUND OR v_class.status NOT IN ('OPEN','RUNNING') OR v_class.capacity<>1 THEN
      v_failure_reason := 'ONLINE_PILOT_ONE_STUDENT_CLASS_REQUIRED';
      RAISE EXCEPTION 'ONLINE_PILOT_CLASS_DENIED';
    END IF;

    SELECT count(*) INTO v_student_count
    FROM learning.enrollment_class ec
    JOIN learning.enrollment e ON e.enrollment_id=ec.enrollment_id
    WHERE ec.class_id=p_class_id
      AND ec.status='ACTIVE'
      AND e.status='ACTIVE';
    IF v_student_count<>1 THEN
      v_failure_reason := 'ONLINE_PILOT_EXACTLY_ONE_ACTIVE_STUDENT_REQUIRED';
      RAISE EXCEPTION 'ONLINE_PILOT_ROSTER_DENIED';
    END IF;

    SELECT ec.enrollment_id,ec.family_id,ec.student_person_id
      INTO v_enrollment_id,v_family_id,v_student_person_id
    FROM learning.enrollment_class ec
    JOIN learning.enrollment e ON e.enrollment_id=ec.enrollment_id
    WHERE ec.class_id=p_class_id
      AND ec.status='ACTIVE'
      AND e.status='ACTIVE'
    LIMIT 1;

    IF NOT EXISTS (
      SELECT 1
      FROM learning.teacher t
      JOIN learning.teacher_assignment a
        ON a.teacher_person_id=t.teacher_person_id
      WHERE t.teacher_person_id=auth.current_actor_person_id()
        AND t.status='ACTIVE'
        AND a.class_id=p_class_id
        AND a.role='LEAD'
        AND a.status='ACTIVE'
        AND a.revoked_at IS NULL
        AND a.valid_from<=clock_timestamp()
        AND a.valid_until>clock_timestamp()
        AND a.valid_from<=p_starts_at
        AND a.valid_until>=v_ends_at
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_LEAD_ASSIGNMENT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_LEAD_DENIED';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM learning.online_pilot_teacher_availability av
      WHERE av.teacher_person_id=auth.current_actor_person_id()
        AND av.starts_at<=p_starts_at
        AND av.ends_at>=v_ends_at
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_AVAILABILITY_REQUIRED';
      RAISE EXCEPTION 'ONLINE_PILOT_AVAILABILITY_DENIED';
    END IF;

    IF learning.teacher_has_class_access(p_class_id,v_student_person_id) IS NOT TRUE THEN
      v_failure_reason := 'ONLINE_PILOT_ASSIGNMENT_OR_CONSENT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_ACCESS_DENIED';
    END IF;

    INSERT INTO learning.schedule_slot(
      slot_id,class_id,teacher_person_id,starts_at,ends_at,status,created_by_principal_id
    ) VALUES (
      p_slot_id,p_class_id,auth.current_actor_person_id(),p_starts_at,v_ends_at,
      'SCHEDULED',auth.current_principal_id()
    );

    v_ok := learning.set_slot_delivery(
      p_slot_id,'ONLINE',NULL,p_timezone,p_mode_event_id,p_reason
    );
    IF v_ok IS NOT TRUE THEN
      v_failure_reason := 'ONLINE_PILOT_B0_MODE_SET_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_MODE_DENIED';
    END IF;

    v_ok := learning.assign_slot_participant(
      p_participant_id,p_slot_id,v_enrollment_id,'ONLINE',p_participant_event_id,p_reason
    );
    IF v_ok IS NOT TRUE THEN
      v_failure_reason := 'ONLINE_PILOT_B0_PARTICIPANT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_PARTICIPANT_DENIED';
    END IF;

    v_ok := learning.finalize_slot_delivery(p_slot_id,p_finalize_event_id,p_reason);
    IF v_ok IS NOT TRUE THEN
      v_failure_reason := 'ONLINE_PILOT_B0_FINALIZE_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_FINALIZE_DENIED';
    END IF;

    INSERT INTO learning.online_pilot_detail(
      slot_id,provider,meeting_url,created_by_principal_id
    ) VALUES (
      p_slot_id,'TENCENT_MEETING',p_meeting_url,auth.current_principal_id()
    );

    RETURN audit.record_write_decision(
      'CREATE','LEARNING_ONLINE_PILOT',p_slot_id,true,CASE p_duration_minutes WHEN 60 THEN 'ONLINE_60M_CREATED' ELSE 'ONLINE_90M_CREATED' END
    );
  EXCEPTION WHEN OTHERS THEN
    RETURN audit.record_write_decision(
      'CREATE','LEARNING_ONLINE_PILOT',p_slot_id,false,v_failure_reason
    );
  END;
END
$fn$;

CREATE FUNCTION learning.read_online_pilot_teacher_calendar(
  p_from timestamptz,
  p_until timestamptz
) RETURNS TABLE(
  slot_id uuid,
  class_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  timezone_name text,
  meeting_url text,
  student_person_id uuid
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_row record;
  v_count integer := 0;
BEGIN
  IF (auth.write_context_is_live() AND auth.current_channel()='STAFF'
      AND p_from IS NOT NULL AND p_until IS NOT NULL
      AND p_until>p_from AND p_until-p_from<=interval '31 days') IS NOT TRUE
  THEN
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT_CALENDAR',NULL,'DENY','TEACHER_SCOPE_OR_RANGE_DENIED'
    );
    RETURN;
  END IF;

  FOR v_row IN
    SELECT s.slot_id,s.class_id,s.starts_at,s.ends_at,s.timezone_name,
           d.meeting_url,sp.student_person_id
    FROM learning.schedule_slot s
    JOIN learning.online_pilot_detail d ON d.slot_id=s.slot_id
    JOIN learning.schedule_slot_participant sp
      ON sp.slot_id=s.slot_id AND sp.status='ASSIGNED'
         AND sp.participation_mode='ONLINE'
    JOIN learning.teacher t ON t.teacher_person_id=s.teacher_person_id
    JOIN learning.teacher_assignment a
      ON a.class_id=s.class_id AND a.teacher_person_id=s.teacher_person_id
    WHERE s.status='SCHEDULED'
      AND s.delivery_mode='ONLINE'
      AND s.delivery_status='FINALIZED'
      AND s.teacher_person_id=auth.current_actor_person_id()
      AND t.status='ACTIVE'
      AND a.role='LEAD'
      AND a.status='ACTIVE'
      AND a.revoked_at IS NULL
      AND a.valid_from<=clock_timestamp()
      AND a.valid_until>clock_timestamp()
      AND a.valid_from<=s.starts_at
      AND a.valid_until>=s.ends_at
      AND learning.has_learning_consent_for_subject(sp.family_id,sp.student_person_id)
      AND s.starts_at<p_until
      AND s.ends_at>p_from
    ORDER BY s.starts_at,s.slot_id
  LOOP
    v_count := v_count+1;
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT',v_row.slot_id,'ALLOW','TEACHER_CALENDAR'
    );
    slot_id := v_row.slot_id;
    class_id := v_row.class_id;
    starts_at := v_row.starts_at;
    ends_at := v_row.ends_at;
    timezone_name := v_row.timezone_name;
    meeting_url := v_row.meeting_url;
    student_person_id := v_row.student_person_id;
    RETURN NEXT;
  END LOOP;

  IF v_count=0 THEN
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT_CALENDAR',NULL,'ALLOW','TEACHER_CALENDAR_EMPTY'
    );
  END IF;
END
$fn$;

CREATE FUNCTION learning.read_online_pilot_student_calendar(
  p_from timestamptz,
  p_until timestamptz
) RETURNS TABLE(
  slot_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  timezone_name text,
  course_title text
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_row record;
  v_count integer := 0;
BEGIN
  IF (auth.write_context_is_live()
      AND auth.current_channel() IN ('STUDENT','FAMILY')
      AND p_from IS NOT NULL AND p_until IS NOT NULL
      AND p_until>p_from AND p_until-p_from<=interval '31 days'
      AND EXISTS (
        SELECT 1 FROM core.student_profiles st
        WHERE st.person_id=auth.current_actor_person_id()
      )
      AND (
        (
          auth.current_channel()='STUDENT'
          AND auth.current_family_id() IS NULL
          AND EXISTS (
            SELECT 1 FROM core.family_memberships sm
            WHERE sm.person_id=auth.current_actor_person_id()
              AND sm.valid_from<=clock_timestamp()
              AND (sm.valid_until IS NULL OR sm.valid_until>clock_timestamp())
          )
        )
        OR (
          auth.current_channel()='FAMILY'
          AND auth.current_family_id() IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM core.family_memberships fm
            WHERE fm.family_id=auth.current_family_id()
              AND fm.person_id=auth.current_actor_person_id()
              AND fm.valid_from<=clock_timestamp()
              AND (fm.valid_until IS NULL OR fm.valid_until>clock_timestamp())
          )
        )
      )) IS NOT TRUE
  THEN
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT_CALENDAR',NULL,'DENY','STUDENT_CALENDAR_CONTEXT_OR_RANGE_DENIED'
    );
    RETURN;
  END IF;

  FOR v_row IN
    SELECT s.slot_id,s.starts_at,s.ends_at,s.timezone_name,c.title AS course_title
    FROM learning.schedule_slot s
    JOIN learning.schedule_slot_participant sp
      ON sp.slot_id=s.slot_id AND sp.status='ASSIGNED'
         AND sp.participation_mode='ONLINE'
    JOIN learning.enrollment_class ec
      ON ec.enrollment_id=sp.enrollment_id
     AND ec.class_id=sp.class_id
     AND ec.status='ACTIVE'
    JOIN learning.enrollment e
      ON e.enrollment_id=ec.enrollment_id AND e.status='ACTIVE'
    JOIN learning.course_version cv ON cv.course_version_id=ec.course_version_id
    JOIN learning.course c ON c.course_id=cv.course_id
    JOIN core.student_profiles st ON st.person_id=sp.student_person_id
    JOIN learning.teacher t ON t.teacher_person_id=s.teacher_person_id
    JOIN learning.teacher_assignment a
      ON a.class_id=s.class_id AND a.teacher_person_id=s.teacher_person_id
    WHERE s.status='SCHEDULED'
      AND s.delivery_mode='ONLINE'
      AND s.delivery_status='FINALIZED'
      AND st.person_id=auth.current_actor_person_id()
      AND learning.can_read_sensitive(sp.family_id,sp.student_person_id,s.class_id)
      AND EXISTS (
        SELECT 1 FROM core.family_memberships sm
        WHERE sm.family_id=sp.family_id
          AND sm.person_id=sp.student_person_id
          AND sm.valid_from<=clock_timestamp()
          AND (sm.valid_until IS NULL OR sm.valid_until>clock_timestamp())
      )
      AND (
        (
          auth.current_channel()='STUDENT'
          AND auth.current_family_id() IS NULL
        )
        OR (
          auth.current_channel()='FAMILY'
          AND auth.current_family_id()=sp.family_id
          AND EXISTS (
            SELECT 1 FROM core.family_memberships fm
            WHERE fm.family_id=sp.family_id
              AND fm.person_id=auth.current_actor_person_id()
              AND fm.valid_from<=clock_timestamp()
              AND (fm.valid_until IS NULL OR fm.valid_until>clock_timestamp())
          )
        )
      )
      AND t.status='ACTIVE'
      AND a.role='LEAD'
      AND a.status='ACTIVE'
      AND a.revoked_at IS NULL
      AND a.valid_from<=clock_timestamp()
      AND a.valid_until>clock_timestamp()
      AND a.valid_from<=s.starts_at
      AND a.valid_until>=s.ends_at
      AND s.starts_at<p_until
      AND s.ends_at>p_from
    ORDER BY s.starts_at,s.slot_id
  LOOP
    v_count := v_count+1;
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT',v_row.slot_id,'ALLOW','STUDENT_CALENDAR'
    );
    slot_id := v_row.slot_id;
    starts_at := v_row.starts_at;
    ends_at := v_row.ends_at;
    timezone_name := v_row.timezone_name;
    course_title := v_row.course_title;
    RETURN NEXT;
  END LOOP;

  IF v_count=0 THEN
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT_CALENDAR',NULL,'ALLOW','STUDENT_CALENDAR_EMPTY'
    );
  END IF;
END
$fn$;

CREATE FUNCTION learning.read_online_pilot_student_join(
  p_slot_id uuid
) RETURNS TABLE(
  slot_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  timezone_name text,
  meeting_url text,
  join_eligible boolean
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_row record;
BEGIN
  IF core.is_uuid_v7(p_slot_id) IS NOT TRUE
     OR auth.write_context_is_live() IS NOT TRUE
     OR auth.current_channel() NOT IN ('STUDENT','FAMILY')
  THEN
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT',p_slot_id,'DENY','STUDENT_CONTEXT_DENIED'
    );
    RETURN;
  END IF;

  SELECT s.slot_id,s.starts_at,s.ends_at,s.timezone_name,d.meeting_url
    INTO v_row
  FROM learning.schedule_slot s
  JOIN learning.online_pilot_detail d ON d.slot_id=s.slot_id
  JOIN learning.schedule_slot_participant sp
    ON sp.slot_id=s.slot_id AND sp.status='ASSIGNED'
       AND sp.participation_mode='ONLINE'
  JOIN learning.enrollment_class ec
    ON ec.enrollment_id=sp.enrollment_id
   AND ec.class_id=sp.class_id
   AND ec.status='ACTIVE'
  JOIN learning.enrollment e
    ON e.enrollment_id=ec.enrollment_id AND e.status='ACTIVE'
  JOIN core.student_profiles st ON st.person_id=sp.student_person_id
  WHERE s.slot_id=p_slot_id
    AND s.status='SCHEDULED'
    AND s.delivery_mode='ONLINE'
    AND s.delivery_status='FINALIZED'
    AND st.person_id=auth.current_actor_person_id()
    AND learning.can_read_sensitive(sp.family_id,sp.student_person_id,s.class_id)
    AND EXISTS (
      SELECT 1 FROM learning.teacher_assignment a
      JOIN learning.teacher t ON t.teacher_person_id=a.teacher_person_id AND t.status='ACTIVE'
      WHERE a.class_id=s.class_id AND a.teacher_person_id=s.teacher_person_id
        AND a.role='LEAD' AND a.status='ACTIVE' AND a.revoked_at IS NULL
        AND a.valid_from<=clock_timestamp() AND a.valid_until>clock_timestamp()
        AND a.valid_from<=s.starts_at AND a.valid_until>=s.ends_at
    )
    AND EXISTS (
      SELECT 1 FROM core.family_memberships sm
      WHERE sm.family_id=sp.family_id
        AND sm.person_id=sp.student_person_id
        AND sm.valid_from<=clock_timestamp()
        AND (sm.valid_until IS NULL OR sm.valid_until>clock_timestamp())
    )
    AND (
      auth.current_channel()='STUDENT'
      OR (
        auth.current_channel()='FAMILY'
        AND auth.current_family_id()=sp.family_id
        AND EXISTS (
          SELECT 1 FROM core.family_memberships fm
          WHERE fm.family_id=sp.family_id
            AND fm.person_id=auth.current_actor_person_id()
            AND fm.valid_from<=clock_timestamp()
            AND (fm.valid_until IS NULL OR fm.valid_until>clock_timestamp())
        )
      )
    )
    AND clock_timestamp()>=s.starts_at-interval '15 minutes'
    AND clock_timestamp()<s.ends_at;

  IF NOT FOUND THEN
    PERFORM audit.record_access_event(
      'READ','LEARNING_ONLINE_PILOT',p_slot_id,'DENY',
      'STUDENT_SCOPE_OR_JOIN_WINDOW_DENIED'
    );
    RETURN;
  END IF;

  PERFORM audit.record_access_event(
    'READ','LEARNING_ONLINE_PILOT',v_row.slot_id,'ALLOW','STUDENT_JOIN_ELIGIBLE'
  );
  slot_id := v_row.slot_id;
  starts_at := v_row.starts_at;
  ends_at := v_row.ends_at;
  timezone_name := v_row.timezone_name;
  meeting_url := v_row.meeting_url;
  join_eligible := true;
  RETURN NEXT;
END
$fn$;

CREATE FUNCTION learning.complete_online_pilot_slot(
  p_slot_id uuid,
  p_attendance_id uuid,
  p_attendance_status text,
  p_reason text
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_slot learning.schedule_slot%ROWTYPE;
  v_participant_count integer;
  v_enrollment_id uuid;
  v_ok boolean;
  v_failure_reason text := 'ONLINE_PILOT_COMPLETE_FAILED';
BEGIN
  BEGIN
    SELECT * INTO v_slot
    FROM learning.schedule_slot
    WHERE slot_id=p_slot_id
    FOR UPDATE;
    IF NOT FOUND
       OR v_slot.status<>'SCHEDULED'
       OR v_slot.delivery_mode<>'ONLINE'
       OR v_slot.delivery_status<>'FINALIZED'
       OR core.is_uuid_v7(p_attendance_id) IS NOT TRUE
       OR p_attendance_status NOT IN ('PRESENT','ABSENT','LATE','LEAVE')
       OR length(btrim(p_reason)) NOT BETWEEN 1 AND 100
       OR clock_timestamp()<v_slot.ends_at
       OR learning.teacher_can_schedule_slot(p_slot_id) IS NOT TRUE
    THEN
      v_failure_reason := 'ONLINE_PILOT_COMPLETE_SCOPE_OR_STATE_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_COMPLETE_DENIED';
    END IF;

    SELECT count(*)
      INTO v_participant_count
    FROM learning.schedule_slot_participant
    WHERE slot_id=p_slot_id AND status='ASSIGNED' AND participation_mode='ONLINE';
    IF v_participant_count<>1 THEN
      v_failure_reason := 'ONLINE_PILOT_SINGLE_PARTICIPANT_REQUIRED';
      RAISE EXCEPTION 'ONLINE_PILOT_PARTICIPANT_STATE_DENIED';
    END IF;
    SELECT enrollment_id INTO v_enrollment_id
    FROM learning.schedule_slot_participant
    WHERE slot_id=p_slot_id AND status='ASSIGNED' AND participation_mode='ONLINE'
    LIMIT 1;

    v_ok := learning.record_attendance(
      p_attendance_id,p_slot_id,v_enrollment_id,p_attendance_status
    );
    IF v_ok IS NOT TRUE THEN
      v_failure_reason := 'ONLINE_PILOT_ATTENDANCE_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_ATTENDANCE_DENIED';
    END IF;

    UPDATE learning.schedule_slot
    SET status='COMPLETED'
    WHERE slot_id=p_slot_id AND status='SCHEDULED';
    IF NOT FOUND THEN
      v_failure_reason := 'ONLINE_PILOT_COMPLETION_STATE_CHANGED';
      RAISE EXCEPTION 'ONLINE_PILOT_COMPLETION_STATE_CHANGED';
    END IF;

    RETURN audit.record_write_decision(
      'COMPLETE','LEARNING_ONLINE_PILOT',p_slot_id,true,'ONLINE_ATTENDANCE_COMPLETED'
    );
  EXCEPTION WHEN OTHERS THEN
    RETURN audit.record_write_decision(
      'COMPLETE','LEARNING_ONLINE_PILOT',p_slot_id,false,v_failure_reason
    );
  END;
END
$fn$;

CREATE FUNCTION learning.cancel_online_pilot_slot(
  p_slot_id uuid,
  p_event_id uuid,
  p_reason text
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_slot learning.schedule_slot%ROWTYPE;
  v_failure_reason text := 'ONLINE_PILOT_CANCEL_FAILED';
BEGIN
  BEGIN
    SELECT * INTO v_slot
    FROM learning.schedule_slot
    WHERE slot_id=p_slot_id
    FOR UPDATE;
    IF NOT FOUND
       OR v_slot.status<>'SCHEDULED'
       OR v_slot.delivery_mode<>'ONLINE'
       OR v_slot.delivery_status<>'FINALIZED'
       OR core.is_uuid_v7(p_event_id) IS NOT TRUE
       OR length(btrim(p_reason)) NOT BETWEEN 1 AND 100
       OR clock_timestamp()>=v_slot.starts_at
       OR learning.teacher_can_schedule_slot(p_slot_id) IS NOT TRUE
    THEN
      v_failure_reason := 'ONLINE_PILOT_CANCEL_SCOPE_OR_STATE_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_CANCEL_DENIED';
    END IF;

    UPDATE learning.schedule_slot
    SET status='CANCELLED'
    WHERE slot_id=p_slot_id AND status='SCHEDULED';
    IF NOT FOUND THEN
      v_failure_reason := 'ONLINE_PILOT_CANCEL_STATE_CHANGED';
      RAISE EXCEPTION 'ONLINE_PILOT_CANCEL_STATE_CHANGED';
    END IF;

    INSERT INTO learning.schedule_slot_event(
      event_id,slot_id,event_kind,from_mode,to_mode,reason_code,actor_principal_id
    ) VALUES (
      p_event_id,p_slot_id,'SLOT_CANCELLED','ONLINE','ONLINE',btrim(p_reason),
      auth.current_principal_id()
    );

    RETURN audit.record_write_decision(
      'CANCEL','LEARNING_ONLINE_PILOT',p_slot_id,true,'ONLINE_SLOT_CANCELLED'
    );
  EXCEPTION WHEN OTHERS THEN
    RETURN audit.record_write_decision(
      'CANCEL','LEARNING_ONLINE_PILOT',p_slot_id,false,v_failure_reason
    );
  END;
END
$fn$;

CREATE FUNCTION learning.reschedule_online_pilot_slot(
  p_slot_id uuid,
  p_new_starts_at timestamptz,
  p_reason text
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,auth,core,learning,audit
AS $fn$
DECLARE
  v_slot learning.schedule_slot%ROWTYPE;
  v_new_ends_at timestamptz;
  v_family_id uuid;
  v_student_person_id uuid;
  v_participant_count integer;
  v_failure_reason text := 'ONLINE_PILOT_RESCHEDULE_FAILED';
BEGIN
  BEGIN
    SELECT * INTO v_slot
    FROM learning.schedule_slot
    WHERE slot_id=p_slot_id
    FOR UPDATE;
    IF NOT FOUND
       OR v_slot.status<>'SCHEDULED'
       OR v_slot.delivery_mode<>'ONLINE'
       OR v_slot.delivery_status<>'FINALIZED'
       OR p_new_starts_at IS NULL
       OR p_new_starts_at<=clock_timestamp()
       OR v_slot.ends_at-v_slot.starts_at NOT IN (interval '60 minutes', interval '90 minutes')
       OR p_new_starts_at=v_slot.starts_at
       OR length(btrim(p_reason)) NOT BETWEEN 1 AND 100
       OR clock_timestamp()>=v_slot.starts_at
       OR learning.teacher_can_schedule_slot(p_slot_id) IS NOT TRUE
    THEN
      v_failure_reason := 'ONLINE_PILOT_RESCHEDULE_SCOPE_OR_STATE_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_RESCHEDULE_DENIED';
    END IF;
    v_new_ends_at := p_new_starts_at + (v_slot.ends_at-v_slot.starts_at);

    SELECT count(*)
      INTO v_participant_count
    FROM learning.schedule_slot_participant
    WHERE slot_id=p_slot_id AND status='ASSIGNED' AND participation_mode='ONLINE';
    IF v_participant_count<>1 THEN
      v_failure_reason := 'ONLINE_PILOT_PARTICIPANT_OR_CONSENT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_RESCHEDULE_PARTICIPANT_DENIED';
    END IF;
    SELECT family_id,student_person_id
      INTO v_family_id,v_student_person_id
    FROM learning.schedule_slot_participant
    WHERE slot_id=p_slot_id AND status='ASSIGNED' AND participation_mode='ONLINE';
    IF learning.has_learning_consent_for_subject(v_family_id,v_student_person_id) IS NOT TRUE THEN
      v_failure_reason := 'ONLINE_PILOT_PARTICIPANT_OR_CONSENT_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_RESCHEDULE_CONSENT_DENIED';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM learning.teacher_assignment a
      JOIN learning.teacher t ON t.teacher_person_id=a.teacher_person_id
      WHERE a.class_id=v_slot.class_id
        AND a.teacher_person_id=auth.current_actor_person_id()
        AND a.role='LEAD'
        AND a.status='ACTIVE'
        AND a.revoked_at IS NULL
        AND t.status='ACTIVE'
        AND a.valid_from<=clock_timestamp()
        AND a.valid_until>clock_timestamp()
        AND a.valid_from<=p_new_starts_at
        AND a.valid_until>=v_new_ends_at
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_NEW_LEAD_WINDOW_DENIED';
      RAISE EXCEPTION 'ONLINE_PILOT_NEW_ASSIGNMENT_DENIED';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM learning.online_pilot_teacher_availability av
      WHERE av.teacher_person_id=auth.current_actor_person_id()
        AND av.starts_at<=p_new_starts_at
        AND av.ends_at>=v_new_ends_at
    ) THEN
      v_failure_reason := 'ONLINE_PILOT_AVAILABILITY_REQUIRED';
      RAISE EXCEPTION 'ONLINE_PILOT_AVAILABILITY_DENIED';
    END IF;

    UPDATE learning.schedule_slot
    SET starts_at=p_new_starts_at,ends_at=v_new_ends_at
    WHERE slot_id=p_slot_id AND status='SCHEDULED';
    IF NOT FOUND THEN
      v_failure_reason := 'ONLINE_PILOT_RESCHEDULE_STATE_CHANGED';
      RAISE EXCEPTION 'ONLINE_PILOT_RESCHEDULE_STATE_CHANGED';
    END IF;

    UPDATE learning.schedule_slot_participant
    SET starts_at=p_new_starts_at,ends_at=v_new_ends_at
    WHERE slot_id=p_slot_id AND status='ASSIGNED' AND participation_mode='ONLINE';
    IF NOT FOUND THEN
      v_failure_reason := 'ONLINE_PILOT_RESCHEDULE_PARTICIPANT_STATE_CHANGED';
      RAISE EXCEPTION 'ONLINE_PILOT_RESCHEDULE_PARTICIPANT_STATE_CHANGED';
    END IF;

    RETURN audit.record_write_decision(
      'RESCHEDULE','LEARNING_ONLINE_PILOT',p_slot_id,true,CASE WHEN v_slot.ends_at-v_slot.starts_at=interval '60 minutes' THEN 'ONLINE_60M_RESCHEDULED' ELSE 'ONLINE_90M_RESCHEDULED' END
    );
  EXCEPTION WHEN exclusion_violation THEN
    RETURN audit.record_write_decision(
      'RESCHEDULE','LEARNING_ONLINE_PILOT',p_slot_id,false,'ONLINE_OR_STUDENT_OVERLAP_DENIED'
    );
  WHEN OTHERS THEN
    RETURN audit.record_write_decision(
      'RESCHEDULE','LEARNING_ONLINE_PILOT',p_slot_id,false,v_failure_reason
    );
  END;
END
$fn$;

REVOKE EXECUTE ON FUNCTION learning.create_online_pilot_slot(
  uuid,uuid,timestamptz,text,text,uuid,uuid,uuid,uuid,text,integer
) FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.set_online_pilot_availability(uuid,timestamptz,timestamptz)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.read_online_pilot_teacher_calendar(timestamptz,timestamptz)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.read_online_pilot_student_calendar(timestamptz,timestamptz)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.read_online_pilot_student_join(uuid)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.complete_online_pilot_slot(uuid,uuid,text,text)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.cancel_online_pilot_slot(uuid,uuid,text)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
REVOKE EXECUTE ON FUNCTION learning.reschedule_online_pilot_slot(uuid,timestamptz,text)
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;

GRANT EXECUTE ON FUNCTION learning.create_online_pilot_slot(
  uuid,uuid,timestamptz,text,text,uuid,uuid,uuid,uuid,text,integer
) TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.set_online_pilot_availability(uuid,timestamptz,timestamptz)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.read_online_pilot_teacher_calendar(timestamptz,timestamptz)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.read_online_pilot_student_calendar(timestamptz,timestamptz)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.read_online_pilot_student_join(uuid)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.complete_online_pilot_slot(uuid,uuid,text,text)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.cancel_online_pilot_slot(uuid,uuid,text)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION learning.reschedule_online_pilot_slot(uuid,timestamptz,text)
  TO phoenix_canonical_app;

COMMIT;
