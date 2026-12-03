-- Private execution boundary for the isolated service-renewal candidate.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^phoenix_identity_journey_synthetic_[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'IDENTITY_JOURNEY_SYNTHETIC_DATABASE_REQUIRED';
  END IF;
END
$guard$;

CREATE ROLE phoenix_identity_journey_renewal NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE phoenix_identity_journey_renewal_executor NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE phoenix_identity_journey_evidence NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA auth, identity TO phoenix_identity_journey_renewal, phoenix_identity_journey_evidence;
GRANT EXECUTE ON FUNCTION auth.redeem_context_ticket(uuid,uuid), auth.clear_context()
  TO phoenix_identity_journey_renewal, phoenix_identity_journey_evidence;
GRANT USAGE ON SCHEMA auth, core, identity, casework, consent, docs, service, crm, audit
  TO phoenix_identity_journey_renewal_executor;
GRANT EXECUTE ON FUNCTION auth.current_principal_id(), auth.current_actor_person_id(),
  auth.current_family_id(), auth.current_channel(), auth.write_context_is_live(), core.is_uuid_v7(uuid),
  casework.has_active_advisor_assignment(text,uuid), identity.can_record_official_fact(uuid,uuid),
  docs.can_read_document(uuid,text),
  service.workbench_writer(uuid), service.workbench_opened(uuid), service.workbench_command(uuid,text,jsonb,text,uuid),
  service.workbench_staff(uuid,boolean), service.workbench_can_read(uuid), service.workbench_subject(uuid,uuid),
  service.workbench_task_visible(uuid,uuid,text), audit.record_write_decision(text,text,uuid,boolean,text),
  identity.lock_journey_station_self_scope(uuid,uuid,uuid), identity.lock_journey_station_authorization(uuid,uuid,uuid),
  identity.journey_reminder_needs_open_episode(text),
  identity.journey_renewal_evidence_subject(uuid,uuid,uuid,uuid,uuid,date,timestamptz),
  identity.apply_journey_renewal(uuid,uuid,uuid,smallint[],uuid[],uuid)
  TO phoenix_identity_journey_renewal_executor;

CREATE FUNCTION identity.journey_renewal_advisor_scope(p_family uuid) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path = pg_catalog
RETURN coalesce(auth.current_channel() = 'ADVISOR' AND auth.write_context_is_live()
  AND p_family = auth.current_family_id(), false);
REVOKE ALL ON FUNCTION identity.journey_renewal_advisor_scope(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.journey_renewal_advisor_scope(uuid)
  TO phoenix_identity_journey_renewal_executor;

-- Row locks require UPDATE on a column. The policies deny writes to the
-- lock-only rows. The closed principal registry uses object privileges.
GRANT SELECT (principal_id, person_id, principal_kind, status), UPDATE (principal_id)
  ON auth.principals TO phoenix_identity_journey_renewal_executor;
GRANT SELECT (family_id, person_id, valid_from, valid_until), UPDATE (membership_id)
  ON core.family_memberships TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_member_scope ON core.family_memberships FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id)) WITH CHECK (false);

GRANT SELECT (identity_case_id, family_id, subject_person_id), UPDATE (identity_case_id)
  ON identity.cases TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_case_scope ON identity.cases FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id)
    AND casework.has_active_advisor_assignment('IDENTITY_CASE', identity_case_id)) WITH CHECK (false);

GRANT SELECT (case_id, family_id, resource_kind, resource_id, subject_person_id, status), UPDATE (case_id)
  ON casework.cases TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_casework_scope ON casework.cases FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND resource_kind = 'IDENTITY_CASE'
    AND casework.has_active_advisor_assignment(resource_kind, resource_id)) WITH CHECK (false);
GRANT SELECT (case_id, advisor_person_id, lifecycle_status, revoked_at, valid_from, valid_until), UPDATE (assignment_id)
  ON casework.advisor_assignments TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_advisor_assignment_scope ON casework.advisor_assignments FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (advisor_person_id = auth.current_actor_person_id() AND EXISTS (
    SELECT 1 FROM casework.cases c WHERE c.case_id = advisor_assignments.case_id)) WITH CHECK (false);

GRANT SELECT (family_id, subject_person_id, grantee_person_id, purpose, data_class, status, withdrawn_at,
  granted_at, expires_at), UPDATE (consent_id) ON consent.grants TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_case_consent_scope ON consent.grants FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND grantee_person_id = auth.current_actor_person_id()
    AND purpose = 'IDENTITY_CASE' AND data_class = 'IDENTITY_SENSITIVE') WITH CHECK (false);
CREATE POLICY journey_renewal_document_consent_lock ON consent.grants FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND grantee_person_id=auth.current_actor_person_id()
    AND purpose='DOCUMENT_READ' AND data_class='IDENTITY_SENSITIVE') WITH CHECK (false);

GRANT SELECT (fact_id, identity_case_id, fact_kind, observed_at)
  ON identity.external_facts TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_fact_scope ON identity.external_facts FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = external_facts.identity_case_id));
GRANT SELECT (document_id, family_id, subject_person_id, data_class, document_kind, withdrawn_at, retention_until), UPDATE (document_id)
  ON docs.documents TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_doc_scope ON docs.documents FOR ALL TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND data_class = 'IDENTITY_SENSITIVE'
    AND EXISTS (SELECT 1 FROM identity.cases c WHERE c.family_id = documents.family_id
      AND c.subject_person_id = documents.subject_person_id)) WITH CHECK (false);
GRANT SELECT (version_id, document_id, created_at), UPDATE (version_id)
  ON docs.document_versions TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_doc_version_scope ON docs.document_versions FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM docs.documents d WHERE d.document_id = document_versions.document_id)) WITH CHECK (false);

GRANT SELECT (service_project_id, deal_id, client_id, family_id, primary_domain, project_status), UPDATE (service_project_id)
  ON service.projects TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_project_scope ON service.projects FOR ALL TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND primary_domain = 'IDENTITY'
    AND service.workbench_writer(service_project_id)) WITH CHECK (false);
GRANT SELECT (service_project_id, revision), UPDATE (service_project_id)
  ON service.workbench_settings TO phoenix_identity_journey_renewal_executor;
GRANT SELECT (service_project_id, business_domain) ON service.project_domains TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_project_domains_scope ON service.project_domains FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id=project_domains.service_project_id));
CREATE POLICY journey_renewal_settings_lock ON service.workbench_settings FOR UPDATE
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id = workbench_settings.service_project_id))
  WITH CHECK (false);
GRANT SELECT (service_project_id, family_id, subject_person_id, data_scope, status, valid_from, valid_until),
  UPDATE (service_project_id) ON service.project_subjects TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_project_subject_scope ON service.project_subjects FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (data_scope = 'IDENTITY' AND EXISTS (SELECT 1 FROM service.projects p
    WHERE p.service_project_id = project_subjects.service_project_id)) WITH CHECK (false);
GRANT SELECT (service_project_id, principal_id, assignment_role, status, valid_from, valid_until), UPDATE (service_project_id)
  ON service.project_assignments TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_project_assignment_scope ON service.project_assignments FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (principal_id = auth.current_principal_id() AND EXISTS (SELECT 1 FROM service.projects p
    WHERE p.service_project_id = project_assignments.service_project_id)) WITH CHECK (false);

GRANT SELECT (task_id, service_project_id, task_type, assigned_principal_id, task_status), UPDATE (task_type)
  ON service.tasks TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_task_scope ON service.tasks FOR ALL TO phoenix_identity_journey_renewal_executor
  USING (assigned_principal_id = auth.current_principal_id() AND task_type IN ('WORKBENCH_ACTION','IDENTITY_RENEWAL_RESULT_REVIEW')
    AND EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id = tasks.service_project_id))
  WITH CHECK (assigned_principal_id = auth.current_principal_id() AND task_type = 'IDENTITY_RENEWAL_RESULT_REVIEW'
    AND task_status = 'PENDING' AND EXISTS (SELECT 1 FROM service.projects p WHERE p.service_project_id = tasks.service_project_id));
GRANT SELECT (task_id, subject_person_id, audience), UPDATE (task_id)
  ON service.workbench_task_scope TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_task_scope_lock ON service.workbench_task_scope FOR UPDATE
  TO phoenix_identity_journey_renewal_executor
  USING (audience = 'STAFF' AND EXISTS (SELECT 1 FROM service.tasks t WHERE t.task_id = workbench_task_scope.task_id))
  WITH CHECK (false);
GRANT SELECT (event_id, service_project_id, subject_person_id, actor_principal_id, idempotency_key, command_kind, result)
  ON service.workbench_events TO phoenix_identity_journey_renewal_executor;
GRANT SELECT (task_event_id, task_id, to_status, reason_code)
  ON service.task_events TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_task_event_scope ON service.task_events FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM service.tasks t WHERE t.task_id = task_events.task_id));

GRANT SELECT (consultation_id, lead_id, client_id, family_id, subject_person_id, business_domain), UPDATE (consultation_id)
  ON crm.consultations TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_consultation_scope ON crm.consultations FOR ALL TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND business_domain = 'IDENTITY') WITH CHECK (false);
GRANT SELECT (lead_event_id, verified_link_id, consultation_id, deal_id), UPDATE (lead_event_id)
  ON identity.journey_crm_service_links TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_crm_origin_scope ON identity.journey_crm_service_links FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM crm.consultations c WHERE c.consultation_id = journey_crm_service_links.consultation_id))
  WITH CHECK (false);
GRANT SELECT (lead_event_id, lead_id, need_subject_person_id) ON crm.lead_events TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_need_scope ON crm.lead_events FOR SELECT TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.journey_crm_service_links o WHERE o.lead_event_id = lead_events.lead_event_id));
GRANT SELECT (consent_id, lead_event_id) ON identity.journey_crm_handoffs TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_handoff_scope ON identity.journey_crm_handoffs FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.journey_crm_service_links o WHERE o.lead_event_id = journey_crm_handoffs.lead_event_id));
GRANT SELECT (consent_id, notice_id, lead_id, verified_link_id) ON consent.identity_journey_crm_intents
  TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_crm_intent_scope ON consent.identity_journey_crm_intents FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.journey_crm_handoffs h WHERE h.consent_id = identity_journey_crm_intents.consent_id));

GRANT SELECT (episode_id, identity_case_id, ended_before), UPDATE (episode_id)
  ON identity.journey_episodes TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_episode_scope ON identity.journey_episodes FOR ALL TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_episodes.identity_case_id)) WITH CHECK (false);
GRANT SELECT ON identity.journey_renewal_attestations TO phoenix_identity_journey_renewal_executor;
GRANT UPDATE (decision_id), INSERT (decision_id,prior_revision_id,document_version_id,verified_target_on,
  verified_by,verified_at,review_task_id) ON identity.journey_renewal_attestations TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_attestation_scope ON identity.journey_renewal_attestations FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(auth.current_family_id()) AND verified_by = auth.current_principal_id()
    AND EXISTS (SELECT 1 FROM identity.external_facts f WHERE f.fact_id = journey_renewal_attestations.decision_id))
  WITH CHECK (false);
CREATE POLICY journey_renewal_evidence_append ON identity.journey_renewal_attestations FOR INSERT
  TO phoenix_identity_journey_renewal_executor
  WITH CHECK (identity.journey_renewal_advisor_scope(auth.current_family_id())
    AND verified_by=auth.current_principal_id() AND review_task_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM identity.external_facts f WHERE f.fact_id=journey_renewal_attestations.decision_id));
GRANT SELECT, INSERT (date_revision_id, identity_case_id, episode_id, date_kind, date_basis, target_on, verification,
  official_fact_id, document_id, verified_by, supersedes_id, recorded_by), UPDATE (date_revision_id)
  ON identity.journey_date_revisions TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_revision_scope ON identity.journey_date_revisions FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_date_revisions.identity_case_id))
  WITH CHECK (false);
CREATE POLICY journey_renewal_revision_append ON identity.journey_date_revisions FOR INSERT
  TO phoenix_identity_journey_renewal_executor
  WITH CHECK (date_kind = 'STAY_EXPIRY' AND date_basis = 'CASE_APPROVAL' AND verification = 'VERIFIED'
    AND verified_by = auth.current_principal_id() AND recorded_by = auth.current_principal_id()
    AND EXISTS (SELECT 1 FROM identity.journey_renewal_attestations a WHERE a.decision_id = journey_date_revisions.official_fact_id
      AND a.prior_revision_id = journey_date_revisions.supersedes_id AND a.verified_target_on = journey_date_revisions.target_on));

GRANT SELECT (reminder_id, identity_case_id, episode_id, date_revision_id, state), UPDATE (state, retry_not_before),
  INSERT (reminder_id, identity_case_id, episode_id, date_revision_id, date_kind, target_on, offset_days,
    recipient_principal_id, state) ON identity.journey_station_reminders TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_reminder_read ON identity.journey_station_reminders FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_station_reminders.identity_case_id));
CREATE POLICY journey_renewal_reminder_cancel ON identity.journey_station_reminders FOR UPDATE
  TO phoenix_identity_journey_renewal_executor
  USING (state IN ('PENDING','RETRY') AND date_kind = 'STAY_EXPIRY' AND EXISTS (
    SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_station_reminders.identity_case_id))
  WITH CHECK (state = 'CANCELED' AND retry_not_before IS NULL);
CREATE POLICY journey_renewal_reminder_append ON identity.journey_station_reminders FOR INSERT
  TO phoenix_identity_journey_renewal_executor
  WITH CHECK (state = 'PENDING' AND date_kind = 'STAY_EXPIRY' AND EXISTS (
    SELECT 1 FROM identity.journey_date_revisions r WHERE r.date_revision_id = journey_station_reminders.date_revision_id
      AND r.verified_by = auth.current_principal_id() AND r.supersedes_id IS NOT NULL));
GRANT SELECT (reminder_id) ON identity.journey_station_notices TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_notice_scope ON identity.journey_station_notices FOR SELECT
  TO phoenix_identity_journey_renewal_executor
  USING (EXISTS (SELECT 1 FROM identity.journey_station_reminders r WHERE r.reminder_id = journey_station_notices.reminder_id));
GRANT SELECT (identity_case_id, family_id, subject_person_id, recipient_principal_id, granted_at, expires_at, withdrawn_at),
  UPDATE (authorization_id) ON consent.identity_journey_station_grants TO phoenix_identity_journey_renewal_executor;
CREATE POLICY journey_renewal_station_grant_scope ON consent.identity_journey_station_grants FOR ALL
  TO phoenix_identity_journey_renewal_executor
  USING (identity.journey_renewal_advisor_scope(family_id) AND EXISTS (
    SELECT 1 FROM identity.cases c WHERE c.identity_case_id = identity_journey_station_grants.identity_case_id))
  WITH CHECK (false);

ALTER FUNCTION identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid)
  SECURITY DEFINER SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid)
  OWNER TO phoenix_identity_journey_renewal_executor;
ALTER FUNCTION identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)
  SECURITY DEFINER SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)
  OWNER TO phoenix_identity_journey_renewal_executor;
ALTER FUNCTION identity.complete_journey_workbench_renewal(uuid,uuid,integer,uuid,uuid,uuid,smallint[],uuid[])
  SECURITY DEFINER SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION identity.complete_journey_workbench_renewal(uuid,uuid,integer,uuid,uuid,uuid,smallint[],uuid[])
  OWNER TO phoenix_identity_journey_renewal_executor;
ALTER FUNCTION identity.read_journey_workbench_renewals(uuid)
  SECURITY DEFINER SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION identity.read_journey_workbench_renewals(uuid)
  OWNER TO phoenix_identity_journey_renewal_executor;
ALTER FUNCTION identity.record_journey_renewal_evidence(uuid,uuid,integer,uuid,uuid,uuid,date)
  SECURITY DEFINER SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION identity.record_journey_renewal_evidence(uuid,uuid,integer,uuid,uuid,uuid,date)
  OWNER TO phoenix_identity_journey_renewal_executor;
GRANT EXECUTE ON FUNCTION identity.record_journey_renewal_evidence(uuid,uuid,integer,uuid,uuid,uuid,date)
  TO phoenix_identity_journey_evidence;
GRANT EXECUTE ON FUNCTION identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid),
  identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid),
  identity.complete_journey_workbench_renewal(uuid,uuid,integer,uuid,uuid,uuid,smallint[],uuid[]),
  identity.read_journey_workbench_renewals(uuid)
  TO phoenix_identity_journey_renewal;
COMMIT;
