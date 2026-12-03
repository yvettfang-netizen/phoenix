import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applicableWorkflowNames, directWorkflowNamesForChanges, fallbackWorkflowsForChanges, inspectRepository, moduleNames, parseNameStatus, routeChanges } from './ci-v2-router.mjs';
import { fullFallbackWorkflows } from './ci-v2-gate.mjs';
import { buildChecks } from './ci-v2-check-catalog.mjs';

const route = file => routeChanges([{ status: 'M', paths: [file] }]);
const v5 = 'website/phoenix-nova-website-v5/';
const workflowDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../workflows');

test('Website outer entry is unfiltered and every remaining filtered workflow wakes for router-wide shared configuration', () => {
  const required = [
    '.github/**', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    'yarn.lock', 'tsconfig*.json', '.nvmrc', '.node-version', '.npmrc', '.gitleaks*', 'Dockerfile', 'Makefile'
  ];
  const workflows = readdirSync(workflowDirectory).filter(file => file.endsWith('.yml'));
  let filtered = 0;
  const website = readFileSync(path.join(workflowDirectory, 'website-pr-checks.yml'), 'utf8');
  const websitePullRequest = website.match(/^  pull_request:\s*\r?\n([\s\S]*?)(?=^  [A-Za-z0-9_-]+:|^[A-Za-z]|$(?![\s\S]))/m)?.[1] ?? '';
  assert.doesNotMatch(websitePullRequest, /^    paths:/m, 'Website Router and stable aggregate must exist for every PR');
  for (const file of workflows) {
    const source = readFileSync(path.join(workflowDirectory, file), 'utf8');
    const pullRequest = source.match(/^  pull_request:\s*\r?\n([\s\S]*?)(?=^  [A-Za-z0-9_-]+:|^[A-Za-z]|$(?![\s\S]))/m)?.[1];
    if (!pullRequest) continue;
    const paths = pullRequest.match(/^    paths:\s*\r?\n((?:      - [^\r\n]*\r?\n?)+)/m)?.[1];
    if (!paths) continue;
    filtered++;
    const entries = paths.split(/\r?\n/).filter(Boolean).map(line => line.trim().slice(2).replace(/^(["'])(.*)\1$/, '$2'));
    for (const pattern of required) {
      assert.ok(entries.includes(pattern), `${file} must trigger on ${pattern}`);
    }
  }
  assert.equal(filtered, 16, 'all remaining path-filtered workflows must be covered');
});

test('Canonical migration and shared migration harness wake every direct database consumer', () => {
  const expected = new Map([
    ['database/canonical/migrations/0037_example.sql', ['family-service-p1.yml', 'service-project-workbench.yml', 'education-assessment-candidate.yml', 'academy-online-teaching-pilot.yml']],
    ['database/canonical/verification/migrate.sh', ['family-service-p1.yml', 'service-project-workbench.yml', 'education-assessment-candidate.yml']],
    ['database/canonical/verification/v0038/cluster.mjs', ['family-service-p1.yml', 'education-assessment-candidate.yml', 'service-project-workbench.yml']]
  ]);
  for (const [changedPath, consumers] of expected) {
    for (const workflow of consumers) {
      const source = readFileSync(path.join(workflowDirectory, workflow), 'utf8');
      const pullRequest = source.match(/^  pull_request:\s*\r?\n([\s\S]*?)(?=^  [A-Za-z0-9_-]+:|^[A-Za-z]|$(?![\s\S]))/m)?.[1] ?? '';
      const paths = pullRequest.match(/^    paths:\s*\r?\n((?:      - [^\r\n]*\r?\n?)+)/m)?.[1] ?? '';
      const entries = paths.split(/\r?\n/).filter(Boolean).map(line => line.trim().slice(2).replace(/^("|')(.*)\1$/, '$2'));
      const matched = entries.some(pattern => pattern.endsWith('/**') ? changedPath.startsWith(pattern.slice(0, -2)) : pattern === changedPath);
      assert.ok(matched, `${workflow} must trigger for ${changedPath}`);
    }
  }
});

test('allowlisted documentation retains the fast gate and all legacy required checks', () => {
  const plan = route('docs/archives/chat-handoffs/2026-12-02/notes.md');
  assert.equal(plan.classification.kind, 'DOCS_ONLY');
  assert.deepEqual(plan.modules, []);
  assert.equal(plan.fast_gate_required, true);
  assert.equal(plan.required_legacy_contexts.length, 5);
  assert.equal(plan.mode, 'shadow');
  assert.equal(plan.may_skip_existing_checks, false);
});

test('Academy direct entry covers localized pages, teaching UI, templates and learning contracts', () => {
  const source = readFileSync(path.join(workflowDirectory, 'academy-online-teaching-pilot.yml'), 'utf8');
  const entries = [...source.matchAll(/^      - ['"]([^'"\n]+)['"]$/gm)].map(match => match[1]);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = (pattern, file) => new RegExp(`^${pattern.split('**').map(part => part.split('*').map(escape).join('[^/]*')).join('.*')}$`).test(file);
  for (const relative of [
    'app/[locale]/academy/[workspace]/page.tsx', 'app/api/learning/catalog/route.ts', 'app/api/family-learning/route.ts',
    'components/academy-online-workspace.tsx', 'components/academy-online-workspace.module.css',
    'components/academy-assignment-workspace.tsx', 'components/family-learning-p1.tsx', 'components/learning-course-catalog.tsx',
    'lib/academy-lesson-templates.ts', 'lib/canonical-learning-catalog.ts', 'lib/family-learning.ts',
    'tests/family-learning-browser.mjs', 'tests/family-learning-p1.test.mjs', 'tests/canonical-learning-catalog.test.mjs', 'worker/index.ts'
  ]) {
    const file = `${v5}${relative}`;
    assert.ok(entries.some(pattern => matches(pattern, file)), `Academy must start for ${file}, not only after an unrelated SQL change`);
    assert.ok(route(file).modules.includes('nova_hall'), `the aggregate policy must retain Nova Hall for ${file}`);
  }
});

test('V5 homepage does not select independent East or Digital World sites', () => {
  const plan = route(`${v5}app/[locale]/page.tsx`);
  assert.deepEqual(plan.website_matrix.site, [v5.slice(0, -1)]);
  assert.ok(plan.modules.includes('education_compass'));
});

for (const [domain, file, module] of [
  ['Education', 'app/[locale]/education/page.tsx', 'education_compass'],
  ['Identity', 'lib/identity-journey.ts', 'identity'],
  ['Health', 'app/[locale]/health/page.tsx', 'health'],
  ['Wealth', 'lib/wealth-content.ts', 'wealth']
]) test(`${domain} selects its business domain and the shared V5 build`, () => {
  const plan = route(`${v5}${file}`);
  assert.ok(plan.modules.includes(module));
  assert.ok(plan.modules.includes('website_v5'));
  assert.equal(plan.domain_flags.phoenix_east, false);
});

test('CRM changes preserve CRM, service and family consumers', () => {
  const plan = route('database/canonical/forward-candidates/website-consultation/staff-workbench.mjs');
  for (const module of ['corporate_crm', 'service_project', 'family_os']) assert.ok(plan.modules.includes(module));
});

test('Family OS changes preserve family, teaching and service integration', () => {
  const plan = route('Phoenix Family OS/phoenix-family-os-mvp/services/session.js');
  for (const module of ['family_os', 'nova_hall', 'service_project']) assert.ok(plan.modules.includes(module));
});

test('Service Project candidate changes preserve independent CRM and family coverage', () => {
  const plan = route('database/canonical/forward-candidates/service-workbench/0038_service_project_workbench.sql');
  for (const module of ['service_project', 'corporate_crm', 'family_os']) assert.ok(plan.modules.includes(module));
});

test('Canonical migrations fan out to all genuine database consumers', () => {
  const plan = route('database/canonical/migrations/0037_scoped_public_id_projection_read_audit.sql');
  for (const module of ['canonical', 'education_backend', 'education_compass', 'corporate_crm', 'family_os', 'service_project', 'nova_hall']) assert.ok(plan.modules.includes(module));
  assert.equal(plan.domain_flags.phoenix_east, false);
});

test('shared backend lock and script changes reach all backend consumers', () => {
  for (const file of ['server/package-lock.json', 'scripts/run-server-tests.js']) {
    const plan = route(`Phoenix Compass/education compass/${file}`);
    for (const module of ['education_backend', 'education_compass', 'family_os', 'service_project', 'corporate_crm', 'nova_hall']) assert.ok(plan.modules.includes(module));
  }
});

test('V5 lockfile and security/session runtime changes fan out across every V5 domain', () => {
  for (const file of ['package-lock.json', 'lib/customer-auth.ts', 'worker/index.ts']) {
    const plan = route(`${v5}${file}`);
    for (const module of ['education_compass', 'identity', 'health', 'wealth', 'corporate_crm', 'family_os', 'service_project', 'nova_hall']) assert.ok(plan.modules.includes(module));
  }
});

test('CI configuration changes conservatively select the complete matrix', () => {
  const plan = route('.github/ci/modules.json');
  assert.deepEqual(plan.modules, moduleNames);
  assert.equal(plan.classification.kind, 'FULL_FALLBACK');
  assert.equal(plan.website_matrix.site.length, 3);
});

test('governed database documentation is never mistaken for harmless documentation', () => {
  const plan = route('docs/database/premerge-0035/CANONICAL_0035_SOURCE_MANIFEST.md');
  assert.ok(plan.modules.includes('canonical'));
  assert.notEqual(plan.classification.kind, 'DOCS_ONLY');
});

test('unclassified and cross-repository interface changes conservatively run all modules', () => {
  for (const file of ['new-service/runtime.ts', 'interfaces/phoenix-meta/customer-contract.json']) {
    const plan = route(file);
    assert.deepEqual(plan.modules, moduleNames);
    assert.equal(plan.classification.reliable, false);
  }
});

test('FULL_FALLBACK is consumed only when existing triggers do not already fan out', () => {
  for (const change of [
    { status: 'A', paths: ['new-service/runtime.ts'] },
    { status: 'D', paths: ['retired-contract/interface.json'] },
    { status: 'R100', paths: ['old-owner/api.ts', 'new-owner/api.ts'] }
  ]) {
    const plan = routeChanges([change]);
    assert.equal(plan.classification.kind, 'FULL_FALLBACK');
    assert.equal(plan.requires_workflow_fallback, true);
    assert.deepEqual(plan.fallback_workflows, [...fullFallbackWorkflows].sort());
    assert.deepEqual(plan.modules, moduleNames);
  }
  for (const file of ['.github/ci/modules.json', 'package.json']) {
    const plan = route(file);
    assert.equal(plan.classification.kind, 'FULL_FALLBACK');
    assert.equal(plan.requires_workflow_fallback, false, 'existing path filters already start every applicable workflow');
    assert.deepEqual(plan.fallback_workflows, []);
  }
  assert.equal(routeChanges([
    { status: 'M', paths: ['.github/ci/modules.json'] },
    { status: 'A', paths: ['new-service/runtime.ts'] }
  ]).requires_workflow_fallback, false, 'the shared CI path already wakes all direct consumers');
  assert.equal(routeChanges([], { errors: ['event-file-unreadable'] }).requires_workflow_fallback, true);
  const mixed = routeChanges([{ status: 'M', paths: ['.github/ci/modules.json'] }, { status: 'A', paths: ['unknown-runtime.json'] }]);
  assert.equal(mixed.classification.kind, 'FULL_FALLBACK');
  assert.equal(mixed.requires_workflow_fallback, false, 'a shared trigger already starts every retained workflow even with an unknown path');
});

test('mixed unknown and known paths call only workflows absent from direct PR triggers', () => {
  const unknown = { status: 'A', paths: ['new-service/runtime.ts'] };
  const mixed = path => routeChanges([unknown, { status: 'M', paths: [path] }]);
  const family = mixed('Phoenix Family OS/phoenix-family-os-mvp/src/app.ts');
  assert.equal(family.requires_workflow_fallback, true);
  assert.ok(!family.fallback_workflows.includes('family-os-foundation.yml'));
  assert.ok(family.fallback_workflows.includes('academic-studio-b0.yml'));
  assert.ok(family.fallback_workflows.includes('website-pr-checks.yml'));
  const migration = mixed('database/canonical/migrations/0038_test.sql');
  assert.ok(!migration.fallback_workflows.includes('academic-studio-b0.yml'));
  assert.ok(migration.fallback_workflows.includes('identity-page-validation.yml'));
  const academy = mixed('website/phoenix-nova-website-v5/app/en/academy/demo/page.tsx');
  assert.ok(!academy.fallback_workflows.includes('academy-online-teaching-pilot.yml'));
  const east = mixed('website/phoenix-east/src/app.ts');
  assert.ok(!east.fallback_workflows.includes('canonical-only-legacy-boundary.yml'));
  assert.ok(east.fallback_workflows.includes('family-os-foundation.yml'));
  assert.ok(east.fallback_workflows.includes('website-pr-checks.yml'));
  const rename = routeChanges([unknown, { status: 'R100', paths: ['Phoenix Family OS/phoenix-family-os-mvp/src/app.ts', 'website/phoenix-east/src/app.ts'] }]);
  assert.ok(rename.fallback_workflows.includes('family-os-foundation.yml'), 'old rename path cannot authorize a direct trigger');
  assert.deepEqual(fallbackWorkflowsForChanges([{ status: 'A', paths: ['new-service/runtime.ts'] }]), [...fullFallbackWorkflows].sort());
});

function assertSchedulingCoverage(plan) {
  const applicable = new Set(plan.applicable_workflows);
  const direct = new Set(plan.direct_workflows);
  const called = new Set(plan.fallback_workflows);
  for (const workflow of applicable) {
    if (workflow === 'canonical-0035-premerge.yml') continue;
    assert.ok(direct.has(workflow) || called.has(workflow), `${workflow} must be direct or called`);
  }
  for (const workflow of called) {
    assert.ok(applicable.has(workflow), `${workflow} must be applicable before it is called`);
    if (workflow !== 'website-pr-checks.yml') assert.ok(!direct.has(workflow), `${workflow} cannot be direct and called`);
  }
}

test('shared catalog preserves the exact existing check IDs and source mapping', async () => {
  const { checks } = await import('./ci-v2-gate.mjs');
  const { policy } = await import('./ci-v2-router.mjs');
  assert.deepEqual(buildChecks(policy), checks);
});

for (const [label, file, expectedFallback] of [
  ['V5 homepage', `${v5}app/[locale]/page.tsx`, ['academic-studio-b0.yml', 'academic-studio-c0.yml', 'academic-studio-p01-package-a.yml', 'academy-online-teaching-pilot.yml']],
  ['Education page', `${v5}app/[locale]/education/[section]/page.tsx`, ['education-assessment-candidate.yml', 'website-consultation-candidate.yml']],
  ['backend package', 'Phoenix Compass/education compass/server/package.json', ['academic-studio-b0.yml', 'academic-studio-c0.yml', 'education-page-validation.yml', 'family-os-foundation.yml', 'health-compass-validation.yml', 'identity-page-validation.yml']],
  ['Canonical migration', 'database/canonical/migrations/0037_scoped_public_id_projection_read_audit.sql', ['education-page-validation.yml', 'family-os-foundation.yml', 'health-compass-validation.yml', 'identity-page-validation.yml']],
  ['Family OS source', 'Phoenix Family OS/phoenix-family-os-mvp/src/app.ts', ['academic-studio-b0.yml', 'academic-studio-c0.yml', 'academy-online-teaching-pilot.yml', 'education-page-validation.yml']]
]) test(`AFFECTED ${label} closes applicable-to-scheduled coverage`, () => {
  const plan = route(file);
  assert.equal(plan.classification.kind, 'AFFECTED');
  assertSchedulingCoverage(plan);
  for (const workflow of expectedFallback) assert.ok(plan.fallback_workflows.includes(workflow), `${workflow} must be called`);
  assert.equal(plan.website_fallback, false, 'Website remains direct for ordinary AFFECTED routes');
});

test('AFFECTED docs-only keeps the unfiltered Website route direct and has no called consumer', () => {
  const plan = route('docs/handoff/ci-v2-probe.md');
  assert.equal(plan.classification.kind, 'DOCS_ONLY');
  assert.ok(plan.direct_workflows.includes('canonical-0035-premerge.yml'));
  assert.ok(plan.direct_workflows.includes('website-pr-checks.yml'));
  assert.deepEqual(plan.fallback_workflows, []);
  assert.equal(plan.website_fallback, false);
  assertSchedulingCoverage(plan);
});

test('mixed known and unknown paths schedules missing applicable consumers and Website once', () => {
  const plan = routeChanges([
    { status: 'M', paths: [`${v5}app/[locale]/education/[section]/page.tsx`] },
    { status: 'A', paths: ['unknown-runtime/new-contract.ts'] }
  ]);
  assert.equal(plan.classification.kind, 'FULL_FALLBACK');
  assert.equal(plan.website_fallback, true);
  assertSchedulingCoverage(plan);
  assert.ok(plan.fallback_workflows.includes('website-pr-checks.yml'));
  for (const workflow of plan.fallback_workflows.filter(name => name !== 'website-pr-checks.yml')) {
    assert.ok(!plan.direct_workflows.includes(workflow));
  }
});

test('deletion and cross-module rename use conservative destination trigger coverage', () => {
  const deleted = routeChanges([{ status: 'D', paths: [`${v5}app/[locale]/education/[section]/page.tsx`] }]);
  assertSchedulingCoverage(deleted);
  assert.ok(deleted.fallback_workflows.includes('education-assessment-candidate.yml'));
  const renamed = routeChanges([{ status: 'R100', paths: [
    'Phoenix Family OS/phoenix-family-os-mvp/src/app.ts',
    'website/phoenix-east/src/app.ts'
  ] }]);
  assertSchedulingCoverage(renamed);
  assert.ok(renamed.direct_workflows.includes('canonical-only-legacy-boundary.yml'));
  assert.ok(renamed.fallback_workflows.includes('family-os-foundation.yml'), 'old rename path cannot authorize direct trigger');
});

test('shared dependency and direct-filter boundary produce a complete scheduling manifest', () => {
  const backend = route('Phoenix Compass/education compass/server/package.json');
  assertSchedulingCoverage(backend);
  const shared = route('.github/ci/modules.json');
  assert.equal(shared.classification.kind, 'FULL_FALLBACK');
  assert.deepEqual(shared.fallback_workflows, []);
  assert.equal(shared.website_fallback, false);
  assert.deepEqual(shared.direct_workflows, [...new Set([
    'canonical-0035-premerge.yml', ...fullFallbackWorkflows
  ])].sort());
  assert.deepEqual(directWorkflowNamesForChanges([{ status: 'M', paths: ['.github/ci/modules.json'] }]), shared.direct_workflows);
  assert.deepEqual(applicableWorkflowNames(shared.modules), shared.applicable_workflows);
});

test('every fallback target is callable and joined to the existing Canonical aggregate Gate', () => {
  const inventory = readdirSync(workflowDirectory).filter(file => file.endsWith('.yml') && file !== 'canonical-0035-premerge.yml').sort();
  assert.deepEqual([...fullFallbackWorkflows].sort(), inventory, 'every retained business workflow, including Website, needs a same-run fallback');
  const canonical = readFileSync(path.join(workflowDirectory, 'canonical-0035-premerge.yml'), 'utf8').replaceAll('\r\n', '\n');
  const provenance = readFileSync(path.resolve(workflowDirectory, '../actions/ci-v2-provenance/action.yml'), 'utf8');
  assert.match(canonical, /requires_workflow_fallback: \$\{\{ steps\.route\.outputs\.requires_workflow_fallback \}\}/);
  assert.match(canonical, /needs: ci-v2-control[\s\S]*?uses: \.\/\.github\/workflows\//);
  assert.match(canonical, /name: CI V2 aggregate gate[\s\S]*?needs:[\s\S]*fallback_website_consultation_candidate/);
  assert.match(provenance, /title=CI V2 fallback consumer/);
  for (const file of fullFallbackWorkflows) {
    const source = readFileSync(path.join(workflowDirectory, file), 'utf8').replaceAll('\r\n', '\n');
    const id = `fallback_${file.slice(0, -4).replaceAll('-', '_')}`;
    assert.match(source, /^  workflow_call:\r?\n    inputs:\r?\n      ci_v2_fallback_consumer:/m, `${file} must declare workflow_call provenance input`);
    assert.ok(canonical.includes(`uses: ./.github/workflows/${file}`), `${file} must be scheduled by the existing entry`);
    assert.ok(canonical.includes(`contains(fromJSON(needs.ci-v2-control.outputs.fallback_workflows), '${file}')`), `${file} must use per-workflow fallback selection`);
    assert.ok(canonical.includes(`- ${id}\n`), `${file} must complete before the aggregate Gate`);
  }
  const website = readFileSync(path.join(workflowDirectory, 'website-pr-checks.yml'), 'utf8');
  assert.match(website, /requires_workflow_fallback: \$\{\{ steps\.plan\.outputs\.requires_workflow_fallback \}\}/);
  assert.match(website, /website_fallback: \$\{\{ steps\.plan\.outputs\.website_fallback \}\}/);
  assert.match(website, /name: \$\{\{ matrix\.site \}\}[\s\S]*?if: .*website_fallback != 'true'/);
  assert.match(website, /name: Website routed checks[\s\S]*?if: .*website_fallback != 'true'/);
});

test('NUL parsing preserves spaces, newlines, deletes and both rename/copy paths', () => {
  const changes = parseNameStatus('M\0a b\nfile.ts\0D\0removed.ts\0R100\0old name\0new name\0C080\0source\0copy\0');
  assert.deepEqual(changes, [
    { status: 'M', paths: ['a b\nfile.ts'] },
    { status: 'D', paths: ['removed.ts'] },
    { status: 'R100', paths: ['old name', 'new name'] },
    { status: 'C080', paths: ['source', 'copy'] }
  ]);
  assert.throws(() => parseNameStatus('M\0truncated'), /Truncated/);
  assert.throws(() => parseNameStatus('R100\0old\0'), /Missing/);
  assert.equal(routeChanges([{ status: 'R100', paths: ['README.md'] }]).classification.kind, 'FULL_FALLBACK');
});

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'phoenix-ci-router-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main'); git('config', 'user.email', 'ci-fixture@example.invalid'); git('config', 'user.name', 'CI fixture');
  const write = (name, body = `${name}\n`) => { mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); writeFileSync(path.join(root, name), body); };
  const commit = name => { git('add', '.'); git('commit', '-m', name); return git('rev-parse', 'HEAD'); };
  return { root, git, write, commit };
}

test('real Git rename across sites and deletion selects source and destination consumers', t => {
  const f = fixture(t);
  f.write('website/phoenix-east/src/old.ts', 'identical preserved source\n'.repeat(50));
  f.write(`${v5}lib/health-route.ts`, 'health\n');
  const base = f.commit('base');
  mkdirSync(path.join(f.root, `${v5}lib`), { recursive: true });
  renameSync(path.join(f.root, 'website/phoenix-east/src/old.ts'), path.join(f.root, `${v5}lib/moved.ts`));
  rmSync(path.join(f.root, `${v5}lib/health-route.ts`));
  const head = f.commit('rename and delete');
  const plan = inspectRepository({ root: f.root, base, head, expected: head, env: {} });
  assert.ok(plan.changed_files.some(change => /^R/.test(change.status) && change.paths.length === 2));
  assert.ok(plan.changed_files.some(change => change.status === 'D'));
  assert.ok(plan.modules.includes('phoenix_east'));
  assert.ok(plan.modules.includes('website_v5'));
  assert.ok(plan.modules.includes('health'));
  assert.equal(plan.tested_sha, head);
  assert.equal(plan.source_mode, 'head');
});

test('real merge checkout records base, head and actual merge SHA independently', t => {
  const f = fixture(t);
  f.write('README.md'); const base = f.commit('base');
  f.git('checkout', '-b', 'feature'); f.write(`${v5}lib/wealth-content.ts`); const head = f.commit('wealth');
  f.git('checkout', 'main'); f.write('docs/handoff/base-update.md'); const latestBase = f.commit('base update');
  f.git('merge', '--no-ff', 'feature', '-m', 'synthetic merge'); const merge = f.git('rev-parse', 'HEAD');
  const plan = inspectRepository({ root: f.root, base: latestBase, head, expected: merge, env: {} });
  assert.equal(plan.base_sha, latestBase);
  assert.equal(plan.merge_base_sha, base);
  assert.equal(plan.source_head_sha, head);
  assert.equal(plan.merge_sha, merge);
  assert.equal(plan.tested_sha, merge);
  assert.ok(plan.modules.includes('wealth'));
});

test('missing commit, dirty tracked files and wrong checkout fail conservatively', t => {
  const f = fixture(t); f.write('README.md'); const base = f.commit('base');
  f.write(`${v5}app/page.tsx`); const head = f.commit('website');
  for (const input of [
    { base: 'a'.repeat(40), head, expected: head },
    { base: null, head, expected: head },
    { base, head: base, expected: base }
  ]) {
    const plan = inspectRepository({ root: f.root, ...input, env: {} });
    assert.deepEqual(plan.modules, moduleNames);
    assert.equal(plan.classification.reliable, false);
  }
  f.write('README.md', 'dirty\n');
  const dirty = inspectRepository({ root: f.root, base, head, expected: head, env: {} });
  assert.ok(dirty.classification.reasons.includes('tracked-working-tree-dirty'));
  assert.deepEqual(dirty.modules, moduleNames);
});

test('non-Git checkout and empty diff cannot authorize skipping', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'phoenix-ci-no-git-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(inspectRepository({ root, env: {} }).modules, moduleNames);
  assert.deepEqual(routeChanges([]).modules, moduleNames);
});

test('independent East and Digital World edits route to exactly one site', () => {
  for (const [file, expected] of [
    ['website/phoenix-east/src/app.ts', 'website/phoenix-east'],
    ['website/phoenix-digital-world/src/app.ts', 'website/phoenix-digital-world']
  ]) {
    const plan = route(file);
    assert.equal(plan.website_matrix_mode, 'active');
    assert.deepEqual(plan.website_matrix.site, [expected]);
  }
});

test('shared and unknown changes route every Website site', () => {
  for (const file of ['.github/ci/modules.json', 'unknown/runtime-interface.json']) {
    const plan = route(file);
    assert.deepEqual(plan.website_matrix.site, [
      'website/phoenix-nova-website-v5',
      'website/phoenix-east',
      'website/phoenix-digital-world'
    ]);
  }
});
