-- Executable privilege envelope for the isolated Identity Journey candidate.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^phoenix_identity_journey_synthetic_[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'IDENTITY_JOURNEY_SYNTHETIC_DATABASE_REQUIRED';
  END IF;
END
$guard$;

CREATE ROLE phoenix_identity_journey_crm_executor NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE phoenix_identity_journey_crm_intake NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE phoenix_identity_journey_crm_read NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA auth, identity TO phoenix_identity_journey_crm_read;
GRANT USAGE ON SCHEMA identity TO phoenix_identity_journey_crm_intake;
GRANT EXECUTE ON FUNCTION auth.redeem_context_ticket(uuid,uuid), auth.clear_context()
  TO phoenix_identity_journey_crm_read;
GRANT USAGE ON SCHEMA auth, core, identity, consent, crm, docs, audit
  TO phoenix_identity_journey_crm_executor;

GRANT EXECUTE ON FUNCTION auth.current_principal_id(), auth.current_family_id(),
  auth.current_actor_person_id(), auth.current_channel(), auth.write_context_is_live(),
  core.is_uuid_v7(uuid), crm.is_crm_service(), crm.acquisition_contract_usable(uuid,boolean),
  crm.assert_lead_need(uuid,uuid,uuid,text,text,text,uuid,uuid,text,text),
  audit.record_write_decision(text,text,uuid,boolean,text),
  identity.lock_journey_station_self_scope(uuid,uuid,uuid),
  identity.lock_journey_station_authorization(uuid,uuid,uuid),
  identity.lock_journey_crm_notice(uuid), identity.lock_journey_crm_binding(uuid,uuid,uuid),
  identity.authorize_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,boolean),
  identity.journey_crm_horizon(uuid,text), identity.record_journey_crm_need(uuid,uuid,text),
  identity.submit_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,boolean,text),
  identity.withdraw_journey_crm_consultation(uuid), identity.lock_journey_crm_need(uuid,uuid,uuid,boolean),
  identity.read_journey_crm_summary(uuid,uuid,uuid)
  TO phoenix_identity_journey_crm_executor;

-- A row lock needs UPDATE privilege on one column. These policies let the
-- non-login executor lock eligible rows, and their false write checks prevent
-- updates. No runtime login is a member of the executor.
GRANT SELECT (principal_id, person_id, principal_kind, status), UPDATE (principal_id)
  ON auth.principals TO phoenix_identity_journey_crm_executor;
-- This closed registry uses object privileges. The only consuming routines lock the exact principal from the authenticated scope.

GRANT SELECT (membership_id, family_id, person_id, valid_from, valid_until), UPDATE (membership_id)
  ON core.family_memberships TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_member_scope ON core.family_memberships FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (auth.write_context_is_live() AND family_id = auth.current_family_id()
    AND (person_id = auth.current_actor_person_id() OR crm.is_crm_service()))
  WITH CHECK (false);

GRANT SELECT (identity_case_id, family_id, subject_person_id), UPDATE (identity_case_id)
  ON identity.cases TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_case_scope ON identity.cases FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (auth.write_context_is_live() AND auth.current_channel() = 'FAMILY'
    AND family_id = auth.current_family_id() AND subject_person_id = auth.current_actor_person_id())
  WITH CHECK (false);

GRANT SELECT (reminder_id, identity_case_id, date_revision_id, recipient_principal_id, state)
  ON identity.journey_station_reminders TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_reminder_scope ON identity.journey_station_reminders FOR SELECT
  TO phoenix_identity_journey_crm_executor
  USING (recipient_principal_id = auth.current_principal_id()
    AND EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_station_reminders.identity_case_id));

GRANT SELECT (reminder_id) ON identity.journey_station_notices TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_notice_scope ON identity.journey_station_notices FOR SELECT
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM identity.journey_station_reminders r
    WHERE r.reminder_id = journey_station_notices.reminder_id));

GRANT SELECT (date_revision_id, identity_case_id, episode_id, verification, date_basis, date_kind,
  document_id, target_on, supersedes_id), UPDATE (date_revision_id)
  ON identity.journey_date_revisions TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_revision_scope ON identity.journey_date_revisions FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_date_revisions.identity_case_id))
  WITH CHECK (false);

GRANT SELECT (episode_id, identity_case_id, ended_before), UPDATE (episode_id)
  ON identity.journey_episodes TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_episode_scope ON identity.journey_episodes FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM identity.cases c WHERE c.identity_case_id = journey_episodes.identity_case_id))
  WITH CHECK (false);

GRANT SELECT (document_id, family_id, subject_person_id, withdrawn_at, retention_until), UPDATE (document_id)
  ON docs.documents TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_evidence_scope ON docs.documents FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (auth.write_context_is_live() AND auth.current_channel() = 'FAMILY'
    AND family_id = auth.current_family_id() AND subject_person_id = auth.current_actor_person_id())
  WITH CHECK (false);

GRANT SELECT (authorization_id, identity_case_id, family_id, subject_person_id,
  recipient_principal_id, withdrawn_at, granted_at, expires_at), UPDATE (authorization_id)
  ON consent.identity_journey_station_grants TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_station_scope ON consent.identity_journey_station_grants FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (auth.write_context_is_live() AND auth.current_channel() = 'FAMILY'
    AND family_id = auth.current_family_id() AND subject_person_id = auth.current_actor_person_id()
    AND recipient_principal_id = auth.current_principal_id())
  WITH CHECK (false);

GRANT SELECT (lead_id, family_id, lead_status), UPDATE (lead_id)
  ON crm.leads TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_lead_scope ON crm.leads FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (auth.write_context_is_live() AND family_id = auth.current_family_id()
    AND (auth.current_channel() = 'FAMILY' OR crm.is_crm_service()))
  WITH CHECK (false);

GRANT SELECT (lead_identity_link_id, lead_id, client_id, target_kind, status, revoked_at),
  UPDATE (lead_identity_link_id) ON crm.lead_identity_links TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_link_scope ON crm.lead_identity_links FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM crm.leads l WHERE l.lead_id = lead_identity_links.lead_id))
  WITH CHECK (false);

GRANT SELECT (client_id, family_id, lifecycle_status), UPDATE (client_id)
  ON crm.clients TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_client_scope ON crm.clients FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (auth.write_context_is_live() AND family_id = auth.current_family_id()
    AND (auth.current_channel() = 'FAMILY' OR crm.is_crm_service()))
  WITH CHECK (false);

GRANT SELECT (contract_id, lead_source_id, entry_ref, entry_revision), UPDATE (contract_id)
  ON crm.acquisition_contract_revisions TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_contract_scope ON crm.acquisition_contract_revisions FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (entry_ref = 'family-os/identity-consultation' AND entry_revision = 'IDENTITY_CONSULTATION_V1')
  WITH CHECK (false);

GRANT SELECT (lead_source_id, source_channel), UPDATE (lead_source_id)
  ON crm.lead_sources TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_source_scope ON crm.lead_sources FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (source_channel = 'WEBSITE' AND EXISTS (SELECT 1 FROM crm.acquisition_contract_revisions c
    WHERE c.lead_source_id = lead_sources.lead_source_id))
  WITH CHECK (false);

GRANT SELECT (lead_event_id, lead_id, need_subject_person_id, event_kind, need_assertion_kind,
  need_domain, source_event_ref, acquisition_contract_id, asserted_by_principal_id, need_supersedes_event_id)
  ON crm.lead_events TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_event_scope ON crm.lead_events FOR SELECT
  TO phoenix_identity_journey_crm_executor
  USING (crm.is_crm_service() AND EXISTS (SELECT 1 FROM crm.leads l WHERE l.lead_id = lead_events.lead_id));

GRANT SELECT, INSERT, UPDATE (withdrawn_at) ON consent.identity_journey_crm_intents
  TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_intent_access ON consent.identity_journey_crm_intents FOR SELECT
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM crm.leads l WHERE l.lead_id = identity_journey_crm_intents.lead_id)
    AND ((auth.current_channel() = 'FAMILY' AND recipient_id = auth.current_principal_id()) OR crm.is_crm_service()));
CREATE POLICY journey_crm_intent_issue ON consent.identity_journey_crm_intents FOR INSERT
  TO phoenix_identity_journey_crm_executor
  WITH CHECK (auth.current_channel() = 'FAMILY' AND recipient_id = auth.current_principal_id()
    AND withdrawn_at IS NULL AND EXISTS (SELECT 1 FROM crm.leads l WHERE l.lead_id = identity_journey_crm_intents.lead_id));
CREATE POLICY journey_crm_intent_withdraw ON consent.identity_journey_crm_intents FOR UPDATE
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM crm.leads l WHERE l.lead_id = identity_journey_crm_intents.lead_id)
    AND ((auth.current_channel() = 'FAMILY' AND recipient_id = auth.current_principal_id()) OR crm.is_crm_service()))
  WITH CHECK (auth.current_channel() = 'FAMILY' AND recipient_id = auth.current_principal_id()
    AND withdrawn_at IS NOT NULL AND EXISTS (SELECT 1 FROM crm.leads l WHERE l.lead_id = identity_journey_crm_intents.lead_id));

GRANT SELECT, INSERT, UPDATE (lead_event_id) ON identity.journey_crm_handoffs
  TO phoenix_identity_journey_crm_executor;
CREATE POLICY journey_crm_handoff_access ON identity.journey_crm_handoffs FOR ALL
  TO phoenix_identity_journey_crm_executor
  USING (EXISTS (SELECT 1 FROM consent.identity_journey_crm_intents i
    WHERE i.consent_id = journey_crm_handoffs.consent_id))
  WITH CHECK (auth.current_channel() = 'FAMILY' AND EXISTS (SELECT 1 FROM consent.identity_journey_crm_intents i
    WHERE i.consent_id = journey_crm_handoffs.consent_id AND i.recipient_id = auth.current_principal_id()
      AND i.accepted_topic = journey_crm_handoffs.topic AND i.withdrawn_at IS NULL AND i.expires_at > clock_timestamp()));

CREATE FUNCTION identity.submit_journey_crm_handoff(
  p_consent uuid, p_event uuid, p_notice uuid, p_lead uuid, p_link uuid, p_contract uuid,
  p_topic text, p_version text, p_expires timestamptz, p_confirmed boolean, p_horizon text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_intake','USAGE')
    OR auth.current_channel() IS DISTINCT FROM 'FAMILY' OR auth.write_context_is_live() IS NOT TRUE
  THEN RETURN 'DENIED'; END IF;
  RETURN identity.submit_journey_crm_consultation(p_consent,p_event,p_notice,p_lead,p_link,p_contract,
    p_topic,p_version,p_expires,p_confirmed,p_horizon);
END
$fn$;

CREATE FUNCTION identity.withdraw_journey_crm_handoff(p_consent uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_intake','USAGE') THEN RETURN false; END IF;
  RETURN identity.withdraw_journey_crm_consultation(p_consent);
END
$fn$;

CREATE FUNCTION identity.fetch_journey_crm_summary(p_need uuid, p_consent uuid, p_link uuid)
RETURNS TABLE(domain text, topic text, horizon text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  projected record;
  allowed boolean;
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_read','USAGE')
    OR crm.is_crm_service() IS NOT TRUE THEN RETURN; END IF;
  SELECT * INTO projected FROM identity.read_journey_crm_summary(p_need,p_consent,p_link);
  allowed := FOUND AND auth.write_context_is_live() IS TRUE;
  PERFORM audit.record_write_decision('READ','IDENTITY_CRM_SUMMARY',p_need,allowed,
    CASE WHEN allowed THEN 'AUTHORIZED_MINIMUM_SUMMARY' ELSE 'CRM_SUMMARY_SCOPE_DENIED' END);
  IF allowed THEN RETURN QUERY SELECT projected.domain,projected.topic,projected.horizon; END IF;
END
$fn$;

-- Canonical 0036 requires the intake login to inherit its app role. A generic
-- need command on the reserved Identity Journey source therefore also needs
-- the private consent created inside the atomic serving command.
CREATE FUNCTION identity.guard_journey_crm_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF NEW.need_domain IS NULL OR NOT EXISTS (
    SELECT 1 FROM crm.acquisition_contract_revisions a WHERE a.contract_id = NEW.acquisition_contract_id
      AND a.entry_ref = 'family-os/identity-consultation' AND a.entry_revision = 'IDENTITY_CONSULTATION_V1'
  ) THEN RETURN NEW; END IF;

  IF NEW.event_kind IS DISTINCT FROM 'NEED_ASSERTED' OR NEW.need_domain IS DISTINCT FROM 'IDENTITY'
    OR NEW.need_assertion_kind IS DISTINCT FROM 'USER_SELECTED' OR NEW.need_case_id IS NOT NULL
    OR auth.current_channel() IS DISTINCT FROM 'FAMILY' OR auth.write_context_is_live() IS NOT TRUE
    OR NOT pg_has_role(session_user,'phoenix_identity_journey_crm_intake','USAGE')
    OR NOT EXISTS (
      SELECT 1 FROM consent.identity_journey_crm_intents i
      WHERE i.consent_id::text = NEW.source_event_ref AND i.source_contract_id = NEW.acquisition_contract_id
        AND i.lead_id = NEW.lead_id AND i.recipient_id = auth.current_principal_id()
        AND i.recipient_id = NEW.asserted_by_principal_id AND i.withdrawn_at IS NULL
        AND i.expires_at > clock_timestamp()
    )
  THEN RAISE EXCEPTION 'IDENTITY_JOURNEY_CRM_CONSENT_REQUIRED'; END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER journey_crm_acquisition_requires_consent BEFORE INSERT ON crm.lead_events
FOR EACH ROW EXECUTE FUNCTION identity.guard_journey_crm_acquisition();

ALTER FUNCTION identity.submit_journey_crm_handoff(uuid,uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,boolean,text)
  OWNER TO phoenix_identity_journey_crm_executor;
ALTER FUNCTION identity.withdraw_journey_crm_handoff(uuid) OWNER TO phoenix_identity_journey_crm_executor;
ALTER FUNCTION identity.fetch_journey_crm_summary(uuid,uuid,uuid) OWNER TO phoenix_identity_journey_crm_executor;
ALTER FUNCTION identity.guard_journey_crm_acquisition() OWNER TO phoenix_identity_journey_crm_executor;
REVOKE ALL ON FUNCTION
  identity.submit_journey_crm_handoff(uuid,uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,boolean,text),
  identity.withdraw_journey_crm_handoff(uuid), identity.fetch_journey_crm_summary(uuid,uuid,uuid),
  identity.guard_journey_crm_acquisition()
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader, phoenix_canonical_service_workbench;
GRANT EXECUTE ON FUNCTION
  identity.submit_journey_crm_handoff(uuid,uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,boolean,text),
  identity.withdraw_journey_crm_handoff(uuid) TO phoenix_identity_journey_crm_intake;
GRANT EXECUTE ON FUNCTION identity.fetch_journey_crm_summary(uuid,uuid,uuid) TO phoenix_identity_journey_crm_read;

COMMIT;
