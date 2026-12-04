import {randomUUID} from 'node:crypto';

export function seedFamilyProjection({db,sql,id,issuer,familyKey,appPassword,binderPassword}){
  sql(db,`CREATE ROLE projection_app LOGIN NOINHERIT PASSWORD '${appPassword}';
    CREATE ROLE projection_binder LOGIN NOINHERIT PASSWORD '${binderPassword}';
    GRANT CONNECT ON DATABASE phoenix_canonical_dev TO projection_app,projection_binder;
    GRANT phoenix_canonical_projection_reader TO projection_app WITH INHERIT FALSE, SET TRUE;
    GRANT USAGE ON SCHEMA auth TO projection_app,projection_binder;
    GRANT EXECUTE ON FUNCTION auth.issue_application_family_context_ticket(text,text,text,timestamptz,uuid) TO projection_binder;
    INSERT INTO core.families(family_id,display_name) VALUES('${id(100)}','Synthetic Family A'),('${id(101)}','Synthetic Family B');
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status,service_label)
      VALUES('${id(900)}',NULL,'SERVICE','ACTIVE','synthetic_mapping_proposer'),('${id(901)}',NULL,'SERVICE','ACTIVE','synthetic_mapping_reviewer');`);
  const persons=[[1,'Parent A','FAMILY','usr_parent_a',100],[2,'Parent B','FAMILY','usr_parent_b',101],
    [3,'Student A','FAMILY','usr_student_a',100],[4,'Student B','FAMILY','usr_student_b',101],
    [5,'Unrelated A','FAMILY','usr_unrelated_a',100],[6,'No guardian student','FAMILY','usr_other_student',100],
    [7,'Expired actor','FAMILY','usr_expired_member',100],[8,'Disabled actor','FAMILY','usr_disabled',100],
    [9,'Advisor actor','ADVISOR','usr_advisor',100],[10,'Channel actor','CHANNEL','usr_channel',100],
    [11,'Self-declared student','FAMILY','usr_self_declared',100],[12,'Expired guardian student','FAMILY','usr_guardian_expired',100],
    [13,'Future guardian student','FAMILY','usr_guardian_future',100],[14,'Disabled identity','FAMILY','usr_disabled_identity',100],
    [15,'Expired student membership','FAMILY','usr_student_expired',100]];
  for(const [n,name,kind,sub,family] of persons){sql(db,`INSERT INTO core.people(person_id,display_name) VALUES('${id(n)}','Synthetic ${name}');
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES('${id(200+n)}','${id(n)}','${kind}','${n===8?'DISABLED':'ACTIVE'}');
    INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from,valid_until)
      VALUES('${id(300+n)}','${id(family)}','${id(n)}','MEMBER',now()-interval '2 days',${[7,15].includes(n)?"now()-interval '1 day'":'NULL'});
    INSERT INTO auth.external_identities(external_identity_id,issuer,subject,principal_id,status,disabled_at)
      VALUES('${id(400+n)}','${issuer}','${sub}','${id(200+n)}','${n===14?'DISABLED':'ACTIVE'}',${n===14?'now()':'NULL'});`);}
  sql(db,`INSERT INTO auth.external_identities(external_identity_id,issuer,subject,principal_id,status)
    VALUES('${id(950)}','${issuer}','usr_service','${id(900)}','ACTIVE');`);
  for(const [n,letter]of [[100,'a'],[101,'b']])sql(db,`INSERT INTO integration.legacy_id_mappings(mapping_id,source_system,entity_kind,legacy_id,canonical_id,mapping_status,evidence_ref,
    managed_lifecycle_version,proposed_by_principal_id,proposed_at,proposal_request_nonce,application_ownership_evidence_ref,application_ownership_evidence_sha256,
    canonical_membership_evidence_ref,canonical_membership_evidence_sha256,founder_approval_evidence_ref,founder_approval_evidence_sha256,
    decided_by_principal_id,decided_at,verification_request_nonce)
    VALUES('${id(500+n)}','PHOENIX_FAMILY_OS','FAMILY','${familyKey(letter)}','${id(n)}','VERIFIED','evidence://synthetic/family-mapping',
      'FM_V1','${id(900)}',now(),'${randomUUID()}','evidence://synthetic/ownership','${'a'.repeat(64)}',
      'evidence://synthetic/membership','${'b'.repeat(64)}','evidence://synthetic/approval-not-real','${'c'.repeat(64)}','${id(901)}',now(),'${randomUUID()}');`);
  for(const n of [3,4,6,11,12,13,15])sql(db,`INSERT INTO core.student_profiles(person_id) VALUES('${id(n)}');`);
  sql(db,`INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) SELECT 'FAMILY','fam_'||replace(family_id::text,'-',''),family_id FROM core.families;
    INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) SELECT 'STUDENT_PROFILE','stu_'||replace(person_id::text,'-',''),person_id FROM core.student_profiles;
    INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) SELECT 'PERSON','per_'||replace(person_id::text,'-',''),person_id FROM core.people;`);
  for(const [n,guardian,student,family,level,from,until]of [[700,1,3,100,'VERIFIED',"now()-interval '1 day'","now()+interval '1 day'"],
    [701,2,4,101,'VERIFIED',"now()-interval '1 day'","now()+interval '1 day'"],
    [702,1,11,100,'SELF_DECLARED_LEGACY',"now()-interval '1 day'","now()+interval '1 day'"],
    [703,1,12,100,'VERIFIED',"now()-interval '2 days'","now()-interval '1 day'"],
    [704,1,13,100,'VERIFIED',"now()+interval '1 day'","now()+interval '2 days'"],
    [705,1,15,100,'VERIFIED',"now()-interval '1 day'","now()+interval '1 day'"]]){
    sql(db,`INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until)
      VALUES('${id(n)}','${id(family)}','${id(guardian)}','${id(student)}','${level}','EDUCATION',${from},${until});`);
  }
}
