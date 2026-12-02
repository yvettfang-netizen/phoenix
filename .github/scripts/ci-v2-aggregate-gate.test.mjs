import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFailureReceipt, checkRunIdentityProblem, completeDerivedTestedShas, makeWorkflowExpectation, selectExecutedJobsByAttempt, selectPullRequestRun, sharedBackendIsEnabled, testedShaFromAnnotations } from './ci-v2-aggregate-gate.mjs';
import { workflowSourceModes } from './ci-v2-gate.mjs';

const headSha = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const mergeSha = 'c'.repeat(40);

test('selects only the latest run for this PR head and base, never a dispatch or stale base', () => {
  const run = (id, created_at, event = 'pull_request', head = headSha, base = baseSha, overrides = {}) => ({
    id, path: '.github/workflows/identity-page-validation.yml@refs/pull/131/merge', workflow_id: 402782791,
    repository: { id: 1346413559 }, head_repository: { id: 1346413559 }, head_branch: 'codex/test', head_sha: head,
    run_attempt: 1, event, created_at,
    pull_requests: [{ number: 131, head: { sha: head }, base: { sha: base } }],
    ...overrides
  });
  const selected = selectPullRequestRun([
    run(10, '2026-12-01T00:00:00Z'), run(11, '2026-12-02T00:00:00Z'),
    run(12, '2026-12-03T00:00:00Z', 'workflow_dispatch'), run(13, '2026-12-04T00:00:00Z', 'pull_request', 'd'.repeat(40)),
    run(14, '2026-12-05T00:00:00Z', 'pull_request', headSha, baseSha, { workflow_id: 1 }),
    run(15, '2026-12-06T00:00:00Z', 'pull_request', headSha, baseSha, { head_branch: 'other-branch' }),
    run(16, '2026-12-07T00:00:00Z', 'pull_request', headSha, baseSha, { head_repository: { id: 9 } }),
    run(17, '2026-12-08T00:00:00Z', 'pull_request', headSha, baseSha, { repository: { id: 9 } })
  ], { workflow: 'identity-page-validation.yml', workflowId: 402782791, repositoryId: 1346413559,
    headRepositoryId: 1346413559, headBranch: 'codex/test', pullRequestNumber: 131, headSha, baseSha });
  assert.equal(selected.id, 11);
});

test('check-run evidence is bound to the expected GitHub Actions check identity and job result', () => {
  const job = { id: 42, name: 'identity', run_id: 123, status: 'completed', conclusion: 'success' };
  const run = { id: 123, head_sha: headSha };
  const checkRun = { id: 42, name: 'identity', app: { id: 15368 }, head_sha: headSha, status: 'completed', conclusion: 'success' };
  assert.equal(checkRunIdentityProblem(job, checkRun, run), null);
  assert.equal(checkRunIdentityProblem(job, { ...checkRun, app: { id: 1 } }, run), 'check-run-app-mismatch');
  assert.equal(checkRunIdentityProblem(job, { ...checkRun, head_sha: baseSha }, run), 'check-run-source-sha-mismatch');
  assert.equal(checkRunIdentityProblem(job, { ...checkRun, conclusion: 'failure' }, run), 'check-run-result-mismatch');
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

test('workflow expectations use configured source mode and independently supplied PR SHA context', () => {
  const workflow = 'identity-page-validation.yml';
  const run = { id: 123, run_attempt: 2 };
  const jobs = [{ name: 'identity', run_attempt: 2 }];
  const plan = { source_head_sha: headSha, base_sha: baseSha, expected_sha: mergeSha };
  assert.deepEqual(makeWorkflowExpectation(workflow, run, jobs, plan), {
    tested_sha: headSha, source_mode: workflowSourceModes[workflow], head_sha: headSha,
    base_sha: baseSha, merge_sha: mergeSha, run_id: '123', run_attempt: '2', check_attempts: { identity: '2' }
  });
  assert.throws(() => makeWorkflowExpectation('unknown.yml', run, jobs, plan), /Invalid workflow expectation/);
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

test('Website wrapper evidence binds only to its same-run annotated router checkout', () => {
  const jobs = [{ id: 1, name: 'Route Website checks' }, { id: 2, name: 'Website routed checks' }];
  assert.deepEqual(completeDerivedTestedShas('website-pr-checks.yml', jobs, { 1: mergeSha }), { 1: mergeSha, 2: mergeSha });
  assert.deepEqual(completeDerivedTestedShas('website-pr-checks.yml', jobs, {}), {});
  assert.deepEqual(completeDerivedTestedShas('identity-page-validation.yml', jobs, { 1: headSha }), { 1: headSha });
});
