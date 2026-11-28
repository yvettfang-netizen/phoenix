-- Rollback-only guard tests run after the separate evidence LOGIN writes
-- the actual attestation. Bootstrap is used only to perturb fixture state.
BEGIN;
DO $guards$
DECLARE
  base constant text := '01910000-0000-7000-8100-0000000000';
  home uuid := (base || '01')::uuid;
  recipient uuid := (base || '03')::uuid;
  journey_case uuid := (base || '05')::uuid;
  old_delivered uuid := (base || '09')::uuid;
  advisor_person uuid := (base || '40')::uuid;
  advisor_principal uuid := (base || '41')::uuid;
  doc_version uuid := (base || '46')::uuid;
  prior uuid := (base || '49')::uuid;
  updated uuid := (base || '50')::uuid;
  decision uuid := (base || '51')::uuid;
  old_pending uuid := (base || '56')::uuid;
  new_due uuid := (base || '57')::uuid;
  new_later uuid := (base || '58')::uuid;
  already_late uuid := (base || '59')::uuid;
  active_consent uuid := (base || '62')::uuid;
  review_task uuid := '01910000-0000-7000-8100-000000000115';
  review_collision_event uuid := '01910000-0000-7000-8100-000000000152';
  review_expired_event uuid := '01910000-0000-7000-8100-000000000155';
  without_notice_event uuid := (base || 'a7')::uuid;
  bridge_result uuid;
  reviewed_target date;
  review_project uuid;
  workbench_revision integer;
  past_token uuid;
BEGIN
  IF current_database() <> 'phoenix_identity_journey_synthetic_ci'
    THEN RAISE EXCEPTION 'SYNTHETIC_RENEWAL_FIXTURE_REQUIRED'; END IF;
  SELECT t.service_project_id,w.revision,a.verified_target_on INTO STRICT review_project,workbench_revision,reviewed_target
    FROM service.tasks t JOIN service.workbench_settings w USING (service_project_id)
    JOIN identity.journey_renewal_attestations a ON a.review_task_id=t.task_id
    WHERE t.task_id=review_task AND a.decision_id=decision;
  SELECT claim_token INTO STRICT past_token FROM identity.journey_station_reminders WHERE reminder_id=old_pending;
  PERFORM auth.redeem_context_ticket(auth.issue_context_ticket(advisor_principal,advisor_person,home,'ADVISOR',
    clock_timestamp()+interval '45 seconds',gen_random_uuid(),advisor_principal),advisor_principal);

  BEGIN
    UPDATE consent.grants SET status='EXPIRED' WHERE consent_id=active_consent;
    IF NOT FOUND THEN RAISE EXCEPTION 'RENEWAL_CONSENT_FIXTURE_MISSING'; END IF;
    IF identity.record_journey_renewal_evidence(review_project,review_task,workbench_revision,
        prior,decision,doc_version,reviewed_target)->>'status' IS DISTINCT FROM 'DENY'
      OR identity.complete_journey_workbench_renewal(review_project,review_task,workbench_revision,
        updated,review_expired_event,recipient,ARRAY[7]::smallint[],ARRAY[new_due])->>'status' IS DISTINCT FROM 'DENY'
      OR (identity.read_journey_workbench_renewals(review_project)->'data'->'tasks')
        IS DISTINCT FROM jsonb_build_array(jsonb_build_object('taskId',review_task,'ready',false))
      OR EXISTS (SELECT 1 FROM identity.journey_date_revisions WHERE date_revision_id=updated)
      OR EXISTS (SELECT 1 FROM service.workbench_events WHERE event_id=review_expired_event)
    THEN RAISE EXCEPTION 'EXPIRED_RENEWAL_AUTHORITY_ACCEPTED'; END IF;
    RAISE SQLSTATE 'PJT04';
  EXCEPTION WHEN SQLSTATE 'PJT04' THEN NULL;
  END;
  IF identity.apply_journey_renewal(decision,updated,advisor_principal,ARRAY[7]::smallint[],ARRAY[new_due],review_task) IS NOT NULL
    OR identity.apply_journey_renewal(decision,updated,NULL,ARRAY[]::smallint[],ARRAY[]::uuid[]) IS NOT NULL
  THEN RAISE EXCEPTION 'RENEWAL_ACCEPTED_UNVERIFIED_OR_WRONG_SCOPE'; END IF;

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

  PERFORM auth.clear_context();
END
$guards$;
ROLLBACK;
