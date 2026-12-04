import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {withCanonicalAcademyContext} from '../../forward-candidates/academic-studio/runtime/safe-context-pool.mjs';
import {createAcademyRequestScope} from '../../forward-candidates/academic-studio/runtime/academy-request.mjs';
import {createAcademyHandler} from '../../forward-candidates/academic-studio/runtime/academy-http.mjs';
import {openNativeFixture} from './native-fixture.mjs';

const version=process.argv[2];
assert(['16','17'].includes(version),'PG16_OR_17_REQUIRED');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const require=createRequire(process.env.ACADEMY_PG_DRIVER_MANIFEST ??
  path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Client,Pool}=require('pg');
const candidatePath=path.join(root,'database/canonical/forward-candidates/academic-studio/001_identity_context.sql');
const migrationPath=path.join(root,'database/canonical/migrations');
const work=mkdtempSync(path.join(tmpdir(),'phoenix-academy-integrated-'));
const nonce=randomBytes(6).toString('hex');
const image={
  '16':'postgres:16@sha256:ca0bd484cb98bf4b24eb1010e73fb3fcbd6714d240fbc1a10eea5b7dbecb641d',
  '17':'postgres:17@sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3'
}[version];
const pass=randomBytes(32).toString('hex');
const appPassword=randomBytes(32).toString('hex');
const binderPassword=randomBytes(32).toString('hex');
const id=n=>'01910000-0000-7000-8000-'+String(n).padStart(12,'0');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const redact=s=>String(s).replace(/[A-Za-z0-9_=-]{32,}/g,'[REDACTED]');
const containers=[];
let app,binder,native;

function run(args,input,allowFailure=false) {
  const r=spawnSync('docker',args,{input,encoding:'utf8',timeout:300000,maxBuffer:8*1024*1024,windowsHide:true});
  if(!allowFailure && r.status!==0) throw Error('DOCKER_'+args[0]+'_FAILED '+redact(r.stderr+r.stdout).slice(-1400));
  return {status:r.status,stdout:r.stdout||'',stderr:r.stderr||''};
}
function docker(args,input) {return run(args,input).stdout.trim();}
function sql(db,statement,allowFailure=false) {
  if(native)return native.sql(statement,allowFailure);
  return run(['exec','-i','-e','PGPASSFILE=/tmp/academy-a1.pgpass',db.id,'psql',
    '-X','-q','-At','-h','127.0.0.1','-U','phoenix_bootstrap',
    '-d','phoenix_canonical_dev','-v','ON_ERROR_STOP=1'],statement,allowFailure);
}
function one(db,statement) {return sql(db,statement).stdout.trim();}
async function cluster() {
  const env=path.join(work,'postgres.env');
  writeFileSync(env,
    'POSTGRES_DB=phoenix_canonical_dev\nPOSTGRES_USER=phoenix_bootstrap\nPOSTGRES_PASSWORD='+pass+
    '\nPOSTGRES_INITDB_ARGS=--auth-local=scram-sha-256 --auth-host=scram-sha-256\n',
    {mode:0o600,flag:'wx'});
  const cid=docker(['run','-d','--name','academic-a1-pg'+version+'-'+nonce,
    '--label','phoenix.academic.integrated='+nonce,
    '-p','127.0.0.1::5432','--env-file',env,image]);
  assert.match(cid,/^[a-f0-9]{64}$/);
  containers.push(cid);
  const port=Number(docker(['port',cid,'5432/tcp']).split(':').at(-1));
  assert(Number.isInteger(port) && port>1024);
  docker(['exec',cid,'bash','-c',
    'umask 077; printf "127.0.0.1:5432:*:phoenix_bootstrap:%s\\n" "$POSTGRES_PASSWORD" > /tmp/academy-a1.pgpass']);
  let ready=false;
  for(let i=0;i<60;i++){
    const r=run(['exec','-e','PGPASSFILE=/tmp/academy-a1.pgpass',cid,'psql',
      '-X','-h','127.0.0.1','-U','phoenix_bootstrap','-d','phoenix_canonical_dev','-c','SELECT 1'],undefined,true);
    if(r.status===0){ready=true;break;}
    await sleep(500);
  }
  assert(ready,'POSTGRES_READINESS_TIMEOUT');
  return {id:cid,port};
}
async function connect(db,username,password) {
  const client=new Client({
    host:'127.0.0.1',port:db.port,database:'phoenix_canonical_dev',
    user:username,password,application_name:'academy-a1-synthetic-'+username
  });
  await client.connect();
  return client;
}
async function bind(principal,actor,family,channel,connection=app) {
  await connection.query('SELECT auth.clear_context()');
  const expires=new Date(Date.now()+45000);
  const ticket=await binder.query(
    'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
    [principal,actor,family,channel,expires,randomUUID(),principal]);
  await connection.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',[ticket.rows[0].id,principal]);
}
async function grant(grantId,target,capability,until,reason) {
  const result=await app.query(
    'SELECT learning.grant_academy_staff_capability($1::uuid,$2::uuid,$3::text,$4::timestamptz,$5::text) AS ok',
    [grantId,target,capability,until,reason]);
  return result.rows[0].ok;
}
async function revoke(grantId,reason) {
  const result=await app.query(
    'SELECT learning.revoke_academy_staff_capability($1::uuid,$2::text) AS ok',
    [grantId,reason]);
  return result.rows[0].ok;
}
function fixture(db) {
  sql(db,
    "CREATE ROLE academy_a1_app LOGIN NOINHERIT PASSWORD '"+appPassword+"';"+
    "CREATE ROLE academy_a1_binder LOGIN NOINHERIT PASSWORD '"+binderPassword+"';"+
    "GRANT CONNECT ON DATABASE phoenix_canonical_dev TO academy_a1_app,academy_a1_binder;"+
    "GRANT phoenix_canonical_app TO academy_a1_app WITH INHERIT FALSE,SET TRUE;"+
    "GRANT phoenix_canonical_context_binder TO academy_a1_binder WITH INHERIT FALSE,SET TRUE;"+
    "INSERT INTO core.families(family_id,display_name) VALUES('"+id(100)+"','Synthetic Academy');"+
    "INSERT INTO core.people(person_id,display_name) VALUES"+
      "('"+id(1)+"','Synthetic Founder'),"+
      "('"+id(2)+"','Synthetic Administrator'),"+
      "('"+id(3)+"','Synthetic Ordinary Member');"+
    "INSERT INTO auth.principals(principal_id,person_id,principal_kind,status,service_label) VALUES"+
      "('"+id(900)+"',NULL,'SERVICE','ACTIVE','academy_founder_bootstrap_v1'),"+
      "('"+id(901)+"','"+id(1)+"','SUPERVISOR','ACTIVE',NULL),"+
      "('"+id(902)+"','"+id(2)+"','FAMILY','ACTIVE',NULL),"+
      "('"+id(903)+"','"+id(3)+"','FAMILY','ACTIVE',NULL);"+
    "INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES"+
      "('"+id(1101)+"','"+id(100)+"','"+id(1)+"','PRIMARY',clock_timestamp()-interval '1 day'),"+
      "('"+id(1102)+"','"+id(100)+"','"+id(2)+"','MEMBER',clock_timestamp()-interval '1 day'),"+
      "('"+id(1103)+"','"+id(100)+"','"+id(3)+"','MEMBER',clock_timestamp()-interval '1 day');");
}

const base=readFileSync(candidatePath,'utf8');
assert(/^\s*(?:--[^\n]*\n\s*)*BEGIN;/.test(base) && base.trim().endsWith('COMMIT;'),'SQL_TRANSACTION_WRAPPED');
assert.equal(readdirSync(migrationPath).filter(x=>/^00(?:0[1-9]|[12][0-9]|3[0-7])_.*\.sql$/.test(x)).length,37);
assert(!/CREATE TABLE auth[.]principals|CREATE TABLE core[.]people|CREATE TABLE auth[.]session_contexts/i.test(base));
console.log('SOURCE SHA256 '+createHash('sha256').update(base).digest('hex')+' (unnumbered candidate; synthetic only)');

try {
  const bin=process.env.ACADEMY_NATIVE_PG_BIN;
  if(bin)native=await openNativeFixture({bin,root,version,password:pass});
  const db=native??await cluster();
  if(native){
    assert.equal(native.installFormal(),37);
    console.log('NATIVE '+native.actualVersion+' '+native.owned);
  } else {
    docker(['exec',db.id,'mkdir','-p','/opt/canonical-migrations','/opt/verification']);
    docker(['cp',migrationPath+'/.',db.id+':/opt/canonical-migrations']);
    docker(['exec',db.id,'rm','-f','/opt/canonical-migrations/0046_nova_hall_teaching.sql']);
    docker(['cp',path.join(root,'database/canonical/verification/migrate.sh'),db.id+':/opt/verification/migrate.sh']);
    const installed=docker(['exec','-e','CANONICAL_EXPECTED_MIGRATIONS=37',db.id,
      'bash','/opt/verification/migrate.sh']);
    assert.match(installed,/PASS ledger=37 files=37 expected=37/);
  }
  console.log('PASS PG'+version+' formal 0001-0037 fresh install');

  sql(db,"SET phoenix.academic_studio_candidate='isolated';\n"+base);
  assert.equal(one(db,"SELECT to_regclass('learning.academy_staff_grants') IS NOT NULL"),'t');
  assert.equal(one(db,"SELECT count(*) FROM canonical_migrations.applied"),'37');
  assert.equal(one(db,"SELECT relrowsecurity::text||'|'||relforcerowsecurity::text FROM pg_class WHERE oid='learning.academy_staff_grants'::regclass"),'true|true');
  const repeat=sql(db,base,true);
  assert.notEqual(repeat.status,0,'REPEATED_FORWARD_SQL_MUST_NOT_SILENTLY_CHANGE_SCHEMA');
  assert.equal(one(db,"SELECT count(*) FROM canonical_migrations.applied"),'37');
  assert.equal(one(db,"SELECT count(*) FROM learning.academy_staff_grants"),'0');
  console.log('PASS PG'+version+' candidate atomic install; repeat rejected; formal ledger unchanged; forced RLS');

  // Install the independently guarded scheduling and assessment candidates
  // only in this disposable combined run. They are not formal migrations.
  const ledgerBefore=one(db,"SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied");
  const candidateDir=path.dirname(candidatePath);
  for(const [name,setting] of [
    ['scheduling-b0.sql','phoenix.academic_scheduling_candidate'],
    ['assessments-c0.sql','phoenix.academic_assessment_candidate']
  ]){
    const source=readFileSync(path.join(candidateDir,name),'utf8');
    sql(db,`SET ${setting}='isolated';\n`+source);
    console.log(name+' SHA256 '+createHash('sha256').update(source).digest('hex'));
  }
  assert.equal(one(db,"SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied"),ledgerBefore);
  assert.equal(one(db,"SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='education.assessment_attempt'::regclass"),'t');
  console.log('PASS PG'+version+' A/B0/C0 install together, keep formal ledger and force assessment RLS');

  fixture(db);
  sql(db,"INSERT INTO auth.principals(principal_id,person_id,principal_kind,status,service_label) VALUES('"+id(899)+"',NULL,'SERVICE','ACTIVE','other_internal_service_v1')");
  sql(db,`INSERT INTO core.people(person_id,display_name) VALUES('01910000-0000-7000-8000-000000000004','Synthetic Subject Learner');
INSERT INTO core.student_profiles(person_id) VALUES('01910000-0000-7000-8000-000000000003'),('01910000-0000-7000-8000-000000000004');
INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES('01910000-0000-7000-8000-000000001104','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000004','MEMBER',clock_timestamp()-interval '1 day');
INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES('STUDENT_PROFILE','stu_01910000000070008000000000000003','01910000-0000-7000-8000-000000000003');
INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) VALUES('01910000-0000-7000-8000-000000003100','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000001','01910000-0000-7000-8000-000000000004','VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES
('01910000-0000-7000-8000-000000003101','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000001','01910000-0000-7000-8000-000000000003','01910000-0000-7000-8000-000000000004','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
('01910000-0000-7000-8000-000000003102','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000001','01910000-0000-7000-8000-000000000001','01910000-0000-7000-8000-000000000004','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
INSERT INTO learning.teacher(teacher_person_id,status,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000000003','ACTIVE','01910000-0000-7000-8000-000000000903');
INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000003200','ACADEMY-DUAL-CAP','Dual capability synthetic course','PUBLISHED','01910000-0000-7000-8000-000000000901');
INSERT INTO learning.course_version(course_version_id,course_id,version_no,effective_from,status,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000003201','01910000-0000-7000-8000-000000003200',1,clock_timestamp()-interval '1 day','ACTIVE','01910000-0000-7000-8000-000000000901');
INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000003202','01910000-0000-7000-8000-000000003201','ACADEMY-DUAL-CLASS',5,'OPEN',current_date-1,current_date+30,'01910000-0000-7000-8000-000000000901');
INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000003203','01910000-0000-7000-8000-000000003202','01910000-0000-7000-8000-000000000003','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '30 days','01910000-0000-7000-8000-000000000901');
INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000003204','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000004','01910000-0000-7000-8000-000000003201','ACTIVE','01910000-0000-7000-8000-000000000901');
INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status) VALUES('01910000-0000-7000-8000-000000003204','01910000-0000-7000-8000-000000003202','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000004','01910000-0000-7000-8000-000000003201','ACTIVE');
INSERT INTO learning.schedule_slot(slot_id,class_id,teacher_person_id,starts_at,ends_at,created_by_principal_id) VALUES('01910000-0000-7000-8000-000000003205','01910000-0000-7000-8000-000000003202','01910000-0000-7000-8000-000000000003',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours','01910000-0000-7000-8000-000000000901');
INSERT INTO learning.after_class_card(card_id,slot_id,class_id,enrollment_id,family_id,student_person_id,author_teacher_person_id,summary_text,status) VALUES('01910000-0000-7000-8000-000000003206','01910000-0000-7000-8000-000000003205','01910000-0000-7000-8000-000000003202','01910000-0000-7000-8000-000000003204','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000004','01910000-0000-7000-8000-000000000003','Subject-scoped Learning Consent synthetic card','PUBLISHED');
INSERT INTO learning.publication(publication_id,card_id,family_id,event_kind,acted_by_principal_id) VALUES('01910000-0000-7000-8000-000000003207','01910000-0000-7000-8000-000000003206','01910000-0000-7000-8000-000000000100','PUBLISHED','01910000-0000-7000-8000-000000000901');
INSERT INTO learning.stage_report(report_id,enrollment_id,family_id,student_person_id,author_teacher_person_id,period_label,summary_text,status) VALUES('01910000-0000-7000-8000-000000003208','01910000-0000-7000-8000-000000003204','01910000-0000-7000-8000-000000000100','01910000-0000-7000-8000-000000000004','01910000-0000-7000-8000-000000000003','Synthetic term','Published synthetic report','PUBLISHED');`);
  app=await connect(db,'academy_a1_app',appPassword);
  binder=await connect(db,'academy_a1_binder',binderPassword);
  await app.query('SET ROLE phoenix_canonical_app');
  await binder.query('SET ROLE phoenix_canonical_context_binder');
  assert.equal((await app.query("SELECT has_table_privilege(current_user,'learning.academy_staff_grants','SELECT') AS allowed")).rows[0].allowed,false);
  await assert.rejects(app.query('SELECT * FROM learning.academy_staff_grants'),e=>e.code==='42501');
  await assert.rejects(app.query('UPDATE learning.academy_staff_grants SET status=$1',['REVOKED']),e=>e.code==='42501');
  await assert.rejects(app.query('SELECT learning.has_academy_capability($1)',['ACADEMY_ADMIN']),e=>e.code==='42501');
  console.log('PASS PG'+version+' separate LOGIN, direct table DML and private helper EXECUTE refused');

  assert.equal(await grant(id(2001),id(901),'ACADEMY_FOUNDER',null,'UNBOUND'),false);
  await bind(id(903),id(3),id(100),'FAMILY');
  assert.equal(await grant(id(2002),id(903),'ACADEMY_FOUNDER',null,'FORGED_FOUNDER'),false);
  assert.equal(await grant(id(2003),id(903),'ACADEMY_ADMIN',null,'FORGED_ADMIN'),false);
  console.log('PASS PG'+version+' unbound and Family-member role escalation denied');

  await bind(id(899),null,null,'INTERNAL');
  // Existing Student/Parent/Teacher capabilities must never create a second
  // Principal for one Person.
  assert.equal((await app.query(
    'SELECT learning.register_staff_principal($1::uuid,$2::uuid,$3::text) AS ok',
    [id(903),id(3),'TEACHER'])).rows[0].ok,true,
    'REGISTER_TEACHER_REUSES_CANONICAL_PRINCIPAL');
  assert.equal((await app.query(
    'SELECT learning.register_staff_principal($1::uuid,$2::uuid,$3::text) AS ok',
    [id(904),id(3),'TEACHER'])).rows[0].ok,false,
    'REGISTER_TEACHER_MUST_DENY_SECOND_PRINCIPAL');
  assert.equal(one(db,"SELECT count(*) FROM auth.principals WHERE person_id='"+id(3)+"'"),'1');
  console.log('PASS PG'+version+' one Principal reused, duplicate Teacher Principal denied');
  assert.equal(await grant(id(2099),id(901),'ACADEMY_FOUNDER',null,'UNAUTHORIZED_SERVICE'),false);
  console.log('PASS PG'+version+' generic INTERNAL service cannot mint Founder');
  await bind(id(900),null,null,'INTERNAL');
  assert.equal(await grant(id(2101),id(901),'ACADEMY_FOUNDER',null,'INITIAL_FOUNDER'),true);
  assert.equal(await grant(id(2101),id(901),'ACADEMY_FOUNDER',null,'DUPLICATE_FOUNDER'),false);
  assert.equal(await grant(id(2119),id(903),'ACADEMY_FOUNDER',null,'SECOND_FOUNDER_DENIED'),false);
  assert.equal(one(db,"SELECT count(*) FROM learning.academy_staff_grants WHERE status='ACTIVE' AND capability_code='ACADEMY_FOUNDER'"),'1',
    'ONLY_ONE_ACTIVE_FOUNDER');
  await bind(id(901),id(1),null,'STAFF');
  assert.equal(await grant(id(2102),id(902),'ACADEMY_ADMIN',null,'INITIAL_ADMIN'),true);
  assert.equal(await grant(id(2103),id(903),'ACADEMY_FOUNDER',null,''),false);
  assert.equal(one(db,"SELECT count(*) FROM learning.academy_staff_grants WHERE status='ACTIVE'"),'2');
  console.log('PASS PG'+version+' dedicated SERVICE bootstrap, Founder/Admin grant, duplicate and invalid reason refusal');

  // A2 true competing Founder-authorised Admin grants on two independent LOGIN
  // connections. The partial unique index must permit exactly one live grant.
  const competingFounder=await connect(db,'academy_a1_app',appPassword);
  try {
    await competingFounder.query('SET ROLE phoenix_canonical_app');
    const competingTicket=await binder.query(
      'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
      [id(901),id(1),null,'STAFF',new Date(Date.now()+45000),randomUUID(),id(901)]);
    await competingFounder.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',
      [competingTicket.rows[0].id,id(901)]);
    const grantQuery='SELECT learning.grant_academy_staff_capability($1::uuid,$2::uuid,$3::text,$4::timestamptz,$5::text) AS ok';
    const responses=await Promise.allSettled([
      app.query(grantQuery,[id(2190),id(903),'ACADEMY_ADMIN',null,'CONCURRENT_A']),
      competingFounder.query(grantQuery,[id(2191),id(903),'ACADEMY_ADMIN',null,'CONCURRENT_B'])
    ]);
    const outcomes=responses.map(r=>{
      if(r.status==='fulfilled')return r.value.rows[0].ok===true?'GRANTED':'DENIED';
      if(r.reason?.code==='23505')return 'UNIQUE_DENIED';
      throw r.reason;
    });
    assert.equal(outcomes.filter(x=>x==='GRANTED').length,1,
      'A2_CONCURRENT_ADMIN_GRANTS_MUST_HAVE_EXACTLY_ONE_WINNER');
    assert.equal(one(db,"SELECT count(*) FROM learning.academy_staff_grants WHERE principal_id='"+id(903)+"' AND capability_code='ACADEMY_ADMIN' AND status='ACTIVE'"),'1',
      'A2_CONCURRENT_ADMIN_GRANT_UNIQUENESS_ENFORCED_IN_DB');
    const winner=outcomes[0]==='GRANTED'?id(2190):id(2191);
    // Both verified Founder connections race to revoke the same grant.
    // Row locking must serialize this into one transition and one denial.
    const revokeQuery='SELECT learning.revoke_academy_staff_capability($1::uuid,$2::text) AS ok';
    const revokeResponses=await Promise.allSettled([
      app.query(revokeQuery,[winner,'CONCURRENT_REVOKE_A']),
      competingFounder.query(revokeQuery,[winner,'CONCURRENT_REVOKE_B'])
    ]);
    const revokeOutcomes=revokeResponses.map(r=>{
      if(r.status==='fulfilled')return r.value.rows[0].ok===true?'REVOKED':'DENIED';
      throw r.reason;
    });
    assert.equal(revokeOutcomes.filter(x=>x==='REVOKED').length,1,
      'A2_CONCURRENT_REVOKE_EXACTLY_ONE_SUCCESS');
    assert.equal(revokeOutcomes.filter(x=>x==='DENIED').length,1,
      'A2_CONCURRENT_REVOKE_SECOND_DENIED');
    assert.equal(one(db,"SELECT status||'|'||authorization_version FROM learning.academy_staff_grants WHERE grant_id='"+winner+"'"),'REVOKED|2',
      'A2_CONCURRENT_REVOKE_SINGLE_VERSION_TRANSITION');
    console.log('PASS PG'+version+' competing Founder Admin grants single-winner and revocation');
  } finally {
    await competingFounder.end();
  }

  await bind(id(901),id(1),null,'STAFF');
  assert.equal(await grant(id(2110),id(903),'ACADEMY_FOUNDER',null,'FOUNDER_FORGED'),false);
  const activeAdmin=await connect(db,'academy_a1_app',appPassword);
  try {
    await activeAdmin.query('SET ROLE phoenix_canonical_app');
    await bind(id(903),id(3),null,'STAFF',activeAdmin);
    const adminBackend=(await activeAdmin.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const create=async number=>(await activeAdmin.query(
      'SELECT learning.create_course($1::uuid,$2::text,$3::text) AS ok',
      [id(number),'ACADEMY-ADMIN-'+number,'Synthetic admin course'])).rows[0].ok;
    assert.equal(await grant(id(2112),id(903),'ACADEMY_ADMIN',new Date(Date.now()+3500),'TEMPORARY_ADMIN'),true);
    assert.equal(await create(3303),true,'TEMPORARY_ADMIN_CAN_MANAGE_BEFORE_EXPIRY');
    await activeAdmin.query('SELECT pg_sleep(3.6)');
    assert.equal(await create(3304),false,'EXPIRED_ADMIN_DENIED_BEFORE_STATUS_ARCHIVAL');
    assert.equal(await grant(id(2111),id(903),'ACADEMY_ADMIN',null,'FOUNDER_ADMIN'),true);
    assert.equal(one(db,"SELECT status||'|'||authorization_version FROM learning.academy_staff_grants WHERE grant_id='"+id(2112)+"'"),'EXPIRED|2');
    assert.equal(await create(3301),true);
    assert.equal(await revoke(id(2111),'FOUNDER_REMOVES_ADMIN'),true);
    assert.equal((await activeAdmin.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,adminBackend);
    assert.equal(await create(3302),false,'REVOKED_ADMIN_GRANT_DENIED_SAME_BACKEND_NEXT_REQUEST');
    await activeAdmin.query('SELECT auth.clear_context()');
  } finally {
    await activeAdmin.end();
  }
  console.log('PASS PG'+version+' live Academy Admin expiry, historical transition and revocation on one bound backend');
  assert.equal(await revoke(id(2101),'SELF_REVOKE'),false);
  assert.equal(await revoke(id(2102),null),false,'REVOKE_WITHOUT_EVIDENCE_DENIED');
  assert.equal(await revoke(id(2102),'   '),false,'REVOKE_WITH_BLANK_EVIDENCE_DENIED');
  assert.equal(one(db,"SELECT status||'|'||authorization_version FROM learning.academy_staff_grants WHERE grant_id='"+id(2102)+"'"),'ACTIVE|1');
  const missingReason=sql(db,"UPDATE learning.academy_staff_grants SET status='REVOKED', "+
    "authorization_version=2,revoked_at=clock_timestamp(),revoked_by_principal_id='"+id(901)+
    "' WHERE grant_id='"+id(2102)+"'",true);
  assert.match(missingReason.stderr,/ACADEMY_STAFF_GRANT_REVOCATION_EVIDENCE_REQUIRED/);
  assert.equal(await revoke(id(2102),'FOUNDER_REMOVES_ADMIN'),true);
  assert.equal(one(db,"SELECT authorization_version FROM learning.academy_staff_grants WHERE grant_id='"+id(2102)+"'"),'2');
  assert.equal(one(db,"SELECT count(*) FROM learning.academy_staff_grants WHERE status='ACTIVE'"),'1');
  console.log('PASS PG'+version+' Founder can govern Admin only; cannot self-revoke or mint Founder; revocation version increments');

  await bind(id(899),null,null,'INTERNAL');
  assert.equal(await revoke(id(2101),'OTHER_SERVICE_REVOKE_DENIED'),false);
  await bind(id(900),null,null,'INTERNAL');
  assert.equal(await revoke(id(2101),'BOOTSTRAP_REVOKE_FOUNDER'),true);
  assert.equal(await revoke(id(2101),'SECOND_REVOKE'),false);
  assert.equal(one(db,"SELECT count(*) FROM learning.academy_staff_grants WHERE status='ACTIVE'"),'0');
  const audit=Number(one(db,"SELECT count(*) FROM audit.access_events WHERE resource_kind='ACADEMY_STAFF_CAPABILITY' AND decision IN ('ALLOW','DENY')"));
  assert(audit>=8,'GRANT_AND_DENIAL_AUDIT_MISSING');
  const mutated=sql(db,"UPDATE learning.academy_staff_grants SET principal_id='"+id(903)+"' WHERE grant_id='"+id(2101)+"'",true);
  assert.notEqual(mutated.status,0,'IMMUTABLE_GRANT_IDENTITY_CHANGED');
  console.log('PASS PG'+version+' restricted revoke, immutable grant identity, audit decisions='+audit);

  // One Principal is simultaneously Family member, Student Profile and active Teacher.
  await bind(id(903),id(3),id(100),'FAMILY');
  assert.equal((await app.query('SELECT auth.current_channel() AS channel')).rows[0].channel,'FAMILY');
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'FAMILY_MEMBER_WITHOUT_VERIFIED_GUARDIAN_MUST_NOT_SWITCH_TO_PARENT');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'FAMILY_MEMBER_WITHOUT_VERIFIED_GUARDIAN_CANNOT_READ_OTHER_STUDENT');
  // One and the same Principal becomes a verified Parent without any new login.
  // The synthetic authority is issued by the fixture owner, not self-asserted in the app.
  sql(db,"INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) VALUES('"+id(3110)+"','"+id(100)+"','"+id(3)+"','"+id(4)+"','VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,true,
    'SAME_PRINCIPAL_VERIFIED_PARENT_VIEW_ALLOWED');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'SAME_PRINCIPAL_PARENT_SEES_ONLY_AUTHORIZED_CHILD');
  await bind(id(903),id(3),null,'STUDENT');
  assert.equal((await app.query('SELECT auth.current_channel() AS channel')).rows[0].channel,'STUDENT');
  const self=(await app.query('SELECT core.read_student_self_summary() AS summary')).rows[0].summary;
  assert.equal(self?.item?.studentRef,'stu_01910000000070008000000000000003');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'STUDENT_SELF_CONTEXT_MUST_NOT_EXPOSE_OTHER_LEARNER');
  await bind(id(903),id(3),null,'STAFF');
  assert.equal((await app.query('SELECT auth.current_channel() AS channel')).rows[0].channel,'STAFF');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'ASSIGNED_TEACHER_WITH_EXACT_SUBJECT_CONSENT_CAN_READ');
  const mode='SELECT learning.set_slot_delivery($1,$2,NULL,$3,$4,$5) AS ok';
  assert.equal((await app.query(mode,[id(3205),'ONLINE','Asia/Hong_Kong',id(3401),'COMBINED_TEST'])).rows[0].ok,true);
  const participant='SELECT learning.assign_slot_participant($1,$2,$3,$4,$5,$6) AS ok';
  assert.equal((await app.query(participant,[id(3402),id(3205),id(3204),'ONLINE',id(3403),'COMBINED_TEST'])).rows[0].ok,true);
  assert.equal((await app.query('SELECT learning.finalize_slot_delivery($1,$2,$3) AS ok',
    [id(3205),id(3404),'COMBINED_TEST'])).rows[0].ok,true);
  await assert.rejects(app.query('SELECT * FROM education.assessment_attempt'),error=>error.code==='42501');
  console.log('PASS PG'+version+' same assigned Core teacher schedules and finalizes B0 without direct C0 access');
  // A2 physical backend reuse: the same application connection is returned
  // to the logical pool after clearing its bound context. Verify no previous
  // teacher access survives, then rebind Parent, Student, Teacher in sequence.
  const reusedBackendPid=(await app.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  await app.query('SELECT auth.clear_context()');
  assert.equal((await app.query('SELECT auth.current_principal_id() AS principal')).rows[0].principal,null,
    'A2_POOL_RETURN_CLEARS_PRINCIPAL');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'A2_POOL_RETURN_DENIES_PREVIOUS_STAFF_RECORD');
  await bind(id(901),id(1),id(100),'FAMILY');
  assert.equal((await app.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,reusedBackendPid,
    'A2_POOL_REUSE_SAME_PHYSICAL_BACKEND_FOR_PARENT');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'A2_POOL_REUSED_PARENT_ONLY_SEES_AUTHORIZED_CHILD');
  await bind(id(903),id(3),null,'STUDENT');
  assert.equal((await app.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,reusedBackendPid,
    'A2_POOL_REUSE_SAME_PHYSICAL_BACKEND_FOR_STUDENT');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'A2_POOL_REUSED_STUDENT_DENIED_OTHER_SUBJECT');
  await bind(id(903),id(3),null,'STAFF');
  assert.equal((await app.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,reusedBackendPid,
    'A2_POOL_REUSE_SAME_PHYSICAL_BACKEND_FOR_TEACHER');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'A2_POOL_REUSED_TEACHER_REQUIRES_FRESH_SCOPE');
  console.log('PASS PG'+version+' A2 same-backend pool-return and Parent→Student→Teacher isolation');
  // Actual node-postgres Pool(max:1) release/reacquire on one backend.
  // Return connection A with a cleared context, then independently borrow B.
  const actualPool=new Pool({host:'127.0.0.1',port:db.port,
    database:'phoenix_canonical_dev',user:'academy_a1_app',password:appPassword,
    max:1,application_name:'academy-a2-real-pool-reuse'});
  try {
    const first=await actualPool.connect();
    let firstPid;
    try {
      await first.query('SET ROLE phoenix_canonical_app');
      firstPid=(await first.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      assert.equal((await first.query('SELECT auth.current_principal_id() AS principal')).rows[0].principal,null);
      await first.query('SELECT auth.clear_context()');
    } finally {first.release();}
    const second=await actualPool.connect();
    try {
      assert.equal((await second.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,firstPid,
        'A2_REAL_POOL_REBORROW_USES_SAME_BACKEND');
      assert.equal((await second.query('SELECT auth.current_principal_id() AS principal')).rows[0].principal,null,
        'A2_REAL_POOL_REBORROW_NO_PRIOR_PRINCIPAL');
      assert.equal((await second.query(
        'SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
        'A2_REAL_POOL_REBORROW_CANNOT_READ_PROTECTED_CARD');
    } finally {second.release();}
  } finally {await actualPool.end();}
  console.log('PASS PG'+version+' actual node-postgres Pool(max:1) release/reborrow isolates authorization');

  // A2-POOL-01 adversarial test: intentionally return a live, context-bound
  // backend WITHOUT auth.clear_context(). Safe checkout must erase the identity
  // even when the previous borrower violated the normal cleanup discipline.
  const dirtyPool=new Pool({host:'127.0.0.1',port:db.port,
    database:'phoenix_canonical_dev',user:'academy_a1_app',password:appPassword,
    max:1,application_name:'academy-a2-dirty-pool-negative'});
  try {
    const dirty=await dirtyPool.connect();
    let dirtyBackendPid;
    try {
      await dirty.query('SET ROLE phoenix_canonical_app');
      dirtyBackendPid=(await dirty.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      const ticket=await binder.query(
        'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
        [id(903),id(3),null,'STAFF',new Date(Date.now()+45000),randomUUID(),id(903)]);
      await dirty.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',
        [ticket.rows[0].id,id(903)]);
      assert.equal((await dirty.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',
        [id(3206)])).rows[0].n,1,'A2_DIRTY_BACKEND_REALLY_HELD_A_LIVE_STAFF_CONTEXT');
    } finally {
      dirty.release(); // DELIBERATELY violates contract; red-team fixture
    }
    await withCanonicalAcademyContext(dirtyPool,async checked=>{
      assert.equal((await checked.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,dirtyBackendPid,
        'A2_SAFE_CHECKOUT_SAME_DIRTY_PHYSICAL_BACKEND');
      assert.equal((await checked.query('SELECT auth.current_principal_id() AS id')).rows[0].id,null,
        'A2_SAFE_CHECKOUT_ERASES_DIRTY_STAFF_PRINCIPAL');
      assert.equal((await checked.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',
        [id(3206)])).rows[0].n,0,'A2_SAFE_CHECKOUT_DENIES_STALE_STAFF_READ');
      const ticket=await binder.query(
        'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
        [id(901),id(1),id(100),'FAMILY',new Date(Date.now()+45000),randomUUID(),id(901)]);
      await checked.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',
        [ticket.rows[0].id,id(901)]);
      assert.equal((await checked.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',
        [id(3206)])).rows[0].n,1,'A2_SAFE_CHECKOUT_NEW_PARENT_CONTEXT_EXACT_SCOPE');
      // Caller omits explicit clear; wrapper must clear at release.
    });
    await withCanonicalAcademyContext(dirtyPool,async checked=>{
      assert.equal((await checked.query('SELECT auth.current_principal_id() AS id')).rows[0].id,null,
        'A2_SAFE_CHECKIN_CLEARED_PARENT_PRINCIPAL');
      assert.equal((await checked.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',
        [id(3206)])).rows[0].n,0,'A2_SAFE_CHECKIN_DENIES_PARENT_ON_NEXT_BORROW');
    });
    // Ticket redemption must commit *before* starting a business transaction.
    // Otherwise a business ROLLBACK also restores its one-use ticket.
    // A backend left in an aborted business transaction must not be reused.
    await assert.rejects(withCanonicalAcademyContext(dirtyPool,async checked=>{
      const ticket=await binder.query(
        'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
        [id(903),id(3),null,'STAFF',new Date(Date.now()+45000),randomUUID(),id(903)]);
      await checked.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',
        [ticket.rows[0].id,id(903)]); // committed one-use ticket
      await checked.query('BEGIN');
      assert.equal((await checked.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',
        [id(3206)])).rows[0].n,1);
      await checked.query('SELECT 1/0'); // PostgreSQL aborts only the business transaction.
    }),e=>e.code==='22012','A2_ABORTED_TRANSACTION_TEST_MUST_RAISE');
    await withCanonicalAcademyContext(dirtyPool,async checked=>{
      assert.equal((await checked.query('SELECT auth.current_principal_id() AS id')).rows[0].id,null,
        'A2_ABORTED_TX_POOL_REBORROW_UNBOUND');
      assert.equal((await checked.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',
        [id(3206)])).rows[0].n,0,'A2_ABORTED_TX_POOL_REBORROW_DENIED');
    });
    console.log('PASS PG'+version+' A2 dirty checkout, safe release, and aborted-transaction connection discard');
  } finally {await dirtyPool.end();}
  // A2 independent backend connection must not inherit the teacher's bound
  // STAFF context or see the same protected record on pool reuse.
  const unboundApp=await connect(db,'academy_a1_app',appPassword);
  try {
    await unboundApp.query('SET ROLE phoenix_canonical_app');
    assert.equal((await unboundApp.query(
      'SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
      'A2_SEPARATE_LOGIN_CONNECTION_MUST_NOT_INHERIT_STAFF_CONTEXT');
    assert.equal((await unboundApp.query(
      'SELECT auth.current_principal_id() AS principal')).rows[0].principal,null,
      'A2_NEW_BACKEND_PRINCIPAL_UNBOUND');
  } finally {
    await unboundApp.end();
  }
  // An unrelated family cannot be used to mint this actor's FAMILY ticket.
  // Even a valid STAFF identity has no implicit membership in another family.
  sql(db,"INSERT INTO core.families(family_id,display_name) VALUES('"+id(101)+"','Synthetic Isolated Family');");
  await assert.rejects(
    binder.query(
      'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid)',
      [id(903),id(3),id(101),'FAMILY',new Date(Date.now()+45000),randomUUID(),id(903)]
    ),
    'A2_CROSS_FAMILY_TICKET_MUST_BE_DENIED');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'A2_REJECTED_CROSS_FAMILY_TICKET_MUST_NOT_REVOKE_VALID_STAFF_SCOPE');
  console.log('PASS PG'+version+' A2 fresh-backend isolation and cross-family FAMILY ticket refusal');
  sql(db,"UPDATE learning.teacher_assignment SET status='REVOKED',revoked_at=clock_timestamp() WHERE assignment_id='"+id(3203)+"';");
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'REVOKED_TEACHER_ASSIGNMENT_DENIES_NEXT_STAFF_READ');
  sql(db,"INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id) VALUES('"+id(3210)+"','"+id(3202)+"','"+id(3)+"','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '30 days','"+id(901)+"');");
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'NEW_VERIFIED_TEACHER_ASSIGNMENT_RESTORES_AUTHORIZED_READ');
  sql(db,"UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id='01910000-0000-7000-8000-000000003101';");
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'GLOBAL_STAFF_CONSENT_WITHDRAWAL_DENIES_NEXT_READ');
  await bind(id(903),id(3),id(100),'FAMILY');
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'PARENT_VIEW_REQUIRES_CURRENT_SCOPE_MATCHED_CONSENT');
  await bind(id(901),id(1),id(100),'FAMILY');
  const parentReportCount=async()=>(await app.query(
    'SELECT count(*)::int AS n FROM learning.read_published_stage_report($1::uuid)',[id(3208)])).rows[0].n;
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,true,
    'VERIFIED_GUARDIAN_MUST_BE_ABLE_TO_OPEN_PARENT_VIEW');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1,
    'EXACT_VERIFIED_GUARDIAN_WITH_ACTIVE_PARENT_CONSENT_CAN_READ');
  assert.equal(await parentReportCount(),1,'ACTIVE_PARENT_STAGE_REPORT_READ');
  console.log('PASS PG'+version+' SAME PRINCIPAL FAMILY→STUDENT→GLOBAL STAFF; subject consent, withdrawal and guardian isolation');
  // Port the earlier S1 natural-expiry test to the authoritative Package A
  // function. Keep the same already-bound app connection across wall-clock expiry.
  const guardianBackend=(await app.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  sql(db,"UPDATE core.family_memberships SET valid_until=clock_timestamp()+interval '2 seconds' WHERE membership_id='"+id(1101)+"';");
  assert.equal((await app.query('SELECT count(*)::int AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1);
  await app.query('SELECT pg_sleep(2.1)');
  assert.equal((await app.query('SELECT pg_backend_pid() AS pid')).rows[0].pid,guardianBackend);
  assert.equal((await app.query('SELECT count(*)::int AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'NATURAL_MEMBERSHIP_EXPIRY_MUST_DENY_EXISTING_GUARDIAN_CONTEXT');
  assert.equal(await parentReportCount(),0,'EXPIRED_PARENT_STAGE_REPORT_MUST_DENY');
  sql(db,"UPDATE core.family_memberships SET valid_until=NULL WHERE membership_id='"+id(1101)+"';");
  console.log('PASS PG'+version+' S1 wall-clock membership expiry denies same-backend child card');
  // S1 same-backend next-request guarantee. The already redeemed FAMILY context
  // must not preserve a guardian's child read after an independently committed
  // family membership end; the positive read above was made on this same app LOGIN.
  sql(db,"UPDATE core.family_memberships SET valid_until=clock_timestamp() WHERE membership_id='"+id(1101)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'COMMITTED_GUARDIAN_MEMBERSHIP_END_MUST_CLOSE_PARENT_VIEW');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'COMMITTED_GUARDIAN_MEMBERSHIP_END_MUST_DENY_SAME_BACKEND_NEXT_READ');
  assert.equal(await parentReportCount(),0,'REVOKED_PARENT_STAGE_REPORT_MUST_DENY');
  console.log('PASS PG'+version+' same-backend next-request FAMILY guardian membership end denies Parent view and published Learning record');

  // Synthetic fixture reset to independently test current child family membership.
  sql(db,"UPDATE core.family_memberships SET valid_until=NULL WHERE membership_id='"+id(1101)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,true);
  sql(db,"UPDATE core.family_memberships SET valid_until=clock_timestamp() WHERE membership_id='"+id(1104)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'CHILD_DEPARTURE_INVALIDATES_PARENT_VIEW_NEXT_REQUEST');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'CHILD_DEPARTURE_INVALIDATES_PARENT_LEARNING_READ_NEXT_REQUEST');
  sql(db,"UPDATE core.family_memberships SET valid_until=NULL WHERE membership_id='"+id(1104)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,true,
    'SYNTHETIC_CHILD_MEMBERSHIP_RESET_RESTORES_PARENT_VIEW');
  sql(db,"UPDATE core.guardian_authorities SET revoked_at=clock_timestamp(),revoked_by_principal_id='"+id(900)+
    "' WHERE authority_id='"+id(3100)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'GUARDIAN_AUTHORITY_REVOCATION_CLOSES_SAME_BACKEND_PARENT_VIEW');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'GUARDIAN_AUTHORITY_REVOCATION_DENIES_SAME_BACKEND_CARD');
  assert.equal(await parentReportCount(),0,'GUARDIAN_AUTHORITY_REVOCATION_DENIES_STAGE_REPORT');
  sql(db,"INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) "+
    "VALUES('"+id(3111)+"','"+id(100)+"','"+id(1)+"','"+id(4)+"','VERIFIED','GENERAL',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day');");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,true);
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,1);
  sql(db,"UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id='"+id(3102)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'PARENT_CONSENT_WITHDRAWAL_CLOSES_SAME_BACKEND_PARENT_VIEW');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'PARENT_CONSENT_WITHDRAWAL_DENIES_SAME_BACKEND_CARD');
  assert.equal(await parentReportCount(),0,'PARENT_CONSENT_WITHDRAWAL_DENIES_STAGE_REPORT');
  console.log('PASS PG'+version+' independent Guardian Authority revocation and Parent Consent withdrawal deny the same backend');
  sql(db,"UPDATE auth.principals SET status='DISABLED' WHERE principal_id='"+id(901)+"';");
  assert.equal((await app.query('SELECT auth.can_open_parent_view($1::uuid) AS allowed',[id(100)])).rows[0].allowed,false,
    'PRINCIPAL_DISABLED_PARENT_VIEW_DENIED_SAME_BACKEND');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3206)])).rows[0].n,0,
    'PRINCIPAL_DISABLED_PARENT_CARD_DENIED_NEXT_READ');
  console.log('PASS PG'+version+' live child departure and disabled Parent Principal deny next read');

  // Student self-card is a separate synthetic enrollment on the existing class.
  sql(db,`INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id)
    VALUES ('${id(3211)}','${id(100)}','${id(3)}','${id(3201)}','ACTIVE','${id(903)}');
    INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status)
    VALUES ('${id(3211)}','${id(3202)}','${id(100)}','${id(3)}','${id(3201)}','ACTIVE');
    INSERT INTO learning.after_class_card(card_id,slot_id,class_id,enrollment_id,family_id,student_person_id,author_teacher_person_id,summary_text,status)
    VALUES ('${id(3212)}','${id(3205)}','${id(3202)}','${id(3211)}','${id(100)}','${id(3)}','${id(3)}','Synthetic student self card','PUBLISHED');
    INSERT INTO learning.publication(publication_id,card_id,family_id,event_kind,acted_by_principal_id)
    VALUES ('${id(3213)}','${id(3212)}','${id(100)}','PUBLISHED','${id(903)}');`);
  await bind(id(903),id(3),null,'STUDENT');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3212)])).rows[0].n,1,
    'ACTIVE_STUDENT_SELF_CARD_ALLOWED');
  assert.equal((await app.query('SELECT core.can_read_subject_basics($1::uuid) AS allowed',[id(3)])).rows[0].allowed,true,
    'ACTIVE_STUDENT_SELF_BASICS_ALLOWED');
  const requestPool = new Pool({
    host: '127.0.0.1', port: db.port, database: 'phoenix_canonical_dev',
    user: 'academy_a1_app', password: appPassword, max: 1,
  });
  try {
    const request = new Request('http://127.0.0.1/academy/learning');
    let session = {
      principalId: id(903), personId: id(3), channel: 'STUDENT', familyId: null,
      sessionId: 'synthetic-self-card-session', expiresAt: Date.now() + 30_000,
    };
    const scoped = createAcademyRequestScope({
      appPool: requestPool, binderPool: binder, resolveSession: async () => session,
    });
    const readCard = async client => (await client.query(
      'SELECT count(*)::int AS n FROM learning.read_published_card($1::uuid)', [id(3212)],
    )).rows[0].n;
    const handler = createAcademyHandler({
      origin: 'http://127.0.0.1', scope: scoped, operations: {
        '/academy/learning': {
          method: 'GET', validate: input => Object.keys(input).length === 0,
          execute: async client => ({status: 200, body: {publishedCount: await readCard(client)}}),
        },
      },
    });
    const scopedRead = await handler(request);
    assert.equal(scopedRead.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await scopedRead.json(), {publishedCount: 1});
    assert.equal((await handler(new Request(request, {headers: {origin: 'https://other.invalid'}}))).status, 403);
    // Simulate the trusted provider withdrawing a session while a read is in
    // flight. The DB read itself runs on a real app LOGIN with a Core ticket.
    const revoked = await scoped(request, async client => {
      const result = await readCard(client);
      session = null;
      return result;
    }, {read: true});
    assert.deepEqual(revoked, {ok: false, code: 'AUTH_REQUIRED'});
    assert.equal((await handler(request)).status, 401);
    assert.equal((await requestPool.query('SELECT auth.current_principal_id() AS id')).rows[0].id, null);
    console.log('PASS PG'+version+' request scope binds Core ticket, rechecks session and clears pooled context');
  } finally {
    await requestPool.end();
  }
  sql(db,"UPDATE auth.principals SET status='DISABLED' WHERE principal_id='"+id(903)+"';");
  assert.equal((await app.query('SELECT auth.current_channel() AS channel')).rows[0].channel,'STUDENT',
    'STALE_STUDENT_CONTEXT_REMAINS_BOUND_FOR_NEGATIVE_TEST');
  assert.equal((await app.query('SELECT count(*)::integer AS n FROM learning.read_published_card($1::uuid)',[id(3212)])).rows[0].n,0,
    'PRINCIPAL_DISABLED_STUDENT_SELF_CARD_DENIED_NEXT_READ');
  assert.equal((await app.query('SELECT core.can_read_subject_basics($1::uuid) AS allowed',[id(3)])).rows[0].allowed,false,
    'PRINCIPAL_DISABLED_STUDENT_BASICS_DENIED_NEXT_READ');
  assert.equal((await app.query('SELECT core.read_student_self_summary() AS summary')).rows[0].summary,null,
    'PRINCIPAL_DISABLED_STUDENT_SUMMARY_DENIED_NEXT_READ');
  console.log('PASS PG'+version+' disabled Student Principal loses same-backend protected reads before context expiry');

  await app.query('SELECT auth.clear_context()');
  assert.equal(one(db,'SELECT count(*) FROM auth.session_contexts'),'0');
  assert.equal(one(db,'SELECT count(*) FROM auth.context_exchange_tickets'),'0');
  console.log('PASS PG'+version+' existing context and ticket cleanup; no duplicate session system');
} catch(error) {
  console.error(redact(error.stack||error));
  throw error;
} finally {
  if(app){try{await app.end()}catch{}}
  if(binder){try{await binder.end()}catch{}}
  native?.stop();
  for(const cid of containers.reverse()){
    const label=run(['inspect','--format','{{index .Config.Labels "phoenix.academic.integrated"}}',cid]);
    assert.equal(label.status,0);
    assert.equal(label.stdout.trim(),nonce,'FOREIGN_CONTAINER_CLEANUP_REFUSED');
    docker(['rm','-f','-v',cid]);
  }
  rmSync(work,{recursive:true,force:true});
  console.log('PASS PG'+version+(native?' isolated native cluster stopped':' disposable container/volume/credentials cleaned'));
}
