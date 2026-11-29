import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { identityRenewalMetricKeys, readFounderIdentitySummary } from "../../../../website/phoenix-nova-website-v5/lib/identity-journey-founder-summary.ts";

export async function verifyFounderSummary({ query, recipient, crmFixture }) {
  const id = n => `01910000-0000-7000-8100-${String(n).padStart(12, "0")}`;
  const organization = id(300);
  const outsideOrg = id(301);
  const request = headers => new Request("https://nova.synthetic.invalid/founder/identity-summary", { headers });
  query(`INSERT INTO core.organizations(organization_id,legal_name,display_name,organization_type,country_code,
    created_by_principal_id,updated_by_principal_id) VALUES
    ('${organization}','Synthetic Identity Organization','Synthetic Identity Organization','ENTERPRISE','HK','${id(21)}','${id(21)}'),
    ('${outsideOrg}','Synthetic Outside Organization','Synthetic Outside Organization','ENTERPRISE','HK','${id(21)}','${id(21)}');
    CREATE TABLE identity_journey_test.founder_case_scope (
      organization_id uuid NOT NULL REFERENCES core.organizations,
      case_id uuid NOT NULL REFERENCES identity.cases, PRIMARY KEY (organization_id,case_id)
    );
    INSERT INTO identity_journey_test.founder_case_scope VALUES ('${organization}',:'caseId'::uuid);`, recipient);

  for (const [index, days] of [90, 91, 180, 181, 30].entries()) {
    const base = 320 + index * 10;
    const home = id(base), subject = id(base + 1), principal = id(base + 2), journeyCase = id(base + 3),
      episode = id(base + 4), doc = id(base + 5), stay = id(base + 6);
    const values = { home, subject, principal, journeyCase, episode, doc, stay, days,
      organization: days === 30 ? outsideOrg : organization };
    query(`INSERT INTO core.families(family_id,display_name) VALUES(:'home'::uuid,'Synthetic metrics household');
      INSERT INTO core.people(person_id,display_name) VALUES(:'subject'::uuid,'Synthetic subject');
      INSERT INTO auth.principals(principal_id,person_id,principal_kind,status)
        VALUES(:'principal'::uuid,:'subject'::uuid,'FAMILY','ACTIVE');
      INSERT INTO identity.cases(identity_case_id,family_id,subject_person_id,case_kind,status)
        VALUES(:'journeyCase'::uuid,:'home'::uuid,:'subject'::uuid,'SYNTHETIC_SUMMARY','UNDER_REVIEW');
      INSERT INTO identity.journey_episodes(episode_id,identity_case_id,started_on,recorded_by)
        VALUES(:'episode'::uuid,:'journeyCase'::uuid,(clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date-10,:'principal'::uuid);
      INSERT INTO docs.documents(document_id,family_id,subject_person_id,data_class,document_kind,retention_until)
        VALUES(:'doc'::uuid,:'home'::uuid,:'subject'::uuid,'IDENTITY_SENSITIVE','SYNTHETIC_METRICS',clock_timestamp()+interval '1 day');
      INSERT INTO identity.journey_date_revisions(date_revision_id,identity_case_id,episode_id,date_kind,date_basis,
        target_on,verification,document_id,verified_by,recorded_by)
        VALUES(:'stay'::uuid,:'journeyCase'::uuid,:'episode'::uuid,'STAY_EXPIRY','CASE_APPROVAL',
          (clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date + :'days'::integer,
          'VERIFIED',:'doc'::uuid,:'principal'::uuid,:'principal'::uuid);
      INSERT INTO identity_journey_test.founder_case_scope VALUES(:'organization'::uuid,:'journeyCase'::uuid);`, values);
    if (days === 90 || days === 91) {
      query(`INSERT INTO identity.journey_date_revisions(date_revision_id,identity_case_id,episode_id,date_kind,date_basis,
        target_on,verification,recorded_by) SELECT '${id(base + 7)}',identity_case_id,episode_id,'FIRST_ENTRY_DEADLINE',
        'CASE_APPROVAL',target_on,'REPORTED',:'principal'::uuid FROM identity.journey_date_revisions WHERE date_revision_id=:'stay'::uuid;
        INSERT INTO identity.journey_station_reminders(reminder_id,identity_case_id,episode_id,date_revision_id,date_kind,
          target_on,offset_days,recipient_principal_id,state,attempt_count,retry_not_before)
        SELECT '${id(base + 8)}',identity_case_id,episode_id,date_revision_id,'STAY_EXPIRY',target_on,1,:'principal'::uuid,
          'RETRY',1,clock_timestamp()+interval '5 minutes' FROM identity.journey_date_revisions WHERE date_revision_id=:'stay'::uuid;`, values);
    }
  }

  const project = id(80);
  const duplicateServiceLinks = [{ case_id: recipient.caseId, project_id: project }, { case_id: recipient.caseId, project_id: project }];
  // The same prior consultation has since been withdrawn. It is excluded by
  // the approved-source side independently of the planning case whitelist.
  const discoveredConsultations = () => query(`SELECT coalesce(jsonb_agg(jsonb_build_object(
    'case_id', reminder.identity_case_id, 'lead_event_id', receipt.lead_event_id)), '[]')
    FROM identity.journey_crm_handoffs receipt
    JOIN consent.identity_journey_crm_intents intent USING(consent_id)
    JOIN identity.journey_station_reminders reminder ON reminder.reminder_id=intent.notice_id
    WHERE intent.accepted_topic='RENEWAL' AND intent.withdrawn_at IS NULL AND intent.expires_at > clock_timestamp();`);
  assert.deepEqual(JSON.parse(discoveredConsultations()), []);

  // Seed two independent, live consultation receipts through the same
  // canonical CRM event writer used by the family handoff.  The remaining
  // rows exercise the SQL-side stale/incorrect-source filters.  None of these
  // fixtures are production identities or a second CRM model.
  const consultationFixtures = [
    { base: 400, topic: "RENEWAL", expiresInSeconds: 3600, horizon: "LATER" },
    { base: 440, topic: "RENEWAL", expiresInSeconds: 3600, horizon: "LATER" },
    { base: 560, topic: "DOCUMENT", expiresInSeconds: 3600, horizon: "TO_REVIEW" },
    { base: 520, topic: "RENEWAL", expiresInSeconds: 10, horizon: "LATER" },
  ];
  const asFamily = (fixture, sql) => {
    const ticket = query(`SELECT auth.issue_context_ticket(:'principal'::uuid,:'subject'::uuid,:'home'::uuid,
      'FAMILY',clock_timestamp()+interval '45 seconds',gen_random_uuid(),:'principal'::uuid);`, fixture, "binder");
    assert.match(ticket, /^[0-9a-f-]{36}$/);
    return query(`BEGIN;
      SELECT auth.redeem_context_ticket(:'ticket'::uuid,:'principal'::uuid);
      ${sql}
      SELECT auth.clear_context();
      COMMIT;`, { ...fixture, ticket }, "intake").split(/\r?\n/).filter(Boolean).at(-1);
  };
  const consultationValues = consultationFixtures.map(fixture => {
    const { base } = fixture;
    const values = {
      ...fixture,
      home: id(base), subject: id(base + 1), principal: id(base + 2), membership: id(base + 3),
      journeyCase: id(base + 4), episode: id(base + 5), doc: id(base + 6), stay: id(base + 7),
      reminder: id(base + 8), source: id(24), contract: crmFixture.contract,
      client: id(base + 12), lead: id(base + 13), link: id(base + 14), consent: id(base + 15),
      event: id(base + 16), organization,
    };
    query(`INSERT INTO core.families(family_id,display_name) VALUES(:'home'::uuid,'Synthetic consultation household');
      INSERT INTO core.people(person_id,display_name) VALUES(:'subject'::uuid,'Synthetic consultation subject');
      INSERT INTO auth.principals(principal_id,person_id,principal_kind,status)
        VALUES(:'principal'::uuid,:'subject'::uuid,'FAMILY','ACTIVE');
      INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from)
        VALUES(:'membership'::uuid,:'home'::uuid,:'subject'::uuid,'PRIMARY',clock_timestamp()-interval '1 day');
      INSERT INTO identity.cases(identity_case_id,family_id,subject_person_id,case_kind,status)
        VALUES(:'journeyCase'::uuid,:'home'::uuid,:'subject'::uuid,'SYNTHETIC_CONSULTATION','UNDER_REVIEW');
      INSERT INTO identity.journey_episodes(episode_id,identity_case_id,started_on,recorded_by)
        VALUES(:'episode'::uuid,:'journeyCase'::uuid,(clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date-10,:'principal'::uuid);
      INSERT INTO docs.documents(document_id,family_id,subject_person_id,data_class,document_kind,retention_until)
        VALUES(:'doc'::uuid,:'home'::uuid,:'subject'::uuid,'IDENTITY_SENSITIVE','SYNTHETIC_CONSULTATION',clock_timestamp()+interval '1 day');
      INSERT INTO identity.journey_date_revisions(date_revision_id,identity_case_id,episode_id,date_kind,date_basis,
        target_on,verification,document_id,verified_by,recorded_by)
        VALUES(:'stay'::uuid,:'journeyCase'::uuid,:'episode'::uuid,'STAY_EXPIRY','CASE_APPROVAL',
          (clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date + 365,
          'VERIFIED',:'doc'::uuid,:'principal'::uuid,:'principal'::uuid);
      INSERT INTO identity.journey_station_reminders(reminder_id,identity_case_id,episode_id,date_revision_id,date_kind,
        target_on,offset_days,recipient_principal_id,state,attempt_count,delivered_at)
        VALUES(:'reminder'::uuid,:'journeyCase'::uuid,:'episode'::uuid,:'stay'::uuid,'STAY_EXPIRY',
          (clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date + 365,365,:'principal'::uuid,'DELIVERED',1,clock_timestamp());
      INSERT INTO identity.journey_station_notices(reminder_id,published_at)
        SELECT :'reminder'::uuid,delivered_at FROM identity.journey_station_reminders WHERE reminder_id=:'reminder'::uuid;
      INSERT INTO crm.clients(client_id,family_id,client_code,relationship_started_at,created_by_principal_id,updated_by_principal_id)
        VALUES(:'client'::uuid,:'home'::uuid,concat('SYN_METRICS_',right(:'home',6)),clock_timestamp()-interval '1 day',
          '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000021');
      INSERT INTO crm.leads(lead_id,lead_source_id,contact_person_id,family_id,lead_status,qualification_status,
        assigned_principal_id,created_by_principal_id,updated_by_principal_id)
        VALUES(:'lead'::uuid,:'source'::uuid,:'subject'::uuid,:'home'::uuid,'QUALIFIED','QUALIFIED',NULL,
          '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000021');
      INSERT INTO crm.lead_identity_links(lead_identity_link_id,lead_id,target_kind,client_id,status,evidence_sha256,
        linked_by_principal_id,verified_by_principal_id,verified_at)
        VALUES(:'link'::uuid,:'lead'::uuid,'CLIENT',:'client'::uuid,'VERIFIED',repeat('d',64),
          '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000022',clock_timestamp());
      INSERT INTO consent.identity_journey_crm_intents(consent_id,notice_id,recipient_id,lead_id,verified_link_id,
        source_contract_id,accepted_topic,consent_revision,authorized_at,expires_at)
        VALUES(:'consent'::uuid,:'reminder'::uuid,:'principal'::uuid,:'lead'::uuid,:'link'::uuid,:'contract'::uuid,
          :'topic','IDENTITY_CONSULTATION_V1',clock_timestamp()-interval '1 second',
          clock_timestamp()+make_interval(secs => :'expiresInSeconds'::integer));`, values);
    const recorded = asFamily(values, `SELECT crm.assert_lead_need(:'event'::uuid,:'lead'::uuid,:'contract'::uuid,
      'IDENTITY','USER_SELECTED','ASSERT',NULL,NULL,:'consent',repeat('e',64));`);
    assert.equal(recorded, values.event);
    query(`INSERT INTO identity.journey_crm_handoffs(consent_id,lead_event_id,topic,horizon)
      VALUES(:'consent'::uuid,:'event'::uuid,:'topic',:'horizon');
      INSERT INTO identity_journey_test.founder_case_scope(organization_id,case_id)
      VALUES(:'organization'::uuid,:'journeyCase'::uuid);`, values);
    return values;
  });
  const allConsultationCandidates = () => query(`SELECT coalesce(jsonb_agg(jsonb_build_object(
    'case_id', reminder.identity_case_id, 'lead_event_id', handoff.lead_event_id)), '[]')
    FROM identity.journey_crm_handoffs handoff
    JOIN consent.identity_journey_crm_intents intent USING(consent_id)
    JOIN identity.journey_station_reminders reminder ON reminder.reminder_id=intent.notice_id
    WHERE reminder.identity_case_id IN (SELECT case_id FROM identity_journey_test.founder_case_scope
      WHERE organization_id=:'organization'::uuid);`, { organization });
  const consultationAllowlist = JSON.parse(allConsultationCandidates());
  assert.deepEqual(new Set(consultationAllowlist.map(entry => entry.lead_event_id)),
    new Set([crmFixture.event, ...consultationValues.map(fixture => fixture.event)]));
  const firstConsultation = consultationValues[0];
  // Build one additional, independently scoped service project from the first
  // live consultation receipt.  This is deliberately seeded into the existing
  // Canonical CRM/Service tables (not a test-only shadow model) so the summary
  // must prove Deal -> completed Consultation -> immutable service link ->
  // delivered notice -> exact Identity case before counting it.
  const compoundConsultation = id(580), compoundDeal = id(581), compoundProject = id(582),
    compoundSubject = id(583), compoundWorkbenchContract = id(584),
    compoundWorkbenchPayment = id(585), compoundWorkbenchOpening = id(586);
  const mixedProject = id(590), mixedSubject = id(591), mixedWorkbenchContract = id(592),
    mixedWorkbenchPayment = id(593), mixedWorkbenchOpening = id(594), mixedDomain = id(595);
  const serviceFixture = {
    ...firstConsultation,
    compoundConsultation, compoundDeal, compoundProject, compoundSubject,
    compoundWorkbenchContract, compoundWorkbenchPayment, compoundWorkbenchOpening,
    mixedProject, mixedSubject, mixedWorkbenchContract, mixedWorkbenchPayment,
    mixedWorkbenchOpening, mixedDomain,
  };
  query(`
    INSERT INTO crm.consultations(consultation_id,lead_id,client_id,family_id,subject_person_id,
      business_domain,status,owner_principal_id,scheduled_at,started_at,completed_at,
      created_by_principal_id)
    VALUES(:'compoundConsultation'::uuid,:'lead'::uuid,:'client'::uuid,:'home'::uuid,:'subject'::uuid,
      'IDENTITY','COMPLETED','01910000-0000-7000-8100-000000000021',clock_timestamp()-interval '2 hours',
      clock_timestamp()-interval '90 minutes',clock_timestamp()-interval '60 minutes',
      '01910000-0000-7000-8100-000000000021');
    INSERT INTO crm.deals(deal_id,client_id,family_id,primary_lead_id,deal_name,business_domain,
      deal_status,won_lost_reason_code,estimated_amount,currency,owner_principal_id,created_by_principal_id,updated_by_principal_id)
    VALUES(:'compoundDeal'::uuid,:'client'::uuid,:'home'::uuid,:'lead'::uuid,
      'Synthetic founder renewal service','IDENTITY','WON','SYNTHETIC_TEST',NULL,NULL,
      '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000021',
      '01910000-0000-7000-8100-000000000021');
    INSERT INTO identity.journey_crm_service_links(lead_event_id,verified_link_id,consultation_id,deal_id)
      VALUES(:'event'::uuid,:'link'::uuid,:'compoundConsultation'::uuid,:'compoundDeal'::uuid);
    INSERT INTO service.projects(service_project_id,client_id,family_id,deal_id,project_code,project_name,
      project_status,primary_domain,start_at,target_completion_at,created_by_principal_id,updated_by_principal_id)
    VALUES(:'compoundProject'::uuid,:'client'::uuid,:'home'::uuid,:'compoundDeal'::uuid,
      'SYN_FOUNDER_RENEWAL_582','Synthetic founder renewal service','ACTIVE','IDENTITY',
      clock_timestamp()-interval '1 hour',clock_timestamp()+interval '7 days',
      '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000021');
    INSERT INTO service.project_subjects(project_subject_id,service_project_id,family_id,subject_person_id,
      subject_role,data_scope,access_status,status,valid_from,created_by_principal_id)
    VALUES(:'compoundSubject'::uuid,:'compoundProject'::uuid,:'home'::uuid,:'subject'::uuid,
      'SERVICE_RECIPIENT','IDENTITY','REFERENCE_ONLY','ACTIVE',clock_timestamp()-interval '1 hour',
      '01910000-0000-7000-8100-000000000021');
    INSERT INTO service.workbench_settings(service_project_id,template_kind,service_scope,current_stage,
      document_retention_until,revision)
    VALUES(:'compoundProject'::uuid,'GENERAL','Synthetic founder renewal','DISCOVERY',clock_timestamp()+interval '7 days',1);
    INSERT INTO service.workbench_commercial_events(event_id,service_project_id,source_system,source_event_id,
      event_kind,external_reference,evidence_sha256,source_version,occurred_at,recorded_by_principal_id)
    VALUES
      (:'compoundWorkbenchContract'::uuid,:'compoundProject'::uuid,'phoenix_operations','FOUNDER_582_CONTRACT',
        'CONTRACT_SIGNED','SYN_FOUNDER_CONTRACT',repeat('c',64),1,clock_timestamp()-interval '50 minutes',
        '01910000-0000-7000-8100-000000000021'),
      (:'compoundWorkbenchPayment'::uuid,:'compoundProject'::uuid,'phoenix_operations','FOUNDER_582_PAYMENT',
        'PAYMENT_CONFIRMED','SYN_FOUNDER_PAYMENT',repeat('c',64),2,clock_timestamp()-interval '40 minutes',
        '01910000-0000-7000-8100-000000000021'),
      (:'compoundWorkbenchOpening'::uuid,:'compoundProject'::uuid,'phoenix_operations','FOUNDER_582_OPENING',
        'OPENING_APPROVED','SYN_FOUNDER_OPENING',repeat('c',64),3,clock_timestamp()-interval '30 minutes',
        '01910000-0000-7000-8100-000000000021');

    -- A second project has the same valid CRM provenance but is marked as
    -- mixed with HEALTH in the canonical domain table.  The Founder summary
    -- must exclude it rather than infer scope from primary_domain alone.
    INSERT INTO service.projects(service_project_id,client_id,family_id,deal_id,project_code,project_name,
      project_status,primary_domain,start_at,target_completion_at,created_by_principal_id,updated_by_principal_id)
    VALUES(:'mixedProject'::uuid,:'client'::uuid,:'home'::uuid,:'compoundDeal'::uuid,
      'SYN_FOUNDER_MIXED_590','Synthetic mixed-domain project','ACTIVE','IDENTITY',
      clock_timestamp()-interval '1 hour',clock_timestamp()+interval '7 days',
      '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000021');
    INSERT INTO service.project_subjects(project_subject_id,service_project_id,family_id,subject_person_id,
      subject_role,data_scope,access_status,status,valid_from,created_by_principal_id)
    VALUES(:'mixedSubject'::uuid,:'mixedProject'::uuid,:'home'::uuid,:'subject'::uuid,
      'SERVICE_RECIPIENT','IDENTITY','REFERENCE_ONLY','ACTIVE',clock_timestamp()-interval '1 hour',
      '01910000-0000-7000-8100-000000000021');
    INSERT INTO service.project_domains(project_domain_id,service_project_id,business_domain,created_by_principal_id)
    VALUES(:'mixedDomain'::uuid,:'mixedProject'::uuid,'HEALTH',
      '01910000-0000-7000-8100-000000000021');
    INSERT INTO service.workbench_settings(service_project_id,template_kind,service_scope,current_stage,
      document_retention_until,revision)
    VALUES(:'mixedProject'::uuid,'GENERAL','Synthetic mixed-domain renewal','DISCOVERY',clock_timestamp()+interval '7 days',1);
    INSERT INTO service.workbench_commercial_events(event_id,service_project_id,source_system,source_event_id,
      event_kind,external_reference,evidence_sha256,source_version,occurred_at,recorded_by_principal_id)
    VALUES
      (:'mixedWorkbenchContract'::uuid,:'mixedProject'::uuid,'phoenix_operations','FOUNDER_590_CONTRACT',
        'CONTRACT_SIGNED','SYN_MIXED_CONTRACT',repeat('c',64),1,clock_timestamp()-interval '50 minutes',
        '01910000-0000-7000-8100-000000000021'),
      (:'mixedWorkbenchPayment'::uuid,:'mixedProject'::uuid,'phoenix_operations','FOUNDER_590_PAYMENT',
        'PAYMENT_CONFIRMED','SYN_MIXED_PAYMENT',repeat('c',64),2,clock_timestamp()-interval '40 minutes',
        '01910000-0000-7000-8100-000000000021'),
      (:'mixedWorkbenchOpening'::uuid,:'mixedProject'::uuid,'phoenix_operations','FOUNDER_590_OPENING',
        'OPENING_APPROVED','SYN_MIXED_OPENING',repeat('c',64),3,clock_timestamp()-interval '30 minutes',
        '01910000-0000-7000-8100-000000000021');`, serviceFixture);
  assert.equal(query(`SELECT count(*) FROM identity.journey_crm_service_links
    WHERE lead_event_id=:'event'::uuid AND consultation_id=:'compoundConsultation'::uuid
      AND deal_id=:'compoundDeal'::uuid;`, serviceFixture), "1");
  assert.equal(query(`SELECT service.workbench_opened(:'compoundProject'::uuid)
    AND service.workbench_opened(:'mixedProject'::uuid);`, serviceFixture), "t");

  const otherCase = id(417);
  query(`INSERT INTO identity.cases(identity_case_id,family_id,subject_person_id,case_kind,status)
    VALUES(:'otherCase'::uuid,:'home'::uuid,:'subject'::uuid,'SYNTHETIC_OTHER_CONSULTATION','UNDER_REVIEW');
    INSERT INTO identity_journey_test.founder_case_scope VALUES(:'organization'::uuid,:'otherCase'::uuid);`,
  { ...firstConsultation, otherCase });
  const allowed = { role: "FOUNDER", domain: "IDENTITY", purpose: "IDENTITY_RENEWAL_SUMMARY", organizationId: organization,
    expiresAt: Date.now() + 60_000, policy: { revision: "synthetic-policy-v1", minimumHouseholds: 2 } };
  let includeHealthMixed = true;
  const founderProjectAllowlist = () => [
    ...duplicateServiceLinks,
    { case_id: useOtherCase ? otherCase : firstConsultation.journeyCase, project_id: compoundProject },
    { case_id: useOtherCase ? otherCase : firstConsultation.journeyCase, project_id: compoundProject },
    ...(includeHealthMixed ? [{ case_id: firstConsultation.journeyCase, project_id: mixedProject }] : []),
  ];
  let approved = allowed;
  let revoked = false;
  let hasData = true;
  let badProvider = false;
  let useOtherCase = false;
  let excludeRenewedCase = false;
  let lastPreparedRequestId;
  const audits = [];
  const provider = {
    async bind() {
      if (!approved || approved.organizationId !== organization) return null;
      return {
        ...approved,
        async assertCurrent() { return !revoked; },
        async recordAudit(requestId, phase) {
          audits.push(phase);
          if (phase === "PREPARED") lastPreparedRequestId = requestId;
        },
        async readAggregates(k) {
          const consultations = useOtherCase ? consultationAllowlist.map(entry => entry.lead_event_id === firstConsultation.event
            ? { ...entry, case_id: otherCase } : entry) : consultationAllowlist;
          const data = JSON.parse(query(`SELECT identity.founder_renewal_metrics(:'organization'::uuid,
            ARRAY(SELECT case_id FROM identity_journey_test.founder_case_scope
              WHERE organization_id=:'organization'::uuid AND :'hasData'::boolean
                AND (NOT :'excludeRenewedCase'::boolean OR case_id<>:'renewedCase'::uuid)),
            :'consultations'::jsonb, :'projects'::jsonb, :'k'::integer);`,
          { organization, hasData, excludeRenewedCase, renewedCase: recipient.caseId, k, consultations: JSON.stringify(consultations),
            projects: JSON.stringify(founderProjectAllowlist()) }));
          if (badProvider) data.metrics.verifiedRenewalDates = 1;
          return { ...data, internalCaseIds: [recipient.caseId], leadIds: [crmFixture.lead] };
        },
      };
    },
  };
  const read = () => readFounderIdentitySummary(request(), provider);
  assert.equal((await readFounderIdentitySummary(request())).status, 403);
  assert.equal((await readFounderIdentitySummary(request({ "x-role": "FOUNDER" }), provider)).status, 403);
  for (const invalid of [null, { ...allowed, role: "DISPATCHER" }, { ...allowed, organizationId: outsideOrg },
    { ...allowed, domain: "EDUCATION" }, { ...allowed, purpose: "SALES_OUTREACH" },
    { ...allowed, policy: null }, { ...allowed, expiresAt: Date.now() - 1 }]) {
    approved = invalid;
    assert.equal((await read()).status, 403);
  }
  assert.equal(audits.length, 0);
  const expiryFixture = consultationValues.at(-1);
  const expiresInMilliseconds = Number(query(`SELECT ceil(extract(epoch FROM expires_at-clock_timestamp())*1000)
    FROM consent.identity_journey_crm_intents WHERE consent_id=:'consent'::uuid;`, expiryFixture));
  assert.ok(Number.isFinite(expiresInMilliseconds) && expiresInMilliseconds <= 10_000);
  if (expiresInMilliseconds >= 0) await delay(expiresInMilliseconds + 10);
  assert.equal(query(`SELECT expires_at <= clock_timestamp() AND withdrawn_at IS NULL
    FROM consent.identity_journey_crm_intents WHERE consent_id=:'consent'::uuid;`, expiryFixture), "t");
  approved = allowed;
  const overview = await read();
  assert.equal(overview.status, 200);
  assert.equal(overview.headers.get("cache-control"), "private, no-store");
  const data = await overview.json();
  assert.deepEqual(Object.keys(data).sort(), ["asOfDate", "metrics", "status"]);
  assert.deepEqual(Object.keys(data.metrics).sort(), [...identityRenewalMetricKeys].sort());
  assert.deepEqual(data.metrics, {
    dueWithin90Days: 2, dueIn91To180Days: 2, datesToVerify: 2, reminderFailures: 2,
    authorizedRenewalConsultations: 2, unassignedIdentityLeads: 2, renewalServicesInProgress: 2,
    renewalServicesCompleted: null, verifiedRenewalDates: null, serviceExceptions: null,
  });
  assert.deepEqual(audits, ["ATTEMPT", "PREPARED"]);
  const requestId = lastPreparedRequestId;
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  excludeRenewedCase = true;
  const withoutRenewedCase = await read();
  assert.equal(withoutRenewedCase.status, 200);
  const { metrics: withoutRenewedMetrics } = await withoutRenewedCase.json();
  assert.equal(withoutRenewedMetrics.dueWithin90Days, null);
  assert.equal(withoutRenewedMetrics.renewalServicesInProgress, null);
  assert.equal(withoutRenewedMetrics.authorizedRenewalConsultations, data.metrics.authorizedRenewalConsultations,
    "the withdrawn consultation must not contribute a current lead");
  excludeRenewedCase = false;
  includeHealthMixed = false;
  const withoutMixedDomain = await read();
  assert.equal(withoutMixedDomain.status, 200);
  assert.equal((await withoutMixedDomain.json()).metrics.renewalServicesInProgress, 2,
    "a mixed HEALTH project is excluded without changing the two valid in-progress projects");
  includeHealthMixed = true;
  useOtherCase = true;
  const mismatched = await read();
  assert.equal(mismatched.status, 200);
  const { metrics: mismatchedMetrics } = await mismatched.json();
  assert.equal(mismatchedMetrics.authorizedRenewalConsultations, null);
  assert.equal(mismatchedMetrics.unassignedIdentityLeads, null);
  assert.equal(mismatchedMetrics.renewalServicesInProgress, null,
    "a same-person alternate case cannot authorize the service project cohort");
  useOtherCase = false;

  // Observe status branches for the same authorized projects. Roll back the
  // synthetic snapshots so the original renewal remains intact for recovery.
  const projectStatusMetrics = setup => JSON.parse(query(`BEGIN;
    ${setup}
    SELECT identity.founder_renewal_metrics(:'organization'::uuid,
      ARRAY(SELECT case_id FROM identity_journey_test.founder_case_scope WHERE organization_id=:'organization'::uuid),
      '[]', :'projects'::jsonb, 2);
    ROLLBACK;`, { organization, project, compoundProject, blockedTask: id(587),
      projects: JSON.stringify(founderProjectAllowlist()) })).metrics;
  const exceptionMetrics = projectStatusMetrics(`
    UPDATE service.projects SET project_status='ON_HOLD' WHERE service_project_id=:'project'::uuid;
    INSERT INTO service.tasks(task_id,service_project_id,task_type,task_title,task_status,priority,
      created_by_principal_id,updated_by_principal_id)
    VALUES(:'blockedTask'::uuid,:'compoundProject'::uuid,'SYNTHETIC_SCOPE_REVIEW','Synthetic review','BLOCKED','MEDIUM',
      '01910000-0000-7000-8100-000000000021','01910000-0000-7000-8100-000000000021');`);
  assert.equal(exceptionMetrics.serviceExceptions, 2);
  assert.equal(exceptionMetrics.renewalServicesInProgress, null);
  const completionMetrics = projectStatusMetrics(`
    UPDATE service.projects SET project_status='COMPLETED',completed_at=transaction_timestamp()
      WHERE service_project_id IN (:'project'::uuid,:'compoundProject'::uuid);
    UPDATE service.project_subjects SET status='ENDED',valid_until=transaction_timestamp(),
      ended_by_principal_id='01910000-0000-7000-8100-000000000021'
      WHERE service_project_id IN (:'project'::uuid,:'compoundProject'::uuid) AND status='ACTIVE';`);
  assert.equal(completionMetrics.renewalServicesCompleted, 2);
  assert.equal(completionMetrics.renewalServicesInProgress, null);

  hasData = false;
  assert.deepEqual(await (await read()).json(), { status: "NO_DATA" });
  hasData = true;
  badProvider = true;
  assert.equal((await read()).status, 503);
  badProvider = false;
  revoked = true;
  assert.equal((await read()).status, 403);
  assert.equal(query(`SELECT bool_and(NOT has_function_privilege(role_name,
    'identity.founder_renewal_metrics(uuid,uuid[],jsonb,jsonb,integer)', 'EXECUTE')) FROM unnest(ARRAY[
      'phoenix_canonical_app','phoenix_canonical_reader','phoenix_canonical_service_workbench',
      'phoenix_identity_journey_crm_read','phoenix_identity_journey_crm_conversion'
    ]::name[]) role_name;`), "t");
  console.log("PASS scoped Founder summary: renewal consent, exact case and project, active/completed/exception counts, HEALTH exclusion and small household suppression");
  return { requestId, matchedCaseId: recipient.caseId, aggregateScopeCheck: "PASS",
    dueWithin90Days: data.metrics.dueWithin90Days, renewalServicesInProgress: data.metrics.renewalServicesInProgress,
    verifiedRenewalDates: data.metrics.verifiedRenewalDates };
}
