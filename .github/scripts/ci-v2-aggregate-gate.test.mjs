import test from 'node:test';
import assert from 'node:assert/strict';
import { apiJson, buildFailureReceipt, checkRunIdentityProblem, collectEvidence, completeDerivedTestedShas, directWebsiteFallbackProblems, fallbackCheckId, fallbackConsumerFromAnnotations, makeWorkflowExpectation, selectExecutedJobsByAttempt, selectPullRequestRun, sharedBackendIsEnabled, testedShaFromAnnotations, unresolvedWorkflows } from './ci-v2-aggregate-gate.mjs';
import { checks, evaluateGate, workflowSourceModes } from './ci-v2-gate.mjs';
import { routeChanges } from './ci-v2-router.mjs';
import { createExecutionEvent, encodeExecutionEvent, EXECUTION_EVENT_TITLE } from './ci-v2-execution-event.mjs';
import { jobKeyForCheck } from './ci-v2-check-catalog.mjs';

const headSha = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const mergeSha = 'c'.repeat(40);
const policyTree = 'd'.repeat(40);
const repository = 'test/phoenix';
const sharedBackendWorkflowNames = new Set([
  'canonical-0037-read-audit.yml', 'education-assessment-candidate.yml',
  'family-service-p1.yml', 'family-student-projection.yml',
  'p0-learning-catalog.yml', 'service-project-workbench.yml'
]);

function jobAnnotations(workflow, runId, checkoutSha, { called = false, jobName } = {}) {
  const path = `.github/workflows/${workflow}`;
  const event = { action: 'synchronize', number: 131, repository: { id: 1346413559, full_name: repository },
    pull_request: { number: 131, head: { sha: headSha }, base: { sha: baseSha } } };
  const env = { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REPOSITORY: repository,
    GITHUB_REPOSITORY_ID: '1346413559', GITHUB_SHA: mergeSha,
    GITHUB_WORKFLOW_REF: `${repository}/${called ? '.github/workflows/canonical-0035-premerge.yml' : path}@refs/pull/131/merge`,
    GITHUB_WORKFLOW_SHA: mergeSha, GITHUB_REF: 'refs/pull/131/merge',
    GITHUB_RUN_ID: String(runId), GITHUB_RUN_ATTEMPT: '1', GITHUB_JOB: jobKeyForCheck(workflow, jobName),
    CI_V2_FALLBACK_CONSUMER: called ? path : '' };
  const receipt = createExecutionEvent({ event, env, checkoutSha, policyDigest: policyTree });
  return [
    { title: 'CI V2 tested source', message: checkoutSha },
    ...(called ? [{ title: 'CI V2 fallback consumer', message: path }] : []),
    { title: EXECUTION_EVENT_TITLE, message: encodeExecutionEvent(receipt) }
  ];
}

test('selects only matching immutable run API identity, leaving historical Base to receipts', () => {
  const run = (id, created_at, event = 'pull_request', head = headSha, base = baseSha, overrides = {}) => ({
    id, path: '.github/workflows/identity-page-validation.yml@refs/pull/131/merge', workflow_id: 402782791,
    repository: { id: 1346413559 }, head_repository: { id: 1346413559 }, head_branch: 'codex/test', head_sha: head,
    run_attempt: 1, event, created_at,
    pull_requests: [{ number: 131, head: { sha: head }, base: { sha: base } }],
    ...overrides
  });
  const selected = selectPullRequestRun([
    run(10, '2026-12-01T00:00:00Z'), run(11, '2026-12-02T00:00:00Z'),
    run(18, '2026-12-09T00:00:00Z', 'pull_request', headSha, baseSha, { pull_requests: [{ number: 136 }] }),
    run(19, '2026-12-10T00:00:00Z', 'pull_request', headSha, baseSha, { pull_requests: [] }),
    run(12, '2026-12-03T00:00:00Z', 'workflow_dispatch'), run(13, '2026-12-04T00:00:00Z', 'pull_request', 'd'.repeat(40)),
    run(14, '2026-12-05T00:00:00Z', 'pull_request', headSha, baseSha, { workflow_id: 1 }),
    run(15, '2026-12-06T00:00:00Z', 'pull_request', headSha, baseSha, { head_branch: 'other-branch' }),
    run(16, '2026-12-07T00:00:00Z', 'pull_request', headSha, baseSha, { head_repository: { id: 9 } }),
    run(17, '2026-12-08T00:00:00Z', 'pull_request', headSha, baseSha, { repository: { id: 9 } })
  ], { workflow: 'identity-page-validation.yml', workflowId: 402782791, repositoryId: 1346413559,
    headRepositoryId: 1346413559, headBranch: 'codex/test', pullRequestNumber: 131, headSha, baseSha });
  assert.equal(selected.id, 11);
});

test('rejects missing or invalid target PR and unbound runs', () => {
  const identity = { workflow: 'identity-page-validation.yml', workflowId: 402782791,
    repositoryId: 1346413559, headRepositoryId: 1346413559, headBranch: 'codex/test', headSha };
  const run = { id: 1, path: '.github/workflows/identity-page-validation.yml', workflow_id: 402782791,
    repository: { id: 1346413559 }, head_repository: { id: 1346413559 }, head_branch: 'codex/test',
    head_sha: headSha, run_attempt: 1, event: 'pull_request', pull_requests: [{ number: 135 }] };
  for (const pullRequestNumber of [undefined, null, 0, -1, '135', NaN]) {
    assert.equal(selectPullRequestRun([run], { ...identity, pullRequestNumber }), null);
  }
  for (const pull_requests of [undefined, [], [{ number: 136 }], [{ number: '135' }]]) {
    assert.equal(selectPullRequestRun([{ ...run, pull_requests }], { ...identity, pullRequestNumber: 135 }), null);
  }
  assert.equal(selectPullRequestRun([run], { ...identity, pullRequestNumber: 135 }).id, 1);
});

test('check-run evidence is bound to the expected GitHub Actions check identity and job result', () => {
  const job = { id: 42, name: 'identity', run_id: 123, run_attempt: 1, status: 'completed', conclusion: 'success' };
  const run = { id: 123, run_attempt: 1, head_sha: headSha };
  const checkRun = { id: 42, name: 'identity', app: { id: 15368 }, head_sha: headSha, status: 'completed', conclusion: 'success' };
  assert.equal(checkRunIdentityProblem(job, checkRun, run), null);
  assert.equal(checkRunIdentityProblem(job, { ...checkRun, app: { id: 1 } }, run), 'check-run-app-mismatch');
  assert.equal(checkRunIdentityProblem(job, { ...checkRun, head_sha: baseSha }, run), 'check-run-source-sha-mismatch');
  assert.equal(checkRunIdentityProblem(job, { ...checkRun, conclusion: 'failure' }, run), 'check-run-result-mismatch');
  const carried = makeWorkflowExpectation('identity-page-validation.yml', { ...run, run_attempt: 2 }, [{ name: 'identity', run_attempt: 1 }], {
    source_head_sha: headSha, base_sha: baseSha, expected_sha: mergeSha
  });
  assert.equal(carried.run_attempt, '2');
  assert.equal(carried.check_attempts.identity, '1', 'successful jobs carried from the same run keep their actual Attempt');
});

test('fallback jobs bind to a declared workflow and exact registered check name', () => {
  const path = '.github/workflows/education-assessment-candidate.yml';
  const annotations = [
    { title: 'CI V2 tested source', message: headSha },
    { title: 'CI V2 fallback consumer', message: path }
  ];
  assert.equal(fallbackConsumerFromAnnotations(annotations), 'education-assessment-candidate.yml');
  assert.equal(fallbackCheckId('education-assessment-candidate.yml', 'candidate (16)'), 'education-assessment-candidate.yml::candidate (16)');
  assert.equal(fallbackCheckId('education-assessment-candidate.yml', `${path} :: candidate (17)`), 'education-assessment-candidate.yml::candidate (17)');
  assert.equal(fallbackCheckId('education-assessment-candidate.yml', 'unmapped job'), null);
  assert.equal(fallbackConsumerFromAnnotations([{ title: 'CI V2 fallback consumer', message: 'unknown.yml' }]), null);
});

test('full fallback waits for called jobs in the current run while ordinary routing still waits for Workflow runs', () => {
  const required = new Set(['identity-page-validation.yml', 'education-page-validation.yml']);
  const runs = new Map([['identity-page-validation.yml', { id: 21, status: 'in_progress' }]]);
  assert.deepEqual(unresolvedWorkflows(required, runs, 20, true), ['identity-page-validation.yml:in_progress']);
  assert.deepEqual(unresolvedWorkflows(required, runs, 20, false), [
    'identity-page-validation.yml:in_progress', 'education-page-validation.yml:missing-run'
  ]);
});

test('collector exceptions produce a structured fail-closed receipt', () => {
  const receipt = buildFailureReceipt(new Error('Actions API unavailable'), 123, 2);
  assert.equal(receipt.evaluator.status, 'CI_BLOCKED');
  assert.equal(receipt.evaluator.candidate_evaluation_passed, false);
  assert.deepEqual(receipt.collector_problems, ['collector-exception:Actions API unavailable']);
  assert.equal(receipt.run_id, 123);
  assert.equal(receipt.run_attempt, 2);
});

test('checkout annotation is the only accepted tested-source proof', () => {
  assert.equal(testedShaFromAnnotations([{ title: 'CI V2 tested source', message: headSha }]), headSha);
  assert.equal(testedShaFromAnnotations([{ title: 'CI V2 tested source', message: headSha }, { title: 'CI V2 tested source', message: mergeSha }]), null);
  assert.equal(testedShaFromAnnotations([{ title: 'other', message: headSha }]), null);
  assert.equal(testedShaFromAnnotations([{ title: 'CI V2 tested source', message: 'refs/pull/131/merge' }]), null);
});

test('workflow expectations originate in the execution receipt, not the current Router plan', () => {
  const workflow = 'identity-page-validation.yml';
  const run = { id: 123, run_attempt: 2, workflow_id: 456 };
  const jobs = [{ name: 'identity', run_attempt: 2 }];
  const receipt = { checkout_sha: headSha, source_mode: 'head', head_sha: headSha, base_sha: baseSha,
    merge_sha: mergeSha, repository_id: 1346413559, pr_number: 131, event_type: 'pull_request',
    workflow_path: `.github/workflows/${workflow}`, policy_digest: policyTree };
  assert.deepEqual(makeWorkflowExpectation(workflow, run, jobs, receipt), {
    tested_sha: headSha, source_mode: workflowSourceModes[workflow], head_sha: headSha,
    base_sha: baseSha, merge_sha: mergeSha, repository_id: 1346413559, pr_number: 131,
    event_type: 'pull_request', workflow_path: `.github/workflows/${workflow}`,
    workflow_id: 456, policy_digest: policyTree,
    run_id: '123', run_attempt: '2', check_attempts: { identity: '2' }
  });
  assert.throws(() => makeWorkflowExpectation('unknown.yml', run, jobs, receipt), /Invalid workflow expectation/);
});

test('partial workflow reruns retain the exact earlier attempt for untouched jobs', () => {
  const selected = selectExecutedJobsByAttempt([
    { attempt: 1, run_started_at: '2026-12-02T12:00:00Z', jobs: [
      { id: 1, name: 'scan', status: 'completed', conclusion: 'success', started_at: '2026-12-02T12:00:05Z' },
      { id: 2, name: 'database', status: 'completed', conclusion: 'failure', started_at: '2026-12-02T12:00:06Z' }
    ] },
    { attempt: 2, run_started_at: '2026-12-02T12:10:00Z', jobs: [
      { id: 11, name: 'scan', status: 'completed', conclusion: 'success', started_at: '2026-12-02T12:00:05Z' },
      { id: 12, name: 'database', status: 'completed', conclusion: 'success', started_at: '2026-12-02T12:10:03Z' }
    ] }
  ]);
  assert.deepEqual(selected.map(({ name, id, run_attempt }) => [name, id, run_attempt]), [
    ['scan', 1, 1], ['database', 12, 2]
  ]);
});

test('partial reruns fail closed when attempt history is malformed', () => {
  assert.throws(() => selectExecutedJobsByAttempt([{ attempt: 2, run_started_at: 'invalid', jobs: [] }]), /Invalid workflow attempt evidence/);
});

test('shared backend enablement follows explicit disable precedence and exact branch opt-in', () => {
  assert.equal(sharedBackendIsEnabled('codex/ci-v2-build-efficiency', undefined), true);
  assert.equal(sharedBackendIsEnabled('feature/x', 'enabled'), true);
  assert.equal(sharedBackendIsEnabled('codex/ci-v2-build-efficiency', 'disabled'), false);
  assert.equal(sharedBackendIsEnabled('feature/x', undefined), false);
});

test('Website wrapper needs its own checkout annotation', () => {
  const jobs = [{ id: 1, name: 'Route Website checks' }, { id: 2, name: 'Website routed checks' }];
  assert.deepEqual(completeDerivedTestedShas('website-pr-checks.yml', jobs, { 1: mergeSha }), { 1: mergeSha });
  assert.deepEqual(completeDerivedTestedShas('website-pr-checks.yml', jobs, {}), {});
  assert.deepEqual(completeDerivedTestedShas('identity-page-validation.yml', jobs, { 1: headSha }), { 1: headSha });
});

test('docs-only Website matrix placeholder is accepted only as an authentic skipped job', async () => {
  const run = { id: 131, run_attempt: 1, head_sha: headSha, workflow_id: 50 };
  const plan = routeChanges([{ status: 'M', paths: ['docs/handoff/ci-v2-probe.md'] }], {
    source_head_sha: headSha, base_sha: baseSha, expected_sha: mergeSha, tested_sha: mergeSha,
    source_mode: 'merge', run_id: '131', run_attempt: '1'
  });
  assert.equal(plan.classification.kind, 'DOCS_ONLY');
  const jobs = [
    { id: 1, name: 'Route Website checks', run_id: 131, status: 'completed', conclusion: 'success' },
    { id: 2, name: 'matrix.site', run_id: 131, status: 'completed', conclusion: 'skipped' },
    { id: 3, name: 'Website routed checks', run_id: 131, status: 'completed', conclusion: 'success' }
  ];
  let placeholderApp = 15368;
  const readers = {
    listJobs: async () => jobs,
    listAnnotations: async ({ job }) => job.id === 2 ? [] : jobAnnotations('website-pr-checks.yml', run.id, mergeSha, { jobName: job.name }),
    policyDigestAtCheckout: () => policyTree,
    getCheckRun: async ({ job }) => ({ id: job.id, name: job.name,
      app: { id: job.id === 2 ? placeholderApp : 15368 }, head_sha: headSha,
      status: job.status, conclusion: job.conclusion })
  };
  const collect = async () => collectEvidence({ owner: 'test', repo: 'phoenix', token: 'test-only', repositoryId: 1346413559, prNumber: 131,
    runsByWorkflow: new Map([['website-pr-checks.yml', run]]), plan, sharedBackendEnabled: true,
    currentRunId: 999, readers });
  const valid = await collect();
  assert.deepEqual(valid.integrityProblems, []);
  assert.deepEqual(valid.evidence.map(item => item.job_name), ['Route Website checks', 'Website routed checks']);
  placeholderApp = 1;
  assert.ok((await collect()).integrityProblems.includes('check-run-app-mismatch:website-pr-checks.yml::matrix.site'));
  placeholderApp = 15368;
  jobs[1].conclusion = 'success';
  assert.ok((await collect()).integrityProblems.includes('unmapped-job:website-pr-checks.yml::matrix.site'));
});

function reusableFixture({ sharedBackendEnabled = true } = {}) {
  const run = { id: 700, run_attempt: 1, head_sha: headSha, workflow_id: 51 };
  const plan = routeChanges([{ status: 'A', paths: ['unknown-service/runtime.json'] }], {
    source_head_sha: headSha, base_sha: baseSha, expected_sha: mergeSha, tested_sha: mergeSha,
    source_mode: 'merge', run_id: String(run.id), run_attempt: '1'
  });
  const annotations = new Map();
  const dynamicBackendName = "inputs.ci_v2_fallback_consumer && format('{0} :: Prepare backend once', inputs.ci_v2_fallback_consumer) || 'Prepare backend once'";
  const jobs = checks.map((check, index) => {
    const [workflow, name] = check.id.split('::');
    const called = workflow !== 'canonical-0035-premerge.yml';
    const dynamicBackend = called && sharedBackendWorkflowNames.has(workflow) && name === 'Prepare backend once';
    const job = { id: 1000 + index, name: called ? `CI V2 fallback call: ${workflow} / ${dynamicBackend ? dynamicBackendName : name}` : name,
      run_id: run.id, run_attempt: 1, status: 'completed', conclusion: dynamicBackend && !sharedBackendEnabled ? 'skipped' : 'success' };
    if (job.conclusion !== 'skipped') annotations.set(job.id, jobAnnotations(workflow, run.id,
      workflowSourceModes[workflow] === 'head' ? headSha : mergeSha, { called, jobName: dynamicBackend ? 'Prepare backend once' : name }));
    return job;
  });
  const readers = {
    listJobs: async () => jobs,
    listAnnotations: async ({ job }) => annotations.get(job.id) ?? [],
    policyDigestAtCheckout: () => policyTree,
    getCheckRun: async ({ job }) => ({ id: job.id, name: job.name, app: { id: 15368 }, head_sha: headSha, status: job.status, conclusion: job.conclusion })
  };
  const collect = async () => collectEvidence({ owner: 'test', repo: 'phoenix', token: 'test-only', repositoryId: 1346413559, prNumber: 131,
    runsByWorkflow: new Map([['canonical-0035-premerge.yml', run]]), plan, sharedBackendEnabled,
    currentRunId: run.id, readers });
  const evaluate = result => evaluateGate(plan, result.evidence, { tested_sha: mergeSha, run_id: String(run.id), run_attempt: '1',
    workflow_expectations: result.workflowExpectations, collector_problems: result.integrityProblems });
  return { jobs, annotations, collect, evaluate };
}

test('unknown-path fallback can prove every check from one Canonical run including Website without any independent runs', async () => {
  const f = reusableFixture();
  const result = await f.collect();
  assert.deepEqual(result.integrityProblems, []);
  assert.equal(result.evidence.length, checks.length);
  assert.equal(result.evidence.find(item => item.check === 'website-pr-checks.yml::Website routed checks').tested_sha, mergeSha);
  const gate = f.evaluate(result);
  assert.equal(gate.status, 'CI_PASS');
  assert.equal(gate.counts.PASSED, checks.length);
});

test('missing Website fallback cannot be replaced by a successful caller or another business workflow', async () => {
  const f = reusableFixture();
  for (let i = f.jobs.length - 1; i >= 0; i--) if (f.jobs[i].name.includes('website-pr-checks.yml')) f.jobs.splice(i, 1);
  const gate = f.evaluate(await f.collect());
  assert.equal(gate.status, 'CI_BLOCKED');
  assert.ok(gate.problems.includes('collector:missing-required-fallback-call:website-pr-checks.yml'));
});

test('called Website summary cannot invent provenance when its router annotation is missing or wrong', async () => {
  for (const sha of [null, headSha]) {
    const f = reusableFixture();
    const route = f.jobs.find(job => job.name.endsWith(' / Route Website checks'));
    f.annotations.set(route.id, sha ? [{ title: 'CI V2 tested source', message: sha }] : []);
    const result = await f.collect();
    assert.ok(result.integrityProblems.some(problem => problem.includes('source')));
    assert.equal(f.evaluate(result).status, 'CI_BLOCKED');
  }
});

test('called workflow annotation cannot relabel another workflow with the same job name', async () => {
  const f = reusableFixture();
  const job = f.jobs.find(item => item.name === 'CI V2 fallback call: academic-studio-b0.yml / candidate-isolated-pg (16)');
  f.annotations.set(job.id, [{ title: 'CI V2 tested source', message: headSha },
    { title: 'CI V2 fallback consumer', message: '.github/workflows/academic-studio-c0.yml' }]);
  const result = await f.collect();
  assert.ok(result.integrityProblems.some(problem => problem.startsWith('fallback-workflow-identity-mismatch:')));
  assert.equal(f.evaluate(result).status, 'CI_BLOCKED');
});

test('maps the exact GitHub dynamic shared-backend job name only for registered consumers', () => {
  const dynamic = "inputs.ci_v2_fallback_consumer && format('{0} :: Prepare backend once', inputs.ci_v2_fallback_consumer) || 'Prepare backend once'";
  const consumers = [
    'canonical-0037-read-audit.yml', 'education-assessment-candidate.yml',
    'family-service-p1.yml', 'family-student-projection.yml',
    'p0-learning-catalog.yml', 'service-project-workbench.yml'
  ];
  for (const workflow of consumers) {
    const prefixed = `CI V2 fallback call: ${workflow} / ${dynamic}`;
    assert.equal(fallbackCheckId(workflow, dynamic), `${workflow}::Prepare backend once`);
    assert.equal(fallbackCheckId(workflow, prefixed), `${workflow}::Prepare backend once`);
    for (const spoofed of [
      `CI V2 fallback call: website-pr-checks.yml / ${dynamic}`,
      `extra / ${prefixed}`, `${prefixed} (spoof)`, `${prefixed} / Prepare backend once`,
      `${dynamic} / Prepare backend once`
    ]) assert.equal(fallbackCheckId(workflow, spoofed), null);
  }
  assert.equal(fallbackCheckId('website-pr-checks.yml', dynamic), null);
  assert.equal(fallbackCheckId('website-pr-checks.yml', `CI V2 fallback call: website-pr-checks.yml / ${dynamic}`), null);
  assert.equal(fallbackCheckId('unknown.yml', `CI V2 fallback call: unknown.yml / ${dynamic}`), null);
  assert.equal(fallbackCheckId('family-service-p1.yml', `CI V2 fallback call: canonical-0037-read-audit.yml / ${dynamic}`), null);
  assert.equal(fallbackCheckId('family-service-p1.yml', 'Prepare backend once (spoof)'), null);
});

test('Hosted-prefixed disabled fallback producers retain 42 passed checks and six legal N/A records', async () => {
  const f = reusableFixture({ sharedBackendEnabled: false });
  const skipped = f.jobs.filter(job => job.conclusion === 'skipped');
  assert.equal(skipped.length, 6);
  assert.ok(skipped.every(job => job.name.startsWith('CI V2 fallback call: ') && !f.annotations.has(job.id)));
  const result = await f.collect();
  assert.deepEqual(result.integrityProblems, []);
  assert.equal(result.evidence.length, checks.length);
  const gate = f.evaluate(result);
  assert.equal(gate.status, 'CI_PASS');
  assert.deepEqual(gate.counts, { PASSED: 42, FAILED: 0, CANCELLED: 0, NOT_APPLICABLE: 6, MISSING_EVIDENCE: 0 });
  assert.ok(gate.checks.filter(item => item.status === 'NOT_APPLICABLE').every(item =>
    item.check.endsWith('::Prepare backend once') && item.shared_backend_enabled === false
    && item.reason === 'independently-disabled-shared-backend-original-preparation-required'));
});

test('Hosted-prefixed dynamic producer cannot be relabelled by another consumer annotation', async () => {
  const f = reusableFixture();
  const job = f.jobs.find(item => item.name.startsWith('CI V2 fallback call: family-service-p1.yml / inputs.'));
  const annotations = f.annotations.get(job.id).map(item => item.title === 'CI V2 fallback consumer'
    ? { ...item, message: '.github/workflows/canonical-0037-read-audit.yml' } : item);
  f.annotations.set(job.id, annotations);
  const result = await f.collect();
  assert.ok(result.integrityProblems.some(problem => problem.startsWith('fallback-workflow-identity-mismatch:')));
  assert.equal(f.evaluate(result).status, 'CI_BLOCKED');
});

test('collectEvidence accepts a registered dynamic backend job only as its own skipped record', async () => {
  const f = reusableFixture();
  const job = f.jobs.find(item => item.name.includes(" / inputs.ci_v2_fallback_consumer && format(") && item.name.includes('Prepare backend once'));
  assert.ok(job);
  job.status = 'completed';
  job.conclusion = 'skipped';
  f.annotations.delete(job.id);
  const result = await f.collect();
  assert.deepEqual(result.integrityProblems, []);
  assert.equal(f.evaluate(result).status, 'CI_BLOCKED');
});

test('direct pull_request dynamic backend jobs are scoped to their own registered workflow', async () => {
  const dynamic = "inputs.ci_v2_fallback_consumer && format('{0} :: Prepare backend once', inputs.ci_v2_fallback_consumer) || 'Prepare backend once'";
  const run = { id: 47270153969, run_attempt: 1, head_sha: headSha, workflow_id: 77 };
  const plan = routeChanges([{ status: 'M', paths: ['docs/allowed.md'] }], {
    source_head_sha: headSha, base_sha: baseSha, expected_sha: mergeSha, tested_sha: mergeSha,
    source_mode: 'merge', run_id: String(run.id), run_attempt: '1'
  });
  const workflow = 'family-service-p1.yml';
  const jobs = [{ id: 9001, name: dynamic, run_id: run.id, run_attempt: 1, status: 'completed', conclusion: 'skipped' }];
  const readers = {
    listJobs: async () => jobs,
    listAnnotations: async () => [],
    policyDigestAtCheckout: () => policyTree,
    getCheckRun: async ({ job }) => ({ id: job.id, name: job.name, app: { id: 15368 }, head_sha: headSha,
      status: job.status, conclusion: job.conclusion })
  };
  const result = await collectEvidence({ owner: 'test', repo: 'phoenix', token: 'test-only', repositoryId: 1346413559,
    prNumber: 135, runsByWorkflow: new Map([[workflow, run]]), plan, sharedBackendEnabled: true,
    currentRunId: 999, readers });
  assert.equal(result.integrityProblems.some(problem => problem.includes('unmapped-job')), false);
  assert.equal(result.integrityProblems.includes('fallback-jobs-without-current-canonical-pull-request-run'), false);

  const spoofed = { ...jobs[0], name: `CI V2 fallback call: ${workflow} / Prepare backend once` };
  const blocked = await collectEvidence({ owner: 'test', repo: 'phoenix', token: 'test-only', repositoryId: 1346413559,
    prNumber: 135, runsByWorkflow: new Map([[workflow, run]]), plan, sharedBackendEnabled: true,
    currentRunId: 999, readers: { ...readers, listJobs: async () => [spoofed] } });
  assert.ok(blocked.integrityProblems.some(problem => problem.includes('unmapped-job')));
});

test('full fallback keeps direct Website validation dormant', () => {
  const direct = [{ job_name: 'Route Website checks', status: 'success' }];
  assert.deepEqual(directWebsiteFallbackProblems(direct), []);
  assert.ok(directWebsiteFallbackProblems([...direct, { job_name: 'website/phoenix-east', status: 'success' }])
    .includes('duplicate-direct-website-validation-executed'));
  assert.ok(directWebsiteFallbackProblems([{ job_name: 'Route Website checks', status: 'failure' }])
    .includes('direct-website-fallback-route-did-not-pass'));
});


test('GitHub transient HTTP failures retry boundedly; permanent failures fail closed', async () => {
  for (const [statuses, success, count] of [[[502,200],true,2],[[503,504,200],true,3],[[502,502,502],false,3],[[401],false,1],[[403],false,1],[[404],false,1],[[200],true,1]]) {
    let calls=0; const delays=[];
    const request=apiJson('/test','synthetic',{fetcher:async()=>{const status=statuses[calls++];return {status,ok:status===200,json:async()=>({evidence:[]}),body:{cancel:async()=>{}}};},sleep:async ms=>delays.push(ms)});
    if(success) assert.deepEqual(await request,{evidence:[]}); else await assert.rejects(request,/GitHub API/);
    assert.equal(calls,count); assert.deepEqual(delays,[1000,2000].slice(0,count-1));
  }
});
