// Shared policy catalog for Router, Gate and the Canonical dispatcher.
// Keep check IDs and source modes stable: Hosted evidence is keyed by them.

const check = (id, modules, always = false) => ({ id, modules, always });
const paired = (workflow, job, modules) => ['16', '17'].map(pg => check(`${workflow}::${job} (${pg})`, modules));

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

export const sharedBackendWorkflows = new Set([
  'canonical-0037-read-audit.yml', 'education-assessment-candidate.yml',
  'family-service-p1.yml', 'family-student-projection.yml',
  'p0-learning-catalog.yml', 'service-project-workbench.yml'
]);

// GitHub exposes the workflow job key in GITHUB_JOB. Bind that key to the
// registered check name so a receipt from another job cannot be relabelled.
export function jobKeyForCheck(workflow, jobName) {
  if (!Object.hasOwn(workflowSourceModes, workflow) || typeof jobName !== 'string') return null;
  if (workflow === 'website-pr-checks.yml') {
    if (jobName === 'Route Website checks') return 'route';
    if (jobName === 'Website routed checks') return 'website-gate';
    if (jobName.startsWith('website/')) return 'validate';
  }
  if (workflow === 'canonical-0035-premerge.yml' && jobName === 'CI V2 routing and artifact contracts') return 'ci-v2-control';
  if (workflow === 'academy-online-teaching-pilot.yml' && /^Synthetic teaching PG(?:16|17)$/.test(jobName)) return 'synthetic-teaching';
  if (sharedBackendWorkflows.has(workflow) && jobName === 'Prepare backend once') return 'backend-build';
  const key = jobName.replace(/ \((?:16|17)(?:, (?:fresh|upgrade))?\)$/, '');
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) ? key : null;
}

// IDs are qualified by workflow to avoid accepting an unrelated identically named job.
// This catalog does not replace GitHub's existing Required Checks configuration.
export function buildChecks(policy) {
  if (!policy || !Array.isArray(policy.required_legacy_contexts) || !policy.sites) {
    throw new Error('Invalid CI V2 policy for check catalog');
  }
  return [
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
}
