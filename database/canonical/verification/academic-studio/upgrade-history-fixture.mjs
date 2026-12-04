import assert from 'node:assert/strict';

// The fixture deliberately uses the same synthetic actor IDs as the existing
// Academic Studio verification data.  This lets the PG runner reuse its
// scoped HTTP actors while keeping this helper independent of that runner.
const id = value => `01930000-0000-7000-8000-${String(value).padStart(12, '0')}`;

const fixture = Object.freeze({
  teacherPrincipalId: id(11),
  teacherPersonId: id(1),
  studentPrincipalId: id(12),
  studentPersonId: id(2),
  guardianPrincipalId: id(13),
  guardianPersonId: id(3),
  familyId: id(100),
  courseId: id(51),
  courseVersionId: id(52),
  classId: id(53),
  teacherAssignmentId: id(54),
  enrollmentId: id(55),
  exerciseId: id(1321),
  versionId: id(1322),
  exerciseReviewEventId: id(1323),
  exerciseReviewRequestId: id(1324),
  assignmentId: id(1325),
  firstAttemptId: id(1326),
  firstAttemptRequestId: id(1327),
  latestAttemptId: id(1328),
  latestAttemptRequestId: id(1329),
  reviewId: id(1330),
  reviewRequestId: id(1331),
  publicationId: id(1332),
  publicationRequestId: id(1333),
  guardianAuthorityId: id(1334),
  guardianConsentId: id(1335),
  studentMembershipId: id(1336),
  guardianMembershipId: id(1337),
  teacherConsentId: id(1338),
  studentConsentId: id(1339),
});

const reviewSummary = 'Synthetic teacher review: compare both attempts and explain the final step.';
const firstAnswer = 'Synthetic first text attempt: I started with two quarters.';
const latestAnswer = 'Synthetic latest text attempt: two quarters equal one half.';

function requireQuery(query) {
  assert.equal(typeof query, 'function', 'owner synchronous query(sql) is required');
}

/**
 * Populate a disposable Canonical database with a small, FK-complete teaching
 * history.  All IDs and text are synthetic; existing matching rows are kept
 * so the helper can be called after the historical actor fixture as well as on
 * an otherwise empty candidate database.
 */
export function seedUpgradeHistory(query) {
  requireQuery(query);
  const f = fixture;
  const studentPublicId = `stu_${f.studentPersonId.replaceAll('-', '')}`;

  query(`
    BEGIN;

    -- Core identity and the historical actors reused by scoped HTTP checks.
    INSERT INTO core.people(person_id,display_name) VALUES
      ('${f.teacherPersonId}','Synthetic upgrade-history teacher'),
      ('${f.studentPersonId}','Synthetic upgrade-history student'),
      ('${f.guardianPersonId}','Synthetic upgrade-history guardian')
    ON CONFLICT DO NOTHING;
    INSERT INTO core.families(family_id,display_name) VALUES
      ('${f.familyId}','Synthetic upgrade-history family')
    ON CONFLICT DO NOTHING;
    INSERT INTO core.student_profiles(person_id) VALUES
      ('${f.studentPersonId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES
      ('${f.teacherPrincipalId}','${f.teacherPersonId}','TEACHER','ACTIVE'),
      ('${f.studentPrincipalId}','${f.studentPersonId}','FAMILY','ACTIVE'),
      ('${f.guardianPrincipalId}','${f.guardianPersonId}','FAMILY','ACTIVE')
    ON CONFLICT DO NOTHING;
    INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES
      ('STUDENT_PROFILE','${studentPublicId}','${f.studentPersonId}')
    ON CONFLICT DO NOTHING;

    -- Each scoped actor has synthetic learning consent.
    INSERT INTO core.family_memberships(
      membership_id,family_id,person_id,membership_role,valid_from)
    VALUES
      ('${f.studentMembershipId}','${f.familyId}','${f.studentPersonId}','MEMBER',clock_timestamp()-interval '1 day'),
      ('${f.guardianMembershipId}','${f.familyId}','${f.guardianPersonId}','PRIMARY',clock_timestamp()-interval '1 day')
    ON CONFLICT DO NOTHING;
    INSERT INTO core.guardian_authorities(
      authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,
      valid_from,valid_until)
    VALUES (
      '${f.guardianAuthorityId}','${f.familyId}','${f.guardianPersonId}','${f.studentPersonId}',
      'VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day')
    ON CONFLICT DO NOTHING;
    INSERT INTO consent.grants(
      consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,
      purpose,data_class,status,granted_at,expires_at)
    VALUES (
      '${f.guardianConsentId}','${f.familyId}','${f.guardianPersonId}','${f.guardianPersonId}',
      '${f.studentPersonId}','LEARNING_RECORD','LEARNING','ACTIVE',
      clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'), (
      '${f.teacherConsentId}','${f.familyId}','${f.guardianPersonId}','${f.teacherPersonId}',
      '${f.studentPersonId}','LEARNING_RECORD','LEARNING','ACTIVE',
      clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'), (
      '${f.studentConsentId}','${f.familyId}','${f.guardianPersonId}','${f.studentPersonId}',
      '${f.studentPersonId}','LEARNING_RECORD','LEARNING','ACTIVE',
      clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day')
    ON CONFLICT DO NOTHING;

    -- Canonical Learning roster, in dependency order.
    INSERT INTO learning.teacher(teacher_person_id,created_by_principal_id)
    VALUES ('${f.teacherPersonId}','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id)
    VALUES ('${f.courseId}','UPGRADE-HISTORY-FIXTURE','Synthetic upgrade-history course','PUBLISHED','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO learning.course_version(
      course_version_id,course_id,version_no,effective_from,status,created_by_principal_id)
    VALUES (
      '${f.courseVersionId}','${f.courseId}',1,clock_timestamp()-interval '1 day','ACTIVE','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO learning.class(
      class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id)
    VALUES (
      '${f.classId}','${f.courseVersionId}','UPGRADE-HISTORY-FIXTURE-CLASS',1,'OPEN',
      current_date-1,current_date+7,'${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO learning.teacher_assignment(
      assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id)
    VALUES (
      '${f.teacherAssignmentId}','${f.classId}','${f.teacherPersonId}','LEAD',
      clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO learning.enrollment(
      enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id)
    VALUES (
      '${f.enrollmentId}','${f.familyId}','${f.studentPersonId}','${f.courseVersionId}',
      'ACTIVE','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO learning.enrollment_class(
      enrollment_id,class_id,family_id,student_person_id,course_version_id,status,joined_at)
    VALUES (
      '${f.enrollmentId}','${f.classId}','${f.familyId}','${f.studentPersonId}',
      '${f.courseVersionId}','ACTIVE',clock_timestamp()-interval '1 day')
    ON CONFLICT DO NOTHING;

    -- Academy evidence, again parent rows before child rows.  The review row
    -- intentionally lists only the pre-upgrade columns; a later candidate may
    -- add nullable points/max_points/mistake_reason without changing history.
    INSERT INTO academy.askwise_exercise(
      exercise_id,course_version_id,exercise_key,created_by_principal_id)
    VALUES (
      '${f.exerciseId}','${f.courseVersionId}','UPGRADE-HISTORY-FIXTURE-EXERCISE','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO academy.askwise_exercise_version(
      exercise_version_id,exercise_id,course_version_id,version_no,title,
      prompt_payload,student_prompt_payload,content_digest,created_by_principal_id)
    VALUES (
      '${f.versionId}','${f.exerciseId}','${f.courseVersionId}',1,
      'Synthetic upgrade-history exercise',
      $prompt$${JSON.stringify({
        question: 'Explain why two quarters equal one half.',
        rubric: {kind:'teacher-review',maxPoints:10,criteria:'PRIVATE_LEGACY_FRACTION_CRITERIA'},
      })}$prompt$::jsonb,
      $student_prompt$${JSON.stringify({
        question: 'Explain why two quarters equal one half.',
      })}$student_prompt$::jsonb,
      'synthetic-upgrade-history-v1','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO academy.askwise_exercise_version_review(
      review_event_id,exercise_version_id,request_id,reviewer_principal_id,
      reviewer_person_id,review_note)
    VALUES (
      '${f.exerciseReviewEventId}','${f.versionId}','${f.exerciseReviewRequestId}',
      '${f.teacherPrincipalId}','${f.teacherPersonId}',
      'Synthetic teacher reviewed the exercise version.')
    ON CONFLICT DO NOTHING;
    INSERT INTO academy.askwise_assignment(
      assignment_id,exercise_version_id,course_version_id,class_id,enrollment_id,
      family_id,student_person_id,status,publish_request_id,published_by_principal_id)
    VALUES (
      '${f.assignmentId}','${f.versionId}','${f.courseVersionId}','${f.classId}','${f.enrollmentId}',
      '${f.familyId}','${f.studentPersonId}','PUBLISHED','${f.assignmentId}','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;
    INSERT INTO academy.askwise_attempt(
      attempt_id,assignment_id,exercise_version_id,family_id,student_person_id,
      request_id,answer_payload,answer_digest,submitted_at)
    VALUES
      (
        '${f.firstAttemptId}','${f.assignmentId}','${f.versionId}','${f.familyId}','${f.studentPersonId}',
        '${f.firstAttemptRequestId}',
        $first_answer$${JSON.stringify({response: firstAnswer})}$first_answer$::jsonb,
        md5(($first_answer$${JSON.stringify({response: firstAnswer})}$first_answer$::jsonb)::text),
        clock_timestamp()-interval '2 minutes'),
      (
        '${f.latestAttemptId}','${f.assignmentId}','${f.versionId}','${f.familyId}','${f.studentPersonId}',
        '${f.latestAttemptRequestId}',
        $latest_answer$${JSON.stringify({response: latestAnswer})}$latest_answer$::jsonb,
        md5(($latest_answer$${JSON.stringify({response: latestAnswer})}$latest_answer$::jsonb)::text),
        clock_timestamp()-interval '1 minute')
    ON CONFLICT DO NOTHING;
    INSERT INTO academy.askwise_official_review(
      review_id,attempt_id,assignment_id,exercise_version_id,family_id,student_person_id,
      request_id,reviewer_principal_id,reviewer_person_id,decision,official_summary)
    VALUES (
      '${f.reviewId}','${f.latestAttemptId}','${f.assignmentId}','${f.versionId}','${f.familyId}',
      '${f.studentPersonId}','${f.reviewRequestId}','${f.teacherPrincipalId}','${f.teacherPersonId}',
      'CORRECT','${reviewSummary}')
    ON CONFLICT DO NOTHING;
    INSERT INTO academy.askwise_review_publication(
      publication_id,review_id,attempt_id,assignment_id,exercise_version_id,
      family_id,student_person_id,request_id,published_by_principal_id)
    VALUES (
      '${f.publicationId}','${f.reviewId}','${f.latestAttemptId}','${f.assignmentId}','${f.versionId}',
      '${f.familyId}','${f.studentPersonId}','${f.publicationRequestId}','${f.teacherPrincipalId}')
    ON CONFLICT DO NOTHING;

    COMMIT;
  `);

  const validation = query(`
    SELECT
      (
        (SELECT count(*) FROM learning.teacher
          WHERE teacher_person_id='${f.teacherPersonId}' AND status='ACTIVE')=1
        AND (SELECT count(*) FROM core.student_profiles
          WHERE person_id='${f.studentPersonId}')=1
        AND (SELECT count(*) FROM core.families
          WHERE family_id='${f.familyId}')=1
        AND (SELECT count(*) FROM learning.class
          WHERE class_id='${f.classId}' AND course_version_id='${f.courseVersionId}'
            AND status IN ('OPEN','RUNNING'))=1
        AND (SELECT count(*) FROM learning.enrollment
          WHERE enrollment_id='${f.enrollmentId}' AND family_id='${f.familyId}'
            AND student_person_id='${f.studentPersonId}' AND status='ACTIVE')=1
        AND (SELECT count(*) FROM learning.enrollment_class
          WHERE enrollment_id='${f.enrollmentId}' AND class_id='${f.classId}'
            AND status='ACTIVE')=1
        AND (SELECT count(*) FROM academy.askwise_exercise_version
          WHERE exercise_version_id='${f.versionId}' AND exercise_id='${f.exerciseId}'
            AND course_version_id='${f.courseVersionId}' AND version_no=1)=1
        AND (SELECT count(*) FROM academy.askwise_assignment
          WHERE assignment_id='${f.assignmentId}' AND exercise_version_id='${f.versionId}'
            AND enrollment_id='${f.enrollmentId}' AND family_id='${f.familyId}'
            AND student_person_id='${f.studentPersonId}')=1
        AND (SELECT count(*) FROM academy.askwise_attempt
          WHERE assignment_id='${f.assignmentId}' AND exercise_version_id='${f.versionId}'
            AND family_id='${f.familyId}' AND student_person_id='${f.studentPersonId}')=2
        AND (SELECT count(*) FROM academy.askwise_official_review
          WHERE review_id='${f.reviewId}' AND attempt_id='${f.latestAttemptId}'
            AND assignment_id='${f.assignmentId}' AND reviewer_person_id='${f.teacherPersonId}')=1
        AND (SELECT count(*) FROM academy.askwise_review_publication
          WHERE publication_id='${f.publicationId}' AND review_id='${f.reviewId}')=1
      ) AS required_rows,
      (
        SELECT attempt_id='${f.latestAttemptId}'
        FROM academy.askwise_attempt
        WHERE assignment_id='${f.assignmentId}'
        ORDER BY submitted_at DESC,attempt_id DESC
        LIMIT 1
      ) AS latest_attempt,
      (
        SELECT official_summary='${reviewSummary}'
        FROM academy.askwise_official_review
        WHERE review_id='${f.reviewId}'
      ) AS review_summary
  `);
  assert.equal(validation, 't|t|t', `upgrade-history fixture validation failed: ${validation}`);

  return {
    teacherPrincipalId: f.teacherPrincipalId,
    teacherPersonId: f.teacherPersonId,
    studentPrincipalId: f.studentPrincipalId,
    studentPersonId: f.studentPersonId,
    guardianPrincipalId: f.guardianPrincipalId,
    guardianPersonId: f.guardianPersonId,
    familyId: f.familyId,
    courseId: f.courseId,
    courseVersionId: f.courseVersionId,
    classId: f.classId,
    enrollmentId: f.enrollmentId,
    exerciseId: f.exerciseId,
    versionId: f.versionId,
    assignmentId: f.assignmentId,
    firstAttemptId: f.firstAttemptId,
    latestAttemptId: f.latestAttemptId,
    reviewId: f.reviewId,
    reviewSummary,
    publicationId: f.publicationId,
    authorityId: f.guardianAuthorityId,
    consentId: f.guardianConsentId,
    studentPublicId,
  };
}

/**
 * Fingerprint the pre-existing teaching history without treating the three
 * nullable review additions as data changes.  The subtraction is applied only
 * to official-review rows and uses to_jsonb(row), so this also works while the
 * old review table has not acquired those columns yet.
 */
export function historyFingerprint(query) {
  requireQuery(query);
  const fingerprint = query(`
    SELECT encode(sha256(convert_to((jsonb_build_object(
      'people',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.person_id) FROM core.people p),'[]'::jsonb),
      'families',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.family_id) FROM core.families f),'[]'::jsonb),
      'familyMemberships',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.membership_id) FROM core.family_memberships m),'[]'::jsonb),
      'studentProfiles',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.person_id) FROM core.student_profiles s),'[]'::jsonb),
      'guardianAuthorities',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.authority_id) FROM core.guardian_authorities g),'[]'::jsonb),
      'principals',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.principal_id) FROM auth.principals p),'[]'::jsonb),
      'consents',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.consent_id) FROM consent.grants c),'[]'::jsonb),
      'publicIds',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.entity_kind,i.public_id) FROM integration.public_ids i),'[]'::jsonb),
      'teachers',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.teacher_person_id) FROM learning.teacher t),'[]'::jsonb),
      'courses',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.course_id) FROM learning.course c),'[]'::jsonb),
      'courseVersions',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.course_version_id) FROM learning.course_version v),'[]'::jsonb),
      'classes',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.class_id) FROM learning.class c),'[]'::jsonb),
      'teacherAssignments',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.assignment_id) FROM learning.teacher_assignment a),'[]'::jsonb),
      'enrollments',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.enrollment_id) FROM learning.enrollment e),'[]'::jsonb),
      'enrollmentClasses',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.enrollment_id,e.class_id) FROM learning.enrollment_class e),'[]'::jsonb),
      'scheduleSlots',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.slot_id) FROM learning.schedule_slot s),'[]'::jsonb),
      'scheduleParticipants',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.slot_id,s.participant_id) FROM learning.schedule_slot_participant s),'[]'::jsonb),
      'scheduleEvents',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.event_id) FROM learning.schedule_slot_event s),'[]'::jsonb),
      'attendance',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.attendance_id) FROM learning.attendance_record a),'[]'::jsonb),
      'attendanceCorrections',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.correction_id) FROM learning.attendance_correction a),'[]'::jsonb),
      'afterClassCards',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.card_id) FROM learning.after_class_card c),'[]'::jsonb),
      'stageReports',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.report_id) FROM learning.stage_report s),'[]'::jsonb),
      'learningPublications',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.publication_id) FROM learning.publication p),'[]'::jsonb),
      'exercises',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.exercise_id) FROM academy.askwise_exercise e),'[]'::jsonb),
      'exerciseVersions',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.exercise_version_id) FROM academy.askwise_exercise_version v),'[]'::jsonb),
      'exerciseVersionReviews',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.review_event_id) FROM academy.askwise_exercise_version_review r),'[]'::jsonb),
      'assignments',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.assignment_id) FROM academy.askwise_assignment a),'[]'::jsonb),
      'attempts',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.attempt_id) FROM academy.askwise_attempt a),'[]'::jsonb),
      'hints',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.hint_id) FROM academy.askwise_hint h),'[]'::jsonb),
      'suggestions',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.suggestion_id) FROM academy.askwise_suggestion s),'[]'::jsonb),
      'officialReviews',coalesce((SELECT jsonb_agg(
        to_jsonb(r) - ARRAY['points','max_points','mistake_reason']::text[]
        ORDER BY r.review_id) FROM academy.askwise_official_review r),'[]'::jsonb),
      'reviewPublications',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.publication_id) FROM academy.askwise_review_publication p),'[]'::jsonb)
    ))::text,'UTF8')),'hex')
  `);
  assert.match(fingerprint, /^[0-9a-f]{64}$/i, 'history fingerprint must be a SHA-256 hex digest');
  return fingerprint;
}
