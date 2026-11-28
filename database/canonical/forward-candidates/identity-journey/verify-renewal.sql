-- Continue with exactly the case and family used by the reminder/CRM fixture.
BEGIN;
DO $test$
DECLARE
  base constant text := '01910000-0000-7000-8100-0000000000';
  home uuid := (base || '01')::uuid;
  subject uuid := (base || '02')::uuid;
  recipient uuid := (base || '03')::uuid;
  journey_case uuid := (base || '05')::uuid;
  episode uuid := (base || '06')::uuid;
  advisor_person uuid := (base || '40')::uuid;
  advisor_principal uuid := (base || '41')::uuid;
  other_home uuid := (base || '42')::uuid;
  doc uuid := (base || '45')::uuid;
  doc_version uuid := (base || '46')::uuid;
  other_doc uuid := (base || '47')::uuid;
  other_version uuid := (base || '48')::uuid;
  prior uuid := (base || '49')::uuid;
  updated uuid := (base || '50')::uuid;
  decision uuid := (base || '51')::uuid;
  invalid_receipt uuid := (base || '52')::uuid;
  wrong_document_decision uuid := (base || '53')::uuid;
  stale_decision uuid := (base || '54')::uuid;
  old_delivered uuid := (base || '09')::uuid;
  review_task uuid := '01910000-0000-7000-8100-000000000115';
  review_event uuid := '01910000-0000-7000-8100-000000000151';
  review_collision_event uuid := '01910000-0000-7000-8100-000000000152';
  review_stale_event uuid := '01910000-0000-7000-8100-000000000153';
  review_replay_event uuid := '01910000-0000-7000-8100-000000000154';
  review_expired_event uuid := '01910000-0000-7000-8100-000000000155';
  old_pending uuid := (base || '56')::uuid;
  new_due uuid := (base || '57')::uuid;
  new_later uuid := (base || '58')::uuid;
  already_late uuid := (base || '59')::uuid;
  spare uuid := (base || '60')::uuid;
  active_consent uuid := (base || '62')::uuid;
  today_hk date := (clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date;
  expected_target date := today_hk + 7;
  original_target date;
  past_token uuid;
  past_receipt timestamptz;
  advisor_ticket uuid;
  review_project uuid;
  workbench_revision integer;
  bridge_result uuid;
  alternate_case uuid := (base || 'a0')::uuid;
  alternate_episode uuid := (base || 'a1')::uuid;
  alternate_decision uuid := (base || 'a2')::uuid;
  alternate_prior uuid := (base || 'a3')::uuid;
  alternate_task uuid := (base || 'a4')::uuid;
  alternate_casework uuid := (base || 'a5')::uuid;
  alternate_assignment uuid := (base || 'a6')::uuid;
  alternate_case_scope uuid;
  without_notice_event uuid := (base || 'a7')::uuid;
  alternate_review_event uuid := (base || 'a8')::uuid;
BEGIN
  IF current_database() <> 'phoenix_identity_journey_synthetic_ci' THEN RAISE EXCEPTION 'SYNTHETIC_RENEWAL_FIXTURE_REQUIRED'; END IF;
  IF has_function_privilege('phoenix_canonical_app', 'identity.apply_journey_renewal(uuid,uuid,uuid,smallint[],uuid[],uuid)', 'EXECUTE')
    OR has_function_privilege('phoenix_canonical_reader', 'identity.apply_journey_renewal(uuid,uuid,uuid,smallint[],uuid[],uuid)', 'EXECUTE')
    OR has_function_privilege('phoenix_canonical_service_workbench', 'identity.apply_journey_renewal(uuid,uuid,uuid,smallint[],uuid[],uuid)', 'EXECUTE')
    OR has_function_privilege('phoenix_canonical_service_workbench', 'identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid)', 'EXECUTE')
    OR has_function_privilege('phoenix_canonical_app', 'identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)', 'EXECUTE')
    OR has_function_privilege('phoenix_canonical_reader', 'identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)', 'EXECUTE')
    OR has_function_privilege('phoenix_canonical_service_workbench', 'identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)', 'EXECUTE')
    OR has_table_privilege('phoenix_canonical_app','identity.journey_renewal_attestations','SELECT,INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'RENEWAL_SCOPE_NOT_CLOSED'; END IF;

  INSERT INTO core.families(family_id,display_name) VALUES(other_home,'Synthetic unrelated household');
  INSERT INTO docs.documents(document_id,family_id,subject_person_id,data_class,document_kind,retention_until)
    VALUES(doc,home,subject,'IDENTITY_SENSITIVE','SYNTHETIC_RENEWAL_RESULT',clock_timestamp()+interval '1 day'),
          (other_doc,other_home,subject,'IDENTITY_SENSITIVE','SYNTHETIC_WRONG_FAMILY',clock_timestamp()+interval '1 day');
  INSERT INTO docs.document_versions(version_id,document_id,version_no,content_sha256,storage_key,size_bytes)
    VALUES(doc_version,doc,1,repeat('a',64),'synthetic/renewal-evidence-a',1),
          (other_version,other_doc,1,repeat('b',64),'synthetic/renewal-evidence-b',1);
  INSERT INTO identity.external_facts(fact_id,identity_case_id,fact_kind,source_name,external_reference,observed_at)
    VALUES(decision,journey_case,'DECISION','Synthetic fixture','synthetic-approved',clock_timestamp()),
          (invalid_receipt,journey_case,'OFFICIAL_RECEIPT','Synthetic fixture','synthetic-receipt',clock_timestamp()),
          (wrong_document_decision,journey_case,'DECISION','Synthetic fixture','synthetic-wrong-document',clock_timestamp()),
          (stale_decision,journey_case,'DECISION','Synthetic fixture','synthetic-stale-prior',clock_timestamp());
  INSERT INTO identity.journey_renewal_attestations(decision_id,prior_revision_id,document_version_id,verified_target_on,verified_by,review_task_id)
    VALUES(decision,prior,doc_version,expected_target,advisor_principal,review_task),
          (invalid_receipt,prior,doc_version,expected_target,advisor_principal,NULL),
          (wrong_document_decision,prior,other_version,expected_target,advisor_principal,NULL),
          (stale_decision,prior,doc_version,expected_target+30,advisor_principal,NULL);
  IF NOT EXISTS (SELECT 1 FROM service.tasks t JOIN service.workbench_task_scope scope USING (task_id)
    WHERE t.task_id=review_task AND t.task_type='IDENTITY_RENEWAL_RESULT_REVIEW'
      AND t.task_status='IN_PROGRESS' AND t.assigned_principal_id=advisor_principal
      AND scope.audience='STAFF' AND scope.subject_person_id=subject)
  THEN RAISE EXCEPTION 'RENEWAL_RESULT_REVIEW_TASK_NOT_STARTED'; END IF;
  INSERT INTO identity.journey_station_reminders(reminder_id,identity_case_id,episode_id,date_revision_id,
    date_kind,target_on,offset_days,recipient_principal_id,state)
    SELECT old_pending,identity_case_id,episode_id,date_revision_id,date_kind,target_on,1,recipient,'PENDING'
    FROM identity.journey_date_revisions WHERE date_revision_id=prior;
  SELECT c.claim_token INTO STRICT past_token FROM identity.claim_journey_station_reminders(1) c WHERE c.reminder_id=old_pending;
  SELECT notice.published_at INTO STRICT past_receipt FROM identity.journey_station_notices notice
    JOIN identity.journey_station_reminders reminder USING (reminder_id)
    WHERE notice.reminder_id=old_delivered AND reminder.date_revision_id=prior AND reminder.state='DELIVERED';
  SELECT target_on INTO STRICT original_target FROM identity.journey_date_revisions WHERE date_revision_id=prior;

  advisor_ticket := auth.issue_context_ticket(advisor_principal,advisor_person,home,'ADVISOR',
    clock_timestamp()+interval '45 seconds',gen_random_uuid(),advisor_principal);
  PERFORM auth.redeem_context_ticket(advisor_ticket,advisor_principal);
  SELECT t.service_project_id,w.revision INTO STRICT review_project,workbench_revision
    FROM service.tasks t JOIN service.workbench_settings w USING (service_project_id)
    WHERE t.task_id=review_task AND t.task_status='IN_PROGRESS'
      AND t.assigned_principal_id=advisor_principal;
  INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,
    purpose,data_class,status,granted_at,expires_at)
    VALUES((base || '61')::uuid,home,subject,advisor_person,subject,'IDENTITY_CASE','IDENTITY_SENSITIVE',
      'ACTIVE',clock_timestamp()-interval '2 hours',clock_timestamp()-interval '1 hour');
  IF identity.apply_journey_renewal(decision,updated,recipient,ARRAY[7]::smallint[],ARRAY[new_due],review_task) IS NOT NULL
    THEN RAISE EXCEPTION 'EXPIRED_RENEWAL_AUTHORITY_ACCEPTED'; END IF;
  IF identity.apply_journey_service_renewal(decision,updated,recipient,ARRAY[7]::smallint[],ARRAY[new_due],
      workbench_revision,review_expired_event) IS NOT NULL
  THEN RAISE EXCEPTION 'EXPIRED_RENEWAL_BRIDGE_AUTHORITY_ACCEPTED'; END IF;
  IF (identity.read_journey_workbench_renewals(review_project)->'data'->'tasks')
      IS DISTINCT FROM jsonb_build_array(jsonb_build_object('taskId',review_task,'ready',false))
  THEN RAISE EXCEPTION 'EXPIRED_RENEWAL_AUTHORITY_EXPOSED_READY_ACTION'; END IF;
  IF (SELECT task_status FROM service.tasks WHERE task_id=review_task) IS DISTINCT FROM 'IN_PROGRESS'
    OR (SELECT revision FROM service.workbench_settings WHERE service_project_id=review_project)
      IS DISTINCT FROM workbench_revision
    OR EXISTS (SELECT 1 FROM service.workbench_events WHERE event_id=review_expired_event)
  THEN RAISE EXCEPTION 'EXPIRED_RENEWAL_BRIDGE_NOT_ROLLED_BACK'; END IF;
  INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,
    purpose,data_class,status,granted_at,expires_at)
    VALUES(active_consent,home,subject,advisor_person,subject,'IDENTITY_CASE','IDENTITY_SENSITIVE',
      'ACTIVE',clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '1 hour');

  BEGIN
    INSERT INTO service.project_domains(project_domain_id,service_project_id,business_domain,created_by_principal_id)
      VALUES((base || 'b0')::uuid,review_project,'HEALTH',advisor_principal);
    IF identity.complete_journey_workbench_renewal(review_project,review_task,workbench_revision,
        updated,review_expired_event,NULL,ARRAY[]::smallint[],ARRAY[]::uuid[])->>'status' IS DISTINCT FROM 'DENY'
      OR identity.read_journey_workbench_renewals(review_project)->>'status' IS DISTINCT FROM 'DENY'
      OR EXISTS (SELECT 1 FROM identity.journey_date_revisions WHERE date_revision_id=updated)
    THEN RAISE EXCEPTION 'RENEWAL_COMMAND_ACCEPTED_MIXED_HEALTH_PROJECT'; END IF;
    RAISE SQLSTATE 'PJT03';
  EXCEPTION WHEN SQLSTATE 'PJT03' THEN NULL;
  END;

  -- Check the service bridge without an adapter pre-lock. Only this fixture
  -- transaction changes grant state; roll back the probe before the main run.
  BEGIN
    UPDATE consent.identity_journey_station_grants g SET withdrawn_at=clock_timestamp()
      WHERE g.identity_case_id=journey_case AND g.recipient_principal_id=recipient
        AND g.withdrawn_at IS NULL AND g.expires_at>clock_timestamp();
    IF NOT FOUND THEN RAISE EXCEPTION 'RENEWAL_STATION_FIXTURE_MISSING'; END IF;
    bridge_result := identity.apply_journey_service_renewal(decision,updated,recipient,ARRAY[7]::smallint[],ARRAY[new_due],
      workbench_revision,without_notice_event);
    IF bridge_result IS NOT NULL
      OR EXISTS (SELECT 1 FROM identity.journey_date_revisions WHERE date_revision_id=updated)
      OR EXISTS (SELECT 1 FROM identity.journey_station_reminders WHERE reminder_id=new_due)
      OR EXISTS (SELECT 1 FROM service.workbench_events WHERE event_id=without_notice_event)
      OR (SELECT task_status FROM service.tasks WHERE task_id=review_task) IS DISTINCT FROM 'IN_PROGRESS'
    THEN RAISE EXCEPTION 'WITHDRAWN_STATION_CONSENT_DID_NOT_BLOCK_ATOMIC_RENEWAL'; END IF;

    bridge_result := identity.apply_journey_service_renewal(decision,updated,NULL,ARRAY[]::smallint[],ARRAY[]::uuid[],
      workbench_revision,without_notice_event);
    IF bridge_result IS DISTINCT FROM updated
      OR NOT EXISTS (SELECT 1 FROM identity.journey_date_revisions WHERE date_revision_id=updated AND supersedes_id=prior)
      OR (SELECT task_status FROM service.tasks WHERE task_id=review_task) IS DISTINCT FROM 'COMPLETED'
      OR EXISTS (SELECT 1 FROM identity.journey_station_reminders WHERE date_revision_id=updated)
    THEN RAISE EXCEPTION 'RENEWAL_WITHOUT_STATION_REMINDERS_NOT_INDEPENDENT'; END IF;
    RAISE SQLSTATE 'PJT01';
  EXCEPTION WHEN SQLSTATE 'PJT01' THEN NULL;
  END;

  -- Both probes have the same subject and valid Advisor scope. Their official
  -- dates are independently writable, but neither is covered by this deal.
  FOREACH alternate_case_scope IN ARRAY ARRAY[journey_case,alternate_case] LOOP
    BEGIN
      IF alternate_case_scope=alternate_case THEN
        INSERT INTO identity.cases(identity_case_id,family_id,subject_person_id,case_kind,status)
          VALUES(alternate_case,home,subject,'SYNTHETIC_INDEPENDENT_IDENTITY_CASE','UNDER_REVIEW');
        INSERT INTO casework.cases(case_id,family_id,subject_person_id,title,status,resource_kind,resource_id)
          VALUES(alternate_casework,home,subject,'Synthetic independent identity review','OPEN','IDENTITY_CASE',alternate_case);
        INSERT INTO casework.advisor_assignments(assignment_id,case_id,advisor_person_id,valid_from,valid_until)
          VALUES(alternate_assignment,alternate_casework,advisor_person,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour');
      END IF;
      INSERT INTO identity.journey_episodes(episode_id,identity_case_id,started_on,recorded_by)
        VALUES(alternate_episode,alternate_case_scope,today_hk-30,advisor_principal);
      INSERT INTO identity.journey_date_revisions(date_revision_id,identity_case_id,episode_id,date_kind,date_basis,
          target_on,verification,document_id,verified_by,recorded_by)
        VALUES(alternate_prior,alternate_case_scope,alternate_episode,'STAY_EXPIRY','CASE_APPROVAL',
          today_hk+1,'VERIFIED',doc,advisor_principal,advisor_principal);
      INSERT INTO identity.external_facts(fact_id,identity_case_id,fact_kind,source_name,external_reference,observed_at)
        VALUES(alternate_decision,alternate_case_scope,'DECISION','Synthetic fixture','synthetic-independent-scope',clock_timestamp());
      INSERT INTO service.tasks(task_id,service_project_id,task_type,task_title,task_status,priority,
          assigned_principal_id,created_by_principal_id,updated_by_principal_id)
        SELECT alternate_task,service_project_id,task_type,'Synthetic alternate review',task_status,priority,
          assigned_principal_id,advisor_principal,advisor_principal
        FROM service.tasks WHERE task_id=review_task;
      INSERT INTO service.workbench_task_scope(task_id,subject_person_id,audience) VALUES(alternate_task,subject,'STAFF');
      INSERT INTO identity.journey_renewal_attestations(decision_id,prior_revision_id,document_version_id,verified_target_on,verified_by,review_task_id)
        VALUES(alternate_decision,alternate_prior,doc_version,expected_target,advisor_principal,alternate_task);
      IF NOT coalesce((identity.read_journey_workbench_renewals(review_project)->'data'->'tasks')
        @> jsonb_build_array(jsonb_build_object('taskId',alternate_task,'ready',false)),false)
      THEN RAISE EXCEPTION 'RENEWAL_REVIEW_EXPOSED_OTHER_CASE_OR_EPISODE'; END IF;
      bridge_result := identity.apply_journey_service_renewal(alternate_decision,updated,NULL,ARRAY[]::smallint[],ARRAY[]::uuid[],
        workbench_revision,alternate_review_event);
      IF bridge_result IS NOT NULL
        OR (SELECT task_status FROM service.tasks WHERE task_id=alternate_task) IS DISTINCT FROM 'IN_PROGRESS'
        OR EXISTS (SELECT 1 FROM service.workbench_events WHERE event_id=alternate_review_event)
        OR EXISTS (SELECT 1 FROM identity.journey_date_revisions WHERE date_revision_id=updated)
      THEN RAISE EXCEPTION 'RENEWAL_ACCEPTED_OTHER_CASE_OR_EPISODE'; END IF;
      IF identity.apply_journey_renewal(alternate_decision,updated,NULL,ARRAY[]::smallint[],ARRAY[]::uuid[],alternate_task)
        IS DISTINCT FROM updated
      THEN RAISE EXCEPTION 'ALTERNATE_RENEWAL_FIXTURE_LACKS_INDEPENDENT_AUTHORITY'; END IF;
      RAISE SQLSTATE 'PJT02';
    EXCEPTION WHEN SQLSTATE 'PJT02' THEN NULL;
    END;
  END LOOP;

  IF identity.apply_journey_renewal(spare,updated,recipient,ARRAY[7]::smallint[],ARRAY[new_due]) IS NOT NULL
    OR identity.apply_journey_renewal(invalid_receipt,updated,recipient,ARRAY[7]::smallint[],ARRAY[new_due]) IS NOT NULL
    OR identity.apply_journey_renewal(wrong_document_decision,updated,recipient,ARRAY[7]::smallint[],ARRAY[new_due]) IS NOT NULL
    OR identity.apply_journey_renewal(decision,updated,advisor_principal,ARRAY[7]::smallint[],ARRAY[new_due],review_task) IS NOT NULL
    OR identity.apply_journey_renewal(decision,updated,NULL,ARRAY[]::smallint[],ARRAY[]::uuid[]) IS NOT NULL
  THEN RAISE EXCEPTION 'RENEWAL_ACCEPTED_UNVERIFIED_OR_WRONG_SCOPE'; END IF;
  IF NOT EXISTS (SELECT 1 FROM identity.list_journey_stay_timeline(home,journey_case,recipient,10)
    WHERE record_id = prior AND is_current AND valid_until = original_target)
  THEN RAISE EXCEPTION 'RENEWAL_TIMELINE_PRIOR_NOT_CURRENT'; END IF;
  -- A reminder-id collision must preserve the old lease and Workbench state.
  -- Keep the fixture alive if the canonical unique violation reaches it.
  BEGIN
    bridge_result := identity.apply_journey_service_renewal(decision,updated,recipient,
      ARRAY[365,7,1]::smallint[],ARRAY[already_late,old_delivered,new_later],workbench_revision,review_collision_event);
    IF bridge_result IS NOT NULL THEN RAISE EXCEPTION 'RENEWAL_BRIDGE_COLLISION_ACCEPTED'; END IF;
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM identity.journey_date_revisions WHERE date_revision_id=updated)
    OR EXISTS (SELECT 1 FROM service.workbench_events WHERE event_id=review_collision_event)
    OR (SELECT task_status FROM service.tasks WHERE task_id=review_task) IS DISTINCT FROM 'IN_PROGRESS'
    OR NOT EXISTS (SELECT 1 FROM identity.journey_station_reminders WHERE reminder_id=old_pending AND claim_token=past_token)
  THEN RAISE EXCEPTION 'RENEWAL_BRIDGE_COLLISION_NOT_ATOMIC'; END IF;

  -- The stale-workbench and positive bridge are deliberately run by the
  -- isolated renewal LOGIN in verify-timeline.mjs.  Bootstrap only seeds
  -- evidence and performs the fixture's negative/rollback probes.
  PERFORM auth.clear_context();
END
$test$;
-- Persist into the disposable database so HTTP and Chromium read the result.
COMMIT;

-- RENEWAL_COMMITTED_CHECKS
-- Check the standalone command with a valid adviser context after the
-- dedicated transaction commits. Then inspect its persisted effects.
BEGIN;
DO $verify_stage$
DECLARE
  base constant text := '01910000-0000-7000-8100-0000000000';
  home uuid := (base || '01')::uuid;
  recipient uuid := (base || '03')::uuid;
  prior uuid := (base || '49')::uuid;
  updated uuid := (base || '50')::uuid;
  decision uuid := (base || '51')::uuid;
  spare uuid := (base || '60')::uuid;
  stale_decision uuid := (base || '54')::uuid;
  old_pending uuid := (base || '56')::uuid;
  new_due uuid := (base || '57')::uuid;
  new_later uuid := (base || '58')::uuid;
  already_late uuid := (base || '59')::uuid;
  review_task uuid := '01910000-0000-7000-8100-000000000115';
  review_project uuid;
  advisor_principal uuid := (base || '41')::uuid;
  advisor_person uuid := (base || '40')::uuid;
  advisor_ticket uuid;
BEGIN
  advisor_ticket := auth.issue_context_ticket(advisor_principal,advisor_person,home,'ADVISOR',
    clock_timestamp()+interval '45 seconds',gen_random_uuid(),advisor_principal);
  PERFORM auth.redeem_context_ticket(advisor_ticket,advisor_principal);
  IF identity.apply_journey_renewal(decision,spare,recipient,ARRAY[7]::smallint[],ARRAY[already_late]) IS NOT NULL
    OR identity.apply_journey_renewal(stale_decision,spare,recipient,ARRAY[7]::smallint[],ARRAY[already_late]) IS NOT NULL
  THEN RAISE EXCEPTION 'RENEWAL_STANDALONE_ACCEPTED_BOUND_OR_SUPERSEDED_DECISION'; END IF;
  PERFORM auth.clear_context();

  SELECT service_project_id INTO STRICT review_project FROM service.tasks WHERE task_id=review_task;
  IF (SELECT count(*) FROM identity.journey_station_reminders WHERE date_revision_id=updated) <> 2
    OR NOT EXISTS (SELECT 1 FROM identity.journey_date_revisions r
      JOIN identity.journey_renewal_attestations a ON a.decision_id=r.official_fact_id
      WHERE r.date_revision_id=updated AND r.target_on=a.verified_target_on
        AND r.supersedes_id=prior AND r.official_fact_id=decision AND r.verified_by=advisor_principal)
    OR NOT EXISTS (SELECT 1 FROM identity.journey_station_reminders WHERE reminder_id = old_pending
      AND state = 'CANCELED' AND claim_token IS NULL AND retry_not_before IS NULL)
    OR (SELECT count(*) FROM service.workbench_events WHERE service_project_id=review_project
      AND command_kind='TASK_STATUS' AND result->>'toStatus'='COMPLETED') <> 1
    OR (SELECT count(*) FROM service.task_events WHERE task_id=review_task
      AND event_kind='STATUS_CHANGED' AND to_status='COMPLETED'
      AND reason_code='IDENTITY_RENEWAL_RESULT_VERIFIED') <> 1
  THEN RAISE EXCEPTION 'RENEWAL_HISTORY_OR_REPLAY_INVALID'; END IF;
  IF (SELECT count(*) FROM audit.access_events a WHERE a.resource_id = updated
      AND a.resource_kind = 'IDENTITY_JOURNEY_RENEWAL'
      AND a.principal_id = advisor_principal AND a.family_id = home AND a.decision = 'ALLOW') <> 1
  THEN RAISE EXCEPTION 'RENEWAL_AUDIT_MISSING_OR_DUPLICATE'; END IF;
  IF NOT EXISTS (SELECT 1 FROM identity.journey_station_reminders
      WHERE reminder_id = new_due AND date_revision_id=updated AND state='PENDING'
        AND claim_token IS NULL AND retry_not_before IS NULL)
    OR NOT EXISTS (SELECT 1 FROM identity.journey_station_reminders
      WHERE reminder_id = new_later AND date_revision_id=updated AND state='PENDING'
        AND claim_token IS NULL AND retry_not_before IS NULL)
  THEN RAISE EXCEPTION 'RENEWAL_NEXT_CYCLE_NOT_DELIVERABLE'; END IF;
  RAISE NOTICE 'PASS same-family verified renewal, Workbench completion, rollback, old receipt and next-cycle reminders % %', new_due, new_later;
END
$verify_stage$;
COMMIT;
