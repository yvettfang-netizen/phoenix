import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openNativeFixture} from './native-fixture.mjs';
import {verifyOnlineTeachingFlow} from './online-teaching-flow.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Client,Pool} = require('pg');
const version = process.argv[2];
assert(['16','17'].includes(version));
const password = randomBytes(32).toString('hex');
const native = await openNativeFixture({bin: process.env.ACADEMY_NATIVE_PG_BIN, root, version, password});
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
];
const query = sql => native.sql(sql).stdout.trim();
const ledger = () => query("SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied");
let appPool, binderPool;

async function installFormal() {
  const directory = path.join(root,'database/canonical/migrations');
  const migrations = readdirSync(directory).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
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

try {
  await installFormal();
  const fingerprint = ledger();
  query(`INSERT INTO core.families(family_id,display_name) VALUES
    ('${id(100)}','Synthetic teaching family'), ('${id(101)}','Synthetic outside family');`);
  native.stop();
  const prePilot = native.snapshot('pre-teaching-pilot');
  native.start();
  for (const [flag,file] of candidates) {
    query(`SET phoenix.${flag}='isolated';\n`+readFileSync(
      path.join(root,'database/canonical/forward-candidates/academic-studio',file),'utf8'));
  }
  assert.equal(ledger(),fingerprint);
  query(`
    CREATE ROLE academy_pilot_app LOGIN NOINHERIT PASSWORD '${appPassword}';
    CREATE ROLE academy_pilot_binder LOGIN NOINHERIT PASSWORD '${binderPassword}';
    GRANT CONNECT ON DATABASE phoenix_canonical_dev TO academy_pilot_app,academy_pilot_binder;
    GRANT phoenix_canonical_app TO academy_pilot_app WITH INHERIT FALSE,SET TRUE;
    GRANT phoenix_canonical_context_binder TO academy_pilot_binder WITH INHERIT FALSE,SET TRUE;
    INSERT INTO core.people(person_id,display_name) VALUES
      ('${id(1)}','Synthetic Sophia'), ('${id(2)}','Synthetic Coco'),
      ('${id(3)}','Synthetic guardian'), ('${id(4)}','Synthetic other student'),
      ('${id(5)}','Synthetic other teacher'), ('${id(6)}','Synthetic other guardian');
    INSERT INTO core.student_profiles(person_id) VALUES ('${id(2)}'),('${id(4)}');
    INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES
      ('STUDENT_PROFILE','stu_${id(2).replaceAll('-','')}','${id(2)}');
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES
      ('${id(11)}','${id(1)}','TEACHER','ACTIVE'), ('${id(12)}','${id(2)}','FAMILY','ACTIVE'),
      ('${id(13)}','${id(3)}','FAMILY','ACTIVE'), ('${id(14)}','${id(4)}','FAMILY','ACTIVE'),
      ('${id(15)}','${id(5)}','TEACHER','ACTIVE');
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
      ('${id(45)}','${id(101)}','${id(6)}','${id(4)}','${id(4)}','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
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
    INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status) VALUES
      ('${id(55)}','${id(53)}','${id(100)}','${id(2)}','${id(52)}','ACTIVE'),
      ('${id(56)}','${id(57)}','${id(101)}','${id(4)}','${id(52)}','ACTIVE');
  `);
  const connection = {host:'127.0.0.1', port:native.port,database:'phoenix_canonical_dev',
    max:2, connectionTimeoutMillis:8000, statement_timeout:15000};
  appPool = new Pool({...connection,user:'academy_pilot_app',password:appPassword});
  binderPool = new Pool({...connection,user:'academy_pilot_binder',password:binderPassword,
    options:'-c role=phoenix_canonical_context_binder'});
  const actor = (principal,person,channel,familyId=null) => ({principalId:id(principal),personId:id(person),channel,familyId});
  const evidence = await verifyOnlineTeachingFlow({appPool,binderPool,actors:{
    teacher:actor(11,1,'STAFF'),student:actor(12,2,'STUDENT'),
    guardian:actor(13,3,'FAMILY',id(100)),otherStudent:actor(14,4,'STUDENT'),
    otherTeacher:actor(15,5,'STAFF'),
  },refs:{courseVersionId:id(52),classId:id(53),enrollmentId:id(55),otherClassId:id(57),otherEnrollmentId:id(56)},
    revokeTeacher: () => query(`UPDATE learning.teacher_assignment SET status='REVOKED',revoked_at=clock_timestamp()
      WHERE assignment_id='${id(54)}';`),
    revokeGuardian: () => query(`UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp()
      WHERE consent_id='${id(42)}';`),
  });

  await Promise.all([appPool.end(),binderPool.end()]);
  appPool=binderPool=undefined;
  const counts = () => query(`SELECT (SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${evidence.attemptId}')||
    ':'||(SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${evidence.retryAttemptId}')||
    ':'||(SELECT count(*) FROM academy.askwise_review_publication WHERE review_id='${evidence.reviewId}')||
    ':'||(SELECT count(*) FROM learning.schedule_slot WHERE slot_id='${evidence.slotId}')||
    ':'||(SELECT count(*) FROM academy.askwise_suggestion WHERE suggestion_id='${evidence.suggestionId}')||
    ':'||(SELECT count(*) FROM academy.askwise_hint WHERE assignment_id='${evidence.hintAssignmentId}');`);
  const assertRetainedRecords = () => {
    assert.equal(counts(),'1:1:1:1:1:2');
    assert.equal(evidence.lesson09AttemptIds.length,2);
    for (const attemptId of evidence.lesson09AttemptIds) {
      assert.match(attemptId,/^[0-9a-f-]{36}$/i);
      assert.equal(query(`SELECT (SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${attemptId}')||':'||(SELECT count(*) FROM academy.askwise_review_publication WHERE attempt_id='${attemptId}');`),'1:1');
    }
    if (!evidence.browserAttemptId) return;
    assert.match(evidence.browserAttemptId,/^[0-9a-f-]{36}$/i);
    assert.equal(query(`SELECT
      (SELECT count(*) FROM academy.askwise_attempt WHERE attempt_id='${evidence.browserAttemptId}')||
      ':'||(SELECT count(*) FROM academy.askwise_review_publication WHERE attempt_id='${evidence.browserAttemptId}');`),'1:1');
  };
  assertRetainedRecords();
  assert.equal(ledger(),fingerprint);
  // Compare retained values across both restores without logging the rows.
  const learningRecordFingerprint = () => query(`SELECT encode(sha256(convert_to(jsonb_build_object(
    'assignments',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.assignment_id) FROM academy.askwise_assignment a),
    'attempts',(SELECT jsonb_agg(to_jsonb(a) ORDER BY a.attempt_id) FROM academy.askwise_attempt a),
    'hints',(SELECT jsonb_agg(to_jsonb(h) ORDER BY h.hint_id) FROM academy.askwise_hint h),
    'suggestions',(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.suggestion_id) FROM academy.askwise_suggestion s),
    'reviews',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.review_id) FROM academy.askwise_official_review r),
    'publications',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.publication_id) FROM academy.askwise_review_publication p)
  )::text,'UTF8')),'hex');`);
  const retainedContent = learningRecordFingerprint();
  assert.match(retainedContent,/^[0-9a-f]{64}$/);
  const assertRestoredCandidate = () => {
    assertRetainedRecords();
    assert.equal(learningRecordFingerprint(),retainedContent);
    assert.equal(query('SELECT count(*) FROM auth.session_contexts'),'0');
    assert.equal(ledger(),fingerprint);
  };
  native.stop();
  const retention = native.snapshot('teaching-records-retained');
  const transported = native.archiveSnapshot(retention);
  native.start(transported);
  assertRestoredCandidate();
  native.stop();
  native.start(prePilot);
  assert.equal(query("SELECT to_regclass('academy.askwise_attempt') IS NULL"),'t');
  assert.equal(query("SELECT count(*) FROM core.families WHERE family_id='"+id(100)+"'"),'1');
  assert.equal(ledger(),fingerprint);
  native.stop();
  native.start(retention);
  assertRestoredCandidate();
  console.log('PASS PG'+version+' isolated cold recovery and pre-pilot application rollback retain learning evidence in separately restored candidate copy');
  console.log('PASS archive-restored assignments, answers, hints, suggestions, reviews and publications match their pre-rollback SHA256; no session context restored');
  console.log(JSON.stringify({postgres:native.actualVersion,result:'PASS',scope:'SYNTHETIC_HTTP_AND_COLD_RECOVERY'}));
} finally {
  await Promise.all([appPool?.end(),binderPool?.end()]);
  native.stop();
}
