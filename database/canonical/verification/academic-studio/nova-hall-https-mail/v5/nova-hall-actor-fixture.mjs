import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createNovaHallActorResolver} from './nova-hall-actor.mjs';

const id = () => randomUUID().replace(/^(.{14})4/,(_,prefix) => prefix+'7');

export async function assertNovaHallActorResolution({ownerQuery,binderQuery,appQuery,afterProvision}) {
  const {rows:[target]} = await ownerQuery('SELECT current_database() AS name');
  assert(['phoenix_nova_hall_migration_test','phoenix_novahall_rehearsal'].includes(target.name),
    'role fixture requires an isolated Nova Hall test or rehearsal database');

  const teacher = id(), student = id(), guardian = id(), otherStudent = id(), otherGuardian = id();
  const teacherPrincipal = id(), studentPrincipal = id(), guardianPrincipal = id(), otherStudentPrincipal = id();
  const family = id(), otherFamily = id(), learningClass = id(), course = id(), version = id();
  const enrollment = id(), otherEnrollment = id(), assignment = id();
  const operator = id(), teacherBinding = id(), studentBinding = id(), guardianBinding = id();
  const guardianConsent = id(), secondAuthority = id(), inactiveBinding = id(), revokedApproval = id(), expiredBinding = id();
  const issuer = 'https://identity.novahall.example/canonical-identity';
  // The SQL literals below contain only generated UUIDs and constant fixture labels.
  await ownerQuery(`
    INSERT INTO core.people(person_id,display_name) VALUES
      ('${teacher}','Synthetic teacher'), ('${student}','Synthetic student'), ('${guardian}','Synthetic guardian'),
      ('${otherStudent}','Synthetic other student'), ('${otherGuardian}','Synthetic other guardian');
    INSERT INTO core.student_profiles(person_id) VALUES ('${student}'), ('${otherStudent}');
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES
      ('${teacherPrincipal}','${teacher}','TEACHER','ACTIVE'),
      ('${studentPrincipal}','${student}','FAMILY','ACTIVE'),
      ('${guardianPrincipal}','${guardian}','FAMILY','ACTIVE'),
      ('${otherStudentPrincipal}','${otherStudent}','FAMILY','ACTIVE');
    INSERT INTO auth.principals(principal_id,principal_kind,status,service_label)
      VALUES ('${operator}','SERVICE','ACTIVE','Synthetic Nova Hall operator');
    INSERT INTO auth.external_identities(external_identity_id,issuer,subject,principal_id,status) VALUES
      ('${studentBinding}','${issuer}','student','${studentPrincipal}','ACTIVE'),
      ('${guardianBinding}','${issuer}','guardian','${guardianPrincipal}','ACTIVE'),
      ('${inactiveBinding}','${issuer}','second-student-link','${studentPrincipal}','ACTIVE');
    INSERT INTO core.families(family_id,display_name) VALUES
      ('${family}','Synthetic family'), ('${otherFamily}','Synthetic other family');
    INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES
      ('${id()}','${family}','${student}','MEMBER',clock_timestamp()-interval '2 days'),
      ('${id()}','${family}','${guardian}','PRIMARY',clock_timestamp()-interval '2 days'),
      ('${id()}','${otherFamily}','${otherStudent}','MEMBER',clock_timestamp()-interval '2 days'),
      ('${id()}','${otherFamily}','${otherGuardian}','PRIMARY',clock_timestamp()-interval '2 days'),
      ('${id()}','${otherFamily}','${guardian}','MEMBER',clock_timestamp()-interval '2 days');
    INSERT INTO core.guardian_authorities
      (authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until)
    VALUES
      ('${id()}','${family}','${guardian}','${student}','VERIFIED','LEARNING',
        clock_timestamp()-interval '2 days',clock_timestamp()+interval '1 day'),
      ('${id()}','${otherFamily}','${otherGuardian}','${otherStudent}','VERIFIED','LEARNING',
        clock_timestamp()-interval '2 days',clock_timestamp()+interval '1 day');
    INSERT INTO consent.grants
      (consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at)
    VALUES
      ('${id()}','${family}','${guardian}','${teacher}','${student}','LEARNING_RECORD','LEARNING','ACTIVE',
        clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id()}','${family}','${guardian}','${student}','${student}','LEARNING_RECORD','LEARNING','ACTIVE',
        clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${guardianConsent}','${family}','${guardian}','${guardian}','${student}','LEARNING_RECORD','LEARNING','ACTIVE',
        clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id()}','${otherFamily}','${otherGuardian}','${guardian}','${otherStudent}','LEARNING_RECORD','LEARNING','ACTIVE',
        clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day'),
      ('${id()}','${otherFamily}','${otherGuardian}','${otherStudent}','${otherStudent}','LEARNING_RECORD','LEARNING','EXPIRED',
        clock_timestamp()-interval '1 day',clock_timestamp()-interval '1 hour');
    INSERT INTO learning.teacher(teacher_person_id,created_by_principal_id) VALUES ('${teacher}','${teacherPrincipal}');
    INSERT INTO learning.course(course_id,course_code,title,status,created_by_principal_id)
      VALUES ('${course}','NOVAHALL-RESOLVER','Synthetic course','PUBLISHED','${teacherPrincipal}');
    INSERT INTO learning.course_version(course_version_id,course_id,version_no,effective_from,status,created_by_principal_id)
      VALUES ('${version}','${course}',1,clock_timestamp()-interval '1 day','ACTIVE','${teacherPrincipal}');
    INSERT INTO learning.class(class_id,course_version_id,class_code,capacity,status,starts_on,ends_on,created_by_principal_id)
      VALUES ('${learningClass}','${version}','NOVAHALL-RESOLVER',3,'OPEN',current_date-1,current_date+7,'${teacherPrincipal}');
    INSERT INTO learning.teacher_assignment(assignment_id,class_id,teacher_person_id,role,valid_from,valid_until,created_by_principal_id)
      VALUES ('${assignment}','${learningClass}','${teacher}','LEAD',clock_timestamp()-interval '1 day',
        clock_timestamp()+interval '1 day','${teacherPrincipal}');
    INSERT INTO learning.enrollment(enrollment_id,family_id,student_person_id,course_version_id,status,created_by_principal_id) VALUES
      ('${enrollment}','${family}','${student}','${version}','ACTIVE','${teacherPrincipal}'),
      ('${otherEnrollment}','${otherFamily}','${otherStudent}','${version}','ACTIVE','${teacherPrincipal}');
    INSERT INTO learning.enrollment_class(enrollment_id,class_id,family_id,student_person_id,course_version_id,status) VALUES
      ('${enrollment}','${learningClass}','${family}','${student}','${version}','ACTIVE'),
      ('${otherEnrollment}','${learningClass}','${otherFamily}','${otherStudent}','${version}','ACTIVE');
  `);

  const resolve = createNovaHallActorResolver({binderPool:{query:binderQuery}});
  const actor = subject => resolve({issuer,subject});
  const register = (binding,subject,principal,workspace,scope = null) =>
    `auth.register_novahall_actor('${binding}','${issuer}','${subject}',
      '${principal}','${workspace}',${scope === null ? 'NULL' : "'"+scope+"'"})`;
  const runAsOperator = (statement,expected) => ownerQuery(`
    DO $test$
    BEGIN
      PERFORM auth.redeem_context_ticket(
        auth.issue_context_ticket('${operator}',NULL,NULL,'INTERNAL',clock_timestamp()+interval '30 seconds',
          '${id()}','${operator}'),'${operator}');
      IF (${statement}) IS DISTINCT FROM ${expected} THEN
        RAISE EXCEPTION 'unexpected Nova Hall operator decision';
      END IF;
      PERFORM auth.clear_context();
    END
    $test$
  `);
  assert.equal(await actor('student'),null,'an ordinary active external identity does not approve Nova Hall');
  const {rows:[unbound]} = await ownerQuery(`SELECT ${register(teacherBinding,'teacher',teacherPrincipal,'teacher')} AS allowed`);
  assert.equal(unbound.allowed,false,'the database owner must still bind the audit actor');
  await assert.rejects(() => appQuery(`SELECT ${register(teacherBinding,'teacher',teacherPrincipal,'teacher')}`),{code:'42501'});
  await assert.rejects(() => binderQuery(`SELECT ${register(teacherBinding,'teacher',teacherPrincipal,'teacher')}`),{code:'42501'});
  await runAsOperator(register(teacherBinding,'teacher',teacherPrincipal,'teacher'),true);
  await runAsOperator(register(teacherBinding,'teacher',teacherPrincipal,'teacher'),true);
  await runAsOperator(register(id(),'teacher',studentPrincipal,'student'),false);
  await runAsOperator(register(studentBinding,'student',studentPrincipal,'student'),true);
  await runAsOperator(register(guardianBinding,'guardian',guardianPrincipal,'guardian',otherFamily),false);
  await runAsOperator(register(guardianBinding,'guardian',guardianPrincipal,'guardian',family),true);
  await runAsOperator(register(expiredBinding,'expired-consent-student',otherStudentPrincipal,'student'),false);
  await runAsOperator(register(inactiveBinding,'second-student-link',studentPrincipal,'student'),true);
  await runAsOperator(register(revokedApproval,'revoked-student-scope',studentPrincipal,'student'),true);

  const expectedGuardian = {
    principalId:guardianPrincipal,personId:guardian,workspace:'guardian',channel:'FAMILY',familyId:family,
  };
  assert.deepEqual(await actor('teacher'),{
    principalId:teacherPrincipal,personId:teacher,workspace:'teacher',channel:'STAFF',familyId:null,
  });
  assert.deepEqual(await actor('student'),{
    principalId:studentPrincipal,personId:student,workspace:'student',channel:'STUDENT',familyId:null,
  });
  assert.deepEqual(await actor('guardian'),expectedGuardian);
  await afterProvision?.({
    issuer,subjects:{teacher:'teacher',student:'student',guardian:'guardian'},
    classId:learningClass,courseVersionId:version,
  });
  assert.equal(await actor('expired-consent-student'),null);
  assert.equal(await actor('unknown'),null);
  assert.equal(await resolve({issuer:issuer+'/foreign',subject:'teacher'}),null);
  await assert.rejects(() => appQuery('SELECT * FROM auth.resolve_novahall_actor($1,$2)',[issuer,'student']),{code:'42501'});
  assert.notEqual(await actor('revoked-student-scope'),null);
  await runAsOperator(`auth.revoke_novahall_actor('${revokedApproval}')`,true);
  assert.equal(await actor('revoked-student-scope'),null,'Nova Hall approval can be withdrawn independently');
  const {rows:[generalIdentity]} = await binderQuery('SELECT auth.resolve_external_identity($1,$2) AS principal',
    [issuer,'revoked-student-scope']);
  assert.equal(generalIdentity.principal,studentPrincipal,'general external identity remains active');
  await runAsOperator(register(revokedApproval,'revoked-student-scope',studentPrincipal,'student'),false);

  await ownerQuery(`
    INSERT INTO core.guardian_authorities
      (authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until)
    VALUES ($1,$2,$3,$4,'VERIFIED','LEARNING',clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day')
  `,[secondAuthority,otherFamily,guardian,otherStudent]);
  assert.equal(await actor('guardian'),null,'two valid families require an explicit product decision');
  await ownerQuery("UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id=$1",[guardianConsent]);
  assert.equal(await actor('guardian'),null,'guardian access must never drift into a newly eligible second family');
  await runAsOperator(register(guardianBinding,'guardian',guardianPrincipal,'guardian',otherFamily),false);
  await ownerQuery('UPDATE core.guardian_authorities SET revoked_at=clock_timestamp() WHERE authority_id=$1',[secondAuthority]);
  assert.equal(await actor('guardian'),null,'guardian learning consent withdrawn');

  await ownerQuery("UPDATE learning.teacher_assignment SET status='REVOKED',revoked_at=clock_timestamp() WHERE assignment_id=$1",[assignment]);
  assert.equal(await actor('teacher'),null,'teaching assignment revoked');

  assert.equal((await actor('second-student-link')).principalId,studentPrincipal);
  await ownerQuery("UPDATE auth.external_identities SET status='DISABLED',disabled_at=clock_timestamp() WHERE external_identity_id=$1",[inactiveBinding]);
  assert.equal(await actor('second-student-link'),null,'OIDC identity binding disabled');
  await runAsOperator(register(id(),'second-student-link',studentPrincipal,'student'),false);
  assert.notEqual(await actor('student'),null);
  await ownerQuery("UPDATE learning.enrollment SET status='WITHDRAWN' WHERE enrollment_id=$1",[enrollment]);
  assert.equal(await actor('student'),null,'student enrollment withdrawn');
}
