-- Isolated integration with the existing Service Project Workbench.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^phoenix_identity_journey_synthetic_[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'IDENTITY_JOURNEY_SYNTHETIC_DATABASE_REQUIRED';
  END IF;
END
$guard$;

-- Create the existing STAFF-visible Workbench action and mark its purpose in
-- the same transaction, before it can be completed by a generic task writer.
CREATE FUNCTION identity.create_journey_renewal_review_task(
  p_project uuid, p_task uuid, p_revision integer, p_title text, p_event uuid
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog
AS $fn$
DECLARE
  subject uuid;
  result jsonb;
BEGIN
  IF auth.current_channel() IS DISTINCT FROM 'ADVISOR' OR auth.write_context_is_live() IS NOT TRUE
    OR core.is_uuid_v7(p_task) IS NOT TRUE OR core.is_uuid_v7(p_event) IS NOT TRUE
    OR service.workbench_writer(p_project) IS NOT TRUE
  THEN RETURN jsonb_build_object('status','DENY'); END IF;

  SELECT c.subject_person_id INTO subject FROM service.projects p
    JOIN identity.journey_crm_service_links origin ON origin.deal_id=p.deal_id
    JOIN crm.consultations c ON c.consultation_id=origin.consultation_id
      AND c.client_id=p.client_id AND c.family_id=p.family_id
    WHERE p.service_project_id=p_project AND p.primary_domain='IDENTITY' AND p.family_id=auth.current_family_id();
  IF NOT FOUND THEN RETURN jsonb_build_object('status','DENY'); END IF;

  result := service.workbench_command(p_project,'TASK_CREATE',jsonb_build_object(
    'revision',p_revision,'id',p_task,'subjectId',subject,'title',p_title,'priority','MEDIUM',
    'assignee',auth.current_principal_id(),'audience','STAFF'),
    'identity-renewal-review-' || encode(sha256(uuid_send(p_task)), 'hex'),p_event);
  IF result->>'status' = 'ALLOW' THEN
    IF (result->>'replayed')::boolean THEN
      PERFORM 1 FROM service.tasks
        WHERE task_id=p_task AND service_project_id=p_project AND task_type='IDENTITY_RENEWAL_RESULT_REVIEW';
    ELSE
      UPDATE service.tasks SET task_type='IDENTITY_RENEWAL_RESULT_REVIEW'
        WHERE task_id=p_task AND service_project_id=p_project AND task_type='WORKBENCH_ACTION' AND task_status='PENDING';
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'IDENTITY_RENEWAL_TASK_NOT_CREATED'; END IF;
  END IF;
  RETURN result;
END
$fn$;

CREATE FUNCTION identity.guard_journey_renewal_review_completion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $fn$
DECLARE
  linked_decision uuid;
BEGIN
  SELECT a.decision_id INTO linked_decision FROM identity.journey_renewal_attestations a
    WHERE a.review_task_id=OLD.task_id;
  IF OLD.task_type <> 'IDENTITY_RENEWAL_RESULT_REVIEW' AND linked_decision IS NULL THEN RETURN NEW; END IF;

  IF NEW.task_type IS DISTINCT FROM OLD.task_type OR NEW.service_project_id IS DISTINCT FROM OLD.service_project_id THEN
    RAISE EXCEPTION 'IDENTITY_RENEWAL_TASK_SCOPE_IMMUTABLE' USING ERRCODE='42501';
  END IF;
  IF NEW.task_status='COMPLETED' AND OLD.task_status<>'COMPLETED' AND (
    auth.current_channel() IS DISTINCT FROM 'ADVISOR' OR auth.write_context_is_live() IS NOT TRUE
    OR NOT EXISTS (
      SELECT FROM identity.journey_renewal_attestations a
      JOIN identity.journey_date_revisions r ON r.official_fact_id=a.decision_id
        AND r.supersedes_id=a.prior_revision_id AND r.date_kind='STAY_EXPIRY'
        AND r.date_basis='CASE_APPROVAL' AND r.verification='VERIFIED'
        AND r.target_on=a.verified_target_on AND r.verified_by=a.verified_by
      JOIN docs.document_versions v ON v.version_id=a.document_version_id AND v.document_id=r.document_id
      WHERE a.decision_id=linked_decision AND a.verified_by=auth.current_principal_id()
        AND a.verified_by=OLD.assigned_principal_id
    )
  ) THEN RAISE EXCEPTION 'IDENTITY_RENEWAL_REQUIRES_APPLIED_RESULT' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER journey_renewal_review_completion BEFORE UPDATE OF task_status,task_type,service_project_id ON service.tasks
  FOR EACH ROW EXECUTE FUNCTION identity.guard_journey_renewal_review_completion();

-- Invoker rights. The private adapter must hold the result-write authority.
CREATE FUNCTION identity.apply_journey_service_renewal(
  p_decision uuid, p_revision uuid, p_recipient uuid, p_offsets smallint[],
  p_reminder_ids uuid[], p_workbench_revision integer, p_event uuid
) RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
DECLARE
  review_task uuid;
  review_project uuid;
  renewal_case uuid;
  renewal_episode uuid;
  renewal_subject uuid;
  review_status text;
  existing_revision uuid;
  action_key text;
  action_result jsonb;
  applied_revision uuid;
  reminder_grant_until timestamptz;
BEGIN
  IF auth.current_channel() IS DISTINCT FROM 'ADVISOR' OR auth.write_context_is_live() IS NOT TRUE
    OR core.is_uuid_v7(p_revision) IS NOT TRUE OR core.is_uuid_v7(p_event) IS NOT TRUE
    OR p_workbench_revision IS NULL OR p_workbench_revision < 1
  THEN RETURN NULL; END IF;

  SELECT a.review_task_id, t.service_project_id, c.identity_case_id, r.episode_id, c.subject_person_id
    INTO review_task, review_project, renewal_case, renewal_episode, renewal_subject
    FROM identity.journey_renewal_attestations a
    JOIN identity.journey_date_revisions r ON r.date_revision_id = a.prior_revision_id
    JOIN identity.cases c ON c.identity_case_id = r.identity_case_id
    JOIN service.tasks t ON t.task_id = a.review_task_id
    WHERE a.decision_id = p_decision AND a.verified_by = auth.current_principal_id()
      AND c.family_id = auth.current_family_id()
    FOR SHARE OF a, c;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Preserve Workbench's lock ordering and keep commercial changes out of the
  -- transaction between the explicit opening check and result review.
  action_key := 'identity-renewal-' || encode(sha256(uuid_send(p_decision)), 'hex');
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.current_principal_id()::text || ':' || action_key, 0));
  PERFORM 1 FROM service.projects p
    WHERE p.service_project_id = review_project AND p.family_id = auth.current_family_id()
      AND p.primary_domain = 'IDENTITY' AND p.project_status = 'ACTIVE' AND p.deal_id IS NOT NULL
    FOR UPDATE;
  IF NOT FOUND OR service.workbench_opened(review_project) IS NOT TRUE
    OR service.workbench_writer(review_project) IS NOT TRUE
    OR EXISTS (SELECT 1 FROM service.project_domains x
      WHERE x.service_project_id=review_project AND x.business_domain='HEALTH')
  THEN RETURN NULL; END IF;
  -- The original notice identifies the serviced case and episode. Existing
  -- commercial delivery does not depend on the current sales-consultation grant.
  PERFORM 1 FROM service.projects project
    JOIN identity.journey_crm_service_links origin ON origin.deal_id=project.deal_id
    JOIN crm.consultations c ON c.consultation_id=origin.consultation_id
    JOIN crm.lead_events e ON e.lead_event_id=origin.lead_event_id AND e.lead_id=c.lead_id
    JOIN identity.journey_crm_handoffs handoff ON handoff.lead_event_id=e.lead_event_id
    JOIN consent.identity_journey_crm_intents intent ON intent.consent_id=handoff.consent_id
      AND intent.lead_id=e.lead_id AND intent.verified_link_id=origin.verified_link_id
    JOIN identity.journey_station_notices notice ON notice.reminder_id=intent.notice_id
    JOIN identity.journey_station_reminders reminder ON reminder.reminder_id=notice.reminder_id
    WHERE project.service_project_id=review_project AND c.family_id=project.family_id
      AND c.client_id=project.client_id AND c.subject_person_id=renewal_subject
      AND e.need_subject_person_id=renewal_subject
      AND reminder.identity_case_id=renewal_case AND reminder.episode_id=renewal_episode
    FOR SHARE OF origin, c;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM service.workbench_settings WHERE service_project_id = review_project FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  PERFORM 1 FROM service.project_subjects s JOIN core.family_memberships m
    ON m.family_id = s.family_id AND m.person_id = s.subject_person_id
    WHERE s.service_project_id = review_project AND s.family_id = auth.current_family_id()
      AND s.subject_person_id = renewal_subject AND s.data_scope = 'IDENTITY'
      AND s.status = 'ACTIVE' AND s.valid_from <= clock_timestamp()
      AND (s.valid_until IS NULL OR s.valid_until > clock_timestamp())
      AND m.valid_from <= clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
    FOR SHARE OF s, m;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM service.project_assignments a
    WHERE a.service_project_id = review_project AND a.principal_id = auth.current_principal_id()
      AND a.assignment_role IN ('PROJECT_OWNER','PROJECT_MANAGER','SPECIALIST','COORDINATOR')
      AND a.status = 'ACTIVE' AND a.valid_from <= clock_timestamp()
      AND (a.valid_until IS NULL OR a.valid_until > clock_timestamp())
    FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT t.task_status INTO review_status
    FROM service.tasks t JOIN service.workbench_task_scope s USING (task_id)
    WHERE t.task_id = review_task AND t.service_project_id = review_project
      AND t.task_type IN ('IDENTITY_RENEWAL_RESULT_REVIEW','WORKBENCH_ACTION')
      AND t.assigned_principal_id = auth.current_principal_id()
      AND s.subject_person_id = renewal_subject AND s.audience = 'STAFF'
      AND t.task_status IN ('IN_PROGRESS','COMPLETED')
    FOR UPDATE OF t FOR SHARE OF s;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT r.date_revision_id INTO existing_revision FROM identity.journey_date_revisions r
    WHERE r.official_fact_id = p_decision AND r.date_kind = 'STAY_EXPIRY';
  IF (existing_revision IS NOT NULL) IS DISTINCT FROM (review_status = 'COMPLETED')
    THEN RETURN NULL; END IF;
  IF existing_revision IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM service.workbench_events w JOIN service.task_events e ON e.task_event_id = w.event_id
    WHERE w.service_project_id = review_project AND w.subject_person_id = renewal_subject
      AND w.actor_principal_id = auth.current_principal_id() AND w.idempotency_key = action_key
      AND w.command_kind = 'TASK_STATUS' AND e.task_id = review_task
      AND e.to_status = 'COMPLETED' AND e.reason_code = 'IDENTITY_RENEWAL_RESULT_VERIFIED'
  ) THEN RETURN NULL; END IF;

  IF existing_revision IS NULL AND p_recipient IS NOT NULL THEN
    reminder_grant_until := identity.lock_journey_station_authorization(
      auth.current_family_id(), renewal_case, p_recipient);
    IF reminder_grant_until IS NULL THEN RETURN NULL; END IF;
  END IF;

  BEGIN
    -- The guarded Workbench transition observes the verified result created
    -- in this subtransaction. Any Workbench refusal rolls that write back.
    applied_revision := identity.apply_journey_renewal(
      p_decision, p_revision, p_recipient, p_offsets, p_reminder_ids, review_task);
    IF applied_revision IS DISTINCT FROM coalesce(existing_revision, p_revision)
      THEN RAISE EXCEPTION USING ERRCODE = 'PJI01'; END IF;
    action_result := service.workbench_command(review_project, 'TASK_STATUS', jsonb_build_object(
      'revision', p_workbench_revision, 'id', review_task, 'status', 'COMPLETED',
      'reason', 'IDENTITY_RENEWAL_RESULT_VERIFIED'
    ), action_key, p_event);
    IF action_result->>'status' IS DISTINCT FROM 'ALLOW'
      OR (action_result->>'replayed')::boolean IS DISTINCT FROM (existing_revision IS NOT NULL)
      OR (reminder_grant_until IS NOT NULL AND reminder_grant_until <= clock_timestamp())
      THEN RAISE EXCEPTION USING ERRCODE = 'PJI01'; END IF;
    RETURN applied_revision;
  EXCEPTION WHEN SQLSTATE 'PJI01' THEN
    -- Both the result write and Workbench completion are atomic.
    RETURN NULL;
  END;
END
$fn$;

-- The Workbench command selects only its task and revision. The decision and
-- accepted date are resolved from the trusted attestation, not HTTP input.
CREATE FUNCTION identity.complete_journey_workbench_renewal(
  p_project uuid, p_task uuid, p_workbench_revision integer, p_result_revision uuid,
  p_event uuid, p_recipient uuid, p_offsets smallint[], p_job_ids uuid[]
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog
AS $fn$
DECLARE
  decision uuid;
  receipt record;
BEGIN
  IF auth.current_channel() IS DISTINCT FROM 'ADVISOR' OR auth.write_context_is_live() IS NOT TRUE
    OR p_workbench_revision IS NULL OR p_workbench_revision < 1
  THEN RETURN jsonb_build_object('status','DENY'); END IF;

  SELECT a.decision_id INTO decision FROM identity.journey_renewal_attestations a
    JOIN service.tasks t ON t.task_id=a.review_task_id
    WHERE t.task_id=p_task AND t.service_project_id=p_project AND t.task_type='IDENTITY_RENEWAL_RESULT_REVIEW'
      AND t.assigned_principal_id=auth.current_principal_id() AND a.verified_by=auth.current_principal_id();
  IF NOT FOUND THEN RETURN jsonb_build_object('status','DENY'); END IF;

  IF identity.apply_journey_service_renewal(decision,p_result_revision,p_recipient,p_offsets,p_job_ids,
      p_workbench_revision,p_event) IS NULL THEN
    RETURN jsonb_build_object('status', CASE WHEN EXISTS (SELECT 1 FROM service.workbench_settings w
      WHERE w.service_project_id=p_project AND w.revision<>p_workbench_revision)
      THEN 'CONFLICT' ELSE 'DENY' END);
  END IF;

  SELECT w.event_id, w.result->'revision' AS revision INTO STRICT receipt
    FROM service.workbench_events w JOIN service.task_events e ON e.task_event_id=w.event_id
    WHERE w.service_project_id=p_project AND w.actor_principal_id=auth.current_principal_id()
      AND w.idempotency_key='identity-renewal-' || encode(sha256(uuid_send(decision)), 'hex')
      AND w.command_kind='TASK_STATUS' AND e.task_id=p_task
      AND e.to_status='COMPLETED' AND e.reason_code='IDENTITY_RENEWAL_RESULT_VERIFIED';
  RETURN jsonb_build_object('status','ALLOW','replayed',receipt.event_id<>p_event,
    'result',jsonb_build_object('taskId',p_task,'eventId',receipt.event_id,'revision',receipt.revision));
END
$fn$;

-- Minimal, read-only staff projection. The write still locks the same task,
-- evidence and authority in its own transaction before making any changes.
CREATE FUNCTION identity.read_journey_workbench_renewals(p_project uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog
AS $fn$
DECLARE
  revision integer;
  tasks jsonb;
BEGIN
  IF auth.current_channel() IS DISTINCT FROM 'ADVISOR' OR auth.write_context_is_live() IS NOT TRUE
  THEN RETURN jsonb_build_object('status','DENY'); END IF;

  SELECT w.revision INTO revision FROM service.projects p JOIN service.workbench_settings w USING (service_project_id)
    WHERE p.service_project_id=p_project AND p.family_id=auth.current_family_id()
      AND p.primary_domain='IDENTITY' AND p.project_status='ACTIVE'
      AND service.workbench_writer(p_project) AND service.workbench_opened(p_project)
      AND NOT EXISTS (SELECT 1 FROM service.project_domains x
        WHERE x.service_project_id=p_project AND x.business_domain='HEALTH');
  IF NOT FOUND THEN RETURN jsonb_build_object('status','DENY'); END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('taskId',t.task_id,'ready',
    t.task_status='IN_PROGRESS' AND EXISTS (
      SELECT 1 FROM identity.journey_renewal_attestations a
      JOIN identity.journey_date_revisions r ON r.date_revision_id=a.prior_revision_id
      JOIN identity.journey_episodes episode ON episode.episode_id=r.episode_id
        AND episode.identity_case_id=r.identity_case_id AND episode.ended_before IS NULL
      JOIN identity.cases c ON c.identity_case_id=r.identity_case_id
      JOIN identity.external_facts f ON f.fact_id=a.decision_id AND f.identity_case_id=c.identity_case_id
      JOIN docs.document_versions v ON v.version_id=a.document_version_id
      JOIN docs.documents d ON d.document_id=v.document_id AND d.family_id=c.family_id
        AND d.subject_person_id=c.subject_person_id AND d.data_class='IDENTITY_SENSITIVE'
      JOIN service.project_subjects s ON s.service_project_id=p_project AND s.family_id=c.family_id
        AND s.subject_person_id=c.subject_person_id AND s.data_scope='IDENTITY'
      JOIN core.family_memberships m ON m.family_id=c.family_id AND m.person_id=c.subject_person_id
      JOIN service.projects project ON project.service_project_id=p_project
      JOIN identity.journey_crm_service_links origin ON origin.deal_id=project.deal_id
      JOIN crm.consultations cc ON cc.consultation_id=origin.consultation_id AND cc.client_id=project.client_id
        AND cc.family_id=c.family_id AND cc.subject_person_id=c.subject_person_id
      JOIN crm.lead_events need ON need.lead_event_id=origin.lead_event_id AND need.lead_id=cc.lead_id
        AND need.need_subject_person_id=c.subject_person_id
      JOIN identity.journey_crm_handoffs handoff ON handoff.lead_event_id=origin.lead_event_id
      JOIN consent.identity_journey_crm_intents intent ON intent.consent_id=handoff.consent_id
        AND intent.lead_id=cc.lead_id AND intent.verified_link_id=origin.verified_link_id
      JOIN identity.journey_station_notices notice ON notice.reminder_id=intent.notice_id
      JOIN identity.journey_station_reminders reminder ON reminder.reminder_id=notice.reminder_id
        AND reminder.identity_case_id=c.identity_case_id AND reminder.episode_id=r.episode_id
      WHERE a.review_task_id=t.task_id AND a.verified_by=auth.current_principal_id()
        AND a.verified_at<=clock_timestamp() AND f.fact_kind='DECISION' AND f.observed_at<=a.verified_at
        AND d.withdrawn_at IS NULL AND d.retention_until>clock_timestamp() AND v.created_at<=a.verified_at
        AND r.date_kind='STAY_EXPIRY' AND r.date_basis='CASE_APPROVAL' AND r.verification='VERIFIED'
        AND a.verified_target_on>r.target_on AND scope.subject_person_id=c.subject_person_id
        AND s.status='ACTIVE' AND s.valid_from<=clock_timestamp() AND (s.valid_until IS NULL OR s.valid_until>clock_timestamp())
        AND m.valid_from<=clock_timestamp() AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
        AND identity.can_record_official_fact(c.identity_case_id,c.subject_person_id)
        AND NOT EXISTS (SELECT 1 FROM identity.journey_date_revisions newer
          WHERE newer.supersedes_id=r.date_revision_id OR (newer.official_fact_id=a.decision_id AND newer.date_kind='STAY_EXPIRY'))
        AND NOT EXISTS (SELECT 1 FROM identity.journey_date_revisions head
          WHERE head.identity_case_id=c.identity_case_id AND head.episode_id=r.episode_id
            AND head.date_kind='STAY_EXPIRY' AND head.verification='VERIFIED' AND head.date_revision_id<>r.date_revision_id
            AND NOT EXISTS (SELECT 1 FROM identity.journey_date_revisions successor WHERE successor.supersedes_id=head.date_revision_id))
    )) ORDER BY t.task_id), '[]'::jsonb) INTO tasks
  FROM service.tasks t JOIN service.workbench_task_scope scope USING (task_id)
  WHERE t.service_project_id=p_project AND t.task_type='IDENTITY_RENEWAL_RESULT_REVIEW'
    AND t.assigned_principal_id=auth.current_principal_id() AND scope.audience='STAFF';

  RETURN jsonb_build_object('status','ALLOW','data',jsonb_build_object(
    'schemaVersion','workbench-renewal-review.v1','projectId',p_project,'revision',revision,'tasks',tasks));
END
$fn$;

REVOKE ALL ON FUNCTION identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid),
  identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid),
  identity.complete_journey_workbench_renewal(uuid,uuid,integer,uuid,uuid,uuid,smallint[],uuid[]),
  identity.read_journey_workbench_renewals(uuid),
  identity.guard_journey_renewal_review_completion()
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader, phoenix_canonical_service_workbench;
COMMIT;
