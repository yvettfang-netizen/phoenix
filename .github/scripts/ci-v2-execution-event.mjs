import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const EXECUTION_EVENT_TITLE = 'CI V2 execution event';
const SHA = /^[a-f0-9]{40}$/;
const POSITIVE = /^[1-9]\d*$/;
const WORKFLOW = /^\.github\/workflows\/[a-z0-9-]+\.yml$/;

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false });
  if (result.error || result.status !== 0) throw new Error(`Execution event cannot read git ${args[0]}`);
  return result.stdout.trim();
}

export function workflowPathFromRef(ref, repository) {
  if (typeof ref !== 'string' || typeof repository !== 'string' || !ref.startsWith(`${repository}/`)) return null;
  const path = ref.slice(repository.length + 1).split('@')[0];
  return WORKFLOW.test(path) ? path : null;
}

export function policyDigestAtCheckout(checkoutSha, cwd = process.cwd()) {
  if (!SHA.test(checkoutSha)) throw new Error('Invalid checkout SHA for policy digest');
  const tree = git(['rev-parse', '--verify', `${checkoutSha}:.github`], cwd);
  if (!SHA.test(tree)) throw new Error('Invalid checked-out CI policy tree');
  return tree;
}

export function createExecutionEvent({ event, env, checkoutSha, policyDigest }) {
  if (env.GITHUB_EVENT_NAME !== 'pull_request' || !event?.pull_request) throw new Error('Execution event requires pull_request payload');
  const repository = env.GITHUB_REPOSITORY;
  const callerPath = workflowPathFromRef(env.GITHUB_WORKFLOW_REF, repository);
  const consumer = env.CI_V2_FALLBACK_CONSUMER || null;
  if (!callerPath || (consumer !== null && (!WORKFLOW.test(consumer) || callerPath !== '.github/workflows/canonical-0035-premerge.yml'))) {
    throw new Error('Execution workflow or reusable consumer identity is invalid');
  }
  const pr = event.pull_request;
  const head = pr.head?.sha;
  const base = pr.base?.sha;
  const merge = env.GITHUB_SHA;
  const sourceMode = checkoutSha === head ? 'head' : checkoutSha === merge ? 'merge' : null;
  if (![head, base, merge, checkoutSha, policyDigest, env.GITHUB_WORKFLOW_SHA].every(value => SHA.test(value ?? ''))
    || !sourceMode || String(event.repository?.id) !== String(env.GITHUB_REPOSITORY_ID)
    || event.repository?.full_name !== repository || !POSITIVE.test(String(event.number))
    || Number(event.number) !== Number(pr.number) || !POSITIVE.test(String(env.GITHUB_RUN_ID))
    || !POSITIVE.test(String(env.GITHUB_RUN_ATTEMPT)) || env.GITHUB_REF !== `refs/pull/${event.number}/merge`
    || !env.GITHUB_JOB || typeof event.action !== 'string' || !event.action) {
    throw new Error('Incomplete or inconsistent immutable PR execution event');
  }
  return {
    schema_version: 1,
    repository_id: Number(event.repository.id),
    repository: repository,
    pr_number: Number(event.number),
    event_type: env.GITHUB_EVENT_NAME,
    event_action: event.action,
    head_sha: head,
    base_sha: base,
    merge_sha: merge,
    checkout_sha: checkoutSha,
    source_mode: sourceMode,
    policy_digest: policyDigest,
    workflow_ref: env.GITHUB_WORKFLOW_REF,
    workflow_sha: env.GITHUB_WORKFLOW_SHA,
    caller_workflow_path: callerPath,
    workflow_path: consumer ?? callerPath,
    consumer_path: consumer,
    run_id: String(env.GITHUB_RUN_ID),
    run_attempt: String(env.GITHUB_RUN_ATTEMPT),
    job_key: env.GITHUB_JOB
  };
}

export function encodeExecutionEvent(receipt) {
  return Buffer.from(JSON.stringify(receipt)).toString('base64url');
}

export function executionEventFromAnnotations(annotations) {
  if (!Array.isArray(annotations)) return null;
  const matches = annotations.filter(item => item?.title === EXECUTION_EVENT_TITLE);
  if (matches.length !== 1) return null;
  const encoded = String(matches[0].message ?? '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return encodeExecutionEvent(parsed) === encoded && parsed?.schema_version === 1 ? parsed : null;
  } catch { return null; }
}

export function executionEventProblems(receipt, { repositoryId, repository, prNumber, headSha, baseSha, mergeSha,
  workflow, consumer = null, run, job, jobKey, policyDigest, sourceMode }) {
  if (!receipt) return ['missing-event-provenance'];
  const problems = [];
  const expectedPath = `.github/workflows/${workflow}`;
  const callerPath = consumer ? '.github/workflows/canonical-0035-premerge.yml' : expectedPath;
  const expectedCheckout = sourceMode === 'head' ? headSha : mergeSha;
  const fields = [
    ['repository-id', String(receipt.repository_id), String(repositoryId)],
    ['repository', receipt.repository, repository],
    ['pr-number', String(receipt.pr_number), String(prNumber)],
    ['event-type', receipt.event_type, 'pull_request'],
    ['head', receipt.head_sha, headSha],
    ['base', receipt.base_sha, baseSha],
    ['merge', receipt.merge_sha, mergeSha],
    ['checkout', receipt.checkout_sha, expectedCheckout],
    ['source-mode', receipt.source_mode, sourceMode],
    ['policy-digest', receipt.policy_digest, policyDigest],
    ['workflow-path', receipt.workflow_path, expectedPath],
    ['caller-workflow-path', receipt.caller_workflow_path, callerPath],
    ['consumer', receipt.consumer_path, consumer ? expectedPath : null],
    ['run-id', String(receipt.run_id), String(run.id)],
    ['run-attempt', String(receipt.run_attempt), String(job.run_attempt ?? run.run_attempt)],
    ['job-key', receipt.job_key, jobKey],
    ['workflow-ref-path', workflowPathFromRef(receipt.workflow_ref, repository), callerPath]
  ];
  for (const [name, actual, expected] of fields) if (actual !== expected) problems.push(`event-${name}-mismatch`);
  if (!POSITIVE.test(String(receipt.run_attempt ?? '')) || !SHA.test(receipt.workflow_sha ?? '')
    || typeof receipt.event_action !== 'string' || !receipt.event_action
    || typeof receipt.job_key !== 'string' || !receipt.job_key) problems.push('invalid-event-execution-identity');
  return problems;
}

function main() {
  const env = process.env;
  if (env.GITHUB_EVENT_NAME !== 'pull_request') return;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const checkoutSha = git(['rev-parse', '--verify', 'HEAD'], env.GITHUB_WORKSPACE);
  const policyDigest = policyDigestAtCheckout(checkoutSha, env.GITHUB_WORKSPACE);
  const receipt = createExecutionEvent({ event, env, checkoutSha, policyDigest });
  process.stdout.write(`::notice title=${EXECUTION_EVENT_TITLE}::${encodeExecutionEvent(receipt)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { main(); } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
