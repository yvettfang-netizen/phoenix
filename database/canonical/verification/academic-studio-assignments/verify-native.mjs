import assert from 'node:assert/strict';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {openNativeFixture} from '../academic-studio/native-fixture.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const bin=process.env.ACADEMY_NATIVE_PG_BIN;
assert(bin,'ACADEMY_NATIVE_PG_BIN_REQUIRED');
const version=process.argv[2]||'17';
assert(['16','17'].includes(version),'PG16_OR_PG17_NATIVE_FIXTURE_REQUIRED');
const require=createRequire(process.env.ACADEMY_PG_DRIVER_MANIFEST ??
  path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Client}=require('pg');
const aPath=path.join(root,'database/canonical/forward-candidates/academic-studio/001_identity_context.sql');
const gateCPath=path.join(root,'database/canonical/forward-candidates/academic-studio/askwise-assignments.sql');
const aSource=readFileSync(aPath,'utf8');
const gateCSource=readFileSync(gateCPath,'utf8');
assert(/^\s*(?:--[^\n]*\n\s*)*BEGIN;/.test(gateCSource),'GATE_C_TRANSACTION_WRAPPED');
assert(gateCSource.trim().endsWith('COMMIT;'),'GATE_C_TRANSACTION_CLOSED');
assert(!/CREATE TABLE (auth|core|learning)[.](principals|people|student_profiles|course|enrollment)/i.test(gateCSource),
  'GATE_C_MUST_NOT_CREATE_CORE_OR_ROSTER_IDENTITIES');

const password=randomBytes(32).toString('hex');
const appPassword=randomBytes(32).toString('hex');
const binderPassword=randomBytes(32).toString('hex');
const id=n=>'01920000-0000-7000-8000-'+String(n).padStart(12,'0');
const sha=source=>createHash('sha256').update(source).digest('hex');
const sourceDigest=sha(gateCSource);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const check=(condition,message)=>{
  assert(condition,message);
  console.log('PASS '+message);
};

async function connect(port,user,secret){
  const client=new Client({host:'127.0.0.1',port,database:'phoenix_canonical_dev',user,password:secret,
    application_name:'academy-askwise-gate-c-'+user});
  await client.connect();
  return client;
}

async function main(){
  const native=await openNativeFixture({bin,root,version,password});
  let app;
  let binder;
  try {
    assert.equal(native.installFormal(),37);
    const ledgerBefore=native.sql(
      "SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied"
    ).stdout.trim();
    native.sql("SET phoenix.academic_studio_candidate='isolated';\n"+aSource);
    native.sql("SET phoenix.academic_askwise_candidate='isolated';\n"+gateCSource);
    console.log('SOURCE SHA256 '+sourceDigest+' (Gate C unnumbered candidate)');
    check(native.sql("SELECT count(*) FROM canonical_migrations.applied").stdout.trim()==='37',
      'Gate C does not enter formal migration ledger');
    check(native.sql("SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied").stdout.trim()===ledgerBefore,
      'Gate C preserves formal migration checksums');
    check(native.sql("SELECT count(*) FROM pg_namespace WHERE nspname='academy'").stdout.trim()==='1',
      'Gate C creates one bounded academy schema');
    check(native.sql("SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='academy' AND c.relkind='r'").stdout.trim()==='t',
      'Gate C tables use FORCE RLS');

    native.sql(
      "CREATE ROLE askwise_gate_c_app LOGIN NOINHERIT PASSWORD '"+appPassword+"';"+
      "CREATE ROLE askwise_gate_c_binder LOGIN NOINHERIT PASSWORD '"+binderPassword+"';"+
      "GRANT CONNECT ON DATABASE phoenix_canonical_dev TO askwise_gate_c_app,askwise_gate_c_binder;"+
      "GRANT phoenix_canonical_app TO askwise_gate_c_app WITH INHERIT FALSE,SET TRUE;"+
      "GRANT phoenix_canonical_context_binder TO askwise_gate_c_binder WITH INHERIT FALSE,SET TRUE;"+
      "INSERT INTO core.families(family_id,display_name) VALUES('"+id(100)+"','Gate C Family');"+
      "INSERT INTO core.people(person_id,display_name) VALUES"+
        "('"+id(1)+"','Gate C Guardian'),"+
        "('"+id(2)+"','Gate C Unauthorised Member'),"+
        "('"+id(3)+"','Gate C Teacher'),"+
        "('"+id(4)+"','Gate C Student'),"+
        "('"+id(5)+"','Gate C Other Student');"+
      "INSERT INTO core.student_profiles(person_id) VALUES('"+id(4)+"'),('"+id(5)+"');"+
      "INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES('STUDENT_PROFILE','stu_"+id(4).replaceAll('-','')+"','"+id(4)+"');"+
      "INSERT INTO auth.principals(principal_id,person_id,principal_kind,status,service_label) VALUES"+
        "('"+id(900)+"',NULL,'SERVICE','ACTIVE','askwise_gate_c_v1'),"+
        "('"+id(901)+"','"+id(3)+"','SUPERVISOR','ACTIVE',NULL),"+
        "('"+id(902)+"','"+id(1)+"','FAMILY','ACTIVE',NULL),"+
        "('"+id(903)+"','"+id(2)+"','FAMILY','ACTIVE',NULL),"+
        "('"+id(904)+"','"+id(4)+"','FAMILY','ACTIVE',NULL),"+
        "('"+id(905)+"','"+id(5)+"','FAMILY','ACTIVE',NULL);"+
      "INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES"+
        "('"+id(1001)+"','"+id(100)+"','"+id(1)+"','PRIMARY',clock_timestamp()-interval '1 day'),"+
        "('"+id(1002)+"','"+id(100)+"','"+id(2)+"','MEMBER',clock_timestamp()-interval '1 day'),"+
        "('"+id(1004)+"','"+id(100)+"','"+id(4)+"','MEMBER',clock_timestamp()-interval '1 day');"+
      "INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) VALUES"+
        "('"+id(1101)+"','"+id(100)+"','"+id(1)+"','"+id(4)+"','VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');"+
      "INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES"+
        "('"+id(1201)+"','"+id(100)+"','"+id(1)+"','"+id(1)+"','"+id(4)+"','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),"+
        "('"+id(1202)+"','"+id(100)+"','"+id(1)+"','"+id(3)+"','"+id(4)+"','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day');"+
      "INSERT INTO learning.teacher(teacher_person_id,status,created_by_principal_id) VALUES('"+id(3)+"','ACTIVE','"+id(901)+"');"+
      "INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id) VALUES('"+id(2000)+"','GATE-C-ASKWISE','Gate C exercise course','PUBLISHED','"+id(901)+"');"+
      "INSERT INTO learning.course_version(course_version_id,course_id,version_no,effective_from,status,created_by_principal_id) VALUES('"+id(2001)+"','"+id(2000)+"',1,clock_timestamp()-interval '1 day','ACTIVE','"+id(901)+"');"+
      "INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id) VALUES('"+id(2002)+"','"+id(2001)+"','GATE-C-CLASS',10,'OPEN',current_date-1,current_date+30,'"+id(901)+"');"+
      "INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id) VALUES('"+id(2003)+"','"+id(2002)+"','"+id(3)+"','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day','"+id(901)+"');"+
      "INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id) VALUES('"+id(2004)+"','"+id(100)+"','"+id(4)+"','"+id(2001)+"','ACTIVE','"+id(901)+"');"+
      "INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status) VALUES('"+id(2004)+"','"+id(2002)+"','"+id(100)+"','"+id(4)+"','"+id(2001)+"','ACTIVE');"
    );

    app=await connect(native.port,'askwise_gate_c_app',appPassword);
    binder=await connect(native.port,'askwise_gate_c_binder',binderPassword);
    await app.query('SET ROLE phoenix_canonical_app');
    await binder.query('SET ROLE phoenix_canonical_context_binder');

    await assert.rejects(app.query('SELECT * FROM academy.askwise_attempt'),e=>e.code==='42501');
    console.log('PASS direct app SELECT of raw attempt denied');
    await assert.rejects(app.query('UPDATE academy.askwise_suggestion SET rule_version=$1',['forged']),e=>e.code==='42501');
    console.log('PASS direct app UPDATE of append-only suggestion denied');

    async function bind(principal,actor,family,channel){
      await app.query('SELECT auth.clear_context()');
      const ticket=await binder.query(
        'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$7::uuid) AS id',
        [principal,actor,family,channel,new Date(Date.now()+45000),randomUUID(),principal]);
      await app.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)',[ticket.rows[0].id,principal]);
    }
    const call=(sql,params)=>app.query(sql,params).then(r=>r.rows[0]);
    let rows=[];

    await bind(id(901),id(3),null,'STAFF');
    let row=await call(
      'SELECT * FROM academy.create_askwise_exercise_version($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::text,$7::jsonb,$8::text)',
      [id(2100),id(2101),id(2001),'fractions-01',1,'Fractions practice',
        JSON.stringify({question:'1/2 + 1/2',instructions:{teacher_material:'hidden'},choices:['one',{teacher_material:'hidden'}],
          expected_answer:'1',solution:'common denominator',rubric:{points:1}}),
        'gate-c-prompt-v1']);
    check(row.outcome==='CREATED','teacher creates canonical exercise version');
    row=await call(
      'SELECT * FROM academy.review_askwise_exercise_version($1::uuid,$2::uuid,$3::uuid,$4::text)',
      [id(2200),id(2101),id(2201),'Teacher reviewed version 1']);
    check(row.outcome==='REVIEWED','teacher review event is recorded before publish');
    row=await call(
      'SELECT * FROM academy.publish_askwise_exercise($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)',
      [id(2300),id(2101),id(2002),id(2004),id(2301)]);
    check(row.outcome==='PUBLISHED' && row.student_person_id===id(4),'teacher publishes reviewed version to enrolled student');
    row=await call(
      'SELECT * FROM academy.publish_askwise_exercise($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)',
      [id(2300),id(2101),id(2002),id(2004),id(2301)]);
    check(row.outcome==='REPLAY','publish request is idempotent');
    row=await call(
      'SELECT * FROM academy.publish_askwise_exercise($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)',
      [id(2302),id(2101),id(2002),id(2004),id(2303)]);
    check(row.outcome==='CONFLICT','second assignment for same canonical enrollment/version is denied');

    await bind(id(904),id(4),null,'STUDENT');
    row=await call(
      'SELECT * FROM academy.publish_askwise_exercise($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)',
      [id(2304),id(2101),id(2002),id(2004),id(2305)]);
    check(row.outcome==='DENIED' && row.exercise_version_id===null
      && row.student_person_id===null && row.reason_code==='DENIED',
      'student publish denial returns neutral fields only');
    rows=(await app.query('SELECT * FROM academy.list_askwise_student_assignments()')).rows;
    check(rows.length===1 && rows[0].student_prompt_payload.question==='1/2 + 1/2'
      && rows[0].student_prompt_payload.instructions===undefined
      && rows[0].student_prompt_payload.choices===undefined
      && rows[0].student_prompt_payload.expected_answer===undefined
      && rows[0].student_prompt_payload.solution===undefined,
      'student assignment list returns scalar-only public prompt allow-list');
    rows=(await app.query('SELECT * FROM academy.read_askwise_assignment($1::uuid)',[id(2300)])).rows;
    check(rows.length===1 && rows[0].student_prompt_payload.rubric===undefined,
      'student assignment read hides expected answer and rubric');

    await bind(id(901),id(3),null,'STAFF');
    const versionWrite='SELECT * FROM academy.create_askwise_exercise_version($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::text,$7::jsonb,$8::text)';
    const revision=[id(2100),id(2102),id(2001),'fractions-01',2,'Fractions practice v2',
      JSON.stringify({question:'2/3 + 1/3'}),'gate-c-prompt-v2'];
    row=await call(versionWrite,revision);
    check(row.outcome==='CREATED' && row.exercise_id===id(2100) && row.version_no===2,
      'authorized owner appends version 2 to the original exercise');
    row=await call(versionWrite,revision);
    check(row.outcome==='REPLAY' && row.exercise_version_id===id(2102),'identical version retry reuses its original record');
    row=await call(versionWrite,[revision[0],id(2103),...revision.slice(2)]);
    check(row.outcome==='VERSION_CONFLICT','another version row cannot claim version 2');
    row=await call(versionWrite,[id(2110),id(2111),id(2001),'fractions-01',1,...revision.slice(5)]);
    check(row.outcome==='CONFLICT','the same course exercise key cannot create a parallel identity');

    await bind(id(904),id(4),null,'STUDENT');
    row=await call(
      'SELECT * FROM academy.submit_askwise_attempt($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb)',
      [id(2400),id(2300),id(2101),id(2401),JSON.stringify({answer:'1'})]);
    check(row.outcome==='SUBMITTED','student-only submission accepted for enrolled student');
    row=await call(
      'SELECT * FROM academy.submit_askwise_attempt($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb)',
      [id(2400),id(2300),id(2101),id(2401),JSON.stringify({answer:'1'})]);
    check(row.outcome==='REPLAY','same student submission request replays idempotently');
    row=await call(
      'SELECT * FROM academy.submit_askwise_attempt($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb)',
      [id(2400),id(2300),id(2101),id(2401),JSON.stringify({answer:'forged'})]);
    check(row.outcome==='CONFLICT','same request with changed raw answer is rejected');
    row=await call(
      'SELECT * FROM academy.submit_askwise_attempt($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb)',
      [id(2402),id(2300),id(2102),id(2403),JSON.stringify({answer:'old-version'})]);
    check(row.outcome==='VERSION_CONFLICT','student submission with wrong exercise version is rejected');

    await bind(id(903),id(2),id(100),'FAMILY');
    rows=(await app.query('SELECT * FROM academy.read_askwise_published_review($1::uuid)',[id(2500)])).rows;
    check(rows.length===0,'unauthorised family member cannot read unpublished/nonexistent review');
    rows=(await app.query('SELECT * FROM academy.list_askwise_published_for_family()')).rows;
    check(rows.length===0,'unauthorised family member cannot list published ASKWISE summaries');

    await bind(id(901),id(3),null,'STAFF');
    rows=(await app.query('SELECT * FROM academy.read_askwise_attempt_for_teacher($1::uuid)',[id(2400)])).rows;
    check(rows.length===1 && rows[0].raw_answer.answer==='1'
      && rows[0].reviewed_rubric.points===1,
      'assigned teacher may read raw answer and reviewed rubric through scoped API');
    row=await call(
      'SELECT * FROM academy.review_askwise_attempt($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text)',
      [id(2500),id(2400),id(2501),id(2101),'NEEDS_REVISION','Teacher official review']);
    check(row.outcome==='REVIEWED','teacher official review is appended');
    row=await call(
      'SELECT * FROM academy.review_askwise_attempt($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text)',
      [id(2500),id(2400),id(2501),id(2101),'NEEDS_REVISION','Teacher official review']);
    check(row.outcome==='REPLAY','official review request is idempotent');
    row=await call(
      'SELECT * FROM academy.publish_askwise_review($1::uuid,$2::uuid,$3::uuid)',
      [id(2600),id(2500),id(2601)]);
    check(row.outcome==='PUBLISHED','teacher publishes official review');
    row=await call(
      'SELECT * FROM academy.publish_askwise_review($1::uuid,$2::uuid,$3::uuid)',
      [id(2600),id(2500),id(2601)]);
    check(row.outcome==='REPLAY','official review publication is idempotent');

    await bind(id(902),id(1),id(100),'FAMILY');
    rows=(await app.query('SELECT * FROM academy.read_askwise_published_review($1::uuid)',[id(2500)])).rows;
    check(rows.length===1 && rows[0].official_summary==='Teacher official review',
      'authorised guardian reads published-only official review');
    check(!Object.prototype.hasOwnProperty.call(rows[0],'raw_answer'),
      'guardian response shape excludes raw answer');
    rows=(await app.query('SELECT * FROM academy.list_askwise_published_for_family()')).rows;
    check(rows.length===1 && rows[0].student_ref==='stu_'+id(4).replaceAll('-','')
      && rows[0].student_name==='Gate C Student'
      && rows[0].course_title==='Gate C exercise course'
      && rows[0].practice_title==='Fractions practice'
      && rows[0].official_summary==='Teacher official review',
      'authorised guardian lists latest published summary with opaque student ref');
    await bind(id(904),id(4),null,'STUDENT');
    rows=(await app.query('SELECT * FROM academy.read_askwise_published_review($1::uuid)',[id(2500)])).rows;
    check(rows.length===1,'student self may read own published official review');
    rows=(await app.query('SELECT * FROM academy.list_askwise_published_for_family()')).rows;
    check(rows.length===0,'student context cannot invoke family summary list');

    await bind(id(900),null,null,'INTERNAL');
    row=await call(
      'SELECT * FROM academy.append_askwise_suggestion($1::uuid,$2::uuid,$3::uuid,$4::text,$5::jsonb,$6::text)',
      [id(2700),id(2400),id(2701),'HINT',JSON.stringify({text:'Try a common denominator'}),'rules-v1']);
    check(row.outcome==='APPENDED','internal ASKWISE suggestion is appended separately');
    row=await call(
      'SELECT * FROM academy.append_askwise_suggestion($1::uuid,$2::uuid,$3::uuid,$4::text,$5::jsonb,$6::text)',
      [id(2700),id(2400),id(2701),'HINT',JSON.stringify({text:'Try a common denominator'}),'rules-v1']);
    check(row.outcome==='REPLAY','suggestion request is idempotent');
    row=await call(
      'SELECT * FROM academy.append_askwise_suggestion($1::uuid,$2::uuid,$3::uuid,$4::text,$5::jsonb,$6::text)',
      [id(2702),id(2400),id(2701),'HINT',JSON.stringify({text:'forged official review'}),'rules-v1']);
    check(row.outcome==='CONFLICT','suggestion request cannot mutate existing suggestion');

    await bind(id(901),id(3),null,'STAFF');
    row=await call(
      'SELECT * FROM academy.append_askwise_teacher_suggestion($1::uuid,$2::uuid,$3::uuid,$4::text,$5::jsonb,$6::text)',
      [id(2703),id(2400),id(2704),'TEACHER_NOTE',JSON.stringify({text:'Ask for a written explanation'}),'teacher-v1']);
    check(row.outcome==='APPENDED','trusted teacher UI can append a separate teacher suggestion');
    rows=(await app.query('SELECT * FROM academy.read_askwise_suggestions_for_teacher($1::uuid)',[id(2400)])).rows;
    check(rows.length===2 && rows.some(x=>x.source_kind==='INTERNAL') && rows.some(x=>x.source_kind==='TEACHER'),
      'assigned teacher reads internal and teacher suggestions through STAFF API');
    await bind(id(904),id(4),null,'STUDENT');
    rows=(await app.query('SELECT * FROM academy.read_askwise_suggestions_for_teacher($1::uuid)',[id(2400)])).rows;
    check(rows.length===0,'student context cannot read teacher/internal suggestions');

    await app.query('SELECT auth.clear_context()');
    const appendOnly=native.sql("UPDATE academy.askwise_attempt SET answer_payload='{}'::jsonb WHERE attempt_id='"+id(2400)+"'",true);
    check(appendOnly.status!==0,'raw attempt is append-only even for direct owner mutation');
    const audit=native.sql("SELECT resource_kind||':'||decision||':'||count(*) FROM audit.access_events WHERE resource_kind LIKE 'ASKWISE_%' GROUP BY resource_kind,decision ORDER BY resource_kind,decision").stdout.trim();
    check(audit.includes('ASKWISE_ATTEMPT:ALLOW') && audit.includes('ASKWISE_ATTEMPT:DENY'),
      'attempt allow/deny decisions are audited');
    check(audit.includes('ASKWISE_PUBLISHED_REVIEW:ALLOW') && audit.includes('ASKWISE_PUBLISHED_REVIEW:DENY'),
      'published review allow/deny decisions are audited');
    check(audit.includes('ASKWISE_SUGGESTION:ALLOW') && audit.includes('ASKWISE_SUGGESTION:DENY'),
      'suggestion allow/deny decisions are audited');
    console.log('AUDIT '+audit.replaceAll('\n','; '));
  } finally {
    await app?.end().catch(()=>{});
    await binder?.end().catch(()=>{});
    native.stop();
  }
}

main().catch(error=>{
  console.error(error.stack??String(error));
  process.exitCode=1;
});
