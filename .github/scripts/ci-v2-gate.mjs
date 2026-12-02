import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { moduleNames, planDigest, policy, routeChanges, requiresWorkflowFallback } from './ci-v2-router.mjs';

const SHA = /^[a-f0-9]{40}$/;
const check = (id, modules, always = false) => ({ id, modules, always });
const paired = (workflow, job, modules) => ['16', '17'].map(pg => check(`${workflow}::${job} (${pg})`, modules));
export const sharedBackendWorkflows = new Set([
  'canonical-0037-read-audit.yml', 'education-assessment-candidate.yml',
  'family-service-p1.yml', 'family-student-projection.yml',
  'p0-learning-catalog.yml', 'service-project-workbench.yml'
]);

export const workflowSourceModes = Object.freeze(Object.fromEntries([
  ['academic-studio-b0.yml', 'head'], ['academic-studio-c0.yml', 'head'],
  ['academic-studio-p01-package-a.yml', 'head'], ['academy-online-teaching-pilot.yml', 'head'],
  ['canonical-0035-premerge.yml', 'merge'], ['canonical-0037-read-audit.yml', 'head'],
  ['canonical-only-legacy-boundary.yml', 'merge'], ['education-assessment-candidate.yml', 'head'],
  ['education-page-validation.yml', 'head'], ['family-os-foundation.yml', 'merge'],
  ['family-service-p1.yml', 'head'], ['family-student-projection.yml', 'merge'],
  ['health-compass-validation.yml', 'head'], ['identity-page-validation.yml', 'head'],
  ['p0-learning-catalog.yml', 'merge'], ['service-project-workbench.yml', 'head'],
  ['website-consultation-candidate.yml', 'head'], ['website-pr-checks.yml', 'merge']
]));
export const fullFallbackWorkflows = Object.freeze(Object.keys(workflowSourceModes)
  .filter(workflow => workflow !== 'canonical-0035-premerge.yml'));

// IDs are qualified by workflow to avoid accepting an unrelated identically named job.
// This candidate policy does not replace GitHub's existing required-check configuration.
export const checks = [
  ...policy.required_legacy_contexts.map(name => check(`canonical-0035-premerge.yml::${name}`, [], true)),
  check('canonical-0035-premerge.yml::CI V2 routing and artifact contracts', [], true),
  check('website-pr-checks.yml::Route Website checks', Object.keys(policy.sites)),
  check('canonical-0035-premerge.yml::website-regression', ['website_v5']),
  check('canonical-0035-premerge.yml::education-client-regression', ['education_compass', 'education_backend']),
  check('canonical-0035-premerge.yml::wealth-compass-regression', ['wealth']),
  check('canonical-only-legacy-boundary.yml::no-parallel-database', ['canonical', 'education_compass', 'education_backend', 'family_os', 'askwise', 'website_v5', 'phoenix_east', 'digital_world', 'operations']),
  check('canonical-only-legacy-boundary.yml::askwise-retirement', ['askwise', 'nova_hall']),
  ...Object.entries(policy.sites).map(([module, site]) => check(`website-pr-checks.yml::${site}`, [module])),
  check('website-pr-checks.yml::Website routed checks', Object.keys(policy.sites)),
  check('education-page-validation.yml::education', ['education_compass', 'website_v5']),
  check('identity-page-validation.yml::identity', ['identity', 'website_v5']),
  // The current Health workflow owns the Wealth browser regression too.
  check('health-compass-validation.yml::health', ['health', 'wealth', 'website_v5']),
  check('family-os-foundation.yml::validate', ['family_os']),
  ...paired('canonical-0037-read-audit.yml', 'scoped-read-audit', ['canonical', 'education_backend', 'family_os']),
  ...paired('education-assessment-candidate.yml', 'candidate', ['canonical', 'education_backend', 'education_compass']),
  ...paired('family-service-p1.yml', 'synthetic-d1-bff-postgres', ['canonical', 'education_backend', 'family_os', 'service_project', 'corporate_crm']),
  ...paired('family-student-projection.yml', 'family-projection-e2e', ['canonical', 'education_backend', 'family_os']),
  ...paired('p0-learning-catalog.yml', 'catalog-e2e', ['canonical', 'education_backend', 'family_os', 'nova_hall']),
  ...paired('service-project-workbench.yml', 'synthetic-workbench', ['canonical', 'education_backend', 'service_project', 'corporate_crm']),
  ...paired('website-consultation-candidate.yml', 'synthetic-postgres', ['canonical', 'corporate_crm', 'education_compass']),
  ...paired('academic-studio-b0.yml', 'candidate-isolated-pg', ['canonical', 'nova_hall']),
  ...paired('academic-studio-c0.yml', 'candidate-isolated-pg', ['canonical', 'nova_hall']),
  ...paired('academic-studio-p01-package-a.yml', 'candidate-isolated-pg', ['canonical', 'nova_hall', 'education_backend']),
  ...['16', '17'].map(pg => check(`academy-online-teaching-pilot.yml::Synthetic teaching PG${pg}`, ['canonical', 'nova_hall', 'askwise'])),
  ...[
    ['canonical-0037-read-audit.yml', ['canonical', 'education_backend', 'family_os']],
    ['education-assessment-candidate.yml', ['canonical', 'education_backend', 'education_compass']],
    ['family-service-p1.yml', ['canonical', 'education_backend', 'family_os', 'service_project', 'corporate_crm']],
    ['family-student-projection.yml', ['canonical', 'education_backend', 'family_os']],
    ['p0-learning-catalog.yml', ['canonical', 'education_backend', 'family_os', 'nova_hall']],
    ['service-project-workbench.yml', ['canonical', 'education_backend', 'service_project', 'corporate_crm']]
  ].map(([workflow, modules]) => ({ ...check(`${workflow}::Prepare backend once`, modules), shared_backend_producer: true }))
];

export function applicableChecks(plan) {
  const modules = new Set(plan.modules);
  return checks.filter(item => item.always || item.modules.some(module => modules.has(module)));
}

function planProblems(plan, context) {
  const problems = [];
  if (!plan || plan.schema_version !== 1 || plan.mode !== 'shadow' || plan.may_skip_existing_checks !== false) return ['invalid-router-schema-or-mode'];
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
    if (Boolean(plan.requires_workflow_fallback) !== requiresWorkflowFallback(pathDerived)) {
      problems.push('fallback-schedule-does-not-match-paths');
    }
    if (JSON.stringify(plan.fallback_workflows) !== JSON.stringify(pathDerived.fallback_workflows)) {
      problems.push('fallback-targets-do-not-match-pr-path-filters');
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
    mode: 'shadow',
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
