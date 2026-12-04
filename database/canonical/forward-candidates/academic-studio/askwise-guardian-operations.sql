-- Isolated Family OS projection over Canonical Learning and Academy evidence.
BEGIN;

DO $guard$
BEGIN
  IF current_database()<>'phoenix_canonical_dev'
    OR current_setting('phoenix.academic_guardian_operations_candidate',true) IS DISTINCT FROM 'isolated'
    OR (SELECT count(*) FROM canonical_migrations.applied)<>37
    OR NOT EXISTS (SELECT FROM canonical_migrations.applied
      WHERE migration_name='0037_scoped_public_id_projection_read_audit.sql')
    OR to_regprocedure('academy.list_askwise_published_for_family()') IS NULL THEN
    RAISE EXCEPTION 'ACADEMY_GUARDIAN_OPERATIONS_REQUIRES_ISOLATED_CANONICAL_0037';
  END IF;
END
$guard$;

CREATE FUNCTION academy.read_guardian_learning()
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog
AS $fn$
DECLARE
  family uuid := auth.current_family_id();
  allowed boolean := coalesce(auth.write_context_is_live() AND auth.current_channel()='FAMILY'
    AND auth.can_open_parent_view(family),false);
BEGIN
  PERFORM audit.record_access_event('LIST','ACADEMY_GUARDIAN_LEARNING',NULL,
    CASE WHEN allowed THEN 'ALLOW' ELSE 'DENY' END,
    CASE WHEN allowed THEN 'GUARDIAN_BOUND_FAMILY' ELSE 'FAMILY_PARENT_VIEW_OR_CONTEXT_DENIED' END);
  IF NOT allowed THEN
    RETURN NULL;
  END IF;

  RETURN (
    WITH roster AS MATERIALIZED (
      SELECT ec.enrollment_id,ec.class_id,ec.student_person_id,ec.joined_at,c.title AS course_title,
        integration.lookup_projection_public_id('STUDENT_PROFILE',ec.student_person_id) AS student_ref
      FROM learning.enrollment_class ec
      JOIN learning.enrollment en ON en.enrollment_id=ec.enrollment_id
      JOIN learning.course_version cv ON cv.course_version_id=ec.course_version_id
      JOIN learning.course c ON c.course_id=cv.course_id
      WHERE ec.family_id=family AND ec.status='ACTIVE' AND en.status IN ('ACTIVE','COMPLETED')
        AND learning.can_read_sensitive(family,ec.student_person_id,ec.class_id)
    ), students AS MATERIALIZED (
      SELECT DISTINCT student_person_id,student_ref FROM roster WHERE student_ref IS NOT NULL
      ORDER BY student_ref LIMIT 20
    ), enrollments AS MATERIALIZED (
      SELECT student.student_person_id,student.student_ref,course.enrollment_id,course.course_title
      FROM students student
      CROSS JOIN LATERAL (
        SELECT DISTINCT enrolled.enrollment_id,enrolled.course_title
        FROM roster enrolled WHERE enrolled.student_person_id=student.student_person_id
        ORDER BY enrolled.course_title,enrolled.enrollment_id LIMIT 20
      ) course
    ), practices AS MATERIALIZED (
      SELECT en.enrollment_id,en.student_ref,en.course_title,assignment.assignment_id,
        assignment.published_at AS assigned_at,version.title AS practice_title,
        feedback.official_summary,feedback.published_at AS reviewed_at,
        CASE WHEN feedback.published_at IS NOT NULL THEN 'REVIEWED'
          WHEN EXISTS (SELECT FROM academy.askwise_attempt a WHERE a.assignment_id=assignment.assignment_id)
          THEN 'SUBMITTED' ELSE 'ASSIGNED' END AS progress_status
      FROM enrollments en
      JOIN roster ON roster.enrollment_id=en.enrollment_id
      JOIN academy.askwise_assignment assignment
        ON assignment.enrollment_id=en.enrollment_id AND assignment.class_id=roster.class_id
        AND assignment.family_id=family AND assignment.status='PUBLISHED'
      JOIN academy.askwise_exercise_version version ON version.exercise_version_id=assignment.exercise_version_id
      LEFT JOIN LATERAL (
        SELECT review.official_summary,publication.published_at
        FROM academy.askwise_review_publication publication
        JOIN academy.askwise_official_review review USING (review_id,attempt_id,assignment_id,exercise_version_id)
        WHERE publication.assignment_id=assignment.assignment_id
        ORDER BY publication.published_at DESC,publication.publication_id DESC LIMIT 1
      ) feedback ON true
    )
    SELECT jsonb_build_object('role','PARENT','students',coalesce(jsonb_agg(jsonb_build_object(
      'ref',student.student_ref,'name',left(person.display_name,180),'plan',NULL,
      'courses',practice_rows.items,'academyCourses',academy_rows.items
    ) ORDER BY student.student_ref),'[]'::jsonb))
    FROM students student
    JOIN core.people person ON person.person_id=student.student_person_id
    CROSS JOIN LATERAL (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'title',left(p.course_title,180),'teacherArrangement',NULL,'practiceTitle',left(p.practice_title,180),
        'status',p.progress_status,
        'feedback',CASE WHEN p.reviewed_at IS NOT NULL THEN jsonb_build_object(
          'publication','PUBLISHED','summary',left(p.official_summary,1200),'nextPractice',NULL
        ) END
      ) ORDER BY p.reviewed_at DESC NULLS LAST,p.assigned_at DESC,p.assignment_id),'[]'::jsonb) AS items
      FROM (
        SELECT * FROM practices p WHERE p.student_ref=student.student_ref
        ORDER BY p.reviewed_at DESC NULLS LAST,p.assigned_at DESC,p.assignment_id LIMIT 20
      ) p
    ) practice_rows
    CROSS JOIN LATERAL (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'title',left(en.course_title,180),'lessons',lessons.items,'reports',reports.items,
        'progress',jsonb_build_object('assigned',totals.assigned,'submitted',totals.submitted,'reviewed',totals.reviewed)
      ) ORDER BY en.course_title,en.enrollment_id),'[]'::jsonb) AS items
      FROM enrollments en
      CROSS JOIN LATERAL (
        SELECT count(*) AS assigned,
          count(*) FILTER (WHERE p.progress_status IN ('SUBMITTED','REVIEWED')) AS submitted,
          count(*) FILTER (WHERE p.progress_status='REVIEWED') AS reviewed
        FROM practices p WHERE p.enrollment_id=en.enrollment_id
      ) totals
      CROSS JOIN LATERAL (
        SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'startsAt',slot.starts_at,'endsAt',slot.ends_at,'status',slot.status,'summary',card.summary_text,
          'summaryPublication',CASE WHEN card.summary_text IS NOT NULL THEN 'PUBLISHED' END
        )) || jsonb_build_object('attendance',coalesce(correction.new_status,attendance.status))
          ORDER BY slot.starts_at DESC,slot.slot_id),'[]'::jsonb) AS items
        FROM (
          SELECT s.slot_id,s.class_id,s.starts_at,s.ends_at,s.status
          FROM roster
          JOIN learning.schedule_slot s ON s.class_id=roster.class_id AND s.starts_at>=roster.joined_at
          WHERE roster.enrollment_id=en.enrollment_id
          ORDER BY s.starts_at DESC,s.slot_id LIMIT 20
        ) slot
        LEFT JOIN learning.attendance_record attendance
          ON attendance.slot_id=slot.slot_id AND attendance.enrollment_id=en.enrollment_id
        LEFT JOIN LATERAL (
          SELECT entry.new_status
          FROM learning.attendance_correction entry WHERE entry.attendance_id=attendance.attendance_id
          ORDER BY entry.corrected_at DESC,entry.correction_id DESC LIMIT 1
        ) correction ON true
        LEFT JOIN LATERAL (
          SELECT visible.summary_text
          FROM learning.after_class_card entry
          CROSS JOIN LATERAL learning.read_published_card(entry.card_id) visible
          WHERE entry.slot_id=slot.slot_id AND entry.enrollment_id=en.enrollment_id AND entry.status='PUBLISHED'
          ORDER BY visible.published_at DESC,entry.card_id DESC LIMIT 1
        ) card ON true
      ) lessons
      CROSS JOIN LATERAL (
        SELECT coalesce(jsonb_agg(jsonb_build_object('period',visible.period_label,'summary',visible.summary_text,
          'publication','PUBLISHED')
          ORDER BY report.updated_at DESC,report.report_id DESC),'[]'::jsonb) AS items
        FROM (
          SELECT r.report_id,r.updated_at FROM learning.stage_report r
          WHERE r.enrollment_id=en.enrollment_id AND r.status='PUBLISHED'
          ORDER BY r.updated_at DESC,r.report_id DESC LIMIT 8
        ) report
        CROSS JOIN LATERAL learning.read_published_stage_report(report.report_id) visible
      ) reports
      WHERE en.student_ref=student.student_ref
    ) academy_rows
  );
END
$fn$;

REVOKE ALL ON FUNCTION academy.read_guardian_learning()
  FROM PUBLIC,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT EXECUTE ON FUNCTION academy.read_guardian_learning() TO phoenix_canonical_app;
COMMIT;
