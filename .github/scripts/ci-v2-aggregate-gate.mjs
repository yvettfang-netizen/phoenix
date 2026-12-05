import { readFileSync, writeFileSync } from 'node:fs';
import { applicableChecks, adaptWorkflowJobs, checks, evaluateGate, fullFallbackWorkflows, sharedBackendWorkflows, workflowSourceModes } from './ci-v2-gate.mjs';
import { inspectRepository, requiresWorkflowFallback } from './ci-v2-router.mjs';
import { executionEventFromAnnotations, executionEventProblems, policyDigestAtCheckout } from './ci-v2-execution-event.mjs';
import { jobKeyForCheck } from './ci-v2-check-catalog.mjs';

const API = 'https://api.github.com';
const SHA = /^[a-f0-9]{40}$/;
const PROVENANCE_TITLE = 'CI V2 tested source';
const FALLBACK_CONSUMER_TITLE = 'CI V2 fallback consumer';
const GATE_JOB_NAME = 'CI V2 aggregate gate';
const DYNAMIC_SHARED_BACKEND_JOB_NAME = "inputs.ci_v2_fallback_consumer && format('{0} :: Prepare backend once', inputs.ci_v2_fallback_consumer) || 'Prepare backend once'";
const ACTIONS_APP_ID = 15368;
const POLL_MS = 15_000;
const TIMEOUT_MS = 45 * 60_000;

export function selectPullRequestRun(runs, { workflow, workflowId, repositoryId, headRepositoryId, headBranch, headSha, pullRequestNumber }) {
  if (!Number.isSafeInteger(pullRequestNumber) || pullRequestNumber <= 0) return null;
  return runs
    .filter(run => {
      const runPath = String(run.path ?? '').split('@')[0];
      // Nested pull_requests metadata can change after a PR base edit. The
      // execution receipt below supplies the original PR/Base/Merge identity.
      return runPath === `.github/workflows/${workflow}`
        && String(run.workflow_id) === String(workflowId)
        && run.event === 'pull_request'
        && String(run.repository?.id) === String(repositoryId)
        && String(run.head_repository?.id) === String(headRepositoryId)
        && run.head_branch === headBranch
        && run.head_sha === headSha
        && Array.isArray(run.pull_requests)
        && run.pull_requests.some(pr => pr?.number === pullRequestNumber)
        && Number.isInteger(Number(run.run_attempt)) && Number(run.run_attempt) > 0;
    })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] ?? null;
}

export function testedShaFromAnnotations(annotations) {
  if (!Array.isArray(annotations)) return null;
  const matches = annotations.filter(annotation => annotation?.title === PROVENANCE_TITLE);
  if (matches.length !== 1) return null;
  const sha = String(matches[0].message ?? '').trim();
  return SHA.test(sha) ? sha : null;
}

export function fallbackConsumerFromAnnotations(annotations) {
  if (!Array.isArray(annotations)) return null;
  const matches = annotations.filter(annotation => annotation?.title === FALLBACK_CONSUMER_TITLE);
  if (matches.length !== 1) return null;
  const workflow = String(matches[0].message ?? '').trim().replace(/^https?:\/\/[^/]+\//, '');
  return fullFallbackWorkflows.includes(workflow.replace(/^\.github\/workflows\//, ''))
    ? workflow.replace(/^\.github\/workflows\//, '') : null;
}

export function fallbackCheckId(workflow, jobName) {
  if (!fullFallbackWorkflows.includes(workflow) || typeof jobName !== 'string') return null;
  if (jobName.includes(DYNAMIC_SHARED_BACKEND_JOB_NAME)) {
    const exactName = jobName === DYNAMIC_SHARED_BACKEND_JOB_NAME
      || jobName === `CI V2 fallback call: ${workflow} / ${DYNAMIC_SHARED_BACKEND_JOB_NAME}`;
    // Reusable calls add their own caller prefix; malformed dynamic names must
    // not fall through to the generic registered-check suffix matching below.
    return sharedBackendWorkflows.has(workflow) && exactName ? `${workflow}::Prepare backend once` : null;
  }
  const candidates = checks.filter(item => item.id.startsWith(`${workflow}::`))
    .filter(item => {
      const expectedName = item.id.slice(workflow.length + 2);
      return jobName === expectedName
        || jobName.endsWith(` / ${expectedName}`)
        || jobName.endsWith(`${workflow} :: ${expectedName}`);
    });
  return candidates.length === 1 ? candidates[0].id : null;
}

export function checkRunIdentityProblem(job, checkRun, run) {
  if (!job || !checkRun || !run) return 'missing-check-run-identity';
  if (String(checkRun.id) !== String(job.id)) return 'check-run-id-mismatch';
  if (checkRun.name !== job.name) return 'check-run-name-mismatch';
  if (Number(checkRun.app?.id) !== ACTIONS_APP_ID) return 'check-run-app-mismatch';
  if (checkRun.head_sha !== run.head_sha) return 'check-run-source-sha-mismatch';
  if (checkRun.status !== job.status || (job.status === 'completed' && checkRun.conclusion !== job.conclusion)) return 'check-run-result-mismatch';
  if (String(job.run_id) !== String(run.id)) return 'job-run-id-mismatch';
  return null;
}

export function sharedBackendIsEnabled(headBranch, configuredValue) {
  return configuredValue !== 'disabled' && (headBranch === 'codex/ci-v2-build-efficiency' || configuredValue === 'enabled');
}

export function makeWorkflowExpectation(workflow, run, jobs, receipt, sharedBackendEnabled) {
  const sourceMode = workflowSourceModes[workflow];
  if (!sourceMode || !run || !Array.isArray(jobs) || !receipt) throw new Error(`Invalid workflow expectation input: ${workflow}`);
  const checkAttempts = Object.fromEntries(jobs.map(job => [job.name, String(job.run_attempt ?? run.run_attempt ?? 1)]));
  return {
    tested_sha: receipt.checkout_sha,
    source_mode: receipt.source_mode,
    head_sha: receipt.head_sha,
    base_sha: receipt.base_sha,
    merge_sha: receipt.merge_sha,
    repository_id: receipt.repository_id,
    pr_number: receipt.pr_number,
    event_type: receipt.event_type,
    workflow_path: receipt.workflow_path,
    workflow_id: run.workflow_id,
    policy_digest: receipt.policy_digest,
    run_id: String(run.id),
    run_attempt: String(run.run_attempt ?? 1),
    check_attempts: checkAttempts,
    ...(sharedBackendWorkflows.has(workflow) ? { shared_backend_enabled: sharedBackendEnabled } : {})
  };
}

export function selectExecutedJobsByAttempt(attempts) {
  if (!Array.isArray(attempts)) throw new Error('Invalid workflow attempt history');
  const selected = new Map();
  for (const attempt of [...attempts].sort((a, b) => Number(a.attempt) - Number(b.attempt))) {
    const startedAt = Date.parse(attempt.run_started_at);
    if (!Number.isInteger(Number(attempt.attempt)) || Number(attempt.attempt) < 1 || !Number.isFinite(startedAt) || !Array.isArray(attempt.jobs)) {
      throw new Error('Invalid workflow attempt evidence');
    }
    for (const job of attempt.jobs) {
      const jobStartedAt = Date.parse(job.started_at);
      const actuallyStartedThisAttempt = Number.isFinite(jobStartedAt) && jobStartedAt >= startedAt;
      const failedBeforeRunner = !job.started_at && job.status === 'completed' && job.conclusion !== 'success';
      if (actuallyStartedThisAttempt || failedBeforeRunner) {
        selected.set(job.name, { ...job, run_attempt: Number(attempt.attempt) });
      }
    }
  }
  return [...selected.values()];
}

export function completeDerivedTestedShas(workflow, jobs, testedShasByJobId) {
  return { ...testedShasByJobId };
}

function verifyJobExecutionEvent({ annotations, workflow, consumer = null, run, job, plan,
  repositoryId, repository, prNumber, readers }) {
  const receipt = executionEventFromAnnotations(annotations);
  let policyDigest = null;
  try {
    const source = workflowSourceModes[workflow] === 'head' ? plan.source_head_sha : plan.expected_sha;
    policyDigest = readers.policyDigestAtCheckout(source);
  } catch { return { receipt: null, problems: ['unverifiable-event-policy-tree'] }; }
  const problems = executionEventProblems(receipt, {
    repositoryId, repository, prNumber, headSha: plan.source_head_sha,
    baseSha: plan.base_sha, mergeSha: plan.expected_sha, workflow, consumer,
    run, job, jobKey: jobKeyForCheck(workflow, consumer
      ? fallbackCheckId(consumer, job.name)?.slice(consumer.length + 2) : job.name),
    policyDigest, sourceMode: workflowSourceModes[workflow]
  });
  const annotatedSha = testedShaFromAnnotations(annotations);
  if (!annotatedSha || annotatedSha !== receipt?.checkout_sha) problems.push('event-checkout-annotation-mismatch');
  return { receipt: problems.length ? null : receipt, problems };
}

export function directWebsiteFallbackProblems(records) {
  const problems = [];
  if (records.find(item => item.job_name === 'Route Website checks')?.status !== 'success') {
    problems.push('direct-website-fallback-route-did-not-pass');
  }
  if (records.some(item => item.job_name === 'Website routed checks' && item.status !== 'skipped')) {
    problems.push('direct-website-fallback-gate-was-not-skipped');
  }
  if (records.some(item => item.job_name.startsWith('website/') && item.status !== 'skipped')) {
    problems.push('duplicate-direct-website-validation-executed');
  }
  return problems;
}

export async function apiJson(path, token, {fetcher = fetch, sleep = pause} = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetcher(`${API}${path}`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (response.ok) return response.json();
    if (![502, 503, 504].includes(response.status) || attempt === 2) throw new Error(`GitHub API ${response.status} for ${path}`);
    await response.body?.cancel();
    await sleep(1000 * (attempt + 1));
  }
}

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function listWorkflowRuns({ owner, repo, branch, token }) {
  const runs = [];
  for (let page = 1; ; page++) {
    const result = await apiJson(`/repos/${owner}/${repo}/actions/runs?event=pull_request&branch=${encodeURIComponent(branch)}&per_page=100&page=${page}`, token);
    runs.push(...(result.workflow_runs ?? []));
    if (runs.length >= result.total_count || (result.workflow_runs ?? []).length < 100) break;
  }
  return runs;
}

async function listWorkflowIds({ owner, repo, token }) {
  const byPath = new Map();
  for (let page = 1; ; page++) {
    const result = await apiJson(`/repos/${owner}/${repo}/actions/workflows?per_page=100&page=${page}`, token);
    const workflows = result.workflows ?? [];
    for (const workflow of workflows) {
      if (workflow.state !== 'active') continue;
      const previous = byPath.get(workflow.path);
      if (previous && String(previous) !== String(workflow.id)) throw new Error(`Ambiguous workflow identity for ${workflow.path}`);
      byPath.set(workflow.path, workflow.id);
    }
    if (workflows.length < 100 || byPath.size >= result.total_count) break;
  }
  const ids = {};
  for (const workflow of Object.keys(workflowSourceModes)) {
    const path = `.github/workflows/${workflow}`;
    if (!byPath.has(path)) throw new Error(`Missing active workflow identity for ${path}`);
    ids[workflow] = byPath.get(path);
  }
  return ids;
}

async function listJobs({ owner, repo, run, token }) {
  const attempts = [];
  const runAttempt = Number(run.run_attempt ?? 1);
  if (!Number.isInteger(runAttempt) || runAttempt < 1) throw new Error(`Invalid run attempt for ${run.id}`);
  for (let attempt = 1; attempt <= runAttempt; attempt++) {
    const metadata = await apiJson(`/repos/${owner}/${repo}/actions/runs/${run.id}/attempts/${attempt}`, token);
    const jobs = [];
    for (let page = 1; ; page++) {
      const result = await apiJson(`/repos/${owner}/${repo}/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100&page=${page}`, token);
      jobs.push(...(result.jobs ?? []));
      if ((result.jobs ?? []).length < 100) break;
    }
    attempts.push({ attempt, run_started_at: metadata.run_started_at, jobs });
  }
  return selectExecutedJobsByAttempt(attempts);
}

async function listAnnotations({ owner, repo, job, token }) {
  return apiJson(`/repos/${owner}/${repo}/check-runs/${job.id}/annotations?per_page=100`, token);
}

async function getCheckRun({ owner, repo, job, token }) {
  return apiJson(`/repos/${owner}/${repo}/check-runs/${job.id}`, token);
}

function eventPlan(event) {
  return inspectRepository({ event, env: process.env });
}

export function buildFailureReceipt(error, runId, runAttempt) {
  const problem = `collector-exception:${String(error?.message ?? error)}`;
  return {
    schema_version: 1,
    evaluator: {
      schema_version: 1,
      mode: 'shadow',
      status: 'CI_BLOCKED',
      candidate_evaluation_passed: false,
      product_acceptance: 'NOT_EVALUATED',
      human_gate: 'HUMAN_GATE_PENDING',
      release_ready: false,
      production_release_approved: false,
      problems: [problem],
      counts: { PASSED: 0, FAILED: 0, CANCELLED: 0, NOT_APPLICABLE: 0, MISSING_EVIDENCE: 1 },
      checks: []
    },
    required_workflows: [],
    observed_workflows: [],
    collector_problems: [problem],
    run_id: runId ?? null,
    run_attempt: runAttempt ?? null
  };
}

function persistFailureReceipt(error) {
  const outputPath = process.env.CI_V2_GATE_SUMMARY ?? `${process.env.RUNNER_TEMP ?? '.'}/ci-v2-gate-summary.json`;
  const receipt = buildFailureReceipt(error, process.env.GITHUB_RUN_ID, process.env.GITHUB_RUN_ATTEMPT);
  try {
    writeFileSync(outputPath, `${JSON.stringify(receipt, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
  } catch (writeError) {
    process.stderr.write(`Unable to persist CI V2 failure receipt: ${writeError.message}\n`);
  }
}

function matchingRuns(allRuns, { event, branch, plan, workflowIds }) {
  const byWorkflow = new Map();
  for (const workflow of Object.keys(workflowSourceModes)) {
    const run = selectPullRequestRun(allRuns, {
      workflow,
      workflowId: workflowIds[workflow],
      repositoryId: event.repository?.id,
      headRepositoryId: event.pull_request.head.repo?.id,
      headBranch: branch,
      pullRequestNumber: event.pull_request.number,
      headSha: plan.source_head_sha,
      baseSha: plan.base_sha
    });
    if (run && run.head_branch === branch) byWorkflow.set(workflow, run);
  }
  return byWorkflow;
}

export function unresolvedWorkflows(requiredWorkflows, runsByWorkflow, currentRunId, fallbackActive = false) {
  const unresolved = [];
  const observedOrRequired = new Set([...runsByWorkflow.keys(), ...[...requiredWorkflows].filter(workflow => !fallbackActive)]);
  for (const workflow of observedOrRequired) {
    const run = runsByWorkflow.get(workflow);
    if (!run) { unresolved.push(`${workflow}:missing-run`); continue; }
    if (String(run.id) === String(currentRunId)) continue;
    if (run.status !== 'completed') unresolved.push(`${workflow}:${run.status}`);
  }
  return unresolved;
}

function fallbackWorkflowFromJobName(name, workflowContext = null) {
  if (typeof name !== 'string') return null;
  if (name === DYNAMIC_SHARED_BACKEND_JOB_NAME
    && sharedBackendWorkflows.has(workflowContext)) return { workflow: workflowContext, wrapper: false };
  for (const workflow of fullFallbackWorkflows) {
    const callerName = `CI V2 fallback call: ${workflow}`;
    if (name === callerName) return { workflow, wrapper: true };
    if (name.startsWith(`${callerName} / `)) return { workflow, wrapper: false };
    if (name.includes(`${workflow} :: `)) return { workflow, wrapper: false };
  }
  return null;
}

export async function collectEvidence({ owner, repo, token, runsByWorkflow, plan, sharedBackendEnabled,
  repositoryId, prNumber,
  fallbackActive = requiresWorkflowFallback(plan),
  currentRunId = process.env.GITHUB_RUN_ID,
  readers = { listJobs, listAnnotations, getCheckRun, policyDigestAtCheckout } }) {
  const workflowExpectations = {};
  const evidence = [];
  const integrityProblems = [];
  const knownChecks = new Set(checks.map(item => item.id));
  const fallbackJobsByWorkflow = new Map();
  const fallbackTargets = new Set(plan.fallback_workflows ?? []);
  const directEvidenceChecks = new Set();
  let callerRun = null;

  for (const [workflow, run] of runsByWorkflow) {
    if (fallbackTargets.has(workflow) && workflow !== 'website-pr-checks.yml') {
      integrityProblems.push(`unexpected-direct-run-for-fallback-target:${workflow}`);
    }
    const jobs = await readers.listJobs({ owner, repo, run, token });
    if (workflow === 'canonical-0035-premerge.yml' && String(run.id) === String(currentRunId)) callerRun = run;
    const mapped = [];
    for (const job of jobs) {
      const checkId = `${workflow}::${job.name}`;
      if (job.name === GATE_JOB_NAME && workflow === 'canonical-0035-premerge.yml') continue;
      // The unfiltered Website PR entry still records its route. On a full
      // fallback its validation and wrapper must be skipped: the Canonical
      // reusable call owns the actual site jobs and Gate evidence.
      // GitHub creates a synthetic matrix placeholder when no Website site is
      // selected (or the direct entry is route-only during fallback). It has no
      // checkout and no site to validate, but still needs authentic Actions job
      // identity and a skipped conclusion before we may omit it from evidence.
      if (workflow === 'website-pr-checks.yml' && ['validate', 'matrix.site'].includes(job.name)
        && (plan.website_fallback || plan.website_matrix.site.length === 0)
        && job.status === 'completed' && job.conclusion === 'skipped') {
        const checkRun = await readers.getCheckRun({ owner, repo, job, token });
        const identityProblem = checkRunIdentityProblem(job, checkRun, run);
        if (identityProblem) integrityProblems.push(`${identityProblem}:${workflow}::${job.name}`);
        continue;
      }
      if (knownChecks.has(checkId)) { mapped.push(job); continue; }
      const dynamicDirectJob = sharedBackendWorkflows.has(workflow)
        && job.name === DYNAMIC_SHARED_BACKEND_JOB_NAME;
      if (dynamicDirectJob) {
        const annotations = await readers.listAnnotations({ owner, repo, job, token });
        const checkRun = await readers.getCheckRun({ owner, repo, job, token });
        const identityProblem = checkRunIdentityProblem(job, checkRun, run);
        if (identityProblem) integrityProblems.push(`${identityProblem}:${workflow}::${job.name}`);
        const childCheck = fallbackCheckId(workflow, job.name);
        if (!childCheck) {
          integrityProblems.push(`unmapped-direct-job:${workflow}::${job.name}`);
          continue;
        }
        const normalized = { ...job, name: childCheck.slice(workflow.length + 2) };
        const sha = job.status === 'completed' && job.conclusion === 'skipped'
          ? null : testedShaFromAnnotations(annotations);
        if (job.status !== 'completed' || job.conclusion !== 'skipped') {
          if (!sha) integrityProblems.push(`direct-job-missing-source-annotation:${workflow}::${job.name}`);
          else if (sha !== (workflowSourceModes[workflow] === 'head' ? plan.source_head_sha : plan.expected_sha)) {
            integrityProblems.push(`direct-job-source-sha-mismatch:${workflow}::${job.name}`);
          }
        }
        const verified = job.status === 'completed' && job.conclusion === 'skipped' ? { receipt: null, problems: [] }
          : verifyJobExecutionEvent({ annotations, workflow, consumer: null, run, job: normalized, plan,
            repositoryId, repository: `${owner}/${repo}`, prNumber, readers });
        integrityProblems.push(...verified.problems.map(problem => `${problem}:${workflow}::${job.name}`));
        mapped.push({ ...normalized, originalJob: job, directEvidence: true, sha, receipt: verified.receipt });
        continue;
      }
      const namedConsumer = workflow === 'canonical-0035-premerge.yml'
        ? fallbackWorkflowFromJobName(job.name, workflow) : null;
      if (workflow === 'canonical-0035-premerge.yml') {
        if (namedConsumer?.wrapper === true) continue;
        const annotations = await readers.listAnnotations({ owner, repo, job, token });
        const annotatedConsumer = fallbackConsumerFromAnnotations(annotations);
        if (annotatedConsumer && namedConsumer?.workflow && annotatedConsumer !== namedConsumer.workflow) {
          integrityProblems.push(`fallback-workflow-identity-mismatch:${job.name}`);
        }
        const consumer = annotatedConsumer ?? namedConsumer?.workflow ?? null;
        if (consumer && namedConsumer?.wrapper !== true) {
          const childCheck = fallbackCheckId(consumer, job.name);
          if (!childCheck) {
            integrityProblems.push(`unmapped-fallback-job:${consumer}::${job.name}`);
            continue;
          }
          const checkRun = await readers.getCheckRun({ owner, repo, job, token });
          const identityProblem = checkRunIdentityProblem(job, checkRun, run);
          if (identityProblem) integrityProblems.push(`${identityProblem}:${consumer}::${job.name}`);
          const targetJobName = childCheck.slice(consumer.length + 2);
          const normalized = { ...job, name: targetJobName };
          const sha = job.status === 'completed' && job.conclusion === 'skipped'
            ? null : testedShaFromAnnotations(annotations);
          if (job.status !== 'completed' || job.conclusion !== 'skipped') {
            if (!sha) integrityProblems.push(`fallback-job-missing-source-annotation:${consumer}::${job.name}`);
            else if (sha && sha !== (workflowSourceModes[consumer] === 'head' ? plan.source_head_sha : plan.expected_sha)) {
              integrityProblems.push(`fallback-job-source-sha-mismatch:${consumer}::${job.name}`);
            }
          }
          const verified = job.status === 'completed' && job.conclusion === 'skipped' ? { receipt: null, problems: [] }
            : verifyJobExecutionEvent({ annotations, workflow: consumer, consumer, run, job, plan,
              repositoryId, repository: `${owner}/${repo}`, prNumber, readers });
          integrityProblems.push(...verified.problems.map(problem => `${problem}:${consumer}::${job.name}`));
          if (!fallbackJobsByWorkflow.has(consumer)) fallbackJobsByWorkflow.set(consumer, []);
          fallbackJobsByWorkflow.get(consumer).push({ job: normalized, sha, receipt: verified.receipt });
          continue;
        }
        if (namedConsumer?.wrapper === true) continue;
      }
      if (!knownChecks.has(checkId)) integrityProblems.push(`unmapped-job:${checkId}`);
    }
    const testedShas = {};
    const receipts = [];
    await Promise.all(mapped.map(async job => {
      const identityJob = job.originalJob ?? job;
      const checkRun = await readers.getCheckRun({ owner, repo, job: identityJob, token });
      const identityProblem = checkRunIdentityProblem(identityJob, checkRun, run);
      if (identityProblem) integrityProblems.push(`${identityProblem}:${workflow}::${job.name}`);
      if (job.status === 'completed' && job.conclusion === 'skipped') return;
      const annotations = await readers.listAnnotations({ owner, repo, job, token });
      const sha = testedShaFromAnnotations(annotations);
      if (sha) testedShas[String(job.id)] = sha;
      const verified = verifyJobExecutionEvent({ annotations, workflow, run, job, plan,
        repositoryId, repository: `${owner}/${repo}`, prNumber, readers });
      integrityProblems.push(...verified.problems.map(problem => `${problem}:${workflow}::${job.name}`));
      if (verified.receipt) receipts.push(verified.receipt);
    }));
    if (receipts.length) workflowExpectations[workflow] = makeWorkflowExpectation(workflow, run, mapped, receipts[0], sharedBackendEnabled);
    else integrityProblems.push(`workflow-without-event-provenance:${workflow}`);
    const mappedEvidence = adaptWorkflowJobs(workflow, mapped, completeDerivedTestedShas(workflow, mapped, testedShas));
    if (plan.website_fallback && workflow === 'website-pr-checks.yml') {
      integrityProblems.push(...directWebsiteFallbackProblems(mappedEvidence));
    } else {
      evidence.push(...mappedEvidence);
      for (const item of mappedEvidence) directEvidenceChecks.add(item.check);
    }
  }

  if (fallbackJobsByWorkflow.size && !callerRun) integrityProblems.push('fallback-jobs-without-current-canonical-pull-request-run');
  for (const workflow of fallbackTargets) {
    if (!fallbackJobsByWorkflow.has(workflow)) integrityProblems.push(`missing-required-fallback-call:${workflow}`);
  }
  if (callerRun) {
    for (const [workflow, entries] of fallbackJobsByWorkflow) {
      const firstReceipt = entries.find(entry => entry.receipt)?.receipt;
      if (!firstReceipt) { integrityProblems.push(`fallback-without-event-provenance:${workflow}`); continue; }
      const fallbackExpectation = makeWorkflowExpectation(workflow, callerRun, entries.map(entry => entry.job), firstReceipt, sharedBackendEnabled);
      if (!workflowExpectations[workflow] || (plan.website_fallback && workflow === 'website-pr-checks.yml')) {
        workflowExpectations[workflow] = fallbackExpectation;
      }
      const fallbackJobs = entries.map(entry => entry.job);
      const fallbackShas = Object.fromEntries(entries.filter(entry => entry.sha).map(entry => [String(entry.job.id), entry.sha]));
      const calledEvidence = adaptWorkflowJobs(workflow, fallbackJobs, fallbackShas);
      for (const item of calledEvidence) {
        const expectedFallbackAttempt = fallbackExpectation.check_attempts[item.job_name] ?? fallbackExpectation.run_attempt;
        if (String(item.run_id) !== fallbackExpectation.run_id
          || String(item.run_attempt) !== String(expectedFallbackAttempt)) {
          integrityProblems.push(`fallback-job-run-or-attempt-mismatch:${item.check}`);
        }
        if (directEvidenceChecks.has(item.check)) {
          const existing = evidence.find(record => record.check === item.check);
          if (item.status !== 'skipped' || existing?.status !== 'skipped') {
            integrityProblems.push(`duplicate-direct-and-fallback-execution:${item.check}`);
          }
          continue;
        }
        evidence.push(item);
      }
    }
  }
  return { workflowExpectations, evidence, integrityProblems };
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!token || !repository || !eventPath) throw new Error('Missing GitHub token, repository or event path');
  const [owner, repo] = repository.split('/');
  if (!owner || !repo) throw new Error('Invalid repository name');
  const event = JSON.parse(readFileSync(eventPath, 'utf8'));
  if (event.action === 'closed' || !event.pull_request?.number) throw new Error('Aggregate Gate requires a pull_request event');

  const plan = eventPlan(event);
  const fallbackActive = requiresWorkflowFallback(plan);
  const requiredWorkflows = new Set(applicableChecks(plan).map(item => item.id.split('::')[0]));
  const requiredDirectWorkflows = new Set([...requiredWorkflows].filter(workflow => !plan.fallback_workflows.includes(workflow)));
  const branch = event.pull_request.head.ref;
  const sharedBackendEnabled = sharedBackendIsEnabled(branch, process.env.CI_V2_SHARED_BACKEND_OVERRIDE);
  const currentRunId = process.env.GITHUB_RUN_ID;
  const startedAt = Date.now();
  const workflowIds = await listWorkflowIds({ owner, repo, token });
  let allRuns = [];
  let runsByWorkflow = new Map();
  let unresolved = [];

  while (Date.now() - startedAt < TIMEOUT_MS) {
    allRuns = await listWorkflowRuns({ owner, repo, branch, token });
    runsByWorkflow = matchingRuns(allRuns, { event, branch, plan, workflowIds });
    unresolved = unresolvedWorkflows(requiredDirectWorkflows, runsByWorkflow, currentRunId, false);
    const currentRun = runsByWorkflow.get('canonical-0035-premerge.yml');
    if (currentRun && String(currentRun.id) === String(currentRunId)) {
      const jobs = await listJobs({ owner, repo, run: currentRun, token });
      const pending = jobs.filter(job => job.name !== GATE_JOB_NAME && job.status !== 'completed');
      if (pending.length) unresolved.push(...pending.map(job => `canonical-0035-premerge.yml::${job.name}:${job.status}`));
    }
    if (!unresolved.length) break;
    console.log(`CI V2 Gate waiting for ${unresolved.length} workflow/job result(s).`);
    await pause(POLL_MS);
  }

  const timedOut = unresolved.length > 0;
  if (!runsByWorkflow.size) {
    allRuns = await listWorkflowRuns({ owner, repo, branch, token });
    runsByWorkflow = matchingRuns(allRuns, { event, branch, plan, workflowIds });
  }
  const { workflowExpectations, evidence, integrityProblems } = await collectEvidence({ owner, repo, token, runsByWorkflow, plan,
    sharedBackendEnabled, fallbackActive, repositoryId: event.repository.id, prNumber: event.pull_request.number });
  if (timedOut) integrityProblems.push(`workflow-results-timeout:${unresolved.join(',')}`);

  const context = {
    mode: process.env.CI_V2_MODE,
    control_mode: process.env.CI_V2_CONTROL_MODE,
    require_control_binding: true,
    control_digest: process.env.CI_V2_CONTROL_DIGEST,
    control_attempt: process.env.CI_V2_CONTROL_ATTEMPT,
    tested_sha: plan.tested_sha,
    run_id: process.env.GITHUB_RUN_ID,
    run_attempt: process.env.GITHUB_RUN_ATTEMPT,
    workflow_expectations: workflowExpectations,
    collector_problems: integrityProblems
  };
  const result = evaluateGate(plan, evidence, context);
  const summary = {
    schema_version: 1,
    evaluator: result,
    required_workflows: [...requiredWorkflows].sort(),
    fallback_scheduling: {
      required: fallbackActive,
      workflow_paths: plan.fallback_workflows.map(name => `.github/workflows/${name}`),
      evidence_source: fallbackActive ? 'reusable_workflow_jobs_in_current_canonical_pull_request_run' : null
    },
    observed_workflows: [...runsByWorkflow.keys()].sort(),
    collector_problems: integrityProblems,
    waiting_ms: Date.now() - startedAt
  };
  const outputPath = process.env.CI_V2_GATE_SUMMARY ?? `${process.env.RUNNER_TEMP ?? '.'}/ci-v2-gate-summary.json`;
  writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
  if (!result.candidate_evaluation_passed) process.exitCode = 1;
}

if (process.argv[1] && new URL(import.meta.url).pathname.toLowerCase().endsWith(process.argv[1].replaceAll('\\', '/').toLowerCase())) {
  main().catch(error => { persistFailureReceipt(error); process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
