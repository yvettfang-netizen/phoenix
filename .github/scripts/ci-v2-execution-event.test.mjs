import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createExecutionEvent, encodeExecutionEvent, executionEventFromAnnotations,
  executionEventProblems, EXECUTION_EVENT_TITLE, policyDigestAtCheckout } from './ci-v2-execution-event.mjs';
import { buildChecks, jobKeyForCheck } from './ci-v2-check-catalog.mjs';
import { policy } from './ci-v2-router.mjs';

// Synthetic event identities; no dependency on historical Git objects.
const head = 'a'.repeat(40);
const oldBase = 'b'.repeat(40);
const oldMerge = 'c'.repeat(40);
const mainBase = 'e'.repeat(40);
const mainMerge = '1'.repeat(40);
const policyDigest = 'd'.repeat(40);
const repository = 'yvettfang-netizen/phoenix';
const event = {
  action: 'synchronize', number: 131,
  repository: { id: 1346413559, full_name: repository },
  pull_request: { number: 131, head: { sha: head }, base: { sha: oldBase } }
};
const env = {
  GITHUB_EVENT_NAME: 'pull_request', GITHUB_REPOSITORY: repository,
  GITHUB_REPOSITORY_ID: '1346413559', GITHUB_SHA: oldMerge,
  GITHUB_WORKFLOW_REF: `${repository}/.github/workflows/canonical-0035-premerge.yml@refs/pull/131/merge`,
  GITHUB_WORKFLOW_SHA: oldMerge, GITHUB_REF: 'refs/pull/131/merge',
  GITHUB_RUN_ID: '46961571762', GITHUB_RUN_ATTEMPT: '1', GITHUB_JOB: 'ci-v2-control'
};
const expected = {
  repositoryId: 1346413559, repository, prNumber: 131, headSha: head,
  baseSha: oldBase, mergeSha: oldMerge, workflow: 'canonical-0035-premerge.yml',
  run: { id: 46961571762, run_attempt: 1 }, job: { run_attempt: 1 },
  jobKey: 'ci-v2-control', policyDigest, sourceMode: 'merge'
};

test('execution annotation binds the original event, checkout, workflow and policy tree', () => {
  const receipt = createExecutionEvent({ event, env, checkoutSha: oldMerge, policyDigest });
  const annotations = [{ title: EXECUTION_EVENT_TITLE, message: encodeExecutionEvent(receipt) }];
  assert.deepEqual(executionEventFromAnnotations(annotations), receipt);
  assert.deepEqual(executionEventProblems(receipt, expected), []);
  assert.equal(executionEventFromAnnotations([]), null);
  assert.equal(executionEventFromAnnotations([...annotations, ...annotations]), null);
  assert.equal(executionEventFromAnnotations([{ title: EXECUTION_EVENT_TITLE, message: 'invalid' }]), null);
});

test('same Head cannot reuse old Base/Merge even if mutable PR metadata now says main', () => {
  const receipt = createExecutionEvent({ event, env, checkoutSha: oldMerge, policyDigest });
  const mutableApiRun = { pull_requests: [{ number: 131, head: { sha: head }, base: { sha: mainBase } }] };
  assert.equal(mutableApiRun.pull_requests[0].base.sha, mainBase);
  const problems = executionEventProblems(receipt, { ...expected, baseSha: mainBase, mergeSha: mainMerge });
  assert.ok(problems.includes('event-base-mismatch'));
  assert.ok(problems.includes('event-merge-mismatch'));
  assert.ok(problems.includes('event-checkout-mismatch'));
});

test('workflow, consumer, run, attempt and stale policy cannot inherit current Router identity', () => {
  const receipt = createExecutionEvent({ event, env, checkoutSha: oldMerge, policyDigest });
  assert.ok(executionEventProblems(receipt, { ...expected, workflow: 'identity-page-validation.yml' })
    .includes('event-workflow-path-mismatch'));
  assert.ok(executionEventProblems(receipt, { ...expected, consumer: 'identity-page-validation.yml' })
    .includes('event-consumer-mismatch'));
  assert.ok(executionEventProblems(receipt, { ...expected, run: { id: 1 } })
    .includes('event-run-id-mismatch'));
  assert.ok(executionEventProblems(receipt, { ...expected, job: { run_attempt: 2 } })
    .includes('event-run-attempt-mismatch'));
  assert.ok(executionEventProblems(receipt, { ...expected, jobKey: 'other-job' })
    .includes('event-job-key-mismatch'));
  assert.ok(executionEventProblems(receipt, { ...expected, policyDigest: 'e'.repeat(40) })
    .includes('event-policy-digest-mismatch'));
  assert.deepEqual(executionEventProblems(null, expected), ['missing-event-provenance']);
});

test('called workflow records its own consumer while retaining Canonical as caller', () => {
  const calledEnv = { ...env, CI_V2_FALLBACK_CONSUMER: '.github/workflows/identity-page-validation.yml',
    GITHUB_JOB: 'identity' };
  const receipt = createExecutionEvent({ event, env: calledEnv, checkoutSha: head, policyDigest });
  assert.equal(receipt.source_mode, 'head');
  assert.equal(receipt.caller_workflow_path, '.github/workflows/canonical-0035-premerge.yml');
  assert.equal(receipt.workflow_path, calledEnv.CI_V2_FALLBACK_CONSUMER);
  assert.deepEqual(executionEventProblems(receipt, { ...expected, workflow: 'identity-page-validation.yml',
    consumer: 'identity-page-validation.yml', sourceMode: 'head', jobKey: 'identity' }), []);
});

test('missing or inconsistent execution payload fails before any success annotation', () => {
  assert.throws(() => createExecutionEvent({ event, env: { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' },
    checkoutSha: oldMerge, policyDigest }), /pull_request/);
  assert.throws(() => createExecutionEvent({ event, env, checkoutSha: 'f'.repeat(40), policyDigest }), /Incomplete/);
  assert.throws(() => createExecutionEvent({ event, env: { ...env, GITHUB_REPOSITORY_ID: '1' },
    checkoutSha: oldMerge, policyDigest }), /Incomplete/);
  const checkout = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const expectedTree = execFileSync('git', ['rev-parse', '--verify', `${checkout}:.github`], { encoding: 'utf8' }).trim();
  assert.match(expectedTree, /^[a-f0-9]{40}$/);
  assert.equal(policyDigestAtCheckout(checkout), expectedTree);
  assert.throws(() => policyDigestAtCheckout('invalid'), /Invalid checkout SHA/);
});

test('every registered check maps to a real workflow job key', () => {
  for (const check of buildChecks(policy)) {
    const [workflow, jobName] = check.id.split('::');
    const key = jobKeyForCheck(workflow, jobName);
    const yaml = readFileSync(new URL(`../workflows/${workflow}`, import.meta.url), 'utf8');
    assert.ok(key && yaml.includes(`  ${key}:`), `Missing job key for ${check.id}`);
  }
});
