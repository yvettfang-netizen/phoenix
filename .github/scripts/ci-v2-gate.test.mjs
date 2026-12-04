import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptWorkflowJobs, applicableChecks, checks, evaluateGate, sharedBackendWorkflows, workflowSourceModes } from './ci-v2-gate.mjs';
import { planDigest, routeChanges } from './ci-v2-router.mjs';

const headSha = 'a'.repeat(40);
const mergeSha = 'b'.repeat(40);
const context = {
  tested_sha: mergeSha, run_id: '123', run_attempt: '2',
  workflow_expectations: Object.fromEntries(Object.entries(workflowSourceModes).map(([workflow, mode], index) => [workflow, {
    tested_sha: mode === 'head' ? headSha : mergeSha,
    source_mode: mode, head_sha: headSha, merge_sha: mergeSha, base_sha: 'c'.repeat(40),
    run_id: String(1000 + index), run_attempt: '2',
    ...(sharedBackendWorkflows.has(workflow) ? { shared_backend_enabled: true } : {})
  }]))
};
const planFor = file => routeChanges([{ status: 'M', paths: [file] }], { ...context, base_sha: 'c'.repeat(40), expected_sha: context.tested_sha, source_head_sha: headSha, source_mode: 'merge' });
const successFor = (id, expectedContext = context) => ({ check: id, status: 'success', ...expectedContext.workflow_expectations[id.split('::')[0]] });
const evidenceFor = (plan, expectedContext = context) => applicableChecks(plan).map(item => {
  const record = successFor(item.id, expectedContext);
  return item.shared_backend_producer && record.shared_backend_enabled === false ? { ...record, status: 'skipped', tested_sha: null } : record;
});
const doc = () => planFor('docs/archives/chat-handoffs/2026-12-02/notes.md');

test('complete current evidence can pass CI while product, human and production gates remain separate', () => {
  const plan = doc();
  const result = evaluateGate(plan, evidenceFor(plan), context);
  assert.equal(result.status, 'CI_PASS');
  assert.equal(result.counts.PASSED, 9);
  assert.equal(result.counts.NOT_APPLICABLE, checks.length - 9);
  assert.equal(result.product_acceptance, 'NOT_EVALUATED');
  assert.equal(result.human_gate, 'HUMAN_GATE_PENDING');
  assert.equal(result.release_ready, false);
  assert.equal(result.production_release_approved, false);
});

test('applicable missing evidence blocks even a pure documentation PR', () => {
  const plan = doc(); const evidence = evidenceFor(plan); evidence.pop();
  const result = evaluateGate(plan, evidence, context);
  assert.equal(result.status, 'CI_BLOCKED');
  assert.equal(result.counts.MISSING_EVIDENCE, 1);
});

for (const [status, expected] of [['failure', 'FAILED'], ['timed_out', 'FAILED'], ['cancelled', 'CANCELLED'], ['skipped', 'MISSING_EVIDENCE'], ['neutral', 'MISSING_EVIDENCE'], ['in_progress', 'MISSING_EVIDENCE'], ['NOT_APPLICABLE', 'MISSING_EVIDENCE']]) {
  test(`applicable ${status} cannot become success or not-applicable`, () => {
    const plan = doc(); const evidence = evidenceFor(plan); evidence[0].status = status;
    const result = evaluateGate(plan, evidence, context);
    assert.equal(result.status, 'CI_BLOCKED');
    assert.equal(result.checks[0].status, expected);
  });
}

test('a later commit or retry cannot reuse successful evidence from an older SHA or attempt', () => {
  const plan = doc();
  for (const field of ['tested_sha', 'run_id', 'run_attempt']) {
    const evidence = evidenceFor(plan); evidence[0][field] = field === 'tested_sha' ? 'd'.repeat(40) : '1';
    const result = evaluateGate(plan, evidence, context);
    assert.equal(result.status, 'CI_BLOCKED');
    assert.equal(result.counts.MISSING_EVIDENCE, 1);
  }
});

test('router SHA and run identity must match independently supplied current context', () => {
  const plan = doc();
  assert.equal(evaluateGate(plan, evidenceFor(plan), { ...context, tested_sha: 'd'.repeat(40) }).status, 'CI_BLOCKED');
  assert.equal(evaluateGate(plan, evidenceFor(plan), { ...context, run_attempt: '3' }).status, 'CI_BLOCKED');
  assert.equal(evaluateGate(plan, evidenceFor(plan), {}).status, 'CI_BLOCKED');
});

test('duplicate or unknown evidence cannot override a failed check', () => {
  const plan = doc(); const evidence = evidenceFor(plan);
  const duplicate = [...evidence, { ...evidence[0], status: 'failure' }];
  assert.equal(evaluateGate(plan, duplicate, context).status, 'CI_BLOCKED');
  assert.equal(evaluateGate(plan, [...evidence, { check: 'not-a-policy-check', status: 'success', ...context }], context).status, 'CI_BLOCKED');
});

test('tampered routing decisions cannot authorize not-applicable', () => {
  const plan = planFor('database/canonical/migrations/0037.sql');
  plan.modules = [];
  assert.equal(evaluateGate(plan, [], context).status, 'CI_BLOCKED');
  plan.routing_digest = planDigest(plan);
  const result = evaluateGate(plan, [], context);
  assert.equal(result.status, 'CI_BLOCKED');
  assert.ok(result.problems.includes('router-selection-does-not-match-paths'));
});

test('a tampered full-fallback schedule cannot turn required calls into legal N/A', () => {
  const plan = planFor('new-service/unknown-contract.json');
  plan.requires_workflow_fallback = false;
  plan.routing_digest = planDigest(plan);
  const result = evaluateGate(plan, evidenceFor(plan), context);
  assert.equal(result.status, 'CI_BLOCKED');
  assert.ok(result.problems.includes('fallback-schedule-does-not-match-paths'));
});

test('a tampered per-workflow fallback list cannot hide an unscheduled consumer', () => {
  const plan = planFor('new-service/runtime.ts');
  plan.fallback_workflows = plan.fallback_workflows.filter(workflow => workflow !== 'website-pr-checks.yml');
  plan.routing_digest = planDigest(plan);
  const result = evaluateGate(plan, evidenceFor(plan), context);
  assert.equal(result.status, 'CI_BLOCKED');
  assert.ok(result.problems.includes('fallback-targets-do-not-match-pr-path-filters'));
});

test('unknown changes select every policy check and cannot produce not-applicable', () => {
  const plan = planFor('unknown/interface.json');
  const result = evaluateGate(plan, evidenceFor(plan), context);
  assert.equal(result.counts.NOT_APPLICABLE, 0);
  assert.equal(result.counts.PASSED, checks.length);
});

test('Wealth changes preserve Health-owned browser regression and PG versions are independent', () => {
  const plan = planFor('website/phoenix-nova-website-v5/lib/wealth-content.ts');
  assert.ok(applicableChecks(plan).some(item => item.id === 'health-compass-validation.yml::health'));
  const canonical = planFor('database/canonical/migrations/0037.sql');
  const evidence = evidenceFor(canonical).filter(item => item.check !== 'family-student-projection.yml::family-projection-e2e (17)');
  assert.equal(evaluateGate(canonical, evidence, context).status, 'CI_BLOCKED');
});

test('an unexpectedly executed failure or cancellation is not hidden by an N/A route', () => {
  const plan = doc();
  for (const status of ['failure', 'cancelled']) {
    const evidence = [...evidenceFor(plan), { ...successFor('identity-page-validation.yml::identity'), status }];
    assert.equal(evaluateGate(plan, evidence, context).status, 'CI_BLOCKED');
  }
});

test('stale evidence cannot be hidden behind a non-applicable decision', () => {
  const plan = doc();
  const evidence = [...evidenceFor(plan), { ...successFor('identity-page-validation.yml::identity'), tested_sha: 'd'.repeat(40) }];
  assert.equal(evaluateGate(plan, evidence, context).status, 'CI_BLOCKED');
});

test('malformed router/evidence returns a blocked summary rather than a false pass', () => {
  assert.equal(evaluateGate(null, [], context).status, 'CI_BLOCKED');
  assert.equal(evaluateGate(doc(), null, context).status, 'CI_BLOCKED');
  assert.equal(evaluateGate(doc(), [null], context).status, 'CI_BLOCKED');
});

test('current head-check and merge-check workflows use distinct source SHAs and run IDs', () => {
  const plan = planFor('website/phoenix-nova-website-v5/app/[locale]/page.tsx');
  const evidence = evidenceFor(plan);
  const head = evidence.find(item => item.check === 'identity-page-validation.yml::identity');
  const merge = evidence.find(item => item.check === 'canonical-0035-premerge.yml::website-regression');
  assert.equal(head.tested_sha, headSha);
  assert.equal(merge.tested_sha, mergeSha);
  assert.notEqual(head.run_id, merge.run_id);
  assert.equal(evaluateGate(plan, evidence, context).status, 'CI_PASS');
  head.tested_sha = mergeSha;
  assert.equal(evaluateGate(plan, evidence, context).status, 'CI_BLOCKED');
});

test('workflow expectations are mandatory and source mode/base/head/merge mismatches block', () => {
  const plan = planFor('website/phoenix-nova-website-v5/lib/identity-journey.ts');
  assert.equal(evaluateGate(plan, evidenceFor(plan), { ...context, workflow_expectations: {} }).status, 'CI_BLOCKED');
  for (const [field, value] of [['source_mode', 'merge'], ['base_sha', 'd'.repeat(40)], ['head_sha', 'd'.repeat(40)], ['merge_sha', 'd'.repeat(40)], ['tested_sha', mergeSha]]) {
    const altered = structuredClone(context);
    altered.workflow_expectations['identity-page-validation.yml'][field] = value;
    const result = evaluateGate(plan, evidenceFor(plan), altered);
    assert.equal(result.status, 'CI_BLOCKED', field);
  }
});

test('real jobs adapter preserves job identity and never substitutes API head_sha for checkout proof', () => {
  const jobs = [{ id: 42, name: 'identity', status: 'completed', conclusion: 'success', run_id: '1013', run_attempt: 2, head_sha: mergeSha, html_url: 'https://github.com/example/repo/actions/runs/1013/job/42' }];
  const missingProof = adaptWorkflowJobs('identity-page-validation.yml', jobs);
  assert.equal(missingProof[0].tested_sha, null);
  const proved = adaptWorkflowJobs('identity-page-validation.yml', jobs, { 42: headSha });
  assert.equal(proved[0].tested_sha, headSha);
  assert.equal(proved[0].job_id, 42);
  assert.equal(proved[0].check, 'identity-page-validation.yml::identity');
  const academy = adaptWorkflowJobs('academy-online-teaching-pilot.yml', [{ ...jobs[0], name: 'Synthetic teaching PG17' }], { 42: headSha });
  assert.ok(checks.some(item => item.id === academy[0].check));
});

test('partial retry may reuse an exact earlier successful check only with an independent attempt mapping', () => {
  const plan = doc(); const evidence = evidenceFor(plan);
  evidence[0].run_attempt = '1';
  assert.equal(evaluateGate(plan, evidence, context).status, 'CI_BLOCKED');
  const approvedGraph = structuredClone(context);
  approvedGraph.workflow_expectations['canonical-0035-premerge.yml'].check_attempts = { 'public-candidate-scan': '1' };
  assert.equal(evaluateGate(plan, evidence, approvedGraph).status, 'CI_PASS');
  approvedGraph.workflow_expectations['canonical-0035-premerge.yml'].check_attempts['public-candidate-scan'] = '3';
  assert.equal(evaluateGate(plan, evidence, approvedGraph).status, 'CI_BLOCKED');
});

test('shared-backend mode must be independently explicit and cannot be inferred from a skipped producer', () => {
  const plan = planFor('Phoenix Compass/education compass/server/src/index.ts');
  const missing = structuredClone(context);
  delete missing.workflow_expectations['family-service-p1.yml'].shared_backend_enabled;
  const evidence = evidenceFor(plan);
  evidence.find(item => item.check === 'family-service-p1.yml::Prepare backend once').status = 'skipped';
  const result = evaluateGate(plan, evidence, missing);
  assert.equal(result.status, 'CI_BLOCKED');
  assert.ok(result.checks.some(item => item.reason === 'missing-independent-backend-mode'));
  missing.workflow_expectations['family-service-p1.yml'].shared_backend_enabled = 'false';
  assert.equal(evaluateGate(plan, evidence, missing).status, 'CI_BLOCKED');
});

test('enabled shared backend cannot hide failed, cancelled or skipped preparation behind successful consumers', () => {
  const plan = planFor('Phoenix Compass/education compass/server/src/index.ts');
  for (const status of ['failure', 'cancelled', 'skipped']) {
    const evidence = evidenceFor(plan);
    evidence.find(item => item.check === 'family-service-p1.yml::Prepare backend once').status = status;
    assert.equal(evaluateGate(plan, evidence, context).status, 'CI_BLOCKED', status);
  }
});

test('independently disabled shared backend accepts an explicit skipped producer while requiring both original PG jobs', () => {
  const plan = planFor('Phoenix Compass/education compass/server/src/index.ts');
  const disabled = structuredClone(context);
  for (const workflow of sharedBackendWorkflows) disabled.workflow_expectations[workflow].shared_backend_enabled = false;
  const evidence = evidenceFor(plan, disabled);
  const result = evaluateGate(plan, evidence, disabled);
  assert.equal(result.status, 'CI_PASS');
  const producer = result.checks.find(item => item.check === 'family-service-p1.yml::Prepare backend once');
  assert.equal(producer.applicable, false);
  assert.equal(producer.status, 'NOT_APPLICABLE');
  assert.match(producer.reason, /independently-disabled/);
  for (const pg of ['16', '17']) {
    const id = `family-service-p1.yml::synthetic-d1-bff-postgres (${pg})`;
    assert.equal(result.checks.find(item => item.check === id).status, 'PASSED');
    assert.equal(evaluateGate(plan, evidence.filter(item => item.check !== id), disabled).status, 'CI_BLOCKED');
  }
});

test('disabled preparation requires the current skipped record, rejects unexpected execution, and never excuses old consumer SHA', () => {
  const plan = planFor('Phoenix Compass/education compass/server/src/index.ts');
  const disabled = structuredClone(context);
  disabled.workflow_expectations['family-service-p1.yml'].shared_backend_enabled = false;
  const producerId = 'family-service-p1.yml::Prepare backend once';
  const evidence = evidenceFor(plan, disabled);
  assert.equal(evaluateGate(plan, evidence.filter(item => item.check !== producerId), disabled).status, 'CI_BLOCKED');
  for (const status of ['success', 'failure', 'cancelled']) {
    const inconsistent = structuredClone(evidence);
    inconsistent.find(item => item.check === producerId).status = status;
    assert.equal(evaluateGate(plan, inconsistent, disabled).status, 'CI_BLOCKED', status);
  }
  const stale = structuredClone(evidence);
  stale.find(item => item.check === 'family-service-p1.yml::synthetic-d1-bff-postgres (16)').tested_sha = 'd'.repeat(40);
  assert.equal(evaluateGate(plan, stale, disabled).status, 'CI_BLOCKED');
  const oldSkip = structuredClone(evidence);
  oldSkip.find(item => item.check === producerId).run_id = '999';
  assert.equal(evaluateGate(plan, oldSkip, disabled).status, 'CI_BLOCKED');
});

test('Website routing requires the affected site job and stable fail-closed aggregate', () => {
  const plan = planFor('website/phoenix-east/src/app.ts');
  const ids = applicableChecks(plan).map(item => item.id);
  assert.ok(ids.includes('website-pr-checks.yml::Route Website checks'));
  assert.ok(ids.includes('website-pr-checks.yml::website/phoenix-east'));
  assert.ok(ids.includes('website-pr-checks.yml::Website routed checks'));
  assert.ok(!ids.includes('website-pr-checks.yml::website/phoenix-nova-website-v5'));
  assert.equal(evaluateGate(plan, evidenceFor(plan), context).status, 'CI_PASS');

  const missingAggregate = evidenceFor(plan).filter(item => item.check !== 'website-pr-checks.yml::Website routed checks');
  assert.equal(evaluateGate(plan, missingAggregate, context).status, 'CI_BLOCKED');
  const missingRoute = evidenceFor(plan).filter(item => item.check !== 'website-pr-checks.yml::Route Website checks');
  assert.equal(evaluateGate(plan, missingRoute, context).status, 'CI_BLOCKED');

  const failedAggregate = evidenceFor(plan);
  failedAggregate.find(item => item.check === 'website-pr-checks.yml::Website routed checks').status = 'failure';
  assert.equal(evaluateGate(plan, failedAggregate, context).status, 'CI_BLOCKED');
});

test('collector API problems fail closed and remain visible in the evaluator result', () => {
  const plan = doc();
  const result = evaluateGate(plan, evidenceFor(plan), { ...context, collector_problems: ['workflow-results-timeout'] });
  assert.equal(result.status, 'CI_BLOCKED');
  assert.equal(result.candidate_evaluation_passed, false);
  assert.deepEqual(result.problems, ['collector:workflow-results-timeout']);
  assert.equal(evaluateGate(plan, evidenceFor(plan), { ...context, collector_problems: 'invalid' }).status, 'CI_BLOCKED');
});

test('enforcement docs-only requires authentic skipped regression records and rejects mode drift', () => {
  const plan = routeChanges([{status:'M', paths:['docs/handoff/probe.md']}], {...context, base_sha:'c'.repeat(40), expected_sha:mergeSha, source_head_sha:headSha, source_mode:'merge', mode:'enforcement'});
  const ctx = structuredClone(context);
  Object.assign(ctx, {mode:'enforcement', control_mode:'enforcement', control_digest:plan.routing_digest, control_attempt:'2'});
  Object.assign(ctx.workflow_expectations['canonical-0035-premerge.yml'], {run_id:ctx.run_id, check_attempts:{'CI V2 routing and artifact contracts':'2'}});
  const skipped = Object.keys(plan.canonical_regressions).map(id => ({...successFor(`canonical-0035-premerge.yml::${id}`,ctx), status:'skipped', tested_sha:null}));
  const evidence = [...evidenceFor(plan,ctx), ...skipped];
  assert.equal(evaluateGate(plan,evidence,ctx).status,'CI_PASS');
  assert.equal(evaluateGate(plan,evidence.slice(0,-1),ctx).status,'CI_BLOCKED');
  assert.equal(evaluateGate(plan,evidence,{...ctx,control_mode:'shadow'}).status,'CI_BLOCKED');
  plan.canonical_regressions['website-regression']=true;
  plan.routing_digest=planDigest(plan);
  assert.equal(evaluateGate(plan,evidence,ctx).status,'CI_BLOCKED');
});

test('shadow requires all three canonical regressions even for docs-only', () => {
  const plan = doc();
  const evidence = evidenceFor(plan);
  for (const id of Object.keys(plan.canonical_regressions)) {
    const check = `canonical-0035-premerge.yml::${id}`;
    assert.ok(evidence.some(item => item.check === check));
    assert.equal(evaluateGate(plan,evidence.filter(item => item.check !== check),context).status,'CI_BLOCKED');
  }
});

test('control digest binds exact plan and independently observed attempt across reruns', () => {
  const plan = doc();
  const ctx = structuredClone(context);
  Object.assign(ctx,{require_control_binding:true,control_mode:'shadow',control_attempt:'1',control_digest:planDigest({...plan,run_attempt:'1'})});
  Object.assign(ctx.workflow_expectations['canonical-0035-premerge.yml'],{run_id:ctx.run_id,check_attempts:{'CI V2 routing and artifact contracts':'1'}});
  const evidence = evidenceFor(plan,ctx);
  evidence.find(item=>item.check.endsWith('::CI V2 routing and artifact contracts')).run_attempt='1';
  assert.equal(evaluateGate(plan,evidence,ctx).status,'CI_PASS');
  for (const change of [{control_digest:'bad'},{control_attempt:'2'},{control_mode:'enforcement'},{control_digest:undefined}]) {
    assert.equal(evaluateGate(plan,evidence,{...ctx,...change}).status,'CI_BLOCKED');
  }
});
