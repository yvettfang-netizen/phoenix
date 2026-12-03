import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleIdentityTimeline, identityTimelinePath } from "../../../../website/phoenix-nova-website-v5/lib/identity-journey-timeline.ts";

export async function verifyTimeline({ query, recipient, authConfig, browser, renewalBrowser, onRenewal }) {
  const renewalSql = readFileSync(new URL("./verify-renewal.sql", import.meta.url), "utf8");
  const checksMarker = "-- RENEWAL_COMMITTED_CHECKS";
  const checks = renewalSql.indexOf(checksMarker);
  assert.ok(checks > 0, "renewal verification checks are present");
  const bootstrapFixture = renewalSql.slice(0, checks);
  const committedChecks = renewalSql.slice(checks + checksMarker.length);

  // Bootstrap is restricted to the disposable evidence fixture.  The
  // trusted Advisor ticket is issued by the existing binder LOGIN, then
  // redeemed by the isolated renewal LOGIN for the stale/positive/replay
  // service bridge.  This keeps the real typed write out of superuser-like
  // fixture setup while preserving the original committed postconditions.
  query(bootstrapFixture);
  const advisorPrincipal = "01910000-0000-7000-8100-000000000041";
  const advisorPerson = "01910000-0000-7000-8100-000000000040";
  const subjectPerson = "01910000-0000-7000-8100-000000000002";
  const reviewTask = "01910000-0000-7000-8100-000000000115";
  const project = "01910000-0000-7000-8100-000000000080";
  const documentReadConsent = "01910000-0000-7000-8100-000000000063";
  const evidenceFunction = "identity.record_journey_renewal_evidence(uuid,uuid,integer,uuid,uuid,uuid,date)";
  const wrongKindVersion = "01910000-0000-7000-8100-000000000065";
  const updated = "01910000-0000-7000-8100-000000000050";
  const oldPending = "01910000-0000-7000-8100-000000000056";
  const newDue = "01910000-0000-7000-8100-000000000057";
  const newLater = "01910000-0000-7000-8100-000000000058";
  const alreadyLate = "01910000-0000-7000-8100-000000000059";
  const oldDelivered = "01910000-0000-7000-8100-000000000009";
  const staleEvent = "01910000-0000-7000-8100-000000000153";
  const reviewEvent = "01910000-0000-7000-8100-000000000151";
  const replayEvent = "01910000-0000-7000-8100-000000000154";
  const state = query(`SELECT w.revision::text || '|' || r.claim_token::text
    FROM service.tasks t
    JOIN service.workbench_settings w USING (service_project_id)
    JOIN identity.journey_station_reminders r ON r.reminder_id=:'oldPending'::uuid
    WHERE t.task_id=:'reviewTask'::uuid AND t.task_status='IN_PROGRESS';`,
  { reviewTask, oldPending });
  const [workbenchRevision, pastToken] = state.split("|");
  assert.match(workbenchRevision ?? "", /^\d+$/);
  assert.match(pastToken ?? "", /^[0-9a-f-]{36}$/);
  const oldReceiptBefore = query(`SELECT published_at::text FROM identity.journey_station_notices
    WHERE reminder_id=:'oldDelivered'::uuid;`, { oldDelivered });
  const oldLeaseBefore = query(`SELECT state || '|' || coalesce(claim_token::text, '')
    FROM identity.journey_station_reminders WHERE reminder_id=:'oldPending'::uuid;`, { oldPending });
  assert.match(oldReceiptBefore, /^\d{4}-\d{2}-\d{2} /);
  assert.equal(oldLeaseBefore, `PENDING|${pastToken}`);
  const revision = Number(workbenchRevision);

  const issueAdvisorTicket = () => {
    const ticket = query(`SELECT auth.issue_context_ticket(
        :'advisorPrincipal'::uuid, :'advisorPerson'::uuid, :'familyId'::uuid,
        'ADVISOR', clock_timestamp()+interval '45 seconds', gen_random_uuid(),
        :'advisorPrincipal'::uuid);`,
    { advisorPrincipal, advisorPerson, familyId: recipient.familyId }, "binder");
    assert.match(ticket, /^[0-9a-f-]{36}$/, "binder issued Advisor ticket");
    return ticket;
  };
  const withEvidenceConsent = (statement) => {
    const scope = { familyId: recipient.familyId, familyPrincipal: recipient.principalId,
      subjectPerson, advisorPerson, documentReadConsent };
    const ticket = query(`SELECT auth.issue_context_ticket(:'familyPrincipal'::uuid,:'subjectPerson'::uuid,
      :'familyId'::uuid,'FAMILY',clock_timestamp()+interval '45 seconds',gen_random_uuid(),:'familyPrincipal'::uuid);`,
    scope, "binder");
    assert.match(ticket, /^[0-9a-f-]{36}$/);
    return query(`BEGIN;
      SELECT auth.redeem_context_ticket(:'ticket'::uuid,:'familyPrincipal'::uuid);
      ${statement}
      SELECT auth.clear_context();
      COMMIT;`, { ...scope, ticket }, "app");
  };
  const readRenewal = (projectId = project) => {
    const output = query(`BEGIN;
      SELECT auth.redeem_context_ticket(:'ticket'::uuid, :'advisorPrincipal'::uuid);
      SELECT identity.read_journey_workbench_renewals(:'projectId'::uuid);
      SELECT auth.clear_context();
      COMMIT;`, { ticket: issueAdvisorTicket(), advisorPrincipal, projectId }, "renewal");
    return JSON.parse(output.split(/\r?\n/).filter(Boolean).at(-1));
  };
  // Reuse the exact target date persisted by the bootstrap fixture rather
  // than recomputing the Hong Kong date across a midnight boundary.
  const expectedTarget = query(`SELECT to_char(verified_target_on, 'YYYY-MM-DD')
    FROM identity.journey_renewal_attestations
    WHERE decision_id='01910000-0000-7000-8100-000000000052'::uuid;`);
  const recordEvidence = ({
    projectId = project,
    taskId = reviewTask,
    expectedRevision = revision,
    priorRevision = "01910000-0000-7000-8100-000000000049",
    decisionId = "01910000-0000-7000-8100-000000000051",
    documentVersion = "01910000-0000-7000-8100-000000000046",
    verifiedTarget = expectedTarget,
  } = {}) => {
    const output = query(`BEGIN;
      SELECT auth.redeem_context_ticket(:'ticket'::uuid, :'advisorPrincipal'::uuid);
      SELECT identity.record_journey_renewal_evidence(
        :'projectId'::uuid, :'taskId'::uuid, :'expectedRevision'::integer,
        :'priorRevision'::uuid, :'decisionId'::uuid, :'documentVersion'::uuid,
        :'verifiedTarget'::date)::text AS evidence_result \\gset
      SELECT auth.clear_context();
      SELECT :'evidence_result';
      COMMIT;`, {
      ticket: issueAdvisorTicket(), advisorPrincipal, projectId, taskId,
      expectedRevision, priorRevision, decisionId, documentVersion, verifiedTarget,
    }, "evidence");
    const result = output.split(/\r?\n/).filter(Boolean).at(-1);
    assert.ok(result, "evidence LOGIN returned a JSON response");
    return JSON.parse(result);
  };
  const runRenewalBridge = (event, revision, taskId = reviewTask, projectId = project) => {
    const ticket = issueAdvisorTicket();
    const output = query(`BEGIN;
      SELECT auth.redeem_context_ticket(:'ticket'::uuid, :'advisorPrincipal'::uuid);
      SELECT identity.complete_journey_workbench_renewal(
        :'projectId'::uuid, :'taskId'::uuid, :'revision'::integer,
        :'updated'::uuid, :'event'::uuid, :'recipient'::uuid,
        ARRAY[365,7,1]::smallint[],
        ARRAY[:'alreadyLate'::uuid, :'newDue'::uuid, :'newLater'::uuid])::text AS renewal_result \\gset
      SELECT auth.clear_context();
      SELECT :'renewal_result';
      COMMIT;`,
    { ticket, advisorPrincipal, projectId, taskId, updated, recipient: recipient.principalId,
      alreadyLate, newDue, newLater, revision, event }, "renewal");
    return JSON.parse(output.split(/\r?\n/).filter(Boolean).at(-1));
  };
  const staleSnapshot = () => query(`SELECT
      (SELECT count(*) FROM identity.journey_date_revisions WHERE date_revision_id=:'updated'::uuid)
      || '|' || (SELECT count(*) FROM service.workbench_events WHERE event_id=:'staleEvent'::uuid)
      || '|' || (SELECT task_status FROM service.tasks WHERE task_id=:'reviewTask'::uuid)
      || '|' || (SELECT claim_token::text FROM identity.journey_station_reminders WHERE reminder_id=:'oldPending'::uuid)
      || '|' || (SELECT published_at::text FROM identity.journey_station_notices WHERE reminder_id=:'oldDelivered'::uuid);`,
  { updated, staleEvent, reviewTask, oldPending, oldDelivered });
  const beforeStale = staleSnapshot();
  assert.ok(beforeStale.includes(pastToken), "the pre-renewal lease is captured");
  // The evidence LOGIN is the only typed ingress for the attestation tuple;
  // the existing renewal LOGIN may only consume an already verified tuple.
  assert.equal(query(`SELECT has_function_privilege(current_user, :'evidenceFunction', 'EXECUTE');`,
    { evidenceFunction }, "evidence"), "t", "evidence LOGIN has only the evidence writer");
  assert.equal(query(`SELECT NOT has_function_privilege(current_user,
      'identity.complete_journey_workbench_renewal(uuid,uuid,integer,uuid,uuid,uuid,smallint[],uuid[])', 'EXECUTE')
    AND NOT has_function_privilege(current_user,
      'identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)', 'EXECUTE');`,
    {}, "evidence"), "t", "evidence LOGIN cannot execute renewal adapters");
  assert.equal(query(`SELECT NOT has_function_privilege(current_user, :'evidenceFunction', 'EXECUTE');`,
    { evidenceFunction }, "renewal"), "t", "renewal LOGIN cannot execute the evidence writer");
  assert.equal(query(`SELECT NOT has_table_privilege(current_user,
      'identity.journey_renewal_attestations','SELECT,INSERT,UPDATE,DELETE');`, {}, "evidence"), "t",
    "evidence LOGIN has no raw attestation table privilege");
  assert.equal(query(`SELECT has_function_privilege('phoenix_canonical_app',
    'identity.read_journey_workbench_renewals(uuid)', 'EXECUTE');`), "f");
  assert.deepEqual(JSON.parse(query(`SELECT identity.read_journey_workbench_renewals(:'project'::uuid);`,
    { project }, "renewal")), { status: "DENY" }, "a renewal LOGIN still requires a bound Advisor context");
  assert.deepEqual(readRenewal("01910000-0000-7000-8100-000000000098"), { status: "DENY" });
  const reviewResponse = (version, ready) => ({ status: "ALLOW", data: {
    schemaVersion: "workbench-renewal-review.v1", projectId: project, revision: version,
    tasks: [{ taskId: reviewTask, ready }],
  } });
  const readyReview = readRenewal();
  assert.deepEqual(readyReview, reviewResponse(revision, false),
    "an IDENTITY_CASE grant alone does not expose a ready evidence action");
  assert.deepEqual(recordEvidence(), { status: "DENY" },
    "evidence LOGIN cannot record without independent DOCUMENT_READ consent");
  assert.equal(withEvidenceConsent(`SELECT consent.create_grant(:'documentReadConsent'::uuid,:'familyId'::uuid,
    :'advisorPerson'::uuid,:'subjectPerson'::uuid,'DOCUMENT_READ','IDENTITY_SENSITIVE',
    clock_timestamp()+interval '1 hour');`), "t");
  assert.deepEqual(recordEvidence({ decisionId: "01910000-0000-7000-8100-000000000052" }),
    { status: "DENY" }, "an OFFICIAL_RECEIPT fact cannot be used as renewal evidence");
  assert.deepEqual(recordEvidence({ documentVersion: "01910000-0000-7000-8100-000000000048" }),
    { status: "DENY" }, "a document from another family cannot be used as renewal evidence");
  assert.deepEqual(recordEvidence({ documentVersion: wrongKindVersion }),
    { status: "DENY" }, "a same-family document with the wrong kind cannot be used as renewal evidence");
  assert.deepEqual(recordEvidence({ projectId: "01910000-0000-7000-8100-000000000098" }),
    { status: "DENY" }, "evidence is bound to the assigned identity project");
  assert.deepEqual(recordEvidence({ expectedRevision: revision - 1 }),
    { status: "CONFLICT" }, "stale evidence revision is fenced");
  assert.deepEqual(recordEvidence(), { status: "ALLOW", replayed: false },
    "evidence LOGIN records the reviewed tuple through the typed writer");
  assert.deepEqual(recordEvidence(), { status: "ALLOW", replayed: true },
    "the evidence writer replays the exact idempotent tuple");
  const alteredTarget = query(`SELECT to_char(:'expectedTarget'::date+1,'YYYY-MM-DD');`, { expectedTarget });
  assert.deepEqual(recordEvidence({ verifiedTarget: alteredTarget }), { status: "CONFLICT" },
    "reusing a decision cannot overwrite its attested date");
  assert.equal(query(`SELECT count(*) FROM audit.access_events
    WHERE action='VERIFY' AND resource_kind='IDENTITY_JOURNEY_RENEWAL_EVIDENCE'
      AND resource_id=:'reviewTask'::uuid AND reason_code='RENEWAL_EVIDENCE_RECORDED';`,
    { reviewTask }), "1", "the positive evidence write has one audit receipt");
  const readyAfterEvidence = readRenewal();
  assert.deepEqual(readyAfterEvidence, reviewResponse(revision, true),
    "the reviewed evidence becomes ready only after the typed writer succeeds");
  query(readFileSync(new URL("./verify-renewal-guards.sql", import.meta.url), "utf8"));
  assert.equal(staleSnapshot(), beforeStale, "the rollback probes preserve the persisted task, prior lease and evidence");
  console.log("PASS isolated evidence issuer, independent Docs consent, immutable date and cross-role renewal handoff");
  await renewalBrowser?.({ review: readyAfterEvidence.data, advisorPrincipal });
  assert.deepEqual(runRenewalBridge(staleEvent, revision, "01910000-0000-7000-8100-000000000110"),
    { status: "DENY" }, "the typed command cannot use another Workbench task");
  assert.deepEqual(runRenewalBridge(staleEvent, revision, reviewTask, "01910000-0000-7000-8100-000000000098"),
    { status: "DENY" }, "the typed command requires the same project as the task");
  assert.deepEqual(runRenewalBridge(staleEvent, revision - 1), { status: "CONFLICT" },
    "renewal LOGIN rejects a stale Workbench revision");
  assert.equal(staleSnapshot(), beforeStale,
    "stale renewal leaves no revision, event, task, or lease mutation");
  const result = { taskId: reviewTask, eventId: reviewEvent, revision: revision + 1 };
  assert.deepEqual(runRenewalBridge(reviewEvent, revision), { status: "ALLOW", result, replayed: false },
    "renewal LOGIN commits and returns only the Workbench receipt");
  assert.deepEqual(readRenewal(), reviewResponse(revision + 1, false), "the completed task cannot be confirmed again");
  assert.deepEqual(runRenewalBridge(replayEvent, revision), { status: "ALLOW", result, replayed: true },
    "renewal LOGIN replays the original receipt without producing a second result");
  assert.equal(query(`SELECT published_at::text FROM identity.journey_station_notices
    WHERE reminder_id=:'oldDelivered'::uuid;`, { oldDelivered }), oldReceiptBefore,
  "renewal does not rewrite the prior delivery receipt");
  assert.equal(query(`SELECT state || '|' || coalesce(claim_token::text, '')
    FROM identity.journey_station_reminders WHERE reminder_id=:'oldPending'::uuid;`, { oldPending }), "CANCELED|",
  "renewal consumes the captured old lease exactly once");
  assert.equal(query(`SELECT identity.publish_journey_station_notice(
    :'oldPending'::uuid, :'principalId'::uuid,
    '01910000-0000-7000-8100-000000000049'::uuid, :'pastToken'::uuid);`,
  { ...recipient, oldPending, pastToken }), "CANCELED", "the original lease cannot publish after renewal");
  query(committedChecks);
  console.log("PASS same-case and episode renewal, independent station consent, atomic rollback, prior receipt and next-cycle queue");
  assert.equal(withEvidenceConsent(`SELECT consent.withdraw_grant(:'documentReadConsent'::uuid);`), "t",
    "the synthetic household removes the evidence-reading grant after the renewal handoff");
  await onRenewal();
  assert.equal(query(`SELECT has_function_privilege('phoenix_canonical_app',
    'identity.list_journey_stay_timeline(uuid,uuid,uuid,integer)', 'EXECUTE');`), "f");
  const oldId = "01910000-0000-7000-8100-000000000049";
  const newId = "01910000-0000-7000-8100-000000000050";
  const newDoc = "01910000-0000-7000-8100-000000000045";
  query(`CREATE TABLE identity_journey_test.timeline_authority (
    case_id uuid PRIMARY KEY, family_id uuid NOT NULL, principal_id uuid NOT NULL,
    purpose text NOT NULL CHECK (purpose = 'IDENTITY_READ'), valid_until timestamptz NOT NULL,
    revoked_at timestamptz
  );
  INSERT INTO identity_journey_test.timeline_authority VALUES (:'caseId'::uuid, :'familyId'::uuid,
    :'principalId'::uuid, 'IDENTITY_READ', clock_timestamp() + interval '1 day', NULL);`, recipient);

  const authCondition = `case_id = :'caseId'::uuid AND family_id = :'familyId'::uuid
    AND principal_id = :'principalId'::uuid AND purpose = 'IDENTITY_READ' AND revoked_at IS NULL
    AND valid_until > clock_timestamp()`;
  const queryScope = ":'familyId'::uuid, :'caseId'::uuid, :'principalId'::uuid";
  const supported = (source = query) => ({
    FAMILY_IDENTITY_TIMELINE_ENABLED: "true",
    FAMILY_IDENTITY_TIMELINE_PROVIDER: {
      async resolve(session) {
        if (session.customerId !== "ci-only-account" || session.sessionHash !== "ci-only-session") return null;
        return {
          async assertCurrent() {
          return source(`SELECT count(*) FROM identity_journey_test.timeline_authority WHERE ${authCondition};`, recipient) === "1";
          },
          async listAuthorized() {
          const result = source(`BEGIN;
              WITH locked_grant AS MATERIALIZED (
                SELECT family_id, case_id, principal_id FROM identity_journey_test.timeline_authority
                WHERE ${authCondition} FOR SHARE
              )
              SELECT (SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.record_id, 'validUntil', n.valid_until,
                'recordedAt', n.recorded_at, 'current', n.is_current, 'privateEvidence', 'synthetic-opaque-evidence')
                ORDER BY n.is_current DESC, n.recorded_at DESC, n.record_id DESC), '[]')
                FROM identity.list_journey_stay_timeline(g.family_id, g.case_id, g.principal_id, 50) n)
              FROM locked_grant g;
              COMMIT;`, recipient);
            return result ? JSON.parse(result) : null;
          },
        };
      },
    },
  });
  const get = (headers = {}, suffix = "", source = query) =>
    handleIdentityTimeline(new Request(authConfig.origin + identityTimelinePath + suffix, { headers }), supported(source), authConfig);
  const response = await get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const dates = (await response.json()).dates;
  assert.equal(dates.length, 2);
  assert.deepEqual(dates.map(entry => [entry.id, entry.current]), [[newId, true], [oldId, false]]);
  assert.deepEqual(Object.keys(dates[0]).sort(), ["current", "id", "recordedAt", "validUntil"]);
  assert.equal(query("SELECT to_char((clock_timestamp() AT TIME ZONE 'Asia/Hong_Kong')::date + 7, 'YYYY-MM-DD');"), dates[0].validUntil);
  assert.equal((await get({ "x-family-id": recipient.familyId })).status, 403);
  assert.equal((await get({}, "?familyId=anything")).status, 403);
  assert.equal(query(`SELECT count(*) FROM identity.list_journey_stay_timeline(${queryScope}, 50);`,
    { ...recipient, familyId: recipient.caseId }), "0");
  assert.equal(query(`SELECT count(*) FROM identity.list_journey_stay_timeline(${queryScope}, 50);`,
    { ...recipient, principalId: recipient.caseId }), "0");

  const revoke = () => query("UPDATE identity_journey_test.timeline_authority SET revoked_at = clock_timestamp();");
  if (browser) {
    await browser({
      apiPath: identityTimelinePath,
      expectedDate: dates[0].validUntil,
      handle(request, origin, hasSession) {
        return handleIdentityTimeline(request, supported(), {
          ...authConfig,
          origin,
          verifySession: async () => hasSession ? authConfig.verifySession() : null,
        });
      },
      revoke,
    });
    query("UPDATE identity_journey_test.timeline_authority SET revoked_at = NULL;");
  }
  const noScope = await handleIdentityTimeline(new Request(authConfig.origin + identityTimelinePath), supported(), {
    ...authConfig, verifySession: async () => null,
  });
  assert.equal(noScope.status, 401);
  async function assertRevoked(source) {
    const revoked = await get({}, "", source);
    assert.equal(revoked.status, 403);
    assert.equal(Object.hasOwn(await revoked.json(), "dates"), false);
  }
  return {
    newDoc,
    async verifyWithdrawal(withdrawDocument) {
      withdrawDocument();
      const withheldDoc = await get();
      assert.equal(withheldDoc.status, 200);
      assert.deepEqual((await withheldDoc.json()).dates.map(entry => [entry.id, entry.current]), [[oldId, false]]);
      revoke();
      await assertRevoked(query);
      console.log("PASS authorized stay timeline over HTTP and PostgreSQL, withdrawn source does not revive prior date");
    },
    assertRevoked,
  };
}
