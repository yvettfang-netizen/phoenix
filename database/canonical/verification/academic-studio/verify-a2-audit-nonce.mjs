import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const version=process.argv[2];
assert(['16','17'].includes(version),'PG16_OR_17_REQUIRED');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const require=createRequire(process.env.ACADEMY_PG_DRIVER_MANIFEST ??
  path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Client}=require('pg');
const migrationPath=path.join(root,'database/canonical/migrations');
const candidatePath=path.join(root,'database/canonical/forward-candidates/academic-studio/001_identity_context.sql');
const auditPath=path.join(root,'database/canonical/forward-candidates/academic-studio/learning-card-read-audit-request-nonce.sql');
const work=mkdtempSync(path.join(tmpdir(),'phoenix-a2-audit-'));
const nonce=randomBytes(6).toString('hex');
const pass=randomBytes(32).toString('hex');
const appPassword=randomBytes(32).toString('hex');
const binderPassword=randomBytes(32).toString('hex');
const image={
  '16':'postgres:16@sha256:ca0bd484cb98bf4b24eb1010e73fb3fcbd6714d240fbc1a10eea5b7dbecb641d',
  '17':'postgres:17@sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3',
}[version];
const id=n=>'01910000-0000-7000-8000-'+String(n).padStart(12,'0');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const redact=value=>String(value).replace(/[A-Za-z0-9_=-]{32,}/g,'[REDACTED]');
const containers=[];
let app;
let binder;

function run(args,input,allowFailure=false) {
  const result=spawnSync('docker',args,{input,encoding:'utf8',timeout:300000,
    maxBuffer:12*1024*1024,windowsHide:true});
  if(!allowFailure && result.status!==0) {
    throw Error('DOCKER_STEP_FAILED '+redact(result.stderr+result.stdout).slice(-1600));
  }
  return {status:result.status,stdout:result.stdout||'',stderr:result.stderr||''};
}
function docker(args,input) { return run(args,input).stdout.trim(); }
function sql(db,statement,allowFailure=false) {
  return run(['exec','-i','-e','PGPASSFILE=/tmp/phoenix-a2-audit.pgpass',db.id,
    'psql','-X','-q','-At','-v','ON_ERROR_STOP=1','-h','127.0.0.1',
    '-U','phoenix_bootstrap','-d','phoenix_canonical_dev'],statement,allowFailure);
}
function one(db,statement) {
  const result=sql(db,statement);
  assert.equal(result.status,0,redact(result.stderr));
  return result.stdout.trim();
}
async function cluster() {
  const env=path.join(work,'postgres.env');
  writeFileSync(env,
    'POSTGRES_DB=phoenix_canonical_dev\nPOSTGRES_USER=phoenix_bootstrap\nPOSTGRES_PASSWORD='+pass+
    '\nPOSTGRES_INITDB_ARGS=--auth-local=scram-sha-256 --auth-host=scram-sha-256\n',
    {mode:0o600,flag:'wx'});
  const container=docker(['run','-d','--name','phoenix-a2-audit-pg'+version+'-'+nonce,
    '--label','phoenix.academic.a2.audit='+nonce,'-p','127.0.0.1::5432','--env-file',env,image]);
  assert.match(container,/^[a-f0-9]{64}$/);
  containers.push(container);
  const port=Number(docker(['port',container,'5432/tcp']).split(':').at(-1));
  assert(Number.isInteger(port) && port>1024,'PG_PORT_NOT_MAPPED');
  docker(['exec',container,'bash','-c',
    'umask 077; printf "127.0.0.1:5432:*:phoenix_bootstrap:%s\\n" "$POSTGRES_PASSWORD" > /tmp/phoenix-a2-audit.pgpass']);
  let ready=false;
  for(let attempt=0;attempt<60;attempt++) {
    const probe=run(['exec','-e','PGPASSFILE=/tmp/phoenix-a2-audit.pgpass',container,
      'psql','-X','-h','127.0.0.1','-U','phoenix_bootstrap','-d','phoenix_canonical_dev',
      '-c','SELECT 1'],undefined,true);
    if(probe.status===0){ready=true;break;}
    await sleep(500);
  }
  assert(ready,'POSTGRES_READINESS_TIMEOUT');
  return {id:container,port};
}
async function connect(db,user,password) {
  const client=new Client({host:'127.0.0.1',port:db.port,database:'phoenix_canonical_dev',
    user,password,application_name:'phoenix-a2-audit-'+user});
  await client.connect();
  return client;
}
function fixture(db) {
  sql(db,`
CREATE ROLE academy_a2_app LOGIN NOINHERIT PASSWORD '${appPassword}';
CREATE ROLE academy_a2_binder LOGIN NOINHERIT PASSWORD '${binderPassword}';
GRANT CONNECT ON DATABASE phoenix_canonical_dev TO academy_a2_app,academy_a2_binder;
GRANT phoenix_canonical_app TO academy_a2_app WITH INHERIT FALSE,SET TRUE;
GRANT phoenix_canonical_context_binder TO academy_a2_binder WITH INHERIT FALSE,SET TRUE;
INSERT INTO core.families(family_id,display_name)
VALUES('${id(100)}','Synthetic A2 audit family');
INSERT INTO core.people(person_id,display_name) VALUES
  ('${id(1)}','Synthetic Guardian'),
  ('${id(2)}','Synthetic Other Member'),
  ('${id(3)}','Synthetic Unrelated Member'),
  ('${id(4)}','Synthetic Learner');
INSERT INTO core.student_profiles(person_id) VALUES('${id(3)}'),('${id(4)}');
INSERT INTO auth.principals(principal_id,person_id,principal_kind,status,service_label) VALUES
  ('${id(900)}',NULL,'SERVICE','ACTIVE','a2_audit_bootstrap'),
  ('${id(901)}','${id(1)}','SUPERVISOR','ACTIVE',NULL),
  ('${id(902)}','${id(2)}','FAMILY','ACTIVE',NULL),
  ('${id(903)}','${id(3)}','FAMILY','ACTIVE',NULL);
INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES
  ('${id(1101)}','${id(100)}','${id(1)}','PRIMARY',clock_timestamp()-interval '1 day'),
  ('${id(1102)}','${id(100)}','${id(2)}','MEMBER',clock_timestamp()-interval '1 day'),
  ('${id(1103)}','${id(100)}','${id(3)}','MEMBER',clock_timestamp()-interval '1 day'),
  ('${id(1104)}','${id(100)}','${id(4)}','MEMBER',clock_timestamp()-interval '1 day');
INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,
  evidence_level,scope,valid_from,valid_until)
VALUES('${id(3100)}','${id(100)}','${id(1)}','${id(4)}','VERIFIED','LEARNING',
  clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,
  purpose,data_class,status,granted_at,expires_at) VALUES
  ('${id(3101)}','${id(100)}','${id(1)}','${id(3)}','${id(4)}','LEARNING_RECORD','LEARNING','ACTIVE',
   clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
  ('${id(3102)}','${id(100)}','${id(1)}','${id(1)}','${id(4)}','LEARNING_RECORD','LEARNING','ACTIVE',
   clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');
INSERT INTO learning.teacher(teacher_person_id,status,created_by_principal_id)
VALUES('${id(3)}','ACTIVE','${id(900)}');
INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id)
VALUES('${id(3200)}','A2-AUDIT','A2 audit course','PUBLISHED','${id(901)}');
INSERT INTO learning.course_version(course_version_id,course_id,version_no,effective_from,status,created_by_principal_id)
VALUES('${id(3201)}','${id(3200)}',1,clock_timestamp()-interval '1 day','ACTIVE','${id(901)}');
INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id)
VALUES('${id(3202)}','${id(3201)}','A2-AUDIT-CLASS',5,'OPEN',current_date-1,current_date+30,'${id(901)}');
INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id)
VALUES('${id(3203)}','${id(3202)}','${id(3)}','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '30 days','${id(901)}');
INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id)
VALUES('${id(3204)}','${id(100)}','${id(4)}','${id(3201)}','ACTIVE','${id(901)}');
INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status)
VALUES('${id(3204)}','${id(3202)}','${id(100)}','${id(4)}','${id(3201)}','ACTIVE');
INSERT INTO learning.schedule_slot(slot_id,class_id,teacher_person_id,starts_at,ends_at,created_by_principal_id)
VALUES('${id(3205)}','${id(3202)}','${id(3)}',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours','${id(901)}');
INSERT INTO learning.after_class_card(card_id,slot_id,class_id,enrollment_id,family_id,student_person_id,
  author_teacher_person_id,summary_text,status)
VALUES('${id(3206)}','${id(3205)}','${id(3202)}','${id(3204)}','${id(100)}','${id(4)}',
  '${id(3)}','A2 audit synthetic card','PUBLISHED');
INSERT INTO learning.publication(publication_id,card_id,family_id,event_kind,acted_by_principal_id)
VALUES('${id(3207)}','${id(3206)}','${id(100)}','PUBLISHED','${id(901)}');
`);
}
async function bind(principal,actor,family,channel,requestNonce) {
  await app.query('SELECT auth.clear_context()');
  const ticket=await binder.query(
    'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
    [principal,actor,family,channel,new Date(Date.now()+45_000),requestNonce,principal],
  );
  await app.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',
    [ticket.rows[0].id,principal]);
}
function auditRows(db) {
  return one(db,`SELECT request_nonce::text||'|'||decision||'|'||count(*)::text
FROM audit.access_events
WHERE resource_kind='LEARNING_AFTER_CLASS_CARD' AND resource_id='${id(3206)}'
GROUP BY request_nonce,decision
ORDER BY min(occurred_at),request_nonce::text,decision;`).split('\n').filter(Boolean);
}

const formalFiles=readdirSync(migrationPath).filter(name=>/^\d{4}_.*\.sql$/.test(name));
assert.equal(formalFiles.length,37,'FORMAL_LEDGER_INPUT_MUST_REMAIN_37_FILES');
assert(!formalFiles.some(name=>name.includes('learning-card-read-audit-request-nonce')),
  'AUDIT_CANDIDATE_MUST_REMAIN_UNNUMBERED');
let db;
try {
  db=await cluster();
  docker(['exec',db.id,'mkdir','-p','/opt/canonical-migrations','/opt/verification','/opt/academic']);
  docker(['cp',migrationPath+'/.',db.id+':/opt/canonical-migrations']);
  docker(['cp',path.join(root,'database/canonical/verification/migrate.sh'),db.id+':/opt/verification/migrate.sh']);
  docker(['cp',candidatePath,db.id+':/opt/academic/001_identity_context.sql']);
  docker(['cp',auditPath,db.id+':/opt/academic/learning-card-read-audit-request-nonce.sql']);

  const installed=run(['exec','-e','CANONICAL_EXPECTED_MIGRATIONS=37',db.id,
    'bash','/opt/verification/migrate.sh']);
  assert.equal(installed.status,0,redact(installed.stderr));
  assert.match(installed.stdout,/PASS ledger=37 files=37 expected=37/);
  assert.equal(one(db,'SELECT count(*) FROM canonical_migrations.applied'),'37');

  const defaultOff=sql(db,'\\i /opt/academic/learning-card-read-audit-request-nonce.sql\n',true);
  assert.notEqual(defaultOff.status,0,'AUDIT_CANDIDATE_MUST_BE_DEFAULT_OFF');
  assert.match(defaultOff.stdout+defaultOff.stderr,/LEARNING_CARD_AUDIT_REQUIRES_ISOLATED_0037/);

  sql(db,"SET phoenix.academic_studio_candidate='isolated';\n\\i /opt/academic/001_identity_context.sql\n");
  assert.equal(one(db,'SELECT count(*) FROM canonical_migrations.applied'),'37');
  sql(db,"SET phoenix.learning_card_audit_candidate='isolated';\n\\i /opt/academic/learning-card-read-audit-request-nonce.sql\n");
  assert.equal(one(db,'SELECT count(*) FROM canonical_migrations.applied'),'37');

  fixture(db);
  app=await connect(db,'academy_a2_app',appPassword);
  binder=await connect(db,'academy_a2_binder',binderPassword);
  await app.query('SET ROLE phoenix_canonical_app');
  await binder.query('SET ROLE phoenix_canonical_context_binder');

  const allowRequestId=randomUUID();
  await bind(id(901),id(1),id(100),'FAMILY',allowRequestId);
  const allowed=await app.query('SELECT * FROM learning.read_published_card($1::uuid)',[id(3206)]);
  assert.equal(allowed.rowCount,1,'GUARDIAN_READ_MUST_BE_ALLOWED');
  assert.deepEqual(auditRows(db),[allowRequestId+'|ALLOW|1'],'ALLOW_AUDIT_MUST_CARRY_SERVER_REQUEST_NONCE');
  assert.equal(one(db,'SELECT count(*) FROM canonical_migrations.applied'),'37');

  const denyRequestId=randomUUID();
  await bind(id(903),id(3),id(100),'FAMILY',denyRequestId);
  const denied=await app.query('SELECT * FROM learning.read_published_card($1::uuid)',[id(3206)]);
  assert.equal(denied.rowCount,0,'UNRELATED_FAMILY_MEMBER_READ_MUST_BE_DENIED');
  assert.deepEqual(auditRows(db),[allowRequestId+'|ALLOW|1',denyRequestId+'|DENY|1'],
    'DENY_AUDIT_MUST_CARRY_THE_SAME_SERVER_REQUEST_NONCE');
  assert.equal(one(db,'SELECT count(*) FROM canonical_migrations.applied'),'37');
  console.log('PASS disposable PG'+version+' audit nonce allow/deny; formal ledger=37; candidate default-off guard');
} catch(error) {
  console.error(redact(error.stack||error));
  throw error;
} finally {
  if(app){try{await app.end();}catch{}}
  if(binder){try{await binder.end();}catch{}}
  for(const container of containers.reverse()) {
    const label=run(['inspect','--format','{{index .Config.Labels "phoenix.academic.a2.audit"}}',container]);
    assert.equal(label.status,0,'FOREIGN_CONTAINER_CLEANUP_REFUSED');
    assert.equal(label.stdout.trim(),nonce,'FOREIGN_CONTAINER_CLEANUP_REFUSED');
    docker(['rm','-f','-v',container]);
  }
  rmSync(work,{recursive:true,force:true});
}
