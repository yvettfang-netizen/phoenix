import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {cpSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openNativeFixture} from './native-fixture.mjs';
import {verifyOnlineTeachingFlow} from './online-teaching-flow.mjs';
import {seedGuardianOperations} from './guardian-operations-fixture.mjs';
import {populateRecoveryClass,sha256,verifyRecoveredTeachingAccess} from './teaching-recovery.mjs';
import {createIsolatedAcademyMediaStore,detectAcademyMedia} from '../../forward-candidates/academic-studio/runtime/academy-media-store.mjs';
import pilot from './year8-pilot.json' with {type:'json'};

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Client,Pool} = require('pg');
const version = process.argv[2];
assert(['16','17'].includes(version));
const privateGuideFile = process.env.ACADEMY_LESSON09_GUIDE_FILE;
const privateGuideBytes = privateGuideFile ? readFileSync(privateGuideFile) : undefined;
const privateGuide = privateGuideBytes ? JSON.parse(privateGuideBytes.toString('utf8')) : undefined;
const password = randomBytes(32).toString('hex');
const native = await openNativeFixture({bin:process.env.ACADEMY_NATIVE_PG_BIN,
  scratchParent:process.env.ACADEMY_NATIVE_PG_SCRATCH,root,version,password});
const id = n => '01930000-0000-7000-8000-'+String(n).padStart(12,'0');
const appPassword = randomBytes(32).toString('hex');
const binderPassword = randomBytes(32).toString('hex');
const candidates = [
  ['academic_studio_candidate','001_identity_context.sql'],
  ['academic_scheduling_candidate','scheduling-b0.sql'],
  ['academic_assessment_candidate','assessments-c0.sql'],
  ['academic_scheduling_online_candidate','scheduling-online-pilot.sql'],
  ['academic_askwise_candidate','askwise-assignments.sql'],
  ['academic_askwise_hints_candidate','askwise-hints.sql'],
  ['academic_askwise_teacher_workspace_candidate','askwise-teacher-workspace.sql'],
  ['academic_attempt_media_candidate','askwise-attempt-media.sql'],
];
const query = sql => native.sql(sql).stdout.trim();
const ledger = () => query("SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied");
let appPool, binderPool;

async function installFormal() {
  const directory = path.join(root,'database/canonical/migrations');
  const migrations = readdirSync(directory).filter(name => /^00(?:0[1-9]|[12][0-9]|3[0-7])_.+\.sql$/.test(name)).sort();
  assert.equal(migrations.length,37);
  const db = new Client({host:'127.0.0.1',port:native.port,database:'phoenix_canonical_dev',
    user:'phoenix_bootstrap',password});
  try {
    await db.connect();
    for (const name of migrations) {
      const source = readFileSync(path.join(directory,name));
      await db.query(source.toString('utf8'));
      await db.query('INSERT INTO canonical_migrations.applied(migration_name,sha256) VALUES($1,$2)',
        [name,createHash('sha256').update(source).digest('hex')]);
    }
  } finally {
    await db.end();
  }
}

async function verifyFixture() {
  await installFormal();
  const fingerprint = ledger();
  query(`INSERT INTO core.families(family_id,display_name) VALUES
    ('${id(100)}','Synthetic teaching family'), ('${id(101)}','Synthetic outside family');`);
  native.stop();
  const prePilot = native.snapshot('pre-teaching-pilot');
  native.start();
  const mediaFlag = "SET phoenix.academic_attempt_media_candidate='isolated';\n";
  const mediaSqlDirectory = path.join(root,'database/canonical/forward-candidates/academic-studio');
  const mediaForward = readFileSync(path.join(mediaSqlDirectory,'askwise-attempt-media.sql'),'utf8');
  const mediaRollback = readFileSync(path.join(mediaSqlDirectory,'askwise-attempt-media.rollback.sql'),'utf8');
  assert.notEqual(native.sql(mediaForward,true).status,0);
  for (const [flag,file] of candidates) {
    query(`SET phoenix.${flag}='isolated';\n`+readFileSync(
      path.join(root,'database/canonical/forward-candidates/academic-studio',file),'utf8'));
  }
  assert.equal(query(`SELECT has_function_privilege('phoenix_canonical_app','academy.read_askwise_attempt_media(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_reader','academy.read_askwise_attempt_media(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_context_binder','academy.read_askwise_attempt_media(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_app','academy.can_access_askwise_attempt_media_assignment(uuid)','EXECUTE')`),'t');
  const classroomProbe = {
    question:'Make a short explanation.',rubric:{answer:'PRIVATE_RUBRIC'},
    lessonPlan:{goals:['Explain one reason.'],authorNotes:'PRIVATE_DRAFT',sections:[
      {title:'Explain',minutes:5,body:'Make a short explanation.',answerKey:'PRIVATE_ANSWER'},
    ]},
  };
  const projectPrompt = value => JSON.parse(query(`SELECT academy.project_student_prompt($lesson$${JSON.stringify(value)}$lesson$::jsonb)`));
  assert.deepEqual(projectPrompt(classroomProbe),{
    question:classroomProbe.question,
    lessonPlan:{goals:['Explain one reason.'],sections:[{title:'Explain',minutes:5,body:'Make a short explanation.'}]},
  });
  assert.deepEqual(projectPrompt({...classroomProbe,question:'Another worksheet.'}),{question:'Another worksheet.'});
  assert.equal(query("SELECT NOT has_function_privilege('phoenix_canonical_app','academy.project_classroom_plan(jsonb,text)','EXECUTE')"),'t');
  const feedbackFlag = "SET phoenix.academic_student_feedback_candidate='isolated';\n";
  const feedbackDirectory = path.join(root,'database/canonical/forward-candidates/academic-studio');
  const feedbackForward = readFileSync(path.join(feedbackDirectory,'askwise-student-feedback.sql'),'utf8');
  const feedbackRollback = readFileSync(path.join(feedbackDirectory,'askwise-student-feedback.rollback.sql'),'utf8');
  const guardianFlag = "SET phoenix.academic_guardian_operations_candidate='isolated';\n";
  const guardianForward = readFileSync(path.join(feedbackDirectory,'askwise-guardian-operations.sql'),'utf8');
  const guardianRollback = readFileSync(path.join(feedbackDirectory,'askwise-guardian-operations.rollback.sql'),'utf8');
  assert.notEqual(native.sql(guardianForward,true).status,0);
  query(guardianFlag+guardianForward);
  const reportsFlag = "SET phoenix.academic_learning_report_candidate='isolated';\n";
  const reportsForward = readFileSync(path.join(feedbackDirectory,'learning-report-workspace.sql'),'utf8');
  const reportsRollback = readFileSync(path.join(feedbackDirectory,'learning-report-workspace.rollback.sql'),'utf8');
  assert.notEqual(native.sql(reportsForward,true).status,0);
  query(reportsFlag+reportsForward);
  assert.equal(query(`SELECT has_function_privilege('phoenix_canonical_app','academy.read_learning_report_workspace()','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_app','academy.learning_report_rows(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_reader','academy.read_learning_report_workspace()','EXECUTE')`),'t');
  assert.equal(query(`SELECT has_function_privilege('phoenix_canonical_app','academy.read_guardian_learning()','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_reader','academy.read_guardian_learning()','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_context_binder','academy.read_guardian_learning()','EXECUTE')`),'t');
  assert.notEqual(native.sql(feedbackForward,true).status,0);
  query(feedbackFlag+feedbackForward);
  assert.equal(query(`SELECT has_function_privilege('phoenix_canonical_app','academy.list_askwise_student_feedback(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_reader','academy.list_askwise_student_feedback(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_context_binder','academy.list_askwise_student_feedback(uuid)','EXECUTE')
    AND has_function_privilege('phoenix_canonical_app','academy.list_askwise_student_mistakes()','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_reader','academy.list_askwise_student_mistakes()','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_context_binder','academy.list_askwise_student_mistakes()','EXECUTE')`),'t');
  assert.equal(ledger(),fingerprint);
  query(`
    CREATE ROLE academy_pilot_app LOGIN NOINHERIT PASSWORD '${appPassword}';
    CREATE ROLE academy_pilot_binder LOGIN NOINHERIT PASSWORD '${binderPassword}';
    GRANT CONNECT ON DATABASE phoenix_canonical_dev TO academy_pilot_app,academy_pilot_binder;
    GRANT phoenix_canonical_app TO academy_pilot_app WITH INHERIT FALSE,SET TRUE;
    GRANT phoenix_canonical_context_binder TO academy_pilot_binder WITH INHERIT FALSE,SET TRUE;
    INSERT INTO core.people(person_id,display_name) VALUES
      ('${id(1)}','${pilot.teacherPersona.replaceAll("'", "''")}'), ('${id(2)}','${pilot.studentPersona.replaceAll("'", "''")}'),
      ('${id(3)}','Synthetic guardian'), ('${id(4)}','Synthetic other student'),
      ('${id(5)}','Synthetic other teacher'), ('${id(6)}','Synthetic other guardian'), ('${id(7)}','Synthetic review administrator');
    INSERT INTO core.student_profiles(person_id) VALUES ('${id(2)}'),('${id(4)}');
    INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES
      ('STUDENT_PROFILE','stu_${id(2).replaceAll('-','')}','${id(2)}'),
      ('STUDENT_PROFILE','stu_${id(4).replaceAll('-','')}','${id(4)}');
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES
      ('${id(11)}','${id(1)}','TEACHER','ACTIVE'), ('${id(12)}','${id(2)}','FAMILY','ACTIVE'),
      ('${id(13)}','${id(3)}','FAMILY','ACTIVE'), ('${id(14)}','${id(4)}','FAMILY','ACTIVE'),
      ('${id(15)}','${id(5)}','TEACHER','ACTIVE'), ('${id(16)}','${id(6)}','FAMILY','ACTIVE'),
      ('${id(17)}','${id(7)}','SUPERVISOR','ACTIVE');
    INSERT INTO learning.academy_staff_grants(grant_id,principal_id,capability_code,granted_by_principal_id,reason_code)
    VALUES('${id(18)}','${id(17)}','ACADEMY_ADMIN','${id(17)}','SYNTHETIC_LOWER_ENVIRONMENT_FIXTURE');
    INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES
      ('${id(21)}','${id(100)}','${id(2)}','MEMBER',clock_timestamp()-interval '1 day'),
      ('${id(22)}','${id(100)}','${id(3)}','PRIMARY',clock_timestamp()-interval '1 day'),
      ('${id(23)}','${id(101)}','${id(4)}','MEMBER',clock_timestamp()-interval '1 day'),
      ('${id(24)}','${id(101)}','${id(6)}','PRIMARY',clock_timestamp()-interval '1 day');
    INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) VALUES
      ('${id(31)}','${id(100)}','${id(3)}','${id(2)}','VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id(32)}','${id(101)}','${id(6)}','${id(4)}','VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
    INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES
      ('${id(41)}','${id(100)}','${id(3)}','${id(1)}','${id(2)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id(42)}','${id(100)}','${id(3)}','${id(3)}','${id(2)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id(43)}','${id(100)}','${id(3)}','${id(2)}','${id(2)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id(44)}','${id(101)}','${id(6)}','${id(1)}','${id(4)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id(45)}','${id(101)}','${id(6)}','${id(4)}','${id(4)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id(46)}','${id(101)}','${id(6)}','${id(6)}','${id(4)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
    INSERT INTO learning.teacher(teacher_person_id,created_by_principal_id) VALUES
      ('${id(1)}','${id(11)}'), ('${id(5)}','${id(11)}');
    INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id) VALUES
      ('${id(51)}','YEAR8-PILOT','Year 8 Admissions Preparation','PUBLISHED','${id(11)}');
    INSERT INTO learning.course_version(course_version_id,course_id,version_no,effective_from,status,created_by_principal_id) VALUES
      ('${id(52)}','${id(51)}',1,clock_timestamp()-interval '1 day','ACTIVE','${id(11)}');
    INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id) VALUES
      ('${id(53)}','${id(52)}','YEAR8-PILOT-ONE',1,'OPEN',current_date-1,current_date+7,'${id(11)}'),
      ('${id(57)}','${id(52)}','YEAR8-PILOT-TWO',1,'OPEN',current_date-1,current_date+7,'${id(11)}');
    INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id) VALUES
      ('${id(54)}','${id(53)}','${id(1)}','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day','${id(11)}'),
      ('${id(58)}','${id(57)}','${id(1)}','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day','${id(11)}');
    INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id) VALUES
      ('${id(55)}','${id(100)}','${id(2)}','${id(52)}','ACTIVE','${id(11)}'),
      ('${id(56)}','${id(101)}','${id(4)}','${id(52)}','ACTIVE','${id(11)}');
    INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status,joined_at) VALUES
      ('${id(55)}','${id(53)}','${id(100)}','${id(2)}','${id(52)}','ACTIVE',clock_timestamp()-interval '1 day'),
      ('${id(56)}','${id(57)}','${id(101)}','${id(4)}','${id(52)}','ACTIVE',clock_timestamp()-interval '1 day');
  `);
  seedGuardianOperations(query,id);
  const connection = {host:'127.0.0.1', port:native.port,database:'phoenix_canonical_dev',
    max:2, connectionTimeoutMillis:8000, statement_timeout:15000};
  function openPools() {
    appPool = new Pool({...connection,user:'academy_pilot_app',password:appPassword});
    binderPool = new Pool({...connection,user:'academy_pilot_binder',password:binderPassword,
      options:'-c role=phoenix_canonical_context_binder'});
  }
  async function closePools() {
    await Promise.all([appPool.end(),binderPool.end()]);
    appPool=binderPool=undefined;
  }
  openPools();
  const actor = (principal,person,channel,familyId=null) => ({principalId:id(principal),personId:id(person),channel,familyId});
  const mediaDirectory = path.join(native.owned,'private-objects');
  mkdirSync(mediaDirectory,{mode:0o700});
  const privateStore = await createIsolatedAcademyMediaStore(mediaDirectory);
  let failPut = false;
  const mediaStore = {...privateStore,async put(...args) {
    if (failPut) {failPut=false;throw Error('SYNTHETIC_PRIVATE_STORE_FAILURE');}
    return privateStore.put(...args);
  }};
  const actors={
    teacher:actor(11,1,'STAFF'),student:actor(12,2,'STUDENT'),
    guardian:actor(13,3,'FAMILY',id(100)),otherStudent:actor(14,4,'STUDENT'),
    otherTeacher:actor(15,5,'STAFF'),otherGuardian:actor(16,6,'FAMILY',id(101)),reviewer:actor(17,7,'STAFF'),
  };
  const refs={courseVersionId:id(52),classId:id(53),enrollmentId:id(55),otherClassId:id(57),otherEnrollmentId:id(56),
    studentRef:'stu_'+id(2).replaceAll('-',''),otherStudentRef:'stu_'+id(4).replaceAll('-','')};
  if (process.env.NOVA_HTTPS_VERIFY === '1') {
    const {runHttpsVerification} = await import('./nova-hall-https-mail/verify/pilot.mjs');
    await runHttpsVerification({root,query,actors,refs,appPool,binderPool,mediaStore,native});
    assert.equal(ledger(),fingerprint);
    console.log('PASS Canonical 37-migration ledger checksums unchanged');
    return;
  }
  const evidence = await verifyOnlineTeachingFlow({appPool,binderPool,mediaStore,privateGuide,failNextMediaPut:()=>{failPut=true;},actors,refs,
    async withRevokedAppExecute(signatures,check) {
      const list=signatures.join(', ');
      query(`REVOKE EXECUTE ON FUNCTION ${list} FROM phoenix_canonical_app`);
      try {
        await check();
      } finally {
        query(`GRANT EXECUTE ON FUNCTION ${list} TO phoenix_canonical_app`);
      }
    },
    allowReviewerConsent: () => query(`INSERT INTO consent.grants
      (consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES
      ('${id(47)}','${id(100)}','${id(3)}','${id(7)}','${id(2)}','LEARNING_RECORD','LEARNING','ACTIVE',
        clock_timestamp(),clock_timestamp()+interval '1 day')`),
    elapseLesson: slotId => {
      assert.match(slotId,/^[0-9a-f-]{36}$/i);
      // Advance just this disposable lesson's times without seeding its attendance or publication state.
      const start=query(`WITH elapsed AS (
          UPDATE learning.schedule_slot
          SET starts_at=statement_timestamp()-interval '2 hours',
              ends_at=statement_timestamp()-interval '2 hours'+(ends_at-starts_at)
          WHERE slot_id='${slotId}' AND status='SCHEDULED'
          RETURNING slot_id,starts_at,ends_at
        ) UPDATE learning.schedule_slot_participant participant
          SET starts_at=elapsed.starts_at,ends_at=elapsed.ends_at
          FROM elapsed WHERE participant.slot_id=elapsed.slot_id
          RETURNING floor(extract(epoch FROM elapsed.starts_at)*1000)::bigint`);
      assert.match(start,/^\d+$/);
      return Number(start);
    },
    revokeReviewer: () => query(`UPDATE learning.academy_staff_grants SET status='REVOKED',authorization_version=2,
      revoked_at=clock_timestamp(),revoked_by_principal_id='${id(17)}',revoked_reason_code='SYNTHETIC_REVIEW_REVOCATION'
      WHERE grant_id='${id(18)}'`),
    revokeTeacher: () => query(`UPDATE learning.teacher_assignment SET status='REVOKED',revoked_at=clock_timestamp()
      WHERE assignment_id='${id(54)}';`),
    revokeGuardian: () => query(`UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp()
      WHERE consent_id='${id(42)}';`),
    dropStudentClass: () => query(`UPDATE learning.enrollment_class SET status='DROPPED',left_at=clock_timestamp()
      WHERE class_id='${id(53)}' AND enrollment_id='${id(55)}';`),
    dropOtherClass: () => query(`UPDATE learning.enrollment_class SET status='DROPPED',left_at=clock_timestamp()
      WHERE class_id='${id(57)}' AND enrollment_id='${id(56)}';`),
  });

  // A separate live class lets the restored API prove successful access while the
  // earlier class, student enrolment and guardian consent remain revoked.
  const recoveryScope={classId:id(61),courseVersionId:refs.courseVersionId,enrollmentId:refs.otherEnrollmentId};
  query(`INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id)
    VALUES ('${recoveryScope.classId}','${recoveryScope.courseVersionId}','YEAR8-RECOVERY',1,'OPEN',current_date-1,current_date+7,'${id(11)}');
    INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id)
    VALUES ('${id(62)}','${recoveryScope.classId}','${id(1)}','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day','${id(11)}');
    INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status,joined_at)
    SELECT enrollment_id,'${recoveryScope.classId}',family_id,student_person_id,course_version_id,'ACTIVE',clock_timestamp()-interval '1 day'
    FROM learning.enrollment WHERE enrollment_id='${recoveryScope.enrollmentId}';`);
  const recoveryCase=await populateRecoveryClass({appPool,binderPool,actors,mediaStore,scope:recoveryScope,
    guide:evidence.teacherGuide,versionId:evidence.homeworkVersionId});
  const allAttachments=[...evidence.mediaEvidence,...recoveryCase.attempts.map(entry=>entry.attachment)];
  await closePools();
  const counts = () => query(`SELECT (SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${evidence.attemptId}')||
    ':'||(SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${evidence.retryAttemptId}')||
    ':'||(SELECT count(*) FROM academy.askwise_review_publication WHERE review_id='${evidence.reviewId}')||
    ':'||(SELECT count(*) FROM learning.schedule_slot WHERE slot_id='${evidence.slotId}')||
    ':'||(SELECT count(*) FROM academy.askwise_suggestion WHERE suggestion_id='${evidence.suggestionId}')||
    ':'||(SELECT count(*) FROM academy.askwise_hint WHERE assignment_id='${evidence.hintAssignmentId}');`);
  const assertRetainedRecords = () => {
    assert.equal(counts(),'1:1:1:1:1:2');
    assert.equal(evidence.classroomPlans.length,2);
    const expectedPlans=[...evidence.classroomPlans].sort((a,b)=>a.versionId.localeCompare(b.versionId));
    for (const plan of expectedPlans) assert.match(plan.versionId,/^[0-9a-f-]{36}$/i);
    const storedPlans=JSON.parse(query(`SELECT jsonb_agg(jsonb_build_object('versionId',exercise_version_id,
      'lessonPlan',student_prompt_payload->'lessonPlan') ORDER BY exercise_version_id)
      FROM academy.askwise_exercise_version WHERE exercise_version_id IN (${expectedPlans.map(plan=>"'"+plan.versionId+"'").join(',')})`));
    assert.deepEqual(storedPlans,expectedPlans);
    for (const reportId of Object.values(evidence.authoredReports)) assert.match(reportId,/^[0-9a-f-]{36}$/i);
    const {cardId,stageId}=evidence.authoredReports;
    assert.match(evidence.offlineSlotId,/^[0-9a-f-]{36}$/i);
    assert.equal(query(`SELECT s.status||':'||count(*)::text||':'||min(a.status)
      FROM learning.schedule_slot s JOIN learning.attendance_record a USING (slot_id)
      WHERE s.slot_id='${evidence.offlineSlotId}' GROUP BY s.status`),'COMPLETED:1:PRESENT');
    assert.equal(query(`SELECT
      (SELECT status FROM learning.after_class_card WHERE card_id='${cardId}')||':'||
      (SELECT count(*)::text FROM learning.publication WHERE card_id='${cardId}')||':'||
      (SELECT status FROM learning.stage_report WHERE report_id='${stageId}')`),'RETRACTED:2:PUBLISHED');
    assert.equal(query(`SELECT
      (SELECT new_status FROM learning.attendance_correction WHERE correction_id='${id(214)}')||':'||
      (SELECT status FROM learning.stage_report WHERE report_id='${id(231)}')||':'||
      (SELECT event_kind FROM learning.publication WHERE publication_id='${id(224)}')`),'LATE:PUBLISHED:PUBLISHED');
    assert.equal(evidence.exerciseScores.length,2);
    for (const score of evidence.exerciseScores) {
      assert.match(score.reviewId,/^[0-9a-f-]{36}$/i);
      const retained=JSON.parse(query(`SELECT jsonb_build_object(
        'reviewId',review.review_id,'version',v.version_no,'points',review.points,'maxPoints',review.max_points)
        FROM academy.askwise_review_publication p
        JOIN academy.askwise_official_review review USING (review_id,attempt_id,assignment_id,exercise_version_id)
        JOIN academy.askwise_exercise_version v USING (exercise_version_id)
        WHERE p.review_id='${score.reviewId}';`));
      assert.deepEqual(retained,score);
    }
    assert.equal(evidence.year8Practice.length,6);
    for (const {assignmentId,versionId,attemptId,reviewId,summary} of evidence.year8Practice) {
      for (const value of [assignmentId,versionId,attemptId,reviewId]) assert.match(value,/^[0-9a-f-]{36}$/i);
      assert.equal(query(`SELECT r.official_summary
        FROM academy.askwise_review_publication p
        JOIN academy.askwise_official_review r USING (review_id,attempt_id,assignment_id,exercise_version_id)
        JOIN academy.askwise_attempt a USING (attempt_id,assignment_id,exercise_version_id)
        WHERE p.review_id='${reviewId}' AND p.assignment_id='${assignmentId}' AND p.exercise_version_id='${versionId}'
          AND p.attempt_id='${attemptId}' AND r.points IS NULL AND r.max_points IS NULL;`),summary);
    }
    assert.equal(evidence.lesson09PublishedFeedback.length,2);
    assert.equal(evidence.mediaEvidence.length,evidence.browserAttemptId?3:2);
    for (const {attemptId,bytes,sha256,mediaType} of allAttachments) {
      assert.match(attemptId,/^[0-9a-f-]{36}$/i);
      assert.deepEqual(JSON.parse(query(`SELECT answer_payload->'media' FROM academy.askwise_attempt
        WHERE attempt_id='${attemptId}'`)),{sha256,mediaType,byteLength:bytes});
    }
    for (const [index,expected] of evidence.lesson09PublishedFeedback.entries()) {
      assert.match(expected.reviewId,/^[0-9a-f-]{36}$/i);
      assert.match(expected.attemptId,/^[0-9a-f-]{36}$/i);
      // The class fixture receives a late amendment. The homework fixture keeps its original publication.
      assert.equal(query(`SELECT (SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${expected.attemptId}')||
        ':'||(SELECT count(*) FROM academy.askwise_review_publication WHERE attempt_id='${expected.attemptId}')`),
      index===0 ? '1:2' : '1:1');
      const retained = JSON.parse(query(`SELECT jsonb_build_object(
        'reviewId',official.review_id,'attemptId',attempt.attempt_id,'summary',official.official_summary,
        'mistakeReason',official.mistake_reason)
        FROM academy.askwise_review_publication published
        JOIN academy.askwise_official_review official USING (review_id,attempt_id,assignment_id,exercise_version_id)
        JOIN academy.askwise_attempt attempt USING (attempt_id,assignment_id,exercise_version_id)
        WHERE published.review_id='${expected.reviewId}' AND official.decision='NEEDS_REVISION'`));
      assert.deepEqual(retained,expected);
    }
    const corrected=evidence.correctedReview;
    for (const value of Object.values(corrected)) assert.match(value,/^[0-9a-f-]{36}$/i);
    const publishedCorrection=JSON.parse(query(`SELECT jsonb_build_object(
      'reviewId',official.review_id,'attemptId',official.attempt_id,'versionId',official.exercise_version_id)
      FROM academy.askwise_review_publication publication
      JOIN academy.askwise_official_review official USING (review_id,attempt_id,assignment_id,exercise_version_id)
      WHERE publication.review_id='${corrected.reviewId}' AND official.decision='CORRECT' AND official.mistake_reason IS NULL`));
    assert.deepEqual(publishedCorrection,corrected);
    if (!evidence.browserAttemptId) return;
    assert.match(evidence.browserAttemptId,/^[0-9a-f-]{36}$/i);
    assert.equal(query(`SELECT a.attempt_id IS NOT NULL AND version.version_no=1
      AND review.points=8 AND review.max_points=10 AND revised.version_no=2
      AND revised.prompt_payload#>>'{rubric,maxPoints}'='20'
      FROM academy.askwise_review_publication published
      JOIN academy.askwise_official_review review USING (review_id,attempt_id,assignment_id,exercise_version_id)
      JOIN academy.askwise_attempt a USING (attempt_id,assignment_id,exercise_version_id)
      JOIN academy.askwise_exercise_version version USING (exercise_version_id)
      JOIN academy.askwise_exercise_version revised ON revised.exercise_id=version.exercise_id AND revised.version_no=2
      JOIN academy.askwise_assignment newer ON newer.exercise_version_id=revised.exercise_version_id
      WHERE a.attempt_id='${evidence.browserAttemptId}';`),'t');
  };
  assertRetainedRecords();
  query(feedbackFlag+feedbackRollback);
  assert.equal(query(`SELECT to_regprocedure('academy.list_askwise_student_feedback(uuid)') IS NULL
    AND to_regprocedure('academy.list_askwise_student_mistakes()') IS NULL`),'t');
  assertRetainedRecords();
  query(feedbackFlag+feedbackForward);
  assert.equal(ledger(),fingerprint);
  assert.notEqual(native.sql(mediaRollback,true).status,0);
  query(mediaFlag+mediaRollback);
  assert.equal(query("SELECT to_regprocedure('academy.read_askwise_attempt_media(uuid)') IS NULL"),'t');
  assertRetainedRecords();
  query(mediaFlag+mediaForward);
  assert.notEqual(native.sql(guardianRollback,true).status,0);
  query(guardianFlag+guardianRollback);
  assert.equal(query("SELECT to_regprocedure('academy.read_guardian_learning()') IS NULL"),'t');
  assertRetainedRecords();
  query(guardianFlag+guardianForward);
  assert.notEqual(native.sql(reportsRollback,true).status,0);
  query(reportsFlag+reportsRollback);
  assert.equal(query("SELECT to_regprocedure('academy.read_learning_report_workspace()') IS NULL"),'t');
  assertRetainedRecords();
  query(reportsFlag+reportsForward);
  assert.equal(ledger(),fingerprint);
  // Compare retained values across both restores without logging the rows.
  const learningRecordFingerprint = () => query(`SELECT encode(sha256(convert_to(jsonb_build_object(
    'exerciseVersions',(SELECT jsonb_agg(to_jsonb(v) ORDER BY v.exercise_version_id) FROM academy.askwise_exercise_version v),
    'assignments',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.assignment_id) FROM academy.askwise_assignment a),
    'attempts',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.attempt_id) FROM academy.askwise_attempt a),
    'hints',(SELECT jsonb_agg(to_jsonb(h) ORDER BY h.hint_id) FROM academy.askwise_hint h),
    'suggestions',(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.suggestion_id) FROM academy.askwise_suggestion s),
    'reviews',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.review_id) FROM academy.askwise_official_review r),
    'publications',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.publication_id) FROM academy.askwise_review_publication p),
    'afterClassCards',(SELECT jsonb_agg(to_jsonb(c) ORDER BY c.card_id) FROM learning.after_class_card c),
    'stageReports',(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.report_id) FROM learning.stage_report s),
    'learningPublications',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.publication_id) FROM learning.publication p)
  )::text,'UTF8')),'hex');`);
  const retainedContent = learningRecordFingerprint();
  assert.match(retainedContent,/^[0-9a-f]{64}$/);
  const assertNoRestoredCredentials=()=>{
    assert.equal(query('SELECT count(*) FROM auth.session_contexts'),'0');
    assert.equal(query('SELECT count(*) FROM auth.context_exchange_tickets'),'0');
  };
  const assertRestoredCandidate = () => {
    assertRetainedRecords();
    assert.equal(learningRecordFingerprint(),retainedContent);
    assertNoRestoredCredentials();
    assert.equal(ledger(),fingerprint);
  };
  native.stop();
  const retention = native.snapshot('teaching-records-retained');
  const companions=path.join(native.owned,'private-teaching-recovery');
  mkdirSync(companions,{mode:0o700});
  cpSync(mediaDirectory,path.join(companions,'media'),{recursive:true,errorOnExist:true,force:false});
  const guideBytes=privateGuideBytes ?? Buffer.from(JSON.stringify(evidence.teacherGuide),'utf8');
  writeFileSync(path.join(companions,'lesson09-guide.json'),guideBytes,{flag:'wx',mode:0o600});
  const manifest={postgresMajor:version,formalLedger:fingerprint,contentSha256:retainedContent,
    guide:{scope:recoveryScope,sha256:sha256(guideBytes)},attachments:allAttachments};
  writeFileSync(path.join(companions,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  const restored=native.archiveSnapshot(retention,companions);
  assert.deepEqual(JSON.parse(readFileSync(path.join(restored.companion,'manifest.json'),'utf8')),manifest);
  const restoredGuide=readFileSync(path.join(restored.companion,'lesson09-guide.json'));
  assert.equal(sha256(restoredGuide),manifest.guide.sha256);
  const restoredMediaStore = await createIsolatedAcademyMediaStore(path.join(restored.companion,'media'));
  native.start(restored.data);
  assertRestoredCandidate();
  assert.equal(query("SELECT to_regprocedure('academy.read_guardian_learning()') IS NOT NULL"),'t');
  assert.equal(query("SELECT to_regprocedure('academy.list_askwise_student_feedback(uuid)') IS NOT NULL"),'t');
  assert.equal(query("SELECT to_regprocedure('academy.list_askwise_student_mistakes()') IS NOT NULL"),'t');
  for (const {attemptId,bytes,sha256,mediaType} of allAttachments) {
    const file = await restoredMediaStore.get(attemptId,sha256);
    assert.equal(file?.length,bytes);
    assert.equal(createHash('sha256').update(file).digest('hex'),sha256);
    assert.equal(detectAcademyMedia(file),mediaType);
  }
  openPools();
  await verifyRecoveredTeachingAccess({appPool,binderPool,actors,mediaStore:restoredMediaStore,
    guide:JSON.parse(restoredGuide.toString('utf8')),expectedGuide:evidence.teacherGuide,active:recoveryCase,
    revoked:{scope:refs,attemptId:evidence.mediaEvidence[0].attemptId,reviewId:evidence.reviewId}});
  await closePools();
  assert.equal(learningRecordFingerprint(),retainedContent);
  assertNoRestoredCredentials();
  console.log('PASS one recovery archive restored Canonical records, scoped teacher guide and private attachments; API replay, Family Learning, revocation and damaged-media responses verified');
  native.stop();
  native.start(prePilot);
  assert.equal(query("SELECT to_regclass('academy.askwise_attempt') IS NULL"),'t');
  assert.equal(query("SELECT count(*) FROM core.families WHERE family_id='"+id(100)+"'"),'1');
  assert.equal(ledger(),fingerprint);
  native.stop();
  native.start(retention);
  assertRestoredCandidate();
  console.log('PASS PG'+version+' isolated cold recovery and pre-pilot application rollback retain learning evidence in separately restored candidate copy');
  console.log('PASS archive-restored questions, assignments, attempts, hints, suggestions, reviews, reports and publications match their pre-rollback SHA256; no session context restored');
  console.log(JSON.stringify({postgres:native.actualVersion,result:'PASS',scope:'SYNTHETIC_HTTP_AND_COLD_RECOVERY',
    suppliedPrivateGuide:Boolean(privateGuideFile),
    recoveryArchive:path.basename(restored.archive),recoveredGuideSha256:manifest.guide.sha256,
    privateMediaRecovered:allAttachments.length,browserRecordingVerified:evidence.mediaEvidence.length===3,
    year8Practice:evidence.year8Practice.map(({code,browser})=>({code,browser}))}));
}

try {
  await verifyFixture();
} finally {
  await Promise.all([appPool?.end(),binderPool?.end()]);
  native.stop();
}
