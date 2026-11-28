-- Isolated handoff from a completed Identity renewal service to the existing CRM.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^phoenix_identity_journey_synthetic_[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'IDENTITY_JOURNEY_SYNTHETIC_DATABASE_REQUIRED';
  END IF;
END
$guard$;

-- Read the least service metadata needed to verify an existing completion.
-- The conversion LOGIN still has no table access or native scheduler privilege.
GRANT USAGE ON SCHEMA core, service TO phoenix_identity_journey_crm_conversion_executor;
GRANT EXECUTE ON FUNCTION auth.current_principal_id(), core.is_uuid_v7(uuid), service.workbench_opened(uuid),
  service.workbench_can_read(uuid), service.workbench_subject(uuid,uuid), service.workbench_staff(uuid,boolean),
  service.workbench_task_visible(uuid,uuid,text),
  crm.schedule_follow_up(uuid,text,uuid,uuid,uuid,text,uuid,timestamptz)
  TO phoenix_identity_journey_crm_conversion_executor;
GRANT SELECT (owner_principal_id,deal_status) ON crm.deals TO phoenix_identity_journey_crm_conversion_executor;
GRANT SELECT (principal_id,assignment_role,status,valid_from,valid_until)
  ON crm.sales_assignments TO phoenix_identity_journey_crm_conversion_executor;
GRANT SELECT (service_project_id,deal_id,client_id,family_id,primary_domain,project_status), UPDATE (service_project_id)
  ON service.projects TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_project_scope ON service.projects FOR ALL
  TO phoenix_identity_journey_crm_conversion_executor
  USING (crm.is_crm_service() AND family_id=auth.current_family_id() AND primary_domain='IDENTITY'
    AND EXISTS (SELECT 1 FROM crm.deals d WHERE d.deal_id=projects.deal_id AND d.client_id=projects.client_id))
  WITH CHECK (false);
GRANT SELECT (service_project_id,business_domain) ON service.project_domains TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_project_domain_scope ON service.project_domains FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id=project_domains.service_project_id));
GRANT SELECT (service_project_id,family_id,subject_person_id,data_scope,status,valid_from,valid_until), UPDATE (service_project_id)
  ON service.project_subjects TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_project_subject_scope ON service.project_subjects FOR ALL
  TO phoenix_identity_journey_crm_conversion_executor
  USING (data_scope='IDENTITY' AND EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id=project_subjects.service_project_id))
  WITH CHECK (false);
GRANT SELECT (service_project_id,principal_id,assignment_role,status,valid_from,valid_until), UPDATE (service_project_id)
  ON service.project_assignments TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_project_assignment_scope ON service.project_assignments FOR ALL
  TO phoenix_identity_journey_crm_conversion_executor
  USING (EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id=project_assignments.service_project_id))
  WITH CHECK (false);
GRANT SELECT (task_id,service_project_id,task_type,task_status,assigned_principal_id)
  ON service.tasks TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_task_scope ON service.tasks FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (task_type='IDENTITY_RENEWAL_RESULT_REVIEW'
    AND EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id=tasks.service_project_id));
GRANT SELECT (task_id,audience,subject_person_id) ON service.workbench_task_scope TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_task_subject_scope ON service.workbench_task_scope FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (audience='STAFF' AND EXISTS (SELECT 1 FROM service.tasks t WHERE t.task_id=workbench_task_scope.task_id));
GRANT SELECT (event_id,service_project_id,command_kind,subject_person_id,actor_principal_id)
  ON service.workbench_events TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_completed_command_scope ON service.workbench_events FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (command_kind='TASK_STATUS'
    AND EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id=workbench_events.service_project_id));
GRANT SELECT (task_event_id,task_id,event_kind,from_status,to_status,reason_code) ON service.task_events
  TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_result_event_scope ON service.task_events FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (reason_code='IDENTITY_RENEWAL_RESULT_VERIFIED'
    AND EXISTS (SELECT 1 FROM service.tasks t WHERE t.task_id=task_events.task_id));
GRANT SELECT (follow_up_id,target_kind,deal_id,title,assigned_principal_id,created_by_principal_id,due_at)
  ON crm.follow_ups TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_crm_result_follow_up_scope ON crm.follow_ups FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (target_kind='DEAL' AND created_by_principal_id=auth.current_principal_id()
    AND EXISTS (SELECT 1 FROM crm.deals d WHERE d.deal_id=follow_ups.deal_id));

CREATE FUNCTION identity.schedule_journey_crm_renewal_follow_up(p_need uuid,p_consent uuid,p_completion_event uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  binding record;
  client_link uuid;
  linked_deal uuid;
  linked_project uuid;
  adviser uuid;
  key_hash text;
  follow_up uuid;
  follow_up_title constant text := 'Identity renewal service follow-up';
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_conversion','USAGE')
    OR crm.is_crm_service() IS NOT TRUE OR core.is_uuid_v7(p_completion_event) IS NOT TRUE
  THEN RETURN jsonb_build_object('status','DENY'); END IF;

  SELECT l.verified_link_id,l.deal_id INTO client_link,linked_deal
    FROM identity.journey_crm_service_links l WHERE l.lead_event_id=p_need;
  IF linked_deal IS NULL THEN RETURN jsonb_build_object('status','DENY'); END IF;
  SELECT * INTO binding FROM identity.lock_journey_crm_need(p_need,p_consent,client_link);
  IF NOT FOUND THEN
    PERFORM audit.record_write_decision('FOLLOW_UP','IDENTITY_CRM_SERVICE_FOLLOW_UP',p_need,false,'CONSENT_OR_CRM_SCOPE_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;

  -- The pairing requires both immutable Canonical event rows and the marked
  -- renewal task whose completion is already guarded by the Identity writer.
  SELECT p.service_project_id,d.owner_principal_id INTO linked_project,adviser
    FROM identity.journey_crm_service_links l
    JOIN crm.consultations c ON c.consultation_id=l.consultation_id
    JOIN crm.deals d ON d.deal_id=l.deal_id AND d.primary_lead_id=c.lead_id
    JOIN service.projects p ON p.deal_id=d.deal_id AND p.client_id=d.client_id AND p.family_id=d.family_id
    JOIN service.workbench_events w ON w.service_project_id=p.service_project_id AND w.event_id=p_completion_event
    JOIN service.task_events e ON e.task_event_id=w.event_id
    JOIN service.tasks t ON t.task_id=e.task_id AND t.service_project_id=p.service_project_id
    JOIN service.workbench_task_scope s ON s.task_id=t.task_id AND s.subject_person_id=c.subject_person_id
    JOIN auth.principals owner ON owner.principal_id=d.owner_principal_id
    WHERE l.lead_event_id=p_need AND l.verified_link_id=client_link AND d.deal_id=linked_deal
      AND c.client_id=binding.client AND c.family_id=binding.family AND c.subject_person_id=binding.subject
      AND c.lead_id=binding.lead AND c.status='COMPLETED' AND c.business_domain='IDENTITY'
      AND d.client_id=binding.client AND d.family_id=binding.family AND d.deal_status='WON' AND d.business_domain='IDENTITY'
      AND p.project_status='ACTIVE' AND p.primary_domain='IDENTITY'
      AND w.command_kind='TASK_STATUS' AND w.subject_person_id=binding.subject AND w.actor_principal_id=owner.principal_id
      AND e.event_kind='STATUS_CHANGED' AND e.from_status='IN_PROGRESS' AND e.to_status='COMPLETED'
      AND e.reason_code='IDENTITY_RENEWAL_RESULT_VERIFIED'
      AND t.task_type='IDENTITY_RENEWAL_RESULT_REVIEW' AND t.task_status='COMPLETED' AND s.audience='STAFF'
      AND t.assigned_principal_id=owner.principal_id AND owner.principal_kind='ADVISOR' AND owner.status='ACTIVE'
    FOR SHARE OF p,owner;
  IF NOT FOUND OR service.workbench_opened(linked_project) IS NOT TRUE
    OR EXISTS (SELECT 1 FROM service.project_domains x WHERE x.service_project_id=linked_project AND x.business_domain='HEALTH')
    OR NOT EXISTS (SELECT 1 FROM crm.sales_assignments a WHERE a.deal_id=linked_deal AND a.principal_id=adviser
      AND a.assignment_role='PRIMARY_OWNER' AND a.status='ACTIVE' AND a.valid_from<=clock_timestamp()
      AND (a.valid_until IS NULL OR a.valid_until>clock_timestamp()))
  THEN
    PERFORM audit.record_write_decision('FOLLOW_UP','IDENTITY_CRM_SERVICE_FOLLOW_UP',p_need,false,'RENEWAL_COMPLETION_OR_OWNER_DENIED');
    RETURN jsonb_build_object('status','DENY');
  END IF;

  PERFORM 1 FROM service.project_subjects s WHERE s.service_project_id=linked_project
    AND s.family_id=binding.family AND s.subject_person_id=binding.subject AND s.data_scope='IDENTITY' AND s.status='ACTIVE'
    AND s.valid_from<=clock_timestamp() AND (s.valid_until IS NULL OR s.valid_until>clock_timestamp()) FOR SHARE OF s;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','DENY'); END IF;
  PERFORM 1 FROM service.project_assignments a WHERE a.service_project_id=linked_project
    AND a.principal_id=adviser AND a.assignment_role IN ('PROJECT_OWNER','PROJECT_MANAGER','SPECIALIST','COORDINATOR')
    AND a.status='ACTIVE' AND a.valid_from<=clock_timestamp() AND (a.valid_until IS NULL OR a.valid_until>clock_timestamp()) FOR SHARE OF a;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','DENY'); END IF;

  -- A name-spaced UUIDv7 retains the source event's time prefix and maps
  -- every retry to the same existing CRM row without a new delivery table.
  key_hash := encode(sha256(convert_to('phoenix.identity.crm-renewal-follow-up.v1','UTF8')||uuid_send(p_completion_event)),'hex');
  follow_up := (left(p_completion_event::text,14)||'7'||substr(key_hash,1,3)||'-8'||substr(key_hash,4,3)||'-'||substr(key_hash,7,12))::uuid;
  -- Recheck the same scoped receipt after any project lock wait.
  PERFORM 1 FROM identity.lock_journey_crm_need(p_need,p_consent,client_link);
  IF NOT FOUND THEN RETURN jsonb_build_object('status','DENY'); END IF;
  IF EXISTS (SELECT 1 FROM crm.follow_ups f WHERE f.follow_up_id=follow_up AND f.target_kind='DEAL'
    AND f.deal_id=linked_deal AND f.title=follow_up_title AND f.assigned_principal_id=adviser
    AND f.created_by_principal_id=auth.current_principal_id() AND f.due_at IS NULL)
  THEN RETURN jsonb_build_object('status','ALLOW','followUpId',follow_up,'replayed',true); END IF;
  BEGIN
    IF crm.schedule_follow_up(follow_up,'DEAL',NULL,linked_deal,NULL,follow_up_title,adviser,NULL) IS NOT TRUE
    THEN RETURN jsonb_build_object('status','DENY'); END IF;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('status','CONFLICT');
  END;
  PERFORM audit.record_write_decision('FOLLOW_UP','IDENTITY_CRM_SERVICE_FOLLOW_UP',follow_up,true,'VERIFIED_RENEWAL_HANDOFF');
  RETURN jsonb_build_object('status','ALLOW','followUpId',follow_up,'replayed',false);
END
$fn$;
ALTER FUNCTION identity.schedule_journey_crm_renewal_follow_up(uuid,uuid,uuid)
  OWNER TO phoenix_identity_journey_crm_conversion_executor;
REVOKE ALL ON FUNCTION identity.schedule_journey_crm_renewal_follow_up(uuid,uuid,uuid)
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader, phoenix_canonical_service_workbench;
GRANT EXECUTE ON FUNCTION identity.schedule_journey_crm_renewal_follow_up(uuid,uuid,uuid)
  TO phoenix_identity_journey_crm_conversion;
COMMIT;
