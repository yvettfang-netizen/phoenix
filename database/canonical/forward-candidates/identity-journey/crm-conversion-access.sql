-- Isolated operating boundary for the existing identity renewal CRM chain.
BEGIN;
DO $guard$
BEGIN
  IF current_database() !~ '^phoenix_identity_journey_synthetic_[a-z0-9_]+$' THEN
    RAISE EXCEPTION 'IDENTITY_JOURNEY_SYNTHETIC_DATABASE_REQUIRED';
  END IF;
END
$guard$;

CREATE ROLE phoenix_identity_journey_crm_conversion NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE phoenix_identity_journey_crm_conversion_executor NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

GRANT USAGE ON SCHEMA auth, identity TO phoenix_identity_journey_crm_conversion;
GRANT EXECUTE ON FUNCTION auth.redeem_context_ticket(uuid,uuid), auth.clear_context()
  TO phoenix_identity_journey_crm_conversion;

GRANT USAGE ON SCHEMA auth, crm, identity, audit TO phoenix_identity_journey_crm_conversion_executor;
GRANT EXECUTE ON FUNCTION auth.current_family_id(), crm.is_crm_service(),
  audit.record_write_decision(text,text,uuid,boolean,text),
  crm.create_consultation(uuid,uuid,uuid,uuid,uuid,text,text,text,uuid,timestamptz,uuid),
  crm.transition_consultation(uuid,text,text,text,uuid),
  crm.create_managed_deal(uuid,uuid,uuid,uuid,uuid,uuid,text,text,numeric,text,timestamptz,uuid,uuid,uuid),
  identity.schedule_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid),
  identity.create_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid)
  TO phoenix_identity_journey_crm_conversion_executor;

-- Reuse the exact consent lock without inheriting the intake executor's
-- authority to create or withdraw any customer consent.
ALTER FUNCTION identity.lock_journey_crm_need(uuid,uuid,uuid,boolean)
  SECURITY DEFINER SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION identity.lock_journey_crm_need(uuid,uuid,uuid,boolean)
  OWNER TO phoenix_identity_journey_crm_executor;
GRANT EXECUTE ON FUNCTION identity.lock_journey_crm_need(uuid,uuid,uuid,boolean)
  TO phoenix_identity_journey_crm_conversion_executor;

GRANT SELECT (principal_id, principal_kind, status), UPDATE (principal_id)
  ON auth.principals TO phoenix_identity_journey_crm_conversion_executor;
GRANT SELECT (consultation_id, lead_id, client_id, family_id, subject_person_id, business_domain,
  owner_principal_id, scheduled_at, status), UPDATE (consultation_id)
  ON crm.consultations TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_conversion_consultation_scope ON crm.consultations FOR ALL
  TO phoenix_identity_journey_crm_conversion_executor
  USING (crm.is_crm_service() AND family_id = auth.current_family_id() AND business_domain = 'IDENTITY')
  WITH CHECK (false);

GRANT SELECT (consultation_event_id, consultation_id, event_kind, from_status, to_status)
  ON crm.consultation_events TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_conversion_consultation_event_scope ON crm.consultation_events FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (EXISTS (SELECT 1 FROM crm.consultations c WHERE c.consultation_id = consultation_events.consultation_id));

GRANT SELECT (deal_id, primary_lead_id, client_id, family_id, business_domain, deal_name, estimated_amount, currency)
  ON crm.deals TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_conversion_deal_scope ON crm.deals FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (crm.is_crm_service() AND family_id = auth.current_family_id() AND business_domain = 'IDENTITY');

GRANT SELECT (deal_event_id, deal_id, event_kind)
  ON crm.deal_events TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_conversion_deal_event_scope ON crm.deal_events FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (EXISTS (SELECT 1 FROM crm.deals d WHERE d.deal_id = deal_events.deal_id));

GRANT SELECT (sales_assignment_id, deal_id)
  ON crm.sales_assignments TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_conversion_assignment_scope ON crm.sales_assignments FOR SELECT
  TO phoenix_identity_journey_crm_conversion_executor
  USING (EXISTS (SELECT 1 FROM crm.deals d WHERE d.deal_id = sales_assignments.deal_id));

GRANT SELECT, INSERT (lead_event_id, verified_link_id, consultation_id), UPDATE (deal_id)
  ON identity.journey_crm_service_links TO phoenix_identity_journey_crm_conversion_executor;
CREATE POLICY journey_conversion_service_link_scope ON identity.journey_crm_service_links FOR ALL
  TO phoenix_identity_journey_crm_conversion_executor
  USING (EXISTS (SELECT 1 FROM crm.consultations c WHERE c.consultation_id = journey_crm_service_links.consultation_id))
  WITH CHECK (EXISTS (SELECT 1 FROM crm.consultations c WHERE c.consultation_id = journey_crm_service_links.consultation_id)
    AND (deal_id IS NULL OR EXISTS (SELECT 1 FROM crm.deals d WHERE d.deal_id = journey_crm_service_links.deal_id)));

-- The private serving adapter must derive p_owner from a Dispatcher-approved
-- assignment and p_adviser from the verified STAFF session. Only the latter
-- can start or complete an existing consultation.
CREATE FUNCTION identity.book_journey_crm_consultation(
  p_need uuid, p_consent uuid, p_link uuid, p_consultation uuid,
  p_owner uuid, p_scheduled timestamptz, p_event uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  result uuid;
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_conversion','USAGE')
    OR crm.is_crm_service() IS NOT TRUE THEN RETURN NULL; END IF;
  result := identity.schedule_journey_crm_consultation(p_need,p_consent,p_link,p_consultation,p_owner,p_scheduled,p_event);
  PERFORM audit.record_write_decision('BOOK','IDENTITY_CRM_CONVERSION',p_need,result IS NOT NULL,
    CASE WHEN result IS NOT NULL THEN 'LINKED_CONSULTATION' ELSE 'CONSENT_OR_BOOKING_SCOPE_DENIED' END);
  RETURN result;
END
$fn$;

CREATE FUNCTION identity.follow_up_journey_crm_consultation(
  p_need uuid, p_consent uuid, p_link uuid, p_consultation uuid, p_adviser uuid, p_next text, p_event uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  binding record;
  allowed boolean := false;
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_conversion','USAGE')
    OR crm.is_crm_service() IS NOT TRUE THEN RETURN false; END IF;
  IF p_next IN ('IN_PROGRESS','COMPLETED') THEN
    SELECT * INTO binding FROM identity.lock_journey_crm_need(p_need,p_consent,p_link);
    IF FOUND THEN
      PERFORM 1 FROM identity.journey_crm_service_links link
        JOIN crm.consultations c ON c.consultation_id = link.consultation_id
        JOIN auth.principals adviser ON adviser.principal_id = c.owner_principal_id
        WHERE link.lead_event_id = p_need AND link.verified_link_id = p_link AND c.consultation_id = p_consultation
          AND c.family_id = binding.family AND c.client_id = binding.client AND c.lead_id = binding.lead
          AND c.subject_person_id = binding.subject AND c.business_domain = 'IDENTITY'
          AND adviser.principal_id = p_adviser AND adviser.principal_kind = 'ADVISOR' AND adviser.status = 'ACTIVE'
        FOR UPDATE OF c FOR SHARE OF adviser;
      IF FOUND THEN
        IF EXISTS (SELECT 1 FROM crm.consultation_events e
          WHERE e.consultation_event_id = p_event AND e.consultation_id = p_consultation
            AND e.event_kind = 'STATUS_CHANGED' AND e.to_status = p_next
            AND e.from_status = CASE WHEN p_next = 'IN_PROGRESS' THEN 'SCHEDULED' ELSE 'IN_PROGRESS' END)
        THEN allowed := true;
        ELSE
          BEGIN
            allowed := crm.transition_consultation(p_consultation,p_next,
              'IDENTITY_RENEWAL_REVIEW','IDENTITY_RENEWAL_SERVICE',p_event);
          EXCEPTION WHEN unique_violation THEN
            -- The native transition and its event are in the same subtransaction.
            allowed := false;
          END;
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN audit.record_write_decision('FOLLOW_UP','IDENTITY_CRM_CONVERSION',p_need,allowed,
    CASE WHEN allowed THEN 'LINKED_CONSULTATION_FOLLOW_UP' ELSE 'CONSENT_ADVISER_OR_STAGE_DENIED' END);
END
$fn$;

CREATE FUNCTION identity.open_journey_crm_deal(
  p_need uuid, p_consent uuid, p_deal uuid, p_assignment uuid, p_name text,
  p_amount numeric, p_currency text, p_event uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
DECLARE
  result uuid;
BEGIN
  IF NOT pg_has_role(session_user,'phoenix_identity_journey_crm_conversion','USAGE')
    OR crm.is_crm_service() IS NOT TRUE THEN RETURN NULL; END IF;
  result := identity.create_journey_crm_deal(p_need,p_consent,p_deal,p_assignment,p_name,p_amount,p_currency,p_event);
  PERFORM audit.record_write_decision('OPEN_DEAL','IDENTITY_CRM_CONVERSION',p_need,result IS NOT NULL,
    CASE WHEN result IS NOT NULL THEN 'LINKED_RENEWAL_DEAL' ELSE 'CONSENT_OR_DEAL_SCOPE_DENIED' END);
  RETURN result;
END
$fn$;

-- Keep generic CRM's normal commands available for other consultations and
-- cancellation. Continuing a linked identity consultation requires the scoped
-- conversion command. Its caller has no direct canonical transition privilege.
CREATE FUNCTION identity.guard_linked_journey_crm_follow_up() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $fn$
BEGIN
  IF OLD.business_domain = 'IDENTITY' AND NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN ('IN_PROGRESS','COMPLETED')
    AND NOT pg_has_role(session_user,'phoenix_identity_journey_crm_conversion','USAGE')
    AND EXISTS (SELECT 1 FROM identity.journey_crm_service_links l WHERE l.consultation_id = OLD.consultation_id)
  THEN RAISE EXCEPTION 'IDENTITY_JOURNEY_STEP_REQUIRES_CONVERSION_ROLE'; END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER journey_crm_linked_follow_up_requires_scope BEFORE UPDATE OF status ON crm.consultations
FOR EACH ROW EXECUTE FUNCTION identity.guard_linked_journey_crm_follow_up();

ALTER FUNCTION identity.book_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid)
  OWNER TO phoenix_identity_journey_crm_conversion_executor;
ALTER FUNCTION identity.follow_up_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,text,uuid)
  OWNER TO phoenix_identity_journey_crm_conversion_executor;
ALTER FUNCTION identity.open_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid)
  OWNER TO phoenix_identity_journey_crm_conversion_executor;
ALTER FUNCTION identity.guard_linked_journey_crm_follow_up()
  OWNER TO phoenix_identity_journey_crm_conversion_executor;

REVOKE ALL ON FUNCTION identity.book_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid),
  identity.follow_up_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,text,uuid),
  identity.open_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid),
  identity.guard_linked_journey_crm_follow_up()
  FROM PUBLIC, phoenix_canonical_app, phoenix_canonical_reader, phoenix_canonical_service_workbench;
GRANT EXECUTE ON FUNCTION identity.book_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid),
  identity.follow_up_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,text,uuid),
  identity.open_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid)
  TO phoenix_identity_journey_crm_conversion;

COMMIT;
