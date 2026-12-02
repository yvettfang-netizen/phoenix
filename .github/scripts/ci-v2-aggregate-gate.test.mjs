import test from 'node:test';
import assert from 'node:assert/strict';
import { completeDerivedTestedShas, makeWorkflowExpectation, selectExecutedJobsByAttempt, selectPullRequestRun, sharedBackendIsEnabled, testedShaFromAnnotations } from './ci-v2-aggregate-gate.mjs';
import { workflowSourceModes } from './ci-v2-gate.mjs';

const headSha = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const mergeSha = 'c'.repeat(40);

test('selects only the latest run for this PR head and base, never a dispatch or stale base', () => {
  const run = (id, created_at, event = 'pull_request', head = headSha, base = baseSha) => ({
    id, path: '.github/workflows/identity-page-validation.yml@refs/pull/131/merge', event, created_at,
    pull_requests: [{ number: 131, head: { sha: head }, base: { sha: base } }]
  });
  const selected = selectPullRequestRun([
    run(10, '2026-12-01T00:00:00Z'), run(11, '2026-12-02T00:00:00Z'),
    run(12, '2026-12-03T00:00:00Z', 'workflow_dispatch'), run(13, '2026-12-04T00:00:00Z', 'pull_request', 'd'.repeat(40))
  ], { workflow: 'identity-page-validation.yml', pullRequestNumber: 131, headSha, baseSha });
  assert.equal(selected.id, 11);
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
