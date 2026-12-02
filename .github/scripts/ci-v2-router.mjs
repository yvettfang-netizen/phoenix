import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const policy = JSON.parse(readFileSync(new URL('../ci/modules.json', import.meta.url), 'utf8'));
export const moduleNames = Object.keys(policy.modules).sort();
const SHA = /^[a-f0-9]{40}$/;
const website = 'website/phoenix-nova-website-v5/';
// These reason classes already fan out through the existing pull_request path
// filters. Other FULL_FALLBACK causes must be consumed by the Canonical entry.
const STATIC_FULL_FANOUT_REASONS = new Set([
  'ci-or-governance-change',
  'repository-shared-configuration'
]);
const workflowDirectory = new URL('../workflows/', import.meta.url);
const fallbackWorkflowNames = readdirSync(workflowDirectory)
  .filter(name => name.endsWith('.yml') && name !== 'canonical-0035-premerge.yml').sort();

function workflowGlob(pattern) {
  if (/[!{}\[\]]/.test(pattern)) throw new Error(`Unsupported PR path pattern: ${pattern}`);
  let source = '^';
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index];
    if (char === '*' && pattern[index + 1] === '*') {
      if (pattern[index + 2] === '/') { source += '(?:.*/)?'; index += 2; }
      else { source += '.*'; index++; }
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else source += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
  }
  return new RegExp(`${source}$`);
}

function directPrPaths(workflow) {
  const source = readFileSync(new URL(workflow, workflowDirectory), 'utf8');
  const block = source.match(/^  pull_request:\s*\r?\n([\s\S]*?)(?=^  [A-Za-z0-9_-]+:|^[A-Za-z]|$(?![\s\S]))/m)?.[1];
  if (block === undefined) throw new Error(`Missing pull_request entry: ${workflow}`);
  if (/^    paths-ignore:/m.test(block)) throw new Error(`Unsupported paths-ignore: ${workflow}`);
  if (!/^    paths:/m.test(block)) return null;
  const patterns = [];
  let inPaths = false;
  for (const line of block.split(/\r?\n/)) {
    if (/^    paths:\s*$/.test(line)) { inPaths = true; continue; }
    if (!inPaths) continue;
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const item = line.match(/^      - (.+?)\s*$/)?.[1];
    if (!item) break;
    const quote = item[0];
    const pattern = (quote === '"' || quote === "'") && item.endsWith(quote) ? item.slice(1, -1) : item;
    patterns.push(workflowGlob(pattern));
  }
  if (!patterns.length) throw new Error(`Missing PR path filters: ${workflow}`);
  return patterns;
}

const directWorkflowPaths = new Map(fallbackWorkflowNames.map(name => [name, directPrPaths(name)]));

export function fallbackWorkflowsForChanges(changes) {
  const changedPaths = changes.flatMap(change => /^[RC]/.test(change.status) ? change.paths.slice(-1) : change.paths);
  return fallbackWorkflowNames.filter(workflow => {
    const patterns = directWorkflowPaths.get(workflow);
    // The unfiltered Website entry is deliberately route-only during fallback.
    if (patterns === null) return true;
    return !changedPaths.some(file => patterns.some(pattern => pattern.test(file)));
  });
}

export function requiresWorkflowFallback(plan) {
  return plan?.classification?.kind === 'FULL_FALLBACK'
    && Array.isArray(plan.classification.reasons)
    // A shared CI/configuration change already wakes every filtered PR
    // workflow. Do not call all of them a second time for a mixed diff.
    && !plan.classification.reasons.some(reason => STATIC_FULL_FANOUT_REASONS.has(reason));
}

export function planDigest(plan) {
  const { routing_digest: _ignored, ...body } = plan;
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

export function dependencyClosure(seeds) {
  const selected = new Set(seeds);
  for (const item of selected) {
    if (!Object.hasOwn(policy.modules, item)) throw new Error(`Unknown module: ${item}`);
    for (const consumer of policy.modules[item]) selected.add(consumer);
  }
  return [...selected].sort();
}

// Git -z emits status\0path\0 or status\0old\0new\0. Never split filenames on whitespace.
export function parseNameStatus(buffer) {
  const text = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : buffer;
  if (!text) return [];
  if (typeof text !== 'string' || !text.endsWith('\0')) throw new Error('Truncated Git name-status stream');
  const fields = text.slice(0, -1).split('\0');
  const changes = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++];
    if (!/^(?:[AMDTUXB]|[RC]\d{1,3})$/.test(status)) throw new Error(`Unsupported Git status: ${status}`);
    const count = /^[RC]/.test(status) ? 2 : 1;
    const paths = fields.slice(index, index + count);
    if (paths.length !== count || paths.some(value => !value)) throw new Error('Missing Git path');
    index += count;
    changes.push({ status, paths });
  }
  return changes;
}

function classifyPath(file) {
  if (typeof file !== 'string' || !file || file.includes('\0') || file.startsWith('/') || file.split('/').includes('..')) {
    return { full: true, reason: 'invalid-path' };
  }
  if (file.startsWith('.github/')) return { full: true, reason: 'ci-or-governance-change' };
  if (/^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|tsconfig.*\.json|\.nvmrc|\.node-version|\.npmrc|\.gitleaks.*|Dockerfile|Makefile)$/.test(file)) {
    return { full: true, reason: 'repository-shared-configuration' };
  }
  if ((policy.safe_documentation_files.includes(file) || policy.safe_documentation_prefixes.some(prefix => file.startsWith(prefix))) && /\.(?:md|txt)$/.test(file)) {
    return { modules: [], reason: 'allowlisted-non-runtime-documentation' };
  }
  for (const [module, prefix] of Object.entries(policy.sites)) {
    if (module !== 'website_v5' && file.startsWith(`${prefix}/`)) return { modules: [module], reason: 'site-local-source' };
  }
  if (file.startsWith(website)) {
    const relative = file.slice(website.length);
    // Prefix rules cover known route/library/component/test families; every other V5 file fans out.
    const scoped = [
      ['education_compass', /(?:^|\/)(?:education(?:[-/])|free-education(?:[-/]))/],
      ['identity', /(?:^|\/)identity(?:[-/])/],
      ['health', /(?:^|\/)health(?:[-/])/],
      ['wealth', /(?:^|\/)wealth(?:[-/])/],
      ['corporate_crm', /(?:^|\/)(?:website-consultation|staff-|consultation\/)/],
      ['service_project', /(?:^|\/)(?:service-workbench|family-service|my-services(?:\/|\.)?)/],
      ['nova_hall', /(?:^|\/)(?:academy(?:[-/])|learning(?:[-/])|family-learning)/],
      ['family_os', /(?:^|\/)(?:family(?:[-/])|customer-|canonical-)/]
    ];
    // Test harnesses/build scripts and all auth/session/permission/shared runtime paths fan out.
    if (/^(?:scripts\/|worker\/|package|tsconfig|vite|next|types\/)|(?:auth|session|permission|privacy)/.test(relative)) {
      return { modules: policy.website_shared_consumers, reason: 'shared-website-runtime-or-security' };
    }
    const matches = scoped.filter(([, regex]) => regex.test(relative)).map(([module]) => module);
    return { modules: matches.length ? ['website_v5', ...matches] : policy.website_shared_consumers,
      reason: matches.length ? 'known-website-domain' : 'conservative-shared-website' };
  }
  if (file.startsWith('Phoenix Compass/education compass/server/') || file.startsWith('Phoenix Compass/education compass/scripts/')) {
    return { modules: ['education_backend'], reason: 'shared-backend-or-test-harness' };
  }
  if (file.startsWith('Phoenix Compass/education compass/ops/')) return { modules: ['operations'], reason: 'backend-operations' };
  if (file.startsWith('Phoenix Compass/education compass/')) return { modules: ['education_compass'], reason: 'education-client-and-models' };
  if (file.startsWith('Phoenix Compass/Identity Compass/')) return { modules: ['identity'], reason: 'identity-source' };
  if (file.startsWith('Phoenix Compass/Wealth Compass/')) return { modules: ['wealth'], reason: 'wealth-source' };
  if (file.startsWith('Phoenix Family OS/')) return { modules: ['family_os'], reason: 'family-source' };
  if (file.startsWith('askwise/')) return { modules: ['askwise'], reason: 'askwise-teaching-consumer' };
  if (file.startsWith('feishu/')) return { modules: ['feishu'], reason: 'feishu-integration' };
  if (file.startsWith('ops/')) return { modules: ['operations'], reason: 'operations-and-monitoring' };
  if (file.startsWith('database/canonical/forward-candidates/website-consultation/')) {
    return { modules: ['corporate_crm'], reason: 'canonical-crm-candidate' };
  }
  if (file.startsWith('database/canonical/forward-candidates/service-workbench/') || /^database\/canonical\/verification\/(?:p1|v0038|v0039)\//.test(file)) {
    return { modules: ['service_project', 'corporate_crm'], reason: 'service-and-crm-integration' };
  }
  if (/^database\/canonical\/(?:forward-candidates|verification)\/academic-studio/.test(file)) {
    return { modules: ['nova_hall', 'askwise'], reason: 'academic-candidate-and-independent-suites' };
  }
  if (/^database\/canonical\/(?:forward-candidates|verification)\/education-assessment/.test(file)) {
    return { modules: ['education_compass', 'corporate_crm'], reason: 'education-candidate-consumed-by-crm' };
  }
  if (file.startsWith('database/') || file.startsWith('docs/database/')) return { modules: ['canonical'], reason: 'database-or-governed-evidence' };
  // Architecture decisions, new paths and cross-repository contracts are never presumed harmless.
  return { full: true, reason: 'unclassified-path' };
}

export function routeChanges(changes, context = {}) {
  const reasons = [];
  const selected = new Set();
  const fallback = [...(context.errors ?? [])];
  for (const change of changes) {
    if (!change || typeof change.status !== 'string' || !Array.isArray(change.paths) || !change.paths.length) {
      fallback.push('malformed-change-record'); continue;
    }
    if (change.paths.length !== (/^[RC]/.test(change.status) ? 2 : 1)) fallback.push('invalid-change-path-count');
    if (!/^(?:[AMD]|R\d{1,3}|C\d{1,3})$/.test(change.status)) fallback.push(`conservative-status:${change.status}`);
    for (const file of change.paths) {
      const decision = classifyPath(file);
      reasons.push({ path: file, status: change.status, reason: decision.reason, modules: decision.modules ?? moduleNames });
      if (decision.full) fallback.push(decision.reason);
      else for (const module of decision.modules) selected.add(module);
    }
  }
  if (!changes.length) fallback.push('empty-or-unavailable-diff');
  const full = fallback.length > 0;
  const modules = full ? moduleNames : dependencyClosure([...selected]);
  const plan = {
    schema_version: 1,
    mode: 'shadow',
    website_matrix_mode: 'active',
    activation: policy.activation,
    may_skip_existing_checks: false,
    base_sha: context.base_sha ?? null,
    source_head_sha: context.source_head_sha ?? null,
    merge_base_sha: context.merge_base_sha ?? null,
    expected_sha: context.expected_sha ?? null,
    tested_sha: context.tested_sha ?? null,
    merge_sha: context.source_mode === 'merge' ? context.tested_sha : null,
    source_mode: context.source_mode ?? 'unknown',
    run_id: context.run_id ?? null,
    run_attempt: context.run_attempt ?? null,
    classification: {
      reliable: !full,
      kind: full ? 'FULL_FALLBACK' : modules.length ? 'AFFECTED' : 'DOCS_ONLY',
      reasons: [...new Set(fallback)].sort()
    },
    requires_workflow_fallback: false,
    fallback_workflows: [],
    changed_files: changes,
    reasons,
    modules,
    domain_flags: Object.fromEntries(moduleNames.map(module => [module, modules.includes(module)])),
    website_matrix: { site: Object.entries(policy.sites).filter(([module]) => modules.includes(module)).map(([, site]) => site) },
    fast_gate_required: true,
    required_legacy_contexts: policy.required_legacy_contexts
  };
  plan.requires_workflow_fallback = requiresWorkflowFallback(plan);
  plan.fallback_workflows = plan.requires_workflow_fallback ? fallbackWorkflowsForChanges(changes) : [];
  plan.routing_digest = planDigest(plan);
  return plan;
}

function git(root, args, encoding = 'utf8') {
  const result = spawnSync('git', ['-C', root, ...args], { encoding, shell: false, maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`git ${args[0]} unavailable`);
  return result.stdout;
}

export function inspectRepository({ root = process.cwd(), base, head, expected, event = {}, env = process.env } = {}) {
  const pr = event.pull_request;
  const context = {
    base_sha: base ?? pr?.base?.sha ?? null,
    source_head_sha: head ?? pr?.head?.sha ?? null,
    expected_sha: expected ?? env.GITHUB_SHA ?? null,
    run_id: env.GITHUB_RUN_ID ?? null,
    run_attempt: env.GITHUB_RUN_ATTEMPT ?? null,
    errors: []
  };
  const changes = [];
  try {
    context.tested_sha = git(root, ['rev-parse', 'HEAD']).trim();
    if (!SHA.test(context.tested_sha)) throw new Error('invalid-tested-sha');
    if (![context.base_sha, context.source_head_sha].every(value => typeof value === 'string' && SHA.test(value))) throw new Error('missing-or-invalid-base-head');
    if (context.expected_sha !== null && !SHA.test(context.expected_sha)) throw new Error('invalid-expected-sha');
    if (context.expected_sha && context.tested_sha !== context.expected_sha && context.tested_sha !== context.source_head_sha) throw new Error('checkout-sha-mismatch');
    if (!context.expected_sha && context.tested_sha !== context.source_head_sha) throw new Error('unverified-merge-sha');
    context.source_mode = context.tested_sha === context.source_head_sha ? 'head' : 'merge';
    for (const sha of [context.base_sha, context.source_head_sha]) git(root, ['cat-file', '-e', `${sha}^{commit}`]);
    context.merge_base_sha = git(root, ['merge-base', context.base_sha, context.source_head_sha]).trim();
    changes.push(...parseNameStatus(git(root, ['diff', '--name-status', '-z', '-M', context.merge_base_sha, context.source_head_sha, '--'], null)));
    if (context.source_mode === 'merge') {
      changes.push(...parseNameStatus(git(root, ['diff', '--name-status', '-z', '-M', context.base_sha, context.tested_sha, '--'], null)));
    }
    if (git(root, ['status', '--porcelain', '--untracked-files=no']).trim()) context.errors.push('tracked-working-tree-dirty');
  } catch (error) {
    context.errors.push(error.message);
  }
  const unique = [...new Map(changes.map(change => [JSON.stringify(change), change])).values()];
  return routeChanges(unique, context);
}

function main(args) {
  const options = {};
  const allowed = new Set(['root', 'base', 'head', 'expected', 'event-path', 'output']);
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2);
    if (!args[i].startsWith('--') || !allowed.has(key) || !args[i + 1]) throw new Error(`Unsupported option: ${args[i]}`);
    options[key] = args[i + 1];
  }
  const eventPath = options['event-path'] ?? process.env.GITHUB_EVENT_PATH;
  let event = {};
  let eventError;
  if (eventPath) {
    try { event = JSON.parse(readFileSync(eventPath, 'utf8')); } catch { eventError = 'event-file-unreadable'; }
  }
  const plan = eventError ? routeChanges([], { errors: [eventError] }) : inspectRepository({ ...options, event });
  const output = `${JSON.stringify(plan, null, 2)}\n`;
  if (options.output) writeFileSync(options.output, output);
  else process.stdout.write(output);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify(plan.website_matrix)}\nhas_sites=${plan.website_matrix.site.length > 0}\nmode=shadow\nwebsite_matrix_mode=active\nrequires_workflow_fallback=${plan.requires_workflow_fallback}\nfallback_workflows=${JSON.stringify(plan.fallback_workflows)}\nrouting_digest=${plan.routing_digest}\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
