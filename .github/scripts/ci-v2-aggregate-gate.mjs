import { readFileSync, writeFileSync } from 'node:fs';
import { applicableChecks, adaptWorkflowJobs, checks, evaluateGate, sharedBackendWorkflows, workflowSourceModes } from './ci-v2-gate.mjs';
import { inspectRepository } from './ci-v2-router.mjs';

const API = 'https://api.github.com';
const SHA = /^[a-f0-9]{40}$/;
const PROVENANCE_TITLE = 'CI V2 tested source';
const GATE_JOB_NAME = 'CI V2 aggregate gate';
const ACTIONS_APP_ID = 15368;
const POLL_MS = 15_000;
const TIMEOUT_MS = 45 * 60_000;

export function selectPullRequestRun(runs, { workflow, workflowId, repositoryId, headRepositoryId, headBranch, pullRequestNumber, headSha, baseSha }) {
  return runs
    .filter(run => {
      const runPath = String(run.path ?? '').split('@')[0];
      const prMetadataMatches = (run.pull_requests ?? []).some(pr =>
        Number(pr.number) === Number(pullRequestNumber) && pr.head?.sha === headSha && pr.base?.sha === baseSha);
      return runPath === `.github/workflows/${workflow}`
        && String(run.workflow_id) === String(workflowId)
        && run.event === 'pull_request'
        && String(run.repository?.id) === String(repositoryId)
        && String(run.head_repository?.id) === String(headRepositoryId)
        && run.head_branch === headBranch
        && run.head_sha === headSha
        && Number.isInteger(Number(run.run_attempt)) && Number(run.run_attempt) > 0
        // PR metadata is corroboration; run identity is independently pinned by
        // repository, workflow ID/path, source repository, branch and immutable SHA.
        && prMetadataMatches;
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

export function makeWorkflowExpectation(workflow, run, jobs, plan, sharedBackendEnabled) {
  const sourceMode = workflowSourceModes[workflow];
  if (!sourceMode || !run || !Array.isArray(jobs)) throw new Error(`Invalid workflow expectation input: ${workflow}`);
  const checkAttempts = Object.fromEntries(jobs.map(job => [job.name, String(job.run_attempt ?? run.run_attempt ?? 1)]));
  return {
    tested_sha: sourceMode === 'head' ? plan.source_head_sha : plan.expected_sha,
    source_mode: sourceMode,
    head_sha: plan.source_head_sha,
    base_sha: plan.base_sha,
    merge_sha: plan.expected_sha,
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
  const testedShas = { ...testedShasByJobId };
  if (workflow !== 'website-pr-checks.yml') return testedShas;
  const route = jobs.find(job => job.name === 'Route Website checks');
  const aggregate = jobs.find(job => job.name === 'Website routed checks');
  const routeSha = route && testedShas[String(route.id)];
  // The stable Website wrapper has no checkout; it only evaluates the route and
  // selected child jobs in this same run. Bind its evidence to the route job's
  // independently annotated checkout rather than inventing a source SHA.
  if (aggregate && routeSha && !testedShas[String(aggregate.id)]) testedShas[String(aggregate.id)] = routeSha;
  return testedShas;
}

async function apiJson(path, token) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status} for ${path}`);
  return response.json();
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
    const [metadata, result] = await Promise.all([
      apiJson(`/repos/${owner}/${repo}/actions/runs/${run.id}/attempts/${attempt}`, token),
      apiJson(`/repos/${owner}/${repo}/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100`, token)
    ]);
    attempts.push({ attempt, run_started_at: metadata.run_started_at, jobs: result.jobs ?? [] });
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

function unresolvedWorkflows(requiredWorkflows, runsByWorkflow, currentRunId) {
  const unresolved = [];
  const observedOrRequired = new Set([...requiredWorkflows, ...runsByWorkflow.keys()]);
  for (const workflow of observedOrRequired) {
    const run = runsByWorkflow.get(workflow);
    if (!run) { unresolved.push(`${workflow}:missing-run`); continue; }
    if (String(run.id) === String(currentRunId)) continue;
    if (run.status !== 'completed') unresolved.push(`${workflow}:${run.status}`);
  }
  return unresolved;
}

async function collectEvidence({ owner, repo, token, runsByWorkflow, plan, sharedBackendEnabled }) {
  const workflowExpectations = {};
  const evidence = [];
  const integrityProblems = [];
  const knownChecks = new Set(checks.map(item => item.id));

  for (const [workflow, run] of runsByWorkflow) {
    const jobs = await listJobs({ owner, repo, run, token });
    workflowExpectations[workflow] = makeWorkflowExpectation(workflow, run, jobs, plan, sharedBackendEnabled);
    const mapped = [];
    for (const job of jobs) {
      const checkId = `${workflow}::${job.name}`;
      if (job.name === GATE_JOB_NAME && workflow === 'canonical-0035-premerge.yml') continue;
      if (!knownChecks.has(checkId)) {
        integrityProblems.push(`unmapped-job:${checkId}`);
        continue;
      }
      mapped.push(job);
    }
    const testedShas = {};
    await Promise.all(mapped.map(async job => {
      const checkRun = await getCheckRun({ owner, repo, job, token });
      const identityProblem = checkRunIdentityProblem(job, checkRun, run);
      if (identityProblem) integrityProblems.push(`${identityProblem}:${workflow}::${job.name}`);
      if (job.status === 'completed' && job.conclusion === 'skipped') return;
      const annotations = await listAnnotations({ owner, repo, job, token });
      const sha = testedShaFromAnnotations(annotations);
      if (sha) testedShas[String(job.id)] = sha;
    }));
    evidence.push(...adaptWorkflowJobs(workflow, mapped, completeDerivedTestedShas(workflow, mapped, testedShas)));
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
  const requiredWorkflows = new Set(applicableChecks(plan).map(item => item.id.split('::')[0]));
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
    unresolved = unresolvedWorkflows(requiredWorkflows, runsByWorkflow, currentRunId);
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
  const { workflowExpectations, evidence, integrityProblems } = await collectEvidence({ owner, repo, token, runsByWorkflow, plan, sharedBackendEnabled });
  if (timedOut) integrityProblems.push(`workflow-results-timeout:${unresolved.join(',')}`);

  const context = {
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
