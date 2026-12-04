import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPr132Upgrade} from '../../forward-candidates/academic-studio/build-pr132-upgrade.mjs';
import {createAcademyPilotProvider} from '../../forward-candidates/academic-studio/runtime/academy-provider.mjs';
import {academyRecordId} from '../../forward-candidates/academic-studio/runtime/academy-scheduling.mjs';
import {openNativeFixture} from './native-fixture.mjs';
import {historyFingerprint,seedUpgradeHistory} from './upgrade-history-fixture.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const [version,baseline]=process.argv.slice(2);
assert(['16','17'].includes(version),'Expected native PG major 16 or 17');
assert.match(baseline ?? '',/^[a-f0-9]{40}$/,'Expected the full revision for the PR #132 baseline');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
assert.equal(git('rev-parse',baseline+'^{tree}').trim(),'0d5c47f840bac2dee0f242754434a61a26a59537');
const candidates=[
  ['academic_studio_candidate','001_identity_context.sql'],
  ['academic_scheduling_candidate','scheduling-b0.sql'],
  ['academic_assessment_candidate','assessments-c0.sql'],
  ['academic_scheduling_online_candidate','scheduling-online-pilot.sql'],
  ['academic_askwise_candidate','askwise-assignments.sql'],
  ['academic_askwise_hints_candidate','askwise-hints.sql'],
  ['academic_askwise_teacher_workspace_candidate','askwise-teacher-workspace.sql'],
];
const require=createRequire(path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Pool}=require('pg');
const password=()=>randomBytes(32).toString('hex');
const native=await openNativeFixture({bin:process.env.ACADEMY_NATIVE_PG_BIN,root,version,password:password()});
const query=sql=>native.sql(sql).stdout.trim();
const ledger=()=>query(`SELECT encode(sha256(convert_to(string_agg(migration_name||sha256,',' ORDER BY migration_name),'UTF8')),'hex')
  FROM canonical_migrations.applied;`);
const legacyShape=()=>query(`SELECT to_regprocedure('academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text)') IS NOT NULL
  AND to_regprocedure('academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text)') IS NULL
  AND to_regprocedure('academy.list_askwise_student_mistakes()') IS NULL
  AND NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='academy.askwise_official_review'::regclass
    AND NOT attisdropped AND attname IN ('points','max_points','mistake_reason'));`);
const upgrade=buildPr132Upgrade();
const activate="SET phoenix.academic_pr132_upgrade_candidate='isolated';\n";
let appPool,binderPool;
async function closePools() {
  await Promise.all([appPool?.end(),binderPool?.end()]);
  appPool=binderPool=undefined;
}

try {
  assert.equal(native.installFormal(),37);
  for (const [flag,file] of candidates) {
    query(`SET phoenix.${flag}='isolated';\n`+git('show',`${baseline}:database/canonical/forward-candidates/academic-studio/${file}`));
  }
  console.log(`PASS installed exact PR #132 baseline in ${native.actualVersion}`);
  const originalLedger=ledger();
  const historical=seedUpgradeHistory(query);
  const originalHistory=historyFingerprint(query);
  assert.match(originalHistory,/^[a-f0-9]{64}$/);
  const appPassword=password();
  const binderPassword=password();
  query(`
    CREATE ROLE pr132_upgrade_app LOGIN NOINHERIT PASSWORD '${appPassword}';
    CREATE ROLE pr132_upgrade_binder LOGIN NOINHERIT PASSWORD '${binderPassword}';
    GRANT CONNECT ON DATABASE phoenix_canonical_dev TO pr132_upgrade_app,pr132_upgrade_binder;
    GRANT phoenix_canonical_app TO pr132_upgrade_app WITH INHERIT FALSE,SET TRUE;
    GRANT phoenix_canonical_context_binder TO pr132_upgrade_binder WITH INHERIT FALSE,SET TRUE;
  `);
  native.stop();
  const rollback=native.snapshot('pr132-before-upgrade');
  native.start();
  const isolatedGate=native.sql(upgrade,true);
  assert.notEqual(isolatedGate.status,0);
  assert.match(isolatedGate.stderr,/PR132_UPGRADE_REQUIRES_ISOLATED_CANONICAL_COPY/);
  assert.equal(legacyShape(),'t');

  // An unexpected dependent view should block DROP RESTRICT, after the transaction
  // has already reached schema changes. No half-upgraded columns may survive it.
  query('CREATE VIEW public.pr132_dependency_probe AS SELECT * FROM academy.read_askwise_published_review(NULL::uuid);');
  const dependency=native.sql(activate+upgrade,true);
  assert.notEqual(dependency.status,0);
  assert.match(dependency.stderr,/^2BP01 cannot drop function/m);
  assert.equal(legacyShape(),'t');
  assert.equal(historyFingerprint(query),originalHistory);
  query('DROP VIEW public.pr132_dependency_probe;');
  console.log('PASS rejected unarmed upgrade and rolled back a failed dependency change with history intact');

  query(activate+upgrade);
  assert.equal(legacyShape(),'f');
  assert.equal(historyFingerprint(query),originalHistory);
  assert.equal(ledger(),originalLedger);
  assert.equal(query(`SELECT
    has_function_privilege('phoenix_canonical_app','academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_reader','academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text)','EXECUTE')
    AND has_function_privilege('phoenix_canonical_reader','academy.read_askwise_published_review(uuid)','EXECUTE')
    AND NOT has_function_privilege('phoenix_canonical_app','academy.project_classroom_plan(jsonb,text)','EXECUTE')
    AND NOT has_table_privilege('phoenix_canonical_app','academy.askwise_attempt','SELECT')
    AND NOT has_table_privilege('phoenix_canonical_context_binder','academy.askwise_official_review','UPDATE')`),'t');
  const repeated=native.sql(activate+upgrade,true);
  assert.notEqual(repeated.status,0);
  assert.match(repeated.stderr,/PR132_UPGRADE_SOURCE_MISMATCH/);
  assert.equal(historyFingerprint(query),originalHistory);
  console.log('PASS exact PR #132 upgrade retained legacy rows and ledger, limited ACLs and refused a second application');

  const common={host:'127.0.0.1',port:native.port,database:'phoenix_canonical_dev',max:1,
    connectionTimeoutMillis:8000,statement_timeout:15000};
  appPool=new Pool({...common,user:'pr132_upgrade_app',password:appPassword});
  binderPool=new Pool({...common,user:'pr132_upgrade_binder',password:binderPassword,
    options:'-c role=phoenix_canonical_context_binder'});
  const session=(principalId,personId,channel,familyId=null)=>({principalId,personId,channel,familyId,
    sessionId:academyRecordId(),expiresAt:Date.now()+300_000});
  const sessions={
    student:session(historical.studentPrincipalId,historical.studentPersonId,'STUDENT'),
    teacher:session(historical.teacherPrincipalId,historical.teacherPersonId,'STAFF'),
    guardian:session(historical.guardianPrincipalId,historical.guardianPersonId,'FAMILY',historical.familyId),
  };
  const origin='http://127.0.0.1:4200';
  const provider=createAcademyPilotProvider({origin,appPool,binderPool,withStudentFeedback:true,withMistakeReview:true,
    resolveBoundSession:async identity=>sessions[identity.customerId]});
  async function call(actor,route,status,body) {
    const response=await provider.handle(new Request(origin+'/api/academy'+route,body ? {
      method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body),
    } : {}),{customerId:actor});
    assert.equal(response.status,status,`${actor} ${route}`);
    return response.json();
  }
  const {assignmentId,versionId,latestAttemptId,firstAttemptId,reviewId,reviewSummary}=historical;
  const privateV1='PRIVATE_LEGACY_FRACTION_CRITERIA';
  const privateV2='PRIVATE_REVISED_PERCENTAGE_CRITERIA';
  function publicOnly(payload) {
    assert.doesNotMatch(JSON.stringify(payload),new RegExp(`${privateV1}|${privateV2}|"rubric"|"criteria"`));
    return payload;
  }
  const readAssignments=async()=>publicOnly(await call('student','/assignments',200)).assignments;
  assert.equal((await readAssignments()).find(item=>item.id===assignmentId)?.latestAttemptId,latestAttemptId);
  const summaryPath=id=>'/reviews/summary?reviewId='+id;
  for (const actor of ['student','guardian']) {
    const oldReview=publicOnly(await call(actor,summaryPath(reviewId),200));
    assert.equal(oldReview.summary,reviewSummary);
    assert.equal(oldReview.score,undefined);
    publicOnly(await call(actor,'/attempts/detail?attemptId='+latestAttemptId,403));
  }
  assert.equal((await call('teacher','/teacher/workspace',200)).mistakeReviewEnabled,true);
  assert.equal((await call('teacher','/attempts/detail?attemptId='+latestAttemptId,200)).rubric.criteria,privateV1);
  const revision={assignmentId,versionId,previousAttemptId:latestAttemptId,requestId:academyRecordId(),
    answer:{response:'Synthetic follow-up after the in-place upgrade.'}};
  const stale=await call('student','/assignments/submit',409,{...revision,previousAttemptId:firstAttemptId});
  assert.equal(stale.error,'ASSIGNMENT_ATTEMPT_CHANGED');
  const attempt=await call('student','/assignments/submit',201,revision);
  assert.equal((await call('student','/assignments/submit',200,revision)).attemptId,attempt.attemptId);
  const secondVersionId=academyRecordId();
  await call('teacher','/exercises/create',201,{exerciseId:historical.exerciseId,versionId:secondVersionId,
    courseVersionId:historical.courseVersionId,key:'UPGRADE-HISTORY-FIXTURE-EXERCISE',version:2,
    title:'Synthetic revised upgrade-history exercise',prompt:'Convert one half to a percentage.',
    rubric:{kind:'teacher-review',maxPoints:20,criteria:privateV2}});
  await call('teacher','/exercises/review',201,{versionId:secondVersionId,requestId:academyRecordId(),note:'Synthetic review of revision.'});
  const second=await call('teacher','/assignments/publish',201,{versionId:secondVersionId,classId:historical.classId,
    enrollmentId:historical.enrollmentId,requestId:academyRecordId()});
  assert((await readAssignments()).some(item=>item.id===second.assignmentId));
  const mistakeReason='Synthetic reason confirmed on the retained version.';
  const draft={attemptId:attempt.attemptId,versionId,requestId:academyRecordId(),
    decision:'NEEDS_REVISION',summary:'Synthetic follow-up review.',mistakeReason,points:8};
  assert.equal((await call('teacher','/attempts/review',409,{...draft,points:11})).error,'ASSIGNMENT_SCORE_CONFLICT');
  const review=await call('teacher','/attempts/review',201,draft);
  const mistakes=async()=> (await call('student','/assignments/mistake-review',200)).items;
  assert(!(await mistakes()).some(item=>item.attemptId===attempt.attemptId));
  await call('teacher','/reviews/publish',201,{reviewId:review.reviewId,requestId:academyRecordId()});
  assert.equal((await mistakes()).find(item=>item.attemptId===attempt.attemptId)?.mistakeReason,mistakeReason);
  for (const actor of ['student','guardian']) {
    assert.deepEqual(publicOnly(await call(actor,summaryPath(review.reviewId),200)).score,{points:8,maxPoints:10});
  }
  await closePools();
  console.log('PASS scoped HTTP retained old feedback, replayed a follow-up and enforced the original 10-point rubric after V2 publication; private rubrics stayed teacher-only');

  const upgradedHistory=historyFingerprint(query);
  assert.notEqual(upgradedHistory,originalHistory);
  const retainedMistake=()=>query(`SELECT mistake_reason FROM academy.askwise_official_review WHERE review_id='${review.reviewId}'`);
  assert.equal(retainedMistake(),mistakeReason);
  assert.equal(query('SELECT count(*) FROM auth.session_contexts'),'0');
  native.stop();
  const postUpgrade=native.snapshot('pr132-after-upgrade');
  const {data:archive}=native.archiveSnapshot(postUpgrade);
  native.start(rollback);
  assert.equal(legacyShape(),'t');
  assert.equal(historyFingerprint(query),originalHistory);
  assert.equal(ledger(),originalLedger);
  native.stop();
  native.start(archive);
  assert.equal(legacyShape(),'f');
  assert.equal(historyFingerprint(query),upgradedHistory);
  assert.equal(retainedMistake(),mistakeReason);
  assert.equal(ledger(),originalLedger);
  assert.equal(query('SELECT count(*) FROM auth.session_contexts'),'0');
  console.log('PASS cold rollback retained the exact old database; reactivating the upgraded archive retained all accepted follow-up writes');
  console.log(JSON.stringify({result:'PASS',postgres:native.actualVersion,sourceTree:'0d5c47f840bac2dee0f242754434a61a26a59537',
    originalHistory,upgradedHistory,formalLedger:originalLedger}));
} finally {
  await closePools();
  native.stop();
}
