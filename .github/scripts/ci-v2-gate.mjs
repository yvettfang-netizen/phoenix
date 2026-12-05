import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { moduleNames, planDigest, policy, routeChanges, requiresWorkflowFallback, normalizeMode, canonicalRegressionIds, canonicalRegressionSchedule } from './ci-v2-router.mjs';
import { buildChecks, fullFallbackWorkflows, sharedBackendWorkflows, workflowSourceModes } from './ci-v2-check-catalog.mjs';
export { fullFallbackWorkflows, sharedBackendWorkflows, workflowSourceModes } from './ci-v2-check-catalog.mjs';

const SHA = /^[a-f0-9]{40}$/;
export const checks = buildChecks(policy);

export function applicableChecks(plan) {
  const modules = new Set(plan.modules);
  return checks.filter(item => item.always || item.modules.some(module => modules.has(module)) ||
    (item.id.startsWith('canonical-0035-premerge.yml::') &&
      canonicalRegressionIds.includes(item.id.split('::')[1]) &&
      plan.canonical_regressions?.[item.id.split('::')[1]] === true));
}

function planProblems(plan, context) {
  const problems = [];
  if (!plan || plan.schema_version !== 1 || plan.mode !== normalizeMode(context.mode) || plan.may_skip_existing_checks !== (plan.mode === 'enforcement' && plan.classification?.reliable === true)) return ['invalid-router-schema-or-mode'];
  if (context.control_mode !== undefined && context.control_mode !== plan.mode) problems.push('control-mode-mismatch');
  if (context.require_control_binding === true || plan.mode === 'enforcement') {
    const control = context.workflow_expectations?.['canonical-0035-premerge.yml'];
    const attempt = control?.check_attempts?.['CI V2 routing and artifact contracts'];
    if (context.control_mode !== plan.mode || !/^[1-9]\d*$/.test(String(attempt ?? '')) ||
        String(attempt) !== String(context.control_attempt) || Number(attempt) > Number(context.run_attempt) ||
        String(control?.run_id) !== String(context.run_id) ||
        context.control_digest !== planDigest({ ...plan, run_attempt: String(attempt) })) {
      problems.push('control-routing-binding-mismatch');
    }
  }
  if (plan.website_matrix_mode !== 'active') problems.push('website-matrix-not-active');
  if (!Array.isArray(plan.fallback_workflows) || plan.fallback_workflows.some(workflow => !fullFallbackWorkflows.includes(workflow))) {
    problems.push('invalid-fallback-workflow-selection');
  }
  if (plan.routing_digest !== planDigest(plan)) problems.push('router-digest-mismatch');
  if (!Array.isArray(plan.modules) || plan.modules.some(module => !moduleNames.includes(module))) problems.push('invalid-router-modules');
  if (!Array.isArray(plan.changed_files) || !plan.classification || typeof plan.classification.reliable !== 'boolean') problems.push('missing-router-classification');
  if (![plan.base_sha, plan.source_head_sha, plan.expected_sha].every(value => typeof value === 'string' && SHA.test(value))) problems.push('missing-source-context');
  if (plan.source_mode === 'head') {
    if (plan.tested_sha !== plan.source_head_sha || plan.merge_sha !== null) problems.push('head-source-context-mismatch');
  } else if (plan.source_mode === 'merge') {
    if (plan.tested_sha !== plan.expected_sha || plan.merge_sha !== plan.tested_sha) problems.push('merge-source-context-mismatch');
  } else problems.push('unknown-tested-source-mode');
  if (!SHA.test(context.tested_sha ?? '') || plan.tested_sha !== context.tested_sha) problems.push('tested-sha-mismatch');
  if (!context.run_id || !context.run_attempt || String(plan.run_id) !== String(context.run_id) || String(plan.run_attempt) !== String(context.run_attempt)) problems.push('run-or-attempt-mismatch');
  if (!problems.length) {
    const derived = routeChanges(plan.changed_files, { errors: plan.classification.reliable ? [] : ['conservative-full'] });
    if (JSON.stringify(derived.modules) !== JSON.stringify(plan.modules)) problems.push('router-selection-does-not-match-paths');
    if (plan.classification.reliable && !derived.classification.reliable) problems.push('unreliable-change-claimed-reliable');
    if (plan.classification.kind !== derived.classification.kind) problems.push('router-classification-kind-mismatch');
    // Re-derive scheduling authorization from the actual path records. The
    // caller-supplied boolean is evidence only when it agrees with the policy.
    const pathDerived = routeChanges(plan.changed_files);
    const expectedSchedule = canonicalRegressionSchedule({ ...derived, mode: plan.mode });
    if (JSON.stringify(plan.canonical_regressions) !== JSON.stringify(expectedSchedule)) problems.push('canonical-regression-schedule-mismatch');
    if (Boolean(plan.requires_workflow_fallback) !== requiresWorkflowFallback(pathDerived)) {
      problems.push('fallback-schedule-does-not-match-paths');
    }
    if (JSON.stringify(plan.fallback_workflows) !== JSON.stringify(pathDerived.fallback_workflows)) {
      problems.push('fallback-targets-do-not-match-pr-path-filters');
    }
    for (const field of ['applicable_workflows', 'direct_workflows']) {
      if (JSON.stringify(plan[field]) !== JSON.stringify(pathDerived[field])) problems.push(`${field}-do-not-match-scheduling-policy`);
    }
    if (plan.website_fallback !== pathDerived.website_fallback) problems.push('website-fallback-does-not-match-scheduling-policy');
    const applicableWorkflows = new Set(applicableChecks(plan).map(item => item.id.split('::')[0]));
    for (const workflow of applicableWorkflows) {
      const direct = plan.direct_workflows?.includes(workflow);
      const called = plan.fallback_workflows?.includes(workflow);
      if (!direct && !called) problems.push(`applicable-workflow-unscheduled:${workflow}`);
      if (direct && called && !(workflow === 'website-pr-checks.yml' && plan.website_fallback)) {
        problems.push(`duplicate-direct-and-called-workflow:${workflow}`);
      }
    }
  }
  return problems;
}

function expectedWorkflow(plan, context, workflow) {
  const expected = context.workflow_expectations?.[workflow];
  if (!expected) return { problem: 'missing-independent-workflow-expectation' };
  if (!/^\d+$/.test(String(expected.run_id ?? '')) || !/^[1-9]\d*$/.test(String(expected.run_attempt ?? ''))) return { problem: 'invalid-expected-workflow-run' };
  if (expected.source_mode !== workflowSourceModes[workflow]) return { problem: 'workflow-source-mode-mismatch' };
  if (sharedBackendWorkflows.has(workflow) && typeof expected.shared_backend_enabled !== 'boolean') return { problem: 'missing-independent-backend-mode' };
  if (expected.head_sha !== plan.source_head_sha || expected.base_sha !== plan.base_sha || expected.merge_sha !== plan.expected_sha) return { problem: 'workflow-pr-source-context-mismatch' };
  const expectedSha = expected.source_mode === 'head' ? plan.source_head_sha : plan.expected_sha;
  if (expected.tested_sha !== expectedSha) return { problem: 'workflow-tested-source-mismatch' };
  return { expected };
}

// Adapter for real jobs API payloads. Tested SHA must come from checkout logs or a
// verified artifact manifest, never from run.head_sha (whose PR semantics differ).
// Callers must independently supply context.workflow_expectations from current PR/run
// metadata. They must not construct those expectations by copying this adapter's result.
export function adaptWorkflowJobs(workflow, jobs, testedShasByJobId = {}) {
  if (!Object.hasOwn(workflowSourceModes, workflow) || !Array.isArray(jobs)) throw new Error('Invalid workflow jobs input');
  return jobs.map(job => ({
    check: `${workflow}::${job.name}`,
    status: job.status === 'completed' ? job.conclusion : job.status,
    tested_sha: testedShasByJobId[String(job.id)] ?? null,
    run_id: job.run_id,
    run_attempt: job.run_attempt,
    job_id: job.id,
    job_name: job.name,
    html_url: job.html_url ?? null
  }));
}

export function evaluateGate(plan, evidence, context) {
  const problems = planProblems(plan, context ?? {});
  if (context && Array.isArray(context.collector_problems)) {
    problems.push(...context.collector_problems.map(problem => `collector:${String(problem)}`));
  } else if (context && Object.hasOwn(context, 'collector_problems')) {
    problems.push('collector-problems-is-not-an-array');
  }
  const rows = [];
  const records = new Map();
  if (!Array.isArray(evidence)) problems.push('evidence-is-not-an-array');
  else for (const item of evidence) {
    if (!item || typeof item.check !== 'string') { problems.push('malformed-check-evidence'); continue; }
    if (records.has(item.check)) { problems.push(`duplicate-check-evidence:${item.check}`); continue; }
    if (!checks.some(check => check.id === item.check)) { problems.push(`unknown-check-evidence:${item.check}`); continue; }
    records.set(item.check, item);
  }
  if (!problems.length) {
    const required = new Set(applicableChecks(plan).map(item => item.id));
    for (const item of checks) {
      const record = records.get(item.id);
      const coverageApplicable = required.has(item.id);
      const workflow = item.id.split('::')[0];
      const expectation = coverageApplicable || record ? expectedWorkflow(plan, context, workflow) : {};
      const explicitlyDisabledProducer = coverageApplicable && item.shared_backend_producer === true && expectation.expected?.shared_backend_enabled === false;
      const applicable = coverageApplicable && !explicitlyDisabledProducer;
      const jobName = item.id.slice(workflow.length + 2);
      // A failed-jobs-only rerun may legitimately retain a successful earlier job.
      // Accept that only when the independently collected current job graph names its
      // exact attempt; never infer reusable success from the submitted evidence itself.
      const expectedAttempt = expectation.expected?.check_attempts?.[jobName] ?? expectation.expected?.run_attempt;
      if (expectation.expected && (!/^[1-9]\d*$/.test(String(expectedAttempt)) || Number(expectedAttempt) > Number(expectation.expected.run_attempt))) expectation.problem = 'invalid-independent-check-attempt';
      let status;
      let reason;
      if (expectation.problem) {
        status = 'MISSING_EVIDENCE'; reason = expectation.problem;
      } else if (record && (String(record.run_id) !== String(expectation.expected.run_id) || String(record.run_attempt) !== String(expectedAttempt))) {
        status = 'MISSING_EVIDENCE'; reason = 'stale-sha-run-or-attempt';
      } else if (explicitlyDisabledProducer) {
        // A skipped producer is legitimate only with an independently established
        // disabled mode. This never waives either original PostgreSQL consumer:
        // both remain applicable and require current successful checkout evidence.
        if (!record) {
          status = 'MISSING_EVIDENCE'; reason = 'missing-explicitly-disabled-producer-record';
        } else if (record.status === 'skipped') {
          status = 'NOT_APPLICABLE'; reason = 'independently-disabled-shared-backend-original-preparation-required';
        } else {
          status = record.status === 'cancelled' ? 'CANCELLED' : 'FAILED';
          reason = 'producer-result-inconsistent-with-disabled-mode';
        }
      } else if (workflow === 'canonical-0035-premerge.yml' && canonicalRegressionIds.includes(jobName)
        && plan.mode === 'enforcement' && plan.canonical_regressions[jobName] === false) {
        if (record?.status === 'skipped' && record.tested_sha === null && expectation.expected) {
          status = 'NOT_APPLICABLE'; reason = 'verified-enforcement-regression-skip';
        } else {
          status = record?.status === 'cancelled' ? 'CANCELLED' : record?.status === 'failure' ? 'FAILED' : 'MISSING_EVIDENCE';
          reason = 'missing-or-inconsistent-enforcement-skip';
        }
      } else if (record && record.tested_sha !== expectation.expected.tested_sha) {
        status = 'MISSING_EVIDENCE'; reason = 'stale-sha-run-or-attempt';
      } else if (!applicable) {
        // Even a non-applicable job that actually failed/cancelled cannot be laundered as N/A.
        if (record && !['success', 'skipped', 'NOT_APPLICABLE'].includes(record.status)) {
          status = record.status === 'cancelled' ? 'CANCELLED' : 'FAILED';
          reason = 'unexpected-executed-check-did-not-pass';
        } else if (plan.classification.reliable) {
          status = 'NOT_APPLICABLE'; reason = 'verified-router-selection';
        } else {
          status = 'MISSING_EVIDENCE'; reason = 'unreliable-router-cannot-authorize-na';
        }
      } else if (!record) {
        status = 'MISSING_EVIDENCE'; reason = 'applicable-check-not-executed';
      } else if (record.status === 'success') {
        status = 'PASSED'; reason = 'current-check-succeeded';
      } else if (record.status === 'cancelled') {
        status = 'CANCELLED'; reason = 'current-check-cancelled';
      } else if (['failure', 'timed_out', 'action_required', 'startup_failure'].includes(record.status)) {
        status = 'FAILED'; reason = 'current-check-failed';
      } else {
        status = 'MISSING_EVIDENCE'; reason = 'applicable-check-not-successfully-completed';
      }
      rows.push({ check: item.id, applicable, status, reason,
        expected_tested_sha: expectation.expected?.tested_sha ?? null,
        expected_run_id: expectation.expected?.run_id ?? null,
        expected_run_attempt: expectedAttempt ?? null,
        shared_backend_enabled: expectation.expected?.shared_backend_enabled ?? null });
    }
  }
  const counts = Object.fromEntries(['PASSED', 'FAILED', 'CANCELLED', 'NOT_APPLICABLE', 'MISSING_EVIDENCE'].map(status => [status, rows.filter(row => row.status === status).length]));
  const passed = !problems.length && !counts.FAILED && !counts.CANCELLED && !counts.MISSING_EVIDENCE;
  return {
    schema_version: 1,
    mode: plan?.mode ?? 'shadow',
    evaluation_scope: 'candidate_policy_with_independent_per_workflow_expectations',
    routing_digest: plan?.routing_digest ?? null,
    tested_sha: context?.tested_sha ?? null,
    run_id: context?.run_id ?? null,
    run_attempt: context?.run_attempt ?? null,
    status: passed ? 'CI_PASS' : 'CI_BLOCKED',
    candidate_evaluation_passed: passed,
    product_acceptance: 'NOT_EVALUATED',
    human_gate: 'HUMAN_GATE_PENDING',
    release_ready: false,
    production_release_approved: false,
    activation: policy.activation,
    problems,
    counts,
    checks: rows
  };
}

function main(args) {
  if (args.length !== 2 && args.length !== 4) throw new Error('Usage: node ci-v2-gate.mjs --input evidence.json [--output summary.json]');
  if (args[0] !== '--input' || (args[2] && args[2] !== '--output')) throw new Error('Unsupported gate options');
  const input = JSON.parse(readFileSync(args[1], 'utf8'));
  const result = evaluateGate(input.plan, input.evidence, input.context);
  const output = `${JSON.stringify(result, null, 2)}\n`;
  if (args[3]) writeFileSync(args[3], output); else process.stdout.write(output);
  if (!result.candidate_evaluation_passed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
