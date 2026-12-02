import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openNativeFixture} from '../academic-studio/native-fixture.mjs';

const version=process.argv[2]||'17';
assert(['16','17'].includes(version),'PG16_OR_PG17_NATIVE_FIXTURE_REQUIRED');
assert(process.env.ACADEMY_NATIVE_PG_BIN,'ACADEMY_NATIVE_PG_BIN_REQUIRED');

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const formalRoot=path.join(root,'database/canonical');
const aPath=path.join(formalRoot,'forward-candidates/academic-studio/001_identity_context.sql');
const b0Path=path.join(formalRoot,'forward-candidates/academic-studio/scheduling-b0.sql');
const onlinePath=path.join(formalRoot,'forward-candidates/academic-studio/scheduling-online-pilot.sql');
const aSource=readFileSync(aPath,'utf8');
const b0Source=readFileSync(b0Path,'utf8');
const onlineSource=readFileSync(onlinePath,'utf8');
const digest=createHash('sha256').update(onlineSource).digest('hex');
const password=randomBytes(24).toString('hex');

let native;
function sql(query,expectFailure=false){
  const result=native.sql(query,expectFailure);
  if(expectFailure)return result.status!==0;
  if(result.status!==0){
    throw new Error('OWNED_NATIVE_STEP_FAILED '+(result.stderr+result.stdout).slice(-3000));
  }
  return result.stdout.trim();
}
function check(value,message){assert(value,message);console.log('PASS '+message);}

try{
  native=await openNativeFixture({bin:process.env.ACADEMY_NATIVE_PG_BIN,root,version,password});
  console.log('NATIVE '+native.actualVersion+' '+native.owned);
  check(native.installFormal()===37,'formal 0001-0037 install on fresh PG'+version+' loopback fixture');
  const ledger=sql("SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied");
  check(sql('SELECT count(*) FROM canonical_migrations.applied')==='37','formal ledger=37');

  check(sql(onlineSource,true),'online candidate refuses without isolated flag');
  check(sql("SELECT to_regclass('learning.online_pilot_detail') IS NULL")==='t','denied online candidate leaves schema absent');

  sql(`SET phoenix.academic_studio_candidate='isolated';
${aSource}`);
  sql(`SET phoenix.academic_scheduling_candidate='isolated';
${b0Source}`);
  sql(`SET phoenix.academic_scheduling_online_candidate='isolated';
${onlineSource}`);

  check(sql('SELECT count(*) FROM canonical_migrations.applied')==='37','online pilot remains unnumbered');
  check(sql("SELECT md5(string_agg(migration_name||sha256,',' ORDER BY migration_name)) FROM canonical_migrations.applied")===ledger,'formal ledger fingerprint unchanged');
  check(sql("SELECT relrowsecurity::text||':'||relforcerowsecurity::text FROM pg_class WHERE oid='learning.online_pilot_detail'::regclass")==='true:true','online detail forced RLS');
  check(sql("SELECT relrowsecurity::text||':'||relforcerowsecurity::text FROM pg_class WHERE oid='learning.online_pilot_teacher_availability'::regclass")==='true:true','teacher availability forced RLS');
  check(sql("SELECT has_table_privilege('phoenix_canonical_app','learning.online_pilot_detail','SELECT')")==='f','app has no direct online detail SELECT');
  check(sql("SELECT has_table_privilege('phoenix_canonical_app','learning.online_pilot_teacher_availability','SELECT')")==='f','app has no direct availability SELECT');
  check(sql("SELECT has_function_privilege('phoenix_canonical_app','learning.create_online_pilot_slot(uuid,uuid,timestamptz,text,text,uuid,uuid,uuid,uuid,text,integer)','EXECUTE')")==='t','app may call bounded create API');
  check(sql("SELECT has_function_privilege('phoenix_canonical_app','learning.set_online_pilot_availability(uuid,timestamptz,timestamptz)','EXECUTE')")==='t','app may call availability API');
  check(sql("SELECT has_function_privilege('phoenix_canonical_app','learning.read_online_pilot_student_calendar(timestamptz,timestamptz)','EXECUTE')")==='t','app may call student calendar API');
  check(sql("SELECT EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl WHERE p.oid='learning.create_online_pilot_slot(uuid,uuid,timestamptz,text,text,uuid,uuid,uuid,uuid,text,integer)'::regprocedure AND acl.grantee=0 AND acl.privilege_type='EXECUTE')")==='f','PUBLIC cannot call bounded create API');
  check(sql(`SET phoenix.academic_scheduling_online_candidate='isolated';
${onlineSource}`,true),'duplicate online candidate installation rejected');

  sql(`
INSERT INTO core.families(family_id,display_name)
VALUES ('01920000-0000-7000-8000-000000000100','Synthetic Online Family');
INSERT INTO core.people(person_id,display_name) VALUES
 ('01920000-0000-7000-8000-000000000001','Lead Teacher'),
 ('01920000-0000-7000-8000-000000000002','Student'),
 ('01920000-0000-7000-8000-000000000003','Guardian'),
 ('01920000-0000-7000-8000-000000000004','Assistant Teacher');
INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES
 ('01920000-0000-7000-8000-000000000101','01920000-0000-7000-8000-000000000001','TEACHER','ACTIVE'),
 ('01920000-0000-7000-8000-000000000103','01920000-0000-7000-8000-000000000003','FAMILY','ACTIVE'),
 ('01920000-0000-7000-8000-000000000104','01920000-0000-7000-8000-000000000004','TEACHER','ACTIVE'),
 ('01920000-0000-7000-8000-000000000105','01920000-0000-7000-8000-000000000002','FAMILY','ACTIVE');
INSERT INTO core.student_profiles(person_id)
VALUES ('01920000-0000-7000-8000-000000000002');
INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES
 ('01920000-0000-7000-8000-000000000201','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000002','MEMBER',clock_timestamp()-interval '1 day'),
 ('01920000-0000-7000-8000-000000000202','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000003','PRIMARY',clock_timestamp()-interval '1 day');
INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until,lifecycle_status)
VALUES ('01920000-0000-7000-8000-000000000203','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000003','01920000-0000-7000-8000-000000000002','VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '2 days','ACTIVE');
INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES
 ('01920000-0000-7000-8000-000000000301','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000003','01920000-0000-7000-8000-000000000001','01920000-0000-7000-8000-000000000002','LEARNING_RECORD','LEARNING','ACTIVE',clock_timestamp()-interval '1 day',clock_timestamp()+interval '2 days');
INSERT INTO learning.teacher(teacher_person_id,created_by_principal_id) VALUES
 ('01920000-0000-7000-8000-000000000001','01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000004','01920000-0000-7000-8000-000000000104');
INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id) VALUES
 ('01920000-0000-7000-8000-000000000401','ONLINE-COURSE-A','Synthetic Online A','PUBLISHED','01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000411','ONLINE-COURSE-B','Synthetic Online B','PUBLISHED','01920000-0000-7000-8000-000000000101');
INSERT INTO learning.course_version(course_version_id,course_id,version_no,effective_from,status,created_by_principal_id) VALUES
 ('01920000-0000-7000-8000-000000000402','01920000-0000-7000-8000-000000000401',1,clock_timestamp()-interval '1 day','ACTIVE','01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000412','01920000-0000-7000-8000-000000000411',1,clock_timestamp()-interval '1 day','ACTIVE','01920000-0000-7000-8000-000000000101');
INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id) VALUES
 ('01920000-0000-7000-8000-000000000403','01920000-0000-7000-8000-000000000402','ONLINE-CLASS-A',1,'OPEN',current_date-1,current_date+7,'01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000413','01920000-0000-7000-8000-000000000412','ONLINE-CLASS-B',1,'OPEN',current_date-1,current_date+7,'01920000-0000-7000-8000-000000000101');
INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id) VALUES
 ('01920000-0000-7000-8000-000000000404','01920000-0000-7000-8000-000000000403','01920000-0000-7000-8000-000000000001','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '9 days','01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000414','01920000-0000-7000-8000-000000000413','01920000-0000-7000-8000-000000000001','LEAD',clock_timestamp()-interval '1 day',clock_timestamp()+interval '9 days','01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000415','01920000-0000-7000-8000-000000000403','01920000-0000-7000-8000-000000000004','ASSISTANT',clock_timestamp()-interval '1 day',clock_timestamp()+interval '9 days','01920000-0000-7000-8000-000000000101');
INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id) VALUES
 ('01920000-0000-7000-8000-000000000405','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000002','01920000-0000-7000-8000-000000000402','ACTIVE','01920000-0000-7000-8000-000000000101'),
 ('01920000-0000-7000-8000-000000000416','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000002','01920000-0000-7000-8000-000000000412','ACTIVE','01920000-0000-7000-8000-000000000101');
INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status) VALUES
 ('01920000-0000-7000-8000-000000000405','01920000-0000-7000-8000-000000000403','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000002','01920000-0000-7000-8000-000000000402','ACTIVE'),
 ('01920000-0000-7000-8000-000000000416','01920000-0000-7000-8000-000000000413','01920000-0000-7000-8000-000000000100','01920000-0000-7000-8000-000000000002','01920000-0000-7000-8000-000000000412','ACTIVE');
`);

  const teacherContext="SELECT auth.bind_context('01920000-0000-7000-8000-000000000101','01920000-0000-7000-8000-000000000001',NULL,'STAFF',clock_timestamp()+interval '10 minutes',gen_random_uuid());\n";
  const studentContext="SELECT auth.bind_context('01920000-0000-7000-8000-000000000105','01920000-0000-7000-8000-000000000002',NULL,'STUDENT',clock_timestamp()+interval '10 minutes',gen_random_uuid());\n";
  const assistantContext="SELECT auth.bind_context('01920000-0000-7000-8000-000000000104','01920000-0000-7000-8000-000000000004',NULL,'STAFF',clock_timestamp()+interval '10 minutes',gen_random_uuid());\n";
  const guardianContext="SELECT auth.bind_context('01920000-0000-7000-8000-000000000103','01920000-0000-7000-8000-000000000003','01920000-0000-7000-8000-000000000100','FAMILY',clock_timestamp()+interval '10 minutes',gen_random_uuid());\n";

  const mainCreateCall="SELECT learning.create_online_pilot_slot('01920000-0000-7000-8000-000000000406','01920000-0000-7000-8000-000000000403',clock_timestamp()+interval '5 minutes','Asia/Hong_Kong','https://meeting.tencent.com/dm/synthetic-main','01920000-0000-7000-8000-000000000501','01920000-0000-7000-8000-000000000502','01920000-0000-7000-8000-000000000503','01920000-0000-7000-8000-000000000504','ONLINE_MAIN');\n";
  const missingAvailability=sql(teacherContext+mainCreateCall+'SELECT auth.clear_context();');
  check(missingAvailability==='f','create is denied when the teacher has no covering availability window');
  check(sql("SELECT count(*) FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000406'")==='0','missing availability leaves no partial slot');
  const availability=sql(teacherContext+
    "SELECT learning.set_online_pilot_availability('01920000-0000-7000-8000-000000000601',clock_timestamp()+interval '1 minute',clock_timestamp()+interval '12 hours');\n"+
    'SELECT auth.clear_context();');
  check(availability==='t','active LEAD teacher can set a future availability window');

  const createMain=sql(teacherContext+mainCreateCall+'SELECT auth.clear_context();');
  check(createMain==='t','LEAD teacher creates and finalizes a 90-minute one-student online slot');
  check(sql("SELECT extract(epoch FROM (ends_at-starts_at))::int||':'||delivery_mode||':'||delivery_status FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000406'")==='5400:ONLINE:FINALIZED','created slot has fixed duration and finalized online delivery');
  check(sql("SELECT count(*) FROM learning.schedule_slot_participant WHERE slot_id='01920000-0000-7000-8000-000000000406' AND status='ASSIGNED' AND participation_mode='ONLINE'")==='1','created slot has exactly one online participant');
  check(sql("SELECT meeting_url FROM learning.online_pilot_detail WHERE slot_id='01920000-0000-7000-8000-000000000406'")==='https://meeting.tencent.com/dm/synthetic-main','validated Tencent URL is stored behind the API');

  const calendar=sql(teacherContext+
    "SELECT count(*) FROM learning.read_online_pilot_teacher_calendar(clock_timestamp(),clock_timestamp()+interval '2 hours');\n"+
    'SELECT auth.clear_context();');
  check(calendar==='1','authorized teacher calendar sees the live scoped online slot');
  const calendarUrl=sql(teacherContext+
    "SELECT meeting_url FROM learning.read_online_pilot_teacher_calendar(clock_timestamp(),clock_timestamp()+interval '2 hours');\n"+
    'SELECT auth.clear_context();');
  check(calendarUrl==='https://meeting.tencent.com/dm/synthetic-main','teacher calendar returns the validated meeting URL');

  const studentJoin=sql(studentContext+
    "SELECT meeting_url||':'||join_eligible::text FROM learning.read_online_pilot_student_join('01920000-0000-7000-8000-000000000406');\n"+
    'SELECT auth.clear_context();');
  check(studentJoin==='https://meeting.tencent.com/dm/synthetic-main:true','scoped student join eligibility returns URL inside the 15-minute window');

  const studentCalendar=sql(studentContext+
    "SELECT count(*) FROM learning.read_online_pilot_student_calendar(clock_timestamp(),clock_timestamp()+interval '2 hours');\n"+
    'SELECT auth.clear_context();');
  check(studentCalendar==='1','student calendar returns the scoped rostered slot without a URL');
  const outsiderCalendar=sql(guardianContext+
    "SELECT count(*) FROM learning.read_online_pilot_student_calendar(clock_timestamp(),clock_timestamp()+interval '2 hours');\n"+
    'SELECT auth.clear_context();');
  check(outsiderCalendar==='0','guardian/outsider cannot read the student-self calendar');

  const assistantAvailability=sql(assistantContext+
    "SELECT learning.set_online_pilot_availability('01920000-0000-7000-8000-000000000602',clock_timestamp()+interval '1 minute',clock_timestamp()+interval '2 hours');\n"+
    'SELECT auth.clear_context();');
  check(assistantAvailability==='f','ASSISTANT teacher cannot create a LEAD-scoped availability window');

  const assistantDenied=sql(assistantContext+
    "SELECT learning.create_online_pilot_slot('01920000-0000-7000-8000-000000000407','01920000-0000-7000-8000-000000000403',clock_timestamp()+interval '4 hours','Asia/Hong_Kong','https://meeting.tencent.com/dm/assistant-denied','01920000-0000-7000-8000-000000000511','01920000-0000-7000-8000-000000000512','01920000-0000-7000-8000-000000000513','01920000-0000-7000-8000-000000000514','ASSISTANT_DENIED');\n"+
    'SELECT auth.clear_context();');
  check(assistantDenied==='f','ASSISTANT teacher cannot use the LEAD-only create capability');
  check(sql("SELECT count(*) FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000407'")==='0','denied assistant create leaves no slot');

  const invalidUrl=sql(teacherContext+
    "SELECT learning.create_online_pilot_slot('01920000-0000-7000-8000-000000000408','01920000-0000-7000-8000-000000000413',clock_timestamp()+interval '3 hours','Asia/Hong_Kong','http://meeting.tencent.com/dm/not-https','01920000-0000-7000-8000-000000000521','01920000-0000-7000-8000-000000000522','01920000-0000-7000-8000-000000000523','01920000-0000-7000-8000-000000000524','INVALID_URL');\n"+
    'SELECT auth.clear_context();');
  check(invalidUrl==='f','non-HTTPS Tencent link is denied');
  check(sql("SELECT count(*) FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000408'")==='0','invalid URL denial leaves no partial slot');

  const failedReschedule=sql(teacherContext+
    "SELECT learning.reschedule_online_pilot_slot('01920000-0000-7000-8000-000000000406',clock_timestamp()+interval '2 days','MOVE_OUTSIDE_AVAILABILITY');\n"+
    'SELECT auth.clear_context();');
  check(failedReschedule==='f','reschedule is denied when the new 90-minute interval is outside availability');
  check(sql("SELECT starts_at<clock_timestamp()+interval '1 hour' FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000406'")==='t','failed reschedule leaves the original slot time unchanged');

  const rescheduled=sql(teacherContext+
    "SELECT learning.reschedule_online_pilot_slot('01920000-0000-7000-8000-000000000406',clock_timestamp()+interval '30 minutes','MOVE_MAIN');\n"+
    'SELECT auth.clear_context();');
  check(rescheduled==='t','LEAD teacher can atomically reschedule before start');
  check(sql("SELECT extract(epoch FROM (ends_at-starts_at))::int FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000406'")==='5400','rescheduled slot remains 90 minutes');
  const outsideWindow=sql(studentContext+
    "SELECT count(*) FROM learning.read_online_pilot_student_join('01920000-0000-7000-8000-000000000406');\n"+
    'SELECT auth.clear_context();');
  check(outsideWindow==='0','student join is withheld outside the live join window after reschedule');

  const createCancel=sql(teacherContext+
    "SELECT learning.create_online_pilot_slot('01920000-0000-7000-8000-000000000409','01920000-0000-7000-8000-000000000413',clock_timestamp()+interval '4 hours','Asia/Hong_Kong','https://meeting.tencent.com/dm/synthetic-cancel','01920000-0000-7000-8000-000000000531','01920000-0000-7000-8000-000000000532','01920000-0000-7000-8000-000000000533','01920000-0000-7000-8000-000000000534','ONLINE_CANCEL',60);\n"+
    "SELECT learning.reschedule_online_pilot_slot('01920000-0000-7000-8000-000000000409',clock_timestamp()+interval '5 hours','MOVE_60M');\n"+
    "SELECT learning.cancel_online_pilot_slot('01920000-0000-7000-8000-000000000409','01920000-0000-7000-8000-000000000535','CANCEL_BEFORE_START');\n"+
    'SELECT auth.clear_context();');
  check(createCancel==='t\nt\nt','LEAD teacher creates, reschedules and cancels a 60-minute slot');
  check(sql("SELECT extract(epoch FROM (ends_at-starts_at))::int FROM learning.schedule_slot WHERE slot_id='01920000-0000-7000-8000-000000000409'")==='3600','rescheduled 60-minute slot preserves its duration');
  check(sql("SELECT s.status||':'||sp.status FROM learning.schedule_slot s JOIN learning.schedule_slot_participant sp ON sp.slot_id=s.slot_id WHERE s.slot_id='01920000-0000-7000-8000-000000000409'")==='CANCELLED:CANCELLED','B0 cancellation trigger releases online participant');
  check(sql("SELECT count(*) FROM learning.schedule_slot_event WHERE slot_id='01920000-0000-7000-8000-000000000409' AND event_kind='SLOT_CANCELLED'")==='1','cancellation appends the existing B0 cancellation event');

  sql("UPDATE learning.schedule_slot SET starts_at=clock_timestamp()-interval '2 hours',ends_at=clock_timestamp()-interval '30 minutes' WHERE slot_id='01920000-0000-7000-8000-000000000406'; UPDATE learning.schedule_slot_participant SET starts_at=clock_timestamp()-interval '2 hours',ends_at=clock_timestamp()-interval '30 minutes' WHERE slot_id='01920000-0000-7000-8000-000000000406' AND status='ASSIGNED';");
  const endedTeacherCalendar=sql(teacherContext+
    "SELECT count(*) FROM learning.read_online_pilot_teacher_calendar(clock_timestamp()-interval '3 hours',clock_timestamp());\n"+
    'SELECT auth.clear_context();');
  check(endedTeacherCalendar==='1','teacher calendar retains ended SCHEDULED slots for attendance UI');
  const completed=sql(teacherContext+
    "SELECT learning.complete_online_pilot_slot('01920000-0000-7000-8000-000000000406','01920000-0000-7000-8000-000000000506','PRESENT','COMPLETE_MAIN');\n"+
    'SELECT auth.clear_context();');
  check(completed==='t','LEAD teacher records attendance and completes an ended online slot');
  check(sql("SELECT s.status||':'||ar.status FROM learning.schedule_slot s JOIN learning.attendance_record ar ON ar.slot_id=s.slot_id WHERE s.slot_id='01920000-0000-7000-8000-000000000406'")==='COMPLETED:PRESENT','completion persists attendance and terminal slot state');

  const directDenied=sql("SET ROLE phoenix_canonical_app; SELECT count(*) FROM learning.online_pilot_detail;",true);
  check(directDenied,'app direct table access is denied by ACL/RLS');
  const audit=sql("SELECT string_agg(resource_kind||':'||decision||':'||reason_code,',' ORDER BY resource_kind,decision,reason_code) FROM audit.access_events WHERE resource_kind IN ('LEARNING_ONLINE_PILOT','LEARNING_ONLINE_PILOT_AVAILABILITY')");
  check(audit.includes('LEARNING_ONLINE_PILOT:ALLOW:')&&audit.includes('LEARNING_ONLINE_PILOT:DENY:')&&audit.includes('LEARNING_ONLINE_PILOT_AVAILABILITY:ALLOW:')&&audit.includes('LEARNING_ONLINE_PILOT_AVAILABILITY:DENY:'),'online pilot and availability successes and denials are audited');

  console.log(JSON.stringify({status:'PASS',postgres:version,candidate_sha256:digest,formal_migrations:37,fixture:'fresh-owned-loopback',gaps:['Tencent URL existence is not remotely verified','reschedule has no new B0 event kind; audit is the history record']}));
}finally{
  if(native){
    native.stop();
    console.log('PASS isolated native cluster stopped');
  }
}
