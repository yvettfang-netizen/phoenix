import assert from "node:assert/strict";
import { identityRenewalServiceActions } from "../../../../website/phoenix-nova-website-v5/lib/identity-journey-service-plan.ts";

export async function verifyServiceChain({ query, recipient, crmFixture }) {
  const id = sequence => `01910000-0000-7000-8100-${String(sequence).padStart(12, "0")}`;
  const { verifyWithdrawnReceipt, ...crmValues } = crmFixture;
  const vars = { ...recipient, ...crmValues, consultation: id(70), deal: id(75), project: id(80),
    advisorPerson: id(40), advisorPrincipal: id(41),
    otherFamily: id(98) };
  // Existing authorities receive distinct Canonical principals and one-use
  // contexts. Consultation dates and financial references below are synthetic.
  query(`INSERT INTO core.families(family_id,display_name)
    VALUES(:'otherFamily'::uuid,'Synthetic outside conversion scope');
    INSERT INTO auth.principals(principal_id,person_id,principal_kind,status,service_label) VALUES
      ('${id(73)}',NULL,'SERVICE','ACTIVE','canonical_service_v2'),
      ('${id(74)}',NULL,'SERVICE','ACTIVE','operations_entitlement_service');
    INSERT INTO casework.cases(case_id,family_id,subject_person_id,title,status,resource_kind,resource_id)
      VALUES('${id(43)}',:'familyId'::uuid,:'actor'::uuid,'Synthetic identity review','OPEN','IDENTITY_CASE',:'caseId'::uuid);
    INSERT INTO casework.advisor_assignments(assignment_id,case_id,advisor_person_id,valid_from,valid_until)
      VALUES('${id(44)}','${id(43)}',:'advisorPerson'::uuid,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour');`, vars);

  const contexts = {
    crm: { principal: id(21), person: "", channel: "INTERNAL", login: "app" },
    // The conversion LOGIN is deliberately not an app/read/intake/executor
    // member. It can reach only the three scoped conversion wrappers, with a
    // canonical_crm_v2 INTERNAL context ticket.
    conversion: { principal: id(21), person: "", channel: "INTERNAL", login: "conversion" },
    conversionWrongScope: {
      principal: id(22), person: "", channel: "INTERNAL", familyId: vars.otherFamily, login: "conversion",
    },
    conversionWrongPerson: {
      principal: id(21), person: vars.actor, channel: "INTERNAL", login: "conversion",
    },
    service: { principal: id(73), person: "", channel: "INTERNAL", login: "app" },
    operations: { principal: id(74), person: "", channel: "INTERNAL", login: "app" },
    advisor: { principal: vars.advisorPrincipal, person: vars.advisorPerson, channel: "ADVISOR", login: "workbench" },
    // Renewal is a deliberately separate LOGIN.  It receives the same
    // trusted Advisor context as Workbench, but only the typed renewal
    // adapters; it is never used as the generic task writer.
    renewal: { principal: vars.advisorPrincipal, person: vars.advisorPerson, channel: "ADVISOR", login: "renewal" },
    advisorWrongFamily: {
      principal: vars.advisorPrincipal, person: vars.advisorPerson, channel: "ADVISOR", familyId: vars.otherFamily, login: "renewal",
    },
    advisorWrongPerson: {
      principal: vars.advisorPrincipal, person: vars.actor, channel: "ADVISOR", login: "renewal",
    },
    family: { principal: recipient.principalId, person: vars.actor, channel: "FAMILY", login: "workbench" },
  };
  function invoke(name, command, fields = {}, login = contexts[name].login) {
    const ctx = contexts[name];
    const ticket = query(`SELECT auth.issue_context_ticket(:'principal'::uuid, nullif(:'person','')::uuid, :'familyId'::uuid,
      :'channel', clock_timestamp()+interval '45 seconds', gen_random_uuid(), :'principal'::uuid);`,
    { ...vars, ...ctx }, "binder");
    assert.match(ticket, /^[0-9a-f-]{36}$/);
    return query(`BEGIN;
      SET LOCAL statement_timeout = '4s';
      SELECT auth.redeem_context_ticket(:'ticket'::uuid, :'principal'::uuid);
      ${command}
      SELECT auth.clear_context();
      COMMIT;`, { ...vars, ...ctx, ...fields, ticket }, login);
  }

  assert.equal(query(`SELECT has_function_privilege(current_user,
    'identity.schedule_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid)', 'EXECUTE');`, {}, "app"), "f");
  assert.equal(query(`SELECT has_function_privilege(current_user,
    'identity.create_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid)', 'EXECUTE');`, {}, "app"), "f");
  assert.equal(query(`SELECT has_function_privilege(current_user,
    'identity.read_journey_crm_summary(uuid,uuid,uuid)', 'EXECUTE');`, {}, "app"), "f");

  const conversionFunctions = [
    "identity.book_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid)",
    "identity.follow_up_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,text,uuid)",
    "identity.open_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid)",
    "identity.schedule_journey_crm_renewal_follow_up(uuid,uuid,uuid)",
  ];
  // The conversion boundary is not a synonym for the app, intake or summary
  // roles. Only the dedicated LOGIN can execute these wrappers.
  for (const role of ["app", "intake", "reporting"]) {
    assert.equal(query(`SELECT ${conversionFunctions.map(fn =>
      `NOT has_function_privilege(current_user,'${fn}','EXECUTE')`).join(" AND ")};`, {}, role), "t",
    `${role} cannot execute identity conversion wrappers`);
  }
  assert.equal(query(`SELECT ${conversionFunctions.map(fn =>
    `has_function_privilege(current_user,'${fn}','EXECUTE')`).join(" AND ")};`, {}, "conversion"), "t");
  assert.equal(query(`SELECT NOT has_function_privilege(current_user,
      (SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname='crm' AND p.proname='transition_consultation'
         AND oidvectortypes(p.proargtypes)='uuid, text, text, text, uuid'), 'EXECUTE')
    AND NOT has_function_privilege(current_user,
      'identity.schedule_journey_crm_consultation(uuid,uuid,uuid,uuid,uuid,timestamptz,uuid)', 'EXECUTE')
    AND NOT has_function_privilege(current_user,
      'identity.create_journey_crm_deal(uuid,uuid,uuid,uuid,text,numeric,text,uuid)', 'EXECUTE');`, {}, "conversion"), "t",
  "conversion cannot call generic CRM transitions or underlying adapters");
  // Check the actual disposable conversion LOGIN's effective grants from the
  // bootstrap connection.  The LOGIN intentionally has no crm schema usage,
  // so resolving these privileges while bound to it would mask the result as
  // a schema lookup error.
  assert.equal(query(`SELECT NOT has_function_privilege('identity_journey_fixture_conversion',
      'crm.schedule_follow_up(uuid,text,uuid,uuid,uuid,text,uuid,timestamptz)','EXECUTE')
    AND NOT has_table_privilege('identity_journey_fixture_conversion',
      'crm.follow_ups','SELECT,INSERT,UPDATE,DELETE');`, {}, "app"), "t",
  "conversion LOGIN cannot call the native scheduler or read/write crm.follow_ups");
  assert.equal(query(`SELECT NOT has_table_privilege(current_user,
      'identity.journey_crm_service_links','SELECT,INSERT,UPDATE,DELETE');`, {}, "conversion"), "t");

  // Gate 7 is a typed boundary.  The disposable renewal LOGIN may execute
  // only the two service adapters; it must not inherit the raw evidence
  // writer, generic Workbench writer, or arbitrary identity rows.
  assert.equal(query(`SELECT has_function_privilege(current_user,
      'identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid)', 'EXECUTE')
    AND has_function_privilege(current_user,
      'identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)', 'EXECUTE')
    AND NOT has_function_privilege(current_user,
      'identity.apply_journey_renewal(uuid,uuid,uuid,smallint[],uuid[],uuid)', 'EXECUTE')
    AND NOT has_function_privilege(current_user,
      (SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname='service' AND p.proname='workbench_command'
         AND oidvectortypes(p.proargtypes)='uuid, text, jsonb, text, uuid'), 'EXECUTE')
    AND NOT has_table_privilege(current_user,'identity.journey_renewal_attestations','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege(current_user,'identity.journey_date_revisions','SELECT,INSERT,UPDATE,DELETE');`, {}, "renewal"), "t",
  "renewal LOGIN has only typed adapters");
  assert.equal(query(`SELECT NOT (rolsuper OR rolinherit IS FALSE OR rolbypassrls)
    FROM pg_roles WHERE rolname=current_user;`, {}, "renewal"), "t");
  assert.throws(() => query("SET ROLE phoenix_identity_journey_renewal_executor;", {}, "renewal"),
    error => String(error.stderr ?? error.message).includes("permission denied"));

  const renewalTaskCommand = `SELECT identity.create_journey_renewal_review_task(
      :'project'::uuid, :'task'::uuid, :'revision'::integer, :'title'::text, :'eventId'::uuid);`;
  const renewalAclFields = {
    project: vars.project, task: id(117), revision: 1, title: "Synthetic renewal ACL probe", eventId: id(118),
  };
  // Unbound and mis-bound contexts are exercised through the real renewal
  // LOGIN.  Empty/deny output is accepted because the adapter intentionally
  // fails closed before it can create a row.
  const unboundRenewal = query(renewalTaskCommand, renewalAclFields, "renewal");
  assert.ok(unboundRenewal === "" || JSON.parse(unboundRenewal).status === "DENY");
  const denyResult = output => output ? JSON.parse(output) : { status: "DENY" };
  assert.throws(() => invoke("advisorWrongFamily", renewalTaskCommand, renewalAclFields, "renewal"),
    error => String(error.stderr ?? error.message).includes("CONTEXT_ADVISOR_ASSIGNMENT_INVALID"),
  "an out-of-family Advisor context is rejected by the binder");
  assert.notEqual(denyResult(invoke("family", renewalTaskCommand, renewalAclFields, "renewal")).status, "ALLOW");
  assert.throws(() => invoke("advisorWrongPerson", renewalTaskCommand, renewalAclFields, "renewal"),
    error => /CONTEXT_|ADVISOR|actor|person/i.test(String(error.stderr ?? error.message)),
  "a mismatched Advisor actor is rejected by context redemption");

  // The adapter is the only permitted bridge from the accepted identity need
  // to CRM.  All negative cases must return NULL before any consultation or
  // deal row is created; the fixture uses the education need and opaque UUIDs
  // to prove domain, consent and verified-link binding rather than merely
  // checking that the input is well formed.
  const scheduledAt = query("SELECT clock_timestamp() + interval '1 hour';");
  const bookCommand = `identity.book_journey_crm_consultation(
    :'event'::uuid, :'consent'::uuid, :'clientLink'::uuid, :'consultation'::uuid,
    :'advisorPrincipal'::uuid, :'scheduledAt'::timestamptz, :'consultationEvent'::uuid)`;
  const appointment = { scheduledAt, consultationEvent: id(72) };
  const book = (fields = {}) => invoke("conversion", `SELECT ${bookCommand};`,
    { ...appointment, ...fields }, "conversion");
  const followUpCommand = `identity.follow_up_journey_crm_consultation(
    :'event'::uuid, :'consent'::uuid, :'clientLink'::uuid, :'consultation'::uuid,
    :'adviser'::uuid, :'next'::text, :'followUpEvent'::uuid)`;
  const followUpInput = { adviser: vars.advisorPrincipal, next: "IN_PROGRESS", followUpEvent: id(160) };
  const followUp = (fields = {}) => invoke("conversion", `SELECT ${followUpCommand};`,
    { ...followUpInput, ...fields }, "conversion");
  const conversionAudit = (action, decision, event = vars.event) => query(`SELECT count(*)
    FROM audit.access_events
    WHERE resource_kind='IDENTITY_CRM_CONVERSION' AND action=:'action'
      AND resource_id=:'event'::uuid AND decision=:'decision';`,
  { ...vars, action, decision, event });
  const readSummary = `SELECT row_to_json(summary)::text
    FROM identity.fetch_journey_crm_summary(:'event'::uuid, :'consent'::uuid, :'clientLink'::uuid) summary;`;
  assert.equal(query(readSummary, vars, "reporting"), "", "an unbound reporting login has no case access");
  assert.equal(invoke("family", readSummary, {}, "reporting"), "", "a reporting login with a family ticket cannot read the CRM projection");
  assert.equal(query(`SELECT NOT pg_has_role(current_user,'phoenix_canonical_app','MEMBER')
    AND NOT pg_has_role(current_user,'phoenix_identity_journey_crm_executor','MEMBER')
    AND NOT has_table_privilege(current_user,'identity.journey_crm_handoffs','SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege(current_user,(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='consent' AND c.relname='identity_journey_crm_intents'),'SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_function_privilege(current_user,'identity.read_journey_crm_summary(uuid,uuid,uuid)','EXECUTE')
    AND NOT has_function_privilege(current_user,'identity.withdraw_journey_crm_handoff(uuid)','EXECUTE');`, {}, "reporting"), "t");
  assert.throws(() => query("SET ROLE phoenix_identity_journey_crm_executor;", {}, "reporting"),
    error => String(error.stderr).includes("permission denied"));
  const readCrmSummary = (fields = {}) => {
    const output = invoke("crm", readSummary, fields, "reporting");
    return output ? JSON.parse(output) : null;
  };
  assert.equal(readCrmSummary({ consent: id(62) }), null, "the reporting login must bind the exact consent");
  assert.equal(readCrmSummary({ clientLink: id(63) }), null, "the reporting login must bind the exact verified link");
  assert.equal(query(`SELECT ${bookCommand};`, { ...vars, ...appointment }, "conversion"), "",
    "an unbound conversion login cannot book");
  assert.equal(query(`SELECT NOT pg_has_role(current_user,'phoenix_canonical_app','MEMBER')
    AND NOT pg_has_role(current_user,'phoenix_identity_journey_crm_intake','MEMBER')
    AND NOT pg_has_role(current_user,'phoenix_identity_journey_crm_read','MEMBER')
    AND NOT pg_has_role(current_user,'phoenix_identity_journey_crm_conversion_executor','MEMBER')
    AND NOT (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=current_user);`, {}, "conversion"), "t");
  assert.throws(() => query("SET ROLE phoenix_identity_journey_crm_conversion_executor;", {}, "conversion"),
    error => String(error.stderr).includes("permission denied"));
  assert.equal(invoke("family", `SELECT ${bookCommand};`, { ...appointment }, "conversion"), "",
    "conversion booking requires an INTERNAL CRM context");
  assert.throws(() => invoke("conversionWrongPerson", `SELECT ${bookCommand};`, { ...appointment }, "conversion"),
    error => String(error.stderr ?? error.message).includes("CONTEXT_SERVICE_ACTOR_MUST_BE_NULL"),
  "an INTERNAL conversion ticket cannot bind a person to a service principal");
  assert.equal(invoke("conversionWrongScope", `SELECT ${bookCommand};`, { ...appointment }, "conversion"), "",
    "conversion booking is bound to the exact family scope");
  assert.equal(book({ event: id(69) }), "", "an unbound need cannot schedule a consultation");
  assert.equal(book({ consent: id(62) }), "", "a missing receipt cannot schedule a consultation");
  assert.equal(book({ clientLink: id(63) }), "", "an unverified client link cannot schedule a consultation");
  assert.equal(book({ event: vars.educationEvent }), "", "the conversion boundary rejects an education need");
  assert.equal(book({ advisorPrincipal: id(42) }), "", "the conversion boundary rejects an unbound adviser owner");
  assert.equal(book(), vars.consultation);
  assert.equal(conversionAudit("BOOK", "DENY"), "4",
    "denied bookings against the linked need retain its audit scope");
  assert.equal(conversionAudit("BOOK", "DENY", id(69)), "1");
  assert.equal(conversionAudit("BOOK", "DENY", vars.educationEvent), "1");
  assert.equal(conversionAudit("BOOK", "ALLOW"), "1");
  assert.deepEqual(readCrmSummary(), {
    domain: "IDENTITY", topic: "RENEWAL", horizon: "WITHIN_90_DAYS",
  });
  assert.equal(query(`SELECT count(*) FROM identity.journey_crm_service_links
    WHERE lead_event_id=:'event'::uuid AND verified_link_id=:'clientLink'::uuid
      AND consultation_id=:'consultation'::uuid AND deal_id IS NULL;`, vars), "1");
  // Exact replay is idempotent; a different consultation ID is rejected and
  // cannot create a second provenance link for the same lead event.
  assert.equal(book(), vars.consultation);
  assert.equal(book({ consultation: id(60), consultationEvent: id(61) }), "",
    "a replay with a different consultation ID cannot duplicate the link");

  assert.equal(followUp({ consent: id(62) }), "f", "follow-up binds the exact consent");
  assert.equal(followUp({ clientLink: id(63) }), "f", "follow-up binds the exact verified link");
  assert.equal(followUp({ adviser: id(42) }), "f", "follow-up binds the assigned adviser");
  assert.equal(invoke("family", `SELECT ${followUpCommand};`, { ...followUpInput }, "conversion"), "f",
    "follow-up requires an INTERNAL CRM context");
  assert.equal(invoke("conversionWrongScope", `SELECT ${followUpCommand};`, { ...followUpInput }, "conversion"), "f",
    "follow-up is bound to the exact family scope");
  assert.ok(Number(conversionAudit("FOLLOW_UP", "DENY")) >= 4,
    "all denied follow-up scopes are recorded as conversion audit events");

  // A deal is not allowed before the consultation is completed.  This is the
  // service-chain refusal boundary, not a client-side ordering convention.
  const dealInput = { dealAssignment: id(76), dealEvent: id(77) };
  const makeDealCommand = `identity.open_journey_crm_deal(
    :'event'::uuid, :'consent'::uuid, :'deal'::uuid, :'dealAssignment'::uuid,
    'Synthetic identity renewal opportunity', 0, 'HKD', :'dealEvent'::uuid)`;
  const makeDeal = (fields = {}) => invoke("conversion", `SELECT ${makeDealCommand};`,
    { ...dealInput, ...fields }, "conversion");
  assert.equal(makeDeal(), "", "a deal cannot be created before consultation follow-up is complete");
  assert.ok(Number(conversionAudit("OPEN_DEAL", "DENY")) >= 1,
    "a pre-completion deal attempt is recorded as a conversion denial");

  const renewalFollowUpCommand = `identity.schedule_journey_crm_renewal_follow_up(
    :'event'::uuid, :'consent'::uuid, :'completionEvent'::uuid)`;
  const renewalFollowUp = (fields = {}, context = "conversion") => {
    const output = invoke(context, `SELECT ${renewalFollowUpCommand};`,
      { completionEvent: id(151), ...fields }, "conversion");
    assert.ok(typeof output === "string" && output.trim().length > 0,
      "typed renewal follow-up adapter must return a JSON decision");
    return JSON.parse(output);
  };
  assert.deepEqual(renewalFollowUp(), { status: "DENY" },
    "renewal CRM follow-up cannot be queued before a genuine Workbench completion");

  const consultationStartedEvent = id(160);
  const consultationCompletedEvent = id(161);
  assert.throws(() => invoke("crm", `SELECT crm.transition_consultation(
    :'consultation'::uuid, 'IN_PROGRESS', 'IDENTITY_RENEWAL_REVIEW',
    'IDENTITY_RENEWAL_SERVICE', :'consultationStartedEvent'::uuid);`, {
    consultationStartedEvent,
  }), error => String(error.stderr ?? error.message).includes("IDENTITY_JOURNEY_STEP_REQUIRES_CONVERSION_ROLE"),
  "generic CRM cannot start a linked identity consultation");
  assert.equal(followUp({ followUpEvent: appointment.consultationEvent }), "f",
    "an existing booking event cannot be reused as a follow-up");
  assert.equal(query(`SELECT status FROM crm.consultations WHERE consultation_id=:'consultation'::uuid;`, vars),
    "SCHEDULED", "an event collision cannot change the consultation");
  assert.equal(followUp(), "t", "conversion follow-up starts the linked consultation");
  assert.equal(followUp(), "t", "exact follow-up replay is idempotent");
  assert.equal(followUp({ followUpEvent: id(162) }), "f",
    "a different follow-up event cannot duplicate the status transition");
  assert.equal(makeDeal(), "", "a deal remains blocked until consultation follow-up completes");
  assert.throws(() => invoke("crm", `SELECT crm.transition_consultation(
    :'consultation'::uuid, 'COMPLETED', 'IDENTITY_RENEWAL_REVIEW',
    'IDENTITY_RENEWAL_SERVICE', :'consultationCompletedEvent'::uuid);`, {
    consultationCompletedEvent,
  }), error => String(error.stderr ?? error.message).includes("IDENTITY_JOURNEY_STEP_REQUIRES_CONVERSION_ROLE"),
  "generic CRM cannot complete a linked identity consultation");
  assert.equal(followUp({ next: "COMPLETED", followUpEvent: consultationCompletedEvent }), "t",
    "conversion follow-up completes the linked consultation");
  assert.equal(followUp({ next: "COMPLETED", followUpEvent: consultationCompletedEvent }), "t",
    "exact completion replay is idempotent");
  assert.equal(query(`SELECT count(*) FROM crm.consultation_events
    WHERE consultation_id=:'consultation'::uuid AND event_kind='STATUS_CHANGED'
      AND consultation_event_id IN (:'consultationStartedEvent'::uuid, :'consultationCompletedEvent'::uuid);`, {
    ...vars, consultationStartedEvent, consultationCompletedEvent,
  }), "2");

  assert.equal(makeDeal(), vars.deal);
  assert.equal(makeDeal(), vars.deal, "exact deal replay is idempotent");
  assert.equal(makeDeal({ deal: id(64), dealAssignment: id(65), dealEvent: id(66) }), "",
    "a replay with a different deal ID cannot duplicate the link");
  assert.equal(query(`SELECT count(*) FROM identity.journey_crm_service_links
    WHERE lead_event_id=:'event'::uuid AND verified_link_id=:'clientLink'::uuid
      AND consultation_id=:'consultation'::uuid AND deal_id=:'deal'::uuid;`, vars), "1");

  assert.equal(invoke("service", `SELECT service.create_project(:'project'::uuid, :'client'::uuid, :'familyId'::uuid,
    :'deal'::uuid, 'SYN_IDENTITY_RENEWAL', 'Synthetic identity renewal project', 'IDENTITY', NULL, NULL, '${id(81)}');
    SELECT service.add_project_subject_authorized('${id(82)}', :'project'::uuid, :'actor'::uuid, 'IDENTITY', NULL, '${id(83)}');
    SELECT service.add_project_party('${id(84)}', :'project'::uuid, 'CONTRACTING_PARTY', :'actor'::uuid, NULL, NULL, '${id(85)}');
    SELECT service.assign_project('${id(86)}', :'project'::uuid, :'advisorPrincipal'::uuid, 'PROJECT_OWNER', '${id(87)}');`),
  "t\nt\nt\nt");
  // Workbench 0038 has no public initializer. Only this fixture seeds its
  // existing GENERAL settings; project creation and assignment use native APIs.
  query(`INSERT INTO service.workbench_settings(service_project_id,template_kind,service_scope,current_stage,document_retention_until)
    VALUES(:'project'::uuid,'GENERAL','Synthetic scope for renewal service','DISCOVERY',clock_timestamp()+interval '7 days');`, vars);

  const snapshot = name => JSON.parse(invoke(name, "SELECT service.workbench_snapshot(:'project'::uuid);"));
  const occurredAt = query("SELECT clock_timestamp();");
  const reference = (profile, n, kind, version) => invoke(profile,
    `SELECT service.record_workbench_commercial_event(:'eventId'::uuid, :'project'::uuid,
      :'source', :'kind', :'reference', repeat('c',64), :'version'::bigint, :'occurredAt'::timestamptz);`,
    { eventId: id(90 + n), source: "SYN_IDENTITY_EVENT_" + n, kind, reference: "SYN_IDENTITY_SOURCE_V" + version, version, occurredAt });
  assert.equal(snapshot("family").status, "DENY");
  assert.equal(reference("operations", 1, "OPENING_APPROVED", 1), "f");
  assert.equal(reference("crm", 2, "CONTRACT_SIGNED", 1), "f");
  assert.equal(reference("operations", 2, "CONTRACT_SIGNED", 1), "t");
  assert.equal(reference("operations", 2, "CONTRACT_SIGNED", 1), "t");
  assert.equal(snapshot("family").status, "DENY");
  assert.equal(reference("operations", 3, "PAYMENT_CONFIRMED", 2), "t");
  assert.equal(reference("operations", 4, "PAYMENT_REVERSED", 3), "t");
  assert.equal(reference("operations", 5, "OPENING_APPROVED", 4), "f");
  assert.equal(snapshot("family").status, "DENY");
  assert.equal(reference("operations", 6, "PAYMENT_CONFIRMED", 4), "t");
  assert.equal(reference("operations", 7, "OPENING_APPROVED", 5), "t");
  assert.equal(invoke("crm", `SELECT crm.transition_deal(:'deal'::uuid,'QUALIFIED','SYNTHETIC_TEST','${id(100)}');
    SELECT crm.transition_deal(:'deal'::uuid,'PROPOSAL','SYNTHETIC_TEST','${id(101)}');
    SELECT crm.transition_deal(:'deal'::uuid,'NEGOTIATION','SYNTHETIC_TEST','${id(102)}');
    SELECT crm.transition_deal(:'deal'::uuid,'WON','SYNTHETIC_TEST','${id(103)}');`), "t\nt\nt\nt");
  assert.equal(invoke("service", `SELECT service.transition_project(:'project'::uuid,'PLANNED','${id(104)}');
    SELECT service.transition_project(:'project'::uuid,'ACTIVE','${id(105)}');`), "t\nt");
  const familySnapshot = snapshot("family");
  assert.equal(familySnapshot.status, "ALLOW");
  const family = familySnapshot.data;
  assert.equal(family.project.id, vars.project);
  assert.equal(family.project.domain, "IDENTITY");
  assert.equal(family.project.opened, true);
  assert.equal(family.project.staff, false);
  const advisor = snapshot("advisor").data;
  assert.equal(advisor.project.staff, true);
  assert.equal(advisor.team.find(entry => entry.principalId === vars.advisorPrincipal)?.role, "PROJECT_OWNER");

  for (const [index, action] of identityRenewalServiceActions.entries()) {
    const task = id(110 + index);
    const revision = advisor.project.revision + index;
    const body = { revision, id: task, subjectId: vars.actor,
      title: action.title.zh, priority: "MEDIUM", assignee: vars.advisorPrincipal, audience: action.audience };
    const args = { body: JSON.stringify(body), key: `synthetic-identity-service-${action.key}`, eventId: id(130 + index),
      task, revision, title: action.title.zh };
    const isReview = action.key === "RESULT_REVIEW";
    const command = isReview
      ? `SELECT identity.create_journey_renewal_review_task(:'project'::uuid, :'task'::uuid,
          :'revision'::integer, :'title'::text, :'eventId'::uuid);`
      : "SELECT service.workbench_command(:'project'::uuid,'TASK_CREATE',:'body'::jsonb,:'key',:'eventId'::uuid);";
    // The typed result-review task must be created through the disposable
    // renewal LOGIN, with the same Advisor context that the later bridge
    // uses.  Bootstrap is reserved for fixture evidence and postcondition
    // inspection; it must never stand in for this service boundary.
    const login = isReview ? "renewal" : "workbench";
    assert.equal(JSON.parse(invoke("advisor", command, args, login)).status, "ALLOW", action.key);
    if (index === 0 || isReview) {
      assert.equal(JSON.parse(invoke("advisor", command, args, login)).replayed, true);
    }
  }
  const ownedTasks = snapshot("advisor").data.tasks;
  const familyTasks = snapshot("family").data.tasks;
  assert.equal(ownedTasks.length, 8);
  assert.equal(familyTasks.length, identityRenewalServiceActions.filter(action => action.audience === "CLIENT").length);
  assert.ok(familyTasks.every(task => task.audience === "CLIENT"));
  // The completion guard is scoped to the marked result-review task. A
  // routine Workbench action still supports the existing generic service
  // transition API and does not advance the Workbench revision.
  const routineIndex = identityRenewalServiceActions.findIndex(action => action.key === "PATH_REVIEW");
  assert.ok(routineIndex >= 0);
  const routineTask = id(110 + routineIndex);
  const routineTransitionEvent = id(164);
  assert.equal(invoke("service", `SELECT service.transition_task(
      :'task'::uuid, 'IN_PROGRESS', 'SYNTHETIC_GENERIC_START', :'eventId'::uuid);`,
  { task: routineTask, eventId: routineTransitionEvent }), "t");
  assert.equal(invoke("service", `SELECT service.transition_task(
      :'task'::uuid, 'COMPLETED', 'SYNTHETIC_GENERIC_COMPLETE', :'eventId'::uuid);`,
  { task: routineTask, eventId: id(167) }), "t");
  assert.equal(query(`SELECT task_status FROM service.tasks WHERE task_id=:'task'::uuid;`, { task: routineTask }), "COMPLETED");
  assert.equal(query(`SELECT count(*) FROM identity.journey_crm_handoffs receipt
    JOIN crm.lead_events need USING(lead_event_id)
    JOIN identity.journey_crm_service_links origin ON origin.lead_event_id=need.lead_event_id
    JOIN crm.consultations c ON c.consultation_id=origin.consultation_id AND c.lead_id=need.lead_id
      AND c.business_domain='IDENTITY' AND c.status='COMPLETED'
    JOIN crm.deals d ON d.deal_id=origin.deal_id AND d.primary_lead_id=need.lead_id
      AND d.client_id=c.client_id AND d.family_id=c.family_id
    JOIN service.projects p ON p.deal_id=d.deal_id AND p.client_id=d.client_id AND p.family_id=d.family_id
    WHERE need.lead_event_id=:'event'::uuid AND c.consultation_id=:'consultation'::uuid
      AND d.deal_id=:'deal'::uuid AND p.service_project_id=:'project'::uuid AND p.primary_domain='IDENTITY';`, vars), "1");
  assert.equal(query(`SELECT count(*) FROM service.workbench_commercial_events WHERE service_project_id=:'project'::uuid;`, vars), "5");
  assert.equal(query("SELECT count(*) FROM identity.external_facts WHERE fact_kind='DECISION';"), "0");
  console.log("PASS exact renewal receipt through consultation follow-up, deal and same Family Workbench bootstrap");

  // The result-review task is the existing STAFF task from the service plan.
  // Put it in progress before verify-renewal.sql binds the attestation.  The
  // renewal bridge is then the only operation allowed to complete this task;
  // the old post-hoc TASK_STATUS pair must not be used as proof of delivery.
  const reviewIndex = identityRenewalServiceActions.findIndex(action => action.key === "RESULT_REVIEW");
  assert.ok(reviewIndex >= 0);
  const reviewTask = id(110 + reviewIndex);
  const reviewStartEvent = id(150);
  const beforeReview = snapshot("advisor").data.project.revision;
  const started = JSON.parse(invoke("advisor", `SELECT service.workbench_command(
      :'project'::uuid,'TASK_STATUS',:'body'::jsonb,:'key',:'eventId'::uuid);`, {
    body: JSON.stringify({ revision: beforeReview, id: reviewTask, status: "IN_PROGRESS",
      reason: "SYNTHETIC_RENEWAL_REVIEW_STARTED" }),
    key: "synthetic-renewal-result-review-start",
    eventId: reviewStartEvent,
  }));
  assert.equal(started.status, "ALLOW");
  const startedSnapshot = snapshot("advisor").data;
  const startedTask = startedSnapshot.tasks.find(entry => entry.id === reviewTask);
  assert.equal(startedTask?.status, "IN_PROGRESS");
  assert.equal(startedTask?.assignee, vars.advisorPrincipal);
  assert.equal(startedTask?.audience, "STAFF");
  assert.equal(query(`SELECT count(*) FROM service.task_events
    WHERE task_event_id=:'eventId'::uuid AND task_id=:'task'::uuid
      AND event_kind='STATUS_CHANGED' AND from_status='PENDING' AND to_status='IN_PROGRESS';`,
  { eventId: reviewStartEvent, task: reviewTask }), "1");

  // A generic Workbench writer must not complete the marked review task before
  // the attestation exists. Use the revision returned after IN_PROGRESS so
  // this is a same-revision authorization test, not VERSION_CONFLICT.
  const reviewCurrentRevision = startedSnapshot.project.revision;
  const readinessBeforeAttestation = JSON.parse(invoke("renewal", `SELECT identity.read_journey_workbench_renewals(:'project'::uuid);`));
  assert.deepEqual(readinessBeforeAttestation, { status: "ALLOW", data: {
    schemaVersion: "workbench-renewal-review.v1", projectId: vars.project, revision: reviewCurrentRevision,
    tasks: [{ taskId: reviewTask, ready: false }],
  } }, "the assigned task is visible but cannot be confirmed until official evidence is attested");
  const genericReviewCompletionEvent = id(165);
  const genericReviewCompletion = JSON.parse(invoke("advisor", `SELECT service.workbench_command(
      :'project'::uuid,'TASK_STATUS',:'body'::jsonb,:'key',:'eventId'::uuid);`, {
    body: JSON.stringify({ revision: reviewCurrentRevision, id: reviewTask, status: "COMPLETED",
      reason: "IDENTITY_RENEWAL_RESULT_VERIFIED" }),
    key: "synthetic-renewal-result-review-generic-complete",
    eventId: genericReviewCompletionEvent,
  }));
  assert.equal(genericReviewCompletion.status, "DENY");
  assert.equal(snapshot("advisor").data.project.revision, reviewCurrentRevision);
  assert.equal(snapshot("advisor").data.tasks.find(entry => entry.id === reviewTask)?.status, "IN_PROGRESS");
  assert.equal(query(`SELECT count(*) FROM service.task_events
    WHERE task_event_id=:'eventId'::uuid AND task_id=:'task'::uuid;`,
  { eventId: genericReviewCompletionEvent, task: reviewTask }), "0");

  // The other canonical task writer is also denied for the marked review task.
  // The trigger's SQLSTATE and message are surfaced by the real app login;
  // the failed transaction must leave the task and event tables unchanged.
  const nativeReviewCompletionEvent = id(166);
  assert.throws(() => invoke("service", `SELECT service.transition_task(
      :'task'::uuid, 'COMPLETED', 'SYNTHETIC_GENERIC_REVIEW_COMPLETION', :'eventId'::uuid);`,
  { task: reviewTask, eventId: nativeReviewCompletionEvent }),
  error => String(error.stderr ?? error.message).includes("IDENTITY_RENEWAL_REQUIRES_APPLIED_RESULT"));
  assert.equal(query(`SELECT task_status FROM service.tasks WHERE task_id=:'task'::uuid;`, { task: reviewTask }), "IN_PROGRESS");
  assert.equal(query(`SELECT count(*) FROM service.task_events
    WHERE task_event_id=:'eventId'::uuid AND task_id=:'task'::uuid;`,
  { eventId: nativeReviewCompletionEvent, task: reviewTask }), "0");
  assert.deepEqual(renewalFollowUp(), { status: "DENY" },
    "a marked review task in progress is not a genuine Workbench completion");

  return async function verifyRenewalReview() {
    const verifiedRevision = id(50);
    assert.equal(query(`SELECT count(*) FROM identity.journey_date_revisions r
      JOIN identity.journey_renewal_attestations attestation ON attestation.decision_id=r.official_fact_id
        AND attestation.review_task_id=:'reviewTask'::uuid
      JOIN identity.cases identity_case ON identity_case.identity_case_id=r.identity_case_id
      JOIN identity.journey_station_reminders original_notice ON original_notice.reminder_id=:'noticeId'::uuid
        AND original_notice.identity_case_id=identity_case.identity_case_id
        AND original_notice.date_revision_id=r.supersedes_id AND original_notice.state='DELIVERED'
      JOIN consent.identity_journey_crm_intents consent_receipt ON consent_receipt.notice_id=original_notice.reminder_id
      JOIN identity.journey_crm_handoffs handoff ON handoff.consent_id=consent_receipt.consent_id
        AND handoff.lead_event_id=:'event'::uuid
      JOIN identity.journey_crm_service_links origin ON origin.lead_event_id=handoff.lead_event_id
      JOIN service.projects project ON project.deal_id=origin.deal_id AND project.service_project_id=:'project'::uuid
      JOIN docs.documents document ON document.document_id=r.document_id AND document.withdrawn_at IS NULL
        AND document.retention_until > clock_timestamp()
      JOIN service.project_subjects subject ON subject.family_id=identity_case.family_id
        AND subject.subject_person_id=identity_case.subject_person_id AND subject.data_scope='IDENTITY'
      WHERE r.date_revision_id=:'verifiedRevision'::uuid AND r.verification='VERIFIED'
        AND r.verified_by=:'advisorPrincipal'::uuid AND r.identity_case_id=:'caseId'::uuid
        AND subject.service_project_id=:'project'::uuid AND subject.status='ACTIVE';`, { ...vars, verifiedRevision, reviewTask }), "1");
    const task = reviewTask;
    const after = snapshot("advisor").data;
    assert.equal(after.tasks.find(entry => entry.id === task)?.status, "COMPLETED");
    assert.equal(after.project.status, "ACTIVE", "Completing the result review does not close the whole service");
    assert.equal(query(`SELECT count(*) FROM service.task_events
      WHERE task_event_id=:'eventId'::uuid AND task_id=:'task'::uuid
        AND event_kind='STATUS_CHANGED' AND from_status='IN_PROGRESS' AND to_status='COMPLETED'
        AND reason_code='IDENTITY_RENEWAL_RESULT_VERIFIED';`,
    { eventId: id(151), task }), "1");
    // The bridge owns the completion command.  Inspect the canonical event
    // by its exact event id and task result instead of issuing another
    // post-hoc TASK_STATUS command here.
    assert.equal(query(`SELECT count(*) FROM service.workbench_events e
      WHERE e.event_id=:'eventId'::uuid AND e.service_project_id=:'project'::uuid
        AND e.command_kind='TASK_STATUS' AND e.result->>'toStatus'='COMPLETED'
        AND e.result->>'eventId'=:'eventId'::text;`,
    { eventId: id(151), project: vars.project }), "1");
    assert.equal(query(`SELECT count(*) FROM audit.access_events
      WHERE resource_kind='SERVICE_WORKBENCH' AND resource_id=:'project'::uuid
        AND action='TASK_STATUS' AND decision='ALLOW'
        AND reason_code='WORKBENCH_COMMAND_COMMITTED';`, { project: vars.project }), "2");

    // Gate 7 crosses the same original, consented CRM receipt only after the
    // marked Workbench result-review task has completed.  All three inputs
    // remain typed and bound to the original family/need; the result payload
    // intentionally contains no dates, case IDs or document IDs.
    assert.deepEqual(renewalFollowUp({ completionEvent: id(152) }), { status: "DENY" },
      "a different Workbench event cannot authorize the CRM follow-up");
    assert.deepEqual(renewalFollowUp({ consent: id(62) }), { status: "DENY" },
      "a different consent cannot authorize the CRM follow-up");
    assert.deepEqual(renewalFollowUp({}, "conversionWrongScope"), { status: "DENY" },
      "a different family scope cannot authorize the CRM follow-up");
    const renewalFollowUpResult = renewalFollowUp();
    assert.equal(renewalFollowUpResult.status, "ALLOW");
    assert.equal(renewalFollowUpResult.replayed, false);
    assert.match(renewalFollowUpResult.followUpId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(Object.keys(renewalFollowUpResult).sort(), ["followUpId", "replayed", "status"],
      "the CRM DTO contains only the approved follow-up identity and replay state");
    const renewalFollowUpReplay = renewalFollowUp();
    assert.deepEqual(renewalFollowUpReplay, {
      status: "ALLOW", followUpId: renewalFollowUpResult.followUpId, replayed: true,
    }, "same-case renewal follow-up replay is idempotent");
    assert.equal(query(`SELECT count(*) FROM crm.follow_ups
      WHERE target_kind='DEAL' AND deal_id=:'deal'::uuid;`, vars), "1",
      "exactly one native DEAL follow-up row is created");
    assert.equal(query(`SELECT count(*) FROM crm.follow_ups
      WHERE follow_up_id=:'followUpId'::uuid AND target_kind='DEAL' AND deal_id=:'deal'::uuid
        AND title='Identity renewal service follow-up' AND status='PENDING'
        AND assigned_principal_id=:'advisorPrincipal'::uuid
        AND created_by_principal_id=:'conversionPrincipal'::uuid AND due_at IS NULL;`, {
      ...vars, followUpId: renewalFollowUpResult.followUpId,
      conversionPrincipal: contexts.conversion.principal,
    }), "1", "the native row keeps the adviser, fixed title and no due date");
    assert.equal(query(`SELECT count(*) FROM audit.access_events
      WHERE resource_kind='IDENTITY_CRM_SERVICE_FOLLOW_UP' AND action='FOLLOW_UP'
        AND resource_id=:'followUpId'::uuid AND decision='ALLOW'
        AND reason_code='VERIFIED_RENEWAL_HANDOFF';`, {
      followUpId: renewalFollowUpResult.followUpId,
    }), "1", "the accepted native follow-up has one immutable audit event");

    // Consent withdrawal occurs only after the same-case follow-up and replay.
    // It must remove no existing native row, return no DTO id, and deny every
    // later conversion mutation in a fresh INTERNAL transaction.
    const followUpRowsBeforeWithdrawal = query(`SELECT count(*) FROM crm.follow_ups
      WHERE target_kind='DEAL' AND deal_id=:'deal'::uuid;`, vars);
    await verifyWithdrawnReceipt();
    assert.deepEqual(renewalFollowUp(), { status: "DENY" },
      "withdrawn consent denies renewal CRM follow-up without returning a DTO id");
    assert.equal(query(`SELECT count(*) FROM crm.follow_ups
      WHERE target_kind='DEAL' AND deal_id=:'deal'::uuid;`, vars), followUpRowsBeforeWithdrawal,
      "withdrawal cannot write a second or replacement native follow-up row");
    assert.equal(readCrmSummary(), null, "withdrawn consent yields no CRM summary");
    assert.equal(query(`SELECT count(DISTINCT decision) FROM audit.access_events
      WHERE resource_kind='IDENTITY_CRM_SUMMARY' AND resource_id=:'event'::uuid AND action='READ'
        AND principal_id=:'reportingPrincipal'::uuid AND family_id=:'familyId'::uuid;`,
      { ...vars, reportingPrincipal: contexts.crm.principal }), "2");
    assert.equal(book(), "", "withdrawn consent denies later consultation scheduling");
    assert.equal(followUp({ next: "COMPLETED", followUpEvent: id(163) }), "f",
      "withdrawn consent denies later consultation follow-up");
    assert.equal(makeDeal(), "", "withdrawn consent denies later deal creation");
    assert.equal(conversionAudit("BOOK", "DENY"), "6");
    assert.ok(Number(conversionAudit("FOLLOW_UP", "DENY")) >= 5);
    assert.ok(Number(conversionAudit("OPEN_DEAL", "DENY")) >= 2);
    assert.equal(query(`SELECT count(*) FROM identity.journey_crm_service_links
      WHERE lead_event_id=:'event'::uuid AND verified_link_id=:'clientLink'::uuid
        AND consultation_id=:'consultation'::uuid AND deal_id=:'deal'::uuid;`, vars), "1");
    console.log("PASS supersession links the original expiry notice, consultation handoff and the same Identity Workbench task atomically");
  };
}
