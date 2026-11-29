import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function verifyRenewalLineage({ query, recipient, crmFixture, nextNotice, nextRevision, authorization, founder }) {
  const rows = JSON.parse(query(`
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'familyId', c.family_id, 'caseId', c.identity_case_id, 'episodeId', previous.episode_id,
      'oldRevisionId',previous.date_revision_id,'originalNoticeId', original.reminder_id,
      'originalDeliveredAt', original_receipt.published_at,'originalFirstReadAt', original_read.read_at,
      'consultationConsentId', intent.consent_id, 'leadId',intent.lead_id, 'needEventId',need.lead_event_id,
      'consultationId', origin.consultation_id, 'clientId',p.client_id, 'dealId',p.deal_id,'projectId',p.service_project_id,
      'reviewEventId', task_event.task_event_id, 'reviewTaskId', task.task_id, 'decisionId', decision.fact_id,
      'newRevisionId', current_date_record.date_revision_id, 'newNoticeId', next_job.reminder_id,
      'newDeliveredAt', new_receipt.published_at, 'newFirstReadAt', new_read.read_at,
      'reminderAuthorizationId', station_grant.authorization_id,
      'syntheticOperations', (SELECT jsonb_agg(jsonb_build_object('eventId',commercial.event_id,'kind',commercial.event_kind)
        ORDER BY commercial.source_version) FROM service.workbench_commercial_events commercial
        WHERE commercial.service_project_id=p.service_project_id AND commercial.source_system='phoenix_operations')
    )), '[]'::jsonb)
    FROM identity.cases c
    JOIN identity.journey_date_revisions previous USING (identity_case_id)
    JOIN identity.journey_station_reminders original ON original.date_revision_id=previous.date_revision_id
      AND original.identity_case_id=c.identity_case_id AND original.episode_id=previous.episode_id
    JOIN identity.journey_station_notices original_receipt ON original_receipt.reminder_id=original.reminder_id
    JOIN identity.journey_station_notice_reads original_read ON original_read.reminder_id=original.reminder_id
    JOIN consent.identity_journey_crm_intents intent ON intent.notice_id=original.reminder_id
      AND intent.recipient_id=original.recipient_principal_id AND intent.withdrawn_at IS NOT NULL
    JOIN identity.journey_crm_handoffs handoff USING (consent_id)
    JOIN crm.lead_events need ON need.lead_event_id=handoff.lead_event_id AND need.lead_id=intent.lead_id
    JOIN identity.journey_crm_service_links origin ON origin.lead_event_id=need.lead_event_id
      AND origin.verified_link_id=intent.verified_link_id
    JOIN crm.consultations consultation ON consultation.consultation_id=origin.consultation_id
      AND consultation.family_id=c.family_id AND consultation.lead_id=need.lead_id AND consultation.status='COMPLETED'
    JOIN service.projects p ON p.deal_id=origin.deal_id AND p.family_id=c.family_id AND p.client_id=consultation.client_id
    JOIN identity.journey_date_revisions current_date_record ON current_date_record.supersedes_id=previous.date_revision_id
      AND current_date_record.identity_case_id=c.identity_case_id AND current_date_record.verification='VERIFIED'
    JOIN identity.external_facts decision ON decision.fact_id=current_date_record.official_fact_id
      AND decision.identity_case_id=c.identity_case_id AND decision.fact_kind='DECISION'
    JOIN identity.journey_renewal_attestations attestation ON attestation.decision_id=decision.fact_id
      AND attestation.prior_revision_id=previous.date_revision_id
    JOIN service.tasks task ON task.task_id=attestation.review_task_id AND task.service_project_id=p.service_project_id
    JOIN service.task_events task_event ON task_event.task_id=task.task_id
      AND task_event.to_status='COMPLETED' AND task_event.reason_code='IDENTITY_RENEWAL_RESULT_VERIFIED'
    JOIN identity.journey_station_reminders next_job ON next_job.date_revision_id=current_date_record.date_revision_id
      AND next_job.recipient_principal_id=original.recipient_principal_id AND next_job.state='DELIVERED'
    JOIN identity.journey_station_notices new_receipt ON new_receipt.reminder_id=next_job.reminder_id
    JOIN identity.journey_station_notice_reads new_read ON new_read.reminder_id=next_job.reminder_id
    JOIN consent.identity_journey_station_grants station_grant ON station_grant.identity_case_id=c.identity_case_id
      AND station_grant.recipient_principal_id=next_job.recipient_principal_id AND station_grant.family_id=c.family_id
      AND station_grant.granted_at <= new_receipt.published_at AND station_grant.expires_at > new_receipt.published_at
      AND (station_grant.withdrawn_at IS NULL OR station_grant.withdrawn_at > new_receipt.published_at)
    WHERE c.family_id=:'familyId'::uuid AND c.identity_case_id=:'caseId'::uuid
      AND original.reminder_id=:'noticeId'::uuid AND intent.consent_id=:'consent'::uuid
      AND need.lead_event_id=:'event'::uuid AND p.client_id=:'client'::uuid
      AND current_date_record.date_revision_id=:'nextRevision'::uuid AND next_job.reminder_id=:'nextNotice'::uuid
      AND station_grant.authorization_id=:'authorization'::uuid;
  `, { ...recipient, consent: crmFixture.consent, event: crmFixture.event, client: crmFixture.client,
    nextNotice, nextRevision, authorization }));
  assert.equal(rows.length, 1, "the case must have exactly one connected renewal lineage");
  const lineage = rows[0];
  assert.equal(founder.matchedCaseId, lineage.caseId);
  assert.equal(founder.aggregateScopeCheck, "PASS");
  assert.equal(founder.verifiedRenewalDates, null, "one verified renewal remains suppressed");
  assert.ok(Date.parse(lineage.originalFirstReadAt) >= Date.parse(lineage.originalDeliveredAt));
  assert.ok(Date.parse(lineage.newFirstReadAt) >= Date.parse(lineage.newDeliveredAt));
  assert.deepEqual(lineage.syntheticOperations.map(event => event.kind),
    ["CONTRACT_SIGNED", "PAYMENT_CONFIRMED", "PAYMENT_REVERSED", "PAYMENT_CONFIRMED", "OPENING_APPROVED"]);

  const directory = process.env.IDENTITY_LINEAGE_EVIDENCE_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "renewal-lineage.json"), JSON.stringify({
      scope: "ISOLATED_SYNTHETIC_CI",
      sourceSha: process.env.IDENTITY_LINEAGE_SOURCE_SHA,
      postgresVersion: query("SHOW server_version;"),
      lineage, founder,
    }, null, 2));
  }
  console.log("PASS connected identity lineage: original notice, withdrawn consultation, authorized service, renewed expiry, next notice and Founder cohort");
}
