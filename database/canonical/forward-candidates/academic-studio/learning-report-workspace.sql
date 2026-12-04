-- Isolated workspace for the existing Canonical after-class and stage records.
BEGIN;

DO $guard$
BEGIN
  IF current_database()<>'phoenix_canonical_dev'
    OR current_setting('phoenix.academic_learning_report_candidate',true) IS DISTINCT FROM 'isolated'
    OR (SELECT count(*) FROM canonical_migrations.applied)<>37
    OR NOT EXISTS (SELECT FROM canonical_migrations.applied
      WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql')
    OR to_regprocedure('academy.list_askwise_teacher_roster()') IS NULL
    OR to_regprocedure('learning.has_academy_capability(text)') IS NULL THEN
    RAISE EXCEPTION 'ACADEMY_REPORTS_REQUIRE_ISOLATED_CANONICAL_0037';
  END IF;
END
$guard$;

-- Unscoped normalization is internal. Neither application nor reader can call it.
CREATE FUNCTION academy.learning_report_rows(p_id uuid)
RETURNS TABLE(kind text,id uuid,enrollment_id uuid,class_id uuid,slot_id uuid,family_id uuid,
  student_id uuid,author_id uuid,label text,summary text,status text,changed_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog
AS $fn$
  SELECT 'AFTER_CLASS',a.card_id,a.enrollment_id,a.class_id,a.slot_id,a.family_id,a.student_person_id,
    a.author_teacher_person_id,to_char(s.starts_at AT TIME ZONE 'Asia/Hong_Kong','YYYY-MM-DD HH24:MI')||' HKT',
    a.summary_text,a.status,a.updated_at
  FROM learning.after_class_card a JOIN learning.schedule_slot s USING (slot_id)
  WHERE p_id IS NULL OR a.card_id=p_id
  UNION ALL
  SELECT 'STAGE',r.report_id,r.enrollment_id,NULL::uuid,NULL::uuid,r.family_id,r.student_person_id,
    r.author_teacher_person_id,r.period_label,r.summary_text,r.status,r.updated_at
  FROM learning.stage_report r WHERE p_id IS NULL OR r.report_id=p_id
$fn$;

CREATE FUNCTION academy.read_learning_report_workspace()
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE
  actor uuid := auth.current_actor_person_id();
  reviewer boolean := learning.has_academy_capability('ACADEMY_ADMIN')
    OR learning.has_academy_capability('ACADEMY_FOUNDER');
  allowed boolean := coalesce(auth.write_context_is_live() AND auth.current_channel()='STAFF'
    AND (reviewer OR learning.current_staff_kind()='TEACHER'),false);
BEGIN
  PERFORM audit.record_access_event('LIST','ACADEMY_LEARNING_REPORTS',NULL,
    CASE WHEN allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN allowed THEN 'LIVE_ACADEMY_REPORT_WORKSPACE' ELSE 'ACADEMY_REPORT_SCOPE_DENIED' END);
  IF NOT allowed THEN RETURN NULL; END IF;
  RETURN (
    WITH roster AS MATERIALIZED (
      SELECT r.*,course.title AS course_title
      FROM academy.list_askwise_teacher_roster() r
      JOIN learning.course_version cv USING (course_version_id)
      JOIN learning.course course USING (course_id)
    ), visible AS (
      SELECT r.*,person.display_name,course.title,
        r.author_id=actor AND EXISTS (
          SELECT FROM roster g WHERE g.enrollment_id=r.enrollment_id AND (r.class_id IS NULL OR g.class_id=r.class_id)
        ) AS owned,
        reviewer AND r.status IN ('SUBMITTED','PUBLISHED','RETRACTED')
          AND learning.has_learning_consent_for_subject(r.family_id,r.student_id) AS reviewable
      FROM academy.learning_report_rows(NULL) r
      JOIN learning.enrollment enrollment USING (enrollment_id)
      JOIN learning.course_version cv USING (course_version_id)
      JOIN learning.course course USING (course_id)
      JOIN core.people person ON person.person_id=r.student_id
    )
    SELECT jsonb_build_object('reviewer',reviewer,'classes',(
      SELECT coalesce(jsonb_agg(jsonb_build_object('enrollmentId',g.enrollment_id,'classId',g.class_id,
        'studentName',g.student_name,'courseTitle',g.course_title,'completedLessons',(
          SELECT coalesce(jsonb_agg(jsonb_build_object('slotId',slot.slot_id,'startsAt',slot.starts_at)
            ORDER BY slot.starts_at DESC,slot.slot_id),'[]'::jsonb)
          FROM (
            SELECT s.slot_id,s.starts_at FROM learning.schedule_slot s
            JOIN learning.enrollment_class ec ON ec.class_id=s.class_id AND ec.enrollment_id=g.enrollment_id
            WHERE s.class_id=g.class_id AND s.status='COMPLETED' AND s.starts_at>=ec.joined_at
            ORDER BY s.starts_at DESC,s.slot_id LIMIT 20
          ) slot
        )) ORDER BY g.student_name,g.class_id,g.enrollment_id),'[]'::jsonb)
      FROM roster g
    ),'records',(
      SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'studentName',r.display_name,
        'courseTitle',r.title,'label',r.label,'summary',r.summary,'status',r.status,
        'canSubmit',r.owned AND r.status='DRAFT','canPublish',r.reviewable AND r.status='SUBMITTED',
        'canRetract',r.reviewable AND r.status='PUBLISHED')
        ORDER BY (r.status='SUBMITTED') DESC,r.changed_at DESC,r.kind,r.id),'[]'::jsonb)
      FROM (
        SELECT * FROM visible WHERE owned OR reviewable
        ORDER BY (status='SUBMITTED') DESC,changed_at DESC,kind,id LIMIT 60
      ) r
    ))
  );
END
$fn$;

CREATE FUNCTION academy.change_learning_report(
  p_kind text,p_action text,p_id uuid,p_enrollment uuid,p_slot uuid,p_period text,p_summary text,p_request uuid
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE
  record_row record;
  actor uuid := auth.current_actor_person_id();
  desired text;
  saved boolean;
BEGIN
  IF NOT coalesce(auth.current_channel()='STAFF' AND auth.write_context_is_live()
      AND p_kind IN ('AFTER_CLASS','STAGE') AND core.is_uuid_v7(p_id),false) THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('academy-report:'||p_kind||':'||p_id,0));

  IF p_action='SAVE' THEN
    IF NOT coalesce(core.is_uuid_v7(p_enrollment) AND EXISTS (
      SELECT FROM academy.list_askwise_teacher_roster() roster
      JOIN learning.enrollment_class ec USING (enrollment_id,class_id)
      WHERE roster.enrollment_id=p_enrollment
        AND (p_kind='STAGE' OR EXISTS (
          SELECT FROM learning.schedule_slot slot WHERE slot.slot_id=p_slot AND slot.class_id=roster.class_id
            AND slot.status='COMPLETED' AND slot.starts_at>=ec.joined_at))
    ) AND length(btrim(p_summary)) BETWEEN 1 AND CASE WHEN p_kind='STAGE' THEN 4000 ELSE 2000 END
      AND (p_kind='AFTER_CLASS' OR length(btrim(p_period)) BETWEEN 1 AND 60),false) THEN
      RETURN NULL;
    END IF;
    SELECT * INTO record_row FROM academy.learning_report_rows(p_id) WHERE kind=p_kind;
    IF FOUND THEN
      IF record_row.enrollment_id<>p_enrollment OR record_row.author_id<>actor THEN RETURN NULL; END IF;
      IF record_row.summary=p_summary AND
        (p_kind='STAGE' AND record_row.label=p_period OR p_kind='AFTER_CLASS' AND record_row.slot_id=p_slot) THEN
        RETURN jsonb_build_object('id',p_id,'status',record_row.status,'replayed',true);
      END IF;
      RETURN jsonb_build_object('conflict',true);
    END IF;
    saved := CASE WHEN p_kind='AFTER_CLASS' THEN learning.save_after_class_card(p_id,p_slot,p_enrollment,p_summary)
      ELSE learning.save_stage_report(p_id,p_enrollment,p_period,p_summary) END;
    desired := 'DRAFT';
  ELSE
    -- Match the native row lock so concurrent requests through existing
    -- Canonical functions cannot change state between the check and the write.
    IF p_kind='STAGE' THEN
      PERFORM 1 FROM learning.stage_report WHERE report_id=p_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM learning.after_class_card WHERE card_id=p_id FOR UPDATE;
    END IF;
    SELECT * INTO record_row FROM academy.learning_report_rows(p_id) WHERE kind=p_kind;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF p_action='SUBMIT' THEN
      IF record_row.author_id<>actor OR NOT EXISTS (
        SELECT FROM academy.list_askwise_teacher_roster() roster WHERE roster.enrollment_id=record_row.enrollment_id
          AND (record_row.class_id IS NULL OR roster.class_id=record_row.class_id)
      ) THEN RETURN NULL; END IF;
      IF record_row.status<>'DRAFT' THEN
        RETURN jsonb_build_object('id',p_id,'status',record_row.status,'replayed',true);
      END IF;
      desired := 'SUBMITTED';
      saved := CASE WHEN p_kind='STAGE' THEN learning.advance_stage_report(p_id,desired)
        ELSE learning.submit_after_class_card(p_id) END;
    ELSIF p_action IN ('PUBLISH','RETRACT') THEN
      IF NOT coalesce(core.is_uuid_v7(p_request)
        AND (learning.has_academy_capability('ACADEMY_ADMIN') OR learning.has_academy_capability('ACADEMY_FOUNDER'))
        AND learning.has_learning_consent_for_subject(record_row.family_id,record_row.student_id),false)
        OR record_row.status='DRAFT' THEN RETURN NULL; END IF;
      desired := CASE WHEN p_action='PUBLISH' THEN 'PUBLISHED' ELSE 'RETRACTED' END;
      IF record_row.status=desired THEN
        RETURN jsonb_build_object('id',p_id,'status',desired,'replayed',true);
      END IF;
      IF record_row.status<>(CASE WHEN p_action='PUBLISH' THEN 'SUBMITTED' ELSE 'PUBLISHED' END) THEN
        RETURN jsonb_build_object('conflict',true);
      END IF;
      saved := CASE WHEN p_kind='STAGE' THEN learning.advance_stage_report(p_id,desired)
        WHEN p_action='PUBLISH' THEN learning.publish_after_class_card(p_request,p_id)
        ELSE learning.retract_after_class_card(p_request,p_id) END;
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  IF saved THEN RETURN jsonb_build_object('id',p_id,'status',desired,'replayed',false); END IF;
  RETURN jsonb_build_object('conflict',true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('conflict',true);
END
$fn$;

REVOKE ALL ON FUNCTION academy.learning_report_rows(uuid),academy.read_learning_report_workspace(),
  academy.change_learning_report(text,text,uuid,uuid,uuid,text,text,uuid)
FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT EXECUTE ON FUNCTION academy.read_learning_report_workspace(),
  academy.change_learning_report(text,text,uuid,uuid,uuid,text,text,uuid) TO phoenix_canonical_app;
COMMIT;
