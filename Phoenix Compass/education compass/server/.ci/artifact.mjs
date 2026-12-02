#!/usr/bin/env node
// Same-workflow test artifacts only. Failed-job retries may reuse an explicitly
// identified earlier producer attempt from this run. Never a production input.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const BACKEND = 'Phoenix Compass/education compass/server';
export const BUILD_CONFIGURATION = Object.freeze({
  schema: 'phoenix-backend-ci-v2/1',
  commands: ['npm ci --ignore-scripts --no-audit --no-fund', 'npm run typecheck', 'npm run build', 'npm test'],
  outputs: ['node_modules', 'dist'],
  use: 'same-workflow-test-only',
  production_eligible: false,
});
export const COMPATIBILITY_POLICY = Object.freeze({
  version: 'linux-js-ts-text-v1',
  platform: 'linux',
  payload: 'utf8-text-only-without-native-extensions-or-signatures',
  image_version: 'may-differ-only-with-identical-os-release-runtime-abi-and-other-inputs',
});
const ARCHIVE = 'backend.tar';
const MANIFEST = 'manifest.json';
const SHA = /^[0-9a-f]{40}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const fail = (message) => { throw new Error(message); };
const stable = (value) => JSON.stringify(value);
export const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

// Build identity supports auditing repeated equivalent inputs across runs. Execution
// identity stays in manifest.inputs and is still compared in full before restore.
// Keep the whole tested tree and commit conservatively: backend tests may read
// repository-relative fixtures outside server/.ci or the backend subtree. This can
// undercount equivalent builds, but cannot conflate different tested source trees.
export function buildInputHash(value) {
  const fields = ['tested_sha', 'tested_tree_sha', 'backend_tree_sha',
    'lockfile_sha256', 'package_sha256', 'node', 'npm', 'os', 'arch',
    'runner_image_os', 'os_release', 'node_abi', 'compatibility_policy',
    'build_environment', 'build_configuration'];
  return hash(stable(Object.fromEntries(fields.map(key => {
    if (!Object.hasOwn(value, key) || value[key] === undefined) fail(`Missing build input: ${key}`);
    return [key, value[key]];
  }))));
}

function command(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', shell: false, timeout: 120000 });
  if (result.error || result.status !== 0) fail(`${command} ${args.join(' ')} failed: ${result.error?.message || result.stderr}`);
  return result.stdout.trim();
}
function requireEnv(env, key) {
  const value = env[key];
  if (!value || /[\r\n\0]/.test(value)) fail(`Missing or invalid ${key}`);
  return value;
}
function shaEnv(env, key) {
  const value = requireEnv(env, key);
  if (!SHA.test(value)) fail(`Invalid commit SHA: ${key}`);
  return value;
}
function digestEnv(env, key) {
  const value = requireEnv(env, key);
  if (!DIGEST.test(value)) fail(`Invalid expected digest: ${key}`);
  return value;
}
function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}
function fileHash(file) {
  const fd = fs.openSync(file, 'r');
  try { return fdHash(fd); } finally { fs.closeSync(fd); }
}
function fdHash(fd) {
  const h = crypto.createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  let offset = 0;
  for (;;) {
    const count = fs.readSync(fd, buffer, 0, buffer.length, offset);
    if (!count) break;
    h.update(buffer.subarray(0, count));
    offset += count;
  }
  return h.digest('hex');
}

// Only these machine-readable fields are relevant. Never source/eval this file
// as shell code, infer a distribution from ImageOS, or accept an environment override.
export function parseOsRelease(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^(ID|VERSION_ID)=(.*)$/.exec(line);
    if (!match) continue;
    if (Object.hasOwn(values, match[1])) fail('Duplicate OS release identity');
    let value = match[2];
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    if (!/^[a-z0-9._-]+$/.test(value)) fail('Invalid OS release identity');
    values[match[1]] = value;
  }
  if (!values.ID || !values.VERSION_ID) fail('Missing OS release ID or VERSION_ID');
  return { id: values.ID, version_id: values.VERSION_ID };
}

export function consumerWorkflow(env) {
  const workflow = env.CI_V2_FALLBACK_CONSUMER
    || requireEnv(env, 'GITHUB_WORKFLOW_REF').replace(/^.*\/(?=\.github\/workflows\/)/, '').split('@')[0];
  if (!/^\.github\/workflows\/[a-z0-9-]+\.yml$/.test(workflow)) fail('Invalid backend consumer workflow');
  return workflow;
}

export function inputs(repoRoot, env = process.env) {
  if (process.platform !== COMPATIBILITY_POLICY.platform) fail('Artifact compatibility policy requires Linux');
  const root = fs.realpathSync(repoRoot);
  const backend = path.join(root, BACKEND);
  const testedSha = command('git', ['rev-parse', 'HEAD'], root);
  if (!SHA.test(testedSha)) fail('Invalid actual tested SHA');
  const sourceSha = shaEnv(env, 'CI_V2_SOURCE_SHA');
  if (testedSha !== sourceSha) fail('Actual git HEAD differs from CI_V2_SOURCE_SHA');
  // Changed tracked source would invalidate the recorded tree and build input hash.
  command('git', ['diff', '--exit-code', '--quiet', 'HEAD', '--'], root);
  const dirty = command('git', ['ls-files', '--others', '--exclude-standard', '--', BACKEND], root);
  if (dirty) fail('Untracked backend build inputs; commit or remove them before packing');
  const runId = requireEnv(env, 'GITHUB_RUN_ID');
  const attempt = requireEnv(env, 'GITHUB_RUN_ATTEMPT');
  if (!/^\d+$/.test(runId) || !/^[1-9]\d*$/.test(attempt)) fail('Invalid workflow run identity');
  return {
    repository: requireEnv(env, 'GITHUB_REPOSITORY'),
    workflow: requireEnv(env, 'GITHUB_WORKFLOW'),
    workflow_ref: requireEnv(env, 'GITHUB_WORKFLOW_REF'),
    consumer_workflow: consumerWorkflow(env),
    github_ref: requireEnv(env, 'GITHUB_REF'),
    event: requireEnv(env, 'GITHUB_EVENT_NAME'),
    run_id: runId,
    run_attempt: attempt,
    source_sha: sourceSha,
    head_sha: shaEnv(env, 'CI_V2_HEAD_SHA'),
    base_sha: shaEnv(env, 'CI_V2_BASE_SHA'),
    merge_sha: shaEnv(env, 'CI_V2_MERGE_SHA'),
    tested_sha: testedSha,
    tested_tree_sha: command('git', ['rev-parse', 'HEAD^{tree}'], root),
    backend_tree_sha: command('git', ['rev-parse', `HEAD:${BACKEND}`], root),
    lockfile_sha256: fileHash(path.join(backend, 'package-lock.json')),
    package_sha256: fileHash(path.join(backend, 'package.json')),
    node: process.version,
    npm: command('npm', ['--version'], root),
    os: process.platform,
    arch: process.arch,
    os_release: parseOsRelease(fs.readFileSync('/etc/os-release', 'utf8')),
    node_abi: Object.fromEntries(['modules', 'v8', 'openssl', 'uv'].map(key => {
      const value = process.versions[key];
      if (!value) fail(`Missing Node ABI component: ${key}`);
      return [key, value];
    })),
    compatibility_policy: COMPATIBILITY_POLICY,
    runner_image_os: requireEnv(env, 'ImageOS'),
    runner_image_version: requireEnv(env, 'ImageVersion'),
    build_environment: Object.fromEntries(['NODE_ENV', 'NODE_OPTIONS', 'NPM_CONFIG_OMIT', 'NPM_CONFIG_PRODUCTION', 'NPM_CONFIG_ARCH', 'NPM_CONFIG_PLATFORM'].map(k => [k, env[k] || ''])),
    build_configuration: BUILD_CONFIGURATION,
  };
}

function artifactDirectory(repoRoot, env, create) {
  const directory = path.resolve(requireEnv(env, 'CI_V2_ARTIFACT_DIR'));
  if (inside(path.join(fs.realpathSync(repoRoot), BACKEND), directory)) fail('Artifact directory must be outside backend inputs');
  if (create) fs.mkdirSync(directory, { recursive: true });
  if (!fs.lstatSync(directory).isDirectory() || fs.lstatSync(directory).isSymbolicLink()) fail('Artifact directory must be a real directory');
  return directory;
}
function checkSourceTree(backend) {
  const visit = (absolute) => {
    const stat = fs.lstatSync(absolute);
    if (stat.isSymbolicLink()) {
      const target = fs.realpathSync(absolute);
      if (!BUILD_CONFIGURATION.outputs.some(p => inside(path.join(backend, p), target))) fail('Source symlink escapes artifact roots');
    } else if (stat.isDirectory()) {
      for (const name of fs.readdirSync(absolute)) visit(path.join(absolute, name));
    } else if (!stat.isFile()) fail('Unsupported source object in test artifact');
  };
  for (const name of BUILD_CONFIGURATION.outputs) {
    const absolute = path.join(backend, name);
    if (!fs.lstatSync(absolute).isDirectory() || fs.lstatSync(absolute).isSymbolicLink()) fail(`Missing real ${name} directory`);
    visit(absolute);
  }
}

function tarString(buffer) {
  const end = buffer.indexOf(0);
  return buffer.subarray(0, end < 0 ? buffer.length : end).toString('utf8');
}
function octal(buffer) {
  const text = tarString(buffer).trim();
  if (!/^[0-7]*$/.test(text)) fail('Unsupported tar numeric field');
  const value = parseInt(text || '0', 8);
  if (!Number.isSafeInteger(value)) fail('Oversized tar number');
  return value;
}
function safeName(name, directory = false) {
  if (directory) name = name.replace(/\/+$/, '');
  if (!name || /[\x00-\x1f\x7f\\]/.test(name) || name.startsWith('/') || /^[A-Za-z]:/.test(name)) fail('Unsafe archive path');
  const parts = name.split('/');
  if (parts.some(p => !p || p === '.' || p === '..') || !BUILD_CONFIGURATION.outputs.includes(parts[0])) fail('Archive path escapes allowed roots');
  return name;
}
function safeLink(entry) {
  const base = path.posix.dirname(entry.name).split('/');
  const parts = entry.link.split('/');
  // npm .bin links use leading ../ segments. Restrict traversal to that form so
  // link/../file cannot depend on an unrelated existing directory or symlink.
  while (parts[0] === '.' || parts[0] === '..') {
    if (parts.shift() === '..') {
      if (base.length <= 1) fail('Symlink escapes its artifact root');
      base.pop();
    }
  }
  if (!parts.length || parts.some(p => !p || p === '.' || p === '..')) fail('Ambiguous symlink traversal');
  return safeName([...base, ...parts].join('/'));
}
function paxFields(buffer) {
  const result = {};
  let cursor = 0;
  while (cursor < buffer.length) {
    const space = buffer.indexOf(32, cursor);
    if (space < 0) fail('Invalid PAX record');
    const digits = buffer.subarray(cursor, space).toString('ascii');
    if (!/^[1-9]\d*$/.test(digits)) fail('Invalid PAX record length');
    const length = Number(digits);
    if (!Number.isSafeInteger(length) || cursor + length > buffer.length || length <= space - cursor + 2 || buffer[cursor + length - 1] !== 10) fail('Invalid PAX length');
    const record = buffer.subarray(space + 1, cursor + length - 1).toString('utf8');
    const equals = record.indexOf('=');
    if (equals <= 0) fail('Invalid PAX property');
    const key = record.slice(0, equals);
    if (!['path', 'linkpath', 'mtime', 'atime', 'ctime'].includes(key) || Object.hasOwn(result, key)) fail('Unsupported PAX property');
    result[key] = record.slice(equals + 1);
    cursor += length;
  }
  return result;
}

function checkTextPayload(fd, entry) {
  // The image-patch exception applies to text payloads only. Check every file,
  // including non-executable and extensionless files, on both pack and restore.
  // Native additions fail closed even when the two ImageVersion values match.
  if (/\.(?:node|so(?:\.[0-9]+)*|dll|dylib|a|o|obj|lib|exe|wasm)$/i.test(entry.name)) fail(`Native artifact extension forbidden: ${entry.name}`);
  if (entry.type !== '0') return;
  const prefix = Buffer.alloc(Math.min(entry.size, 64));
  if (fs.readSync(fd, prefix, 0, prefix.length, entry.offset) !== prefix.length) fail('Truncated artifact payload');
  const magic = prefix.subarray(0, 4).toString('hex');
  const nativeMagic = new Set([
    '7f454c46', // ELF: executable, shared library or relocatable object.
    'feedface', 'cefaedfe', 'feedfacf', 'cffaedfe', // Mach-O, both byte orders.
    'cafebabe', 'bebafeca', 'cafebabf', 'bfbafeca', // Universal/fat Mach-O.
    '0061736d', // Compiled WebAssembly is outside this text-only policy.
  ]);
  if (nativeMagic.has(magic) || prefix.subarray(0, 2).toString('ascii') === 'MZ' ||
      prefix.subarray(0, 4).equals(Buffer.from('PE\0\0', 'binary')) ||
      ['!<arch>\n', '!<thin>\n'].includes(prefix.subarray(0, 8).toString('ascii'))) {
    fail(`Native artifact signature forbidden: ${entry.name}`);
  }
  // A text-only bound also refuses renamed/compressed native assets or other
  // binary formats rather than relying solely on a filename/magic allowlist.
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const buffer = Buffer.alloc(Math.min(entry.size, 1024 * 1024));
  let position = 0;
  while (position < entry.size) {
    const length = Math.min(buffer.length, entry.size - position);
    if (fs.readSync(fd, buffer, 0, length, entry.offset + position) !== length) fail('Truncated artifact payload');
    const bytes = buffer.subarray(0, length);
    if (bytes.includes(0)) fail(`Non-text artifact payload forbidden: ${entry.name}`);
    try { decoder.decode(bytes, { stream: true }); }
    catch { fail(`Non-UTF8 artifact payload forbidden: ${entry.name}`); }
    position += length;
  }
  try { decoder.decode(); }
  catch { fail(`Non-UTF8 artifact payload forbidden: ${entry.name}`); }
}

// Parse the complete tar before writing anything. Only files, directories and bounded
// relative symlinks are allowed. Devices, hardlinks, sparse files and global PAX fail.
export function inspectTar(fd) {
  const size = fs.fstatSync(fd).size;
  if (size % 512 !== 0) fail('Truncated tar archive');
  const records = [];
  const names = new Map();
  let offset = 0;
  let pax = null;
  let terminated = false;
  while (offset + 512 <= size) {
    const header = Buffer.alloc(512);
    if (fs.readSync(fd, header, 0, 512, offset) !== 512) fail('Truncated tar header');
    if (header.every(b => b === 0)) {
      if (pax || offset + 1024 > size) fail('Invalid tar termination');
      const rest = Buffer.alloc(512);
      for (let tail = offset; tail < size; tail += 512) {
        fs.readSync(fd, rest, 0, 512, tail);
        if (!rest.every(b => b === 0)) fail('Data after tar termination');
      }
      terminated = true;
      break;
    }
    const check = octal(header.subarray(148, 156));
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : header[i];
    if (sum !== check) fail('Tar header checksum mismatch');
    if (tarString(header.subarray(257, 263)) !== 'ustar') fail('Unsupported tar format');
    const length = octal(header.subarray(124, 136));
    const dataOffset = offset + 512;
    const next = dataOffset + Math.ceil(length / 512) * 512;
    if (next > size) fail('Truncated tar payload');
    const type = String.fromCharCode(header[156] || 48);
    if (type === 'x') {
      if (pax || length > 1024 * 1024) fail('Invalid extended header');
      const bytes = Buffer.alloc(length);
      fs.readSync(fd, bytes, 0, length, dataOffset);
      pax = paxFields(bytes);
    } else {
      if (!['0', '2', '5'].includes(type)) fail('Unsupported tar entry type');
      if (type !== '0' && length !== 0) fail('Unexpected non-file payload');
      const prefix = tarString(header.subarray(345, 500));
      const rawName = pax?.path || (prefix ? `${prefix}/` : '') + tarString(header.subarray(0, 100));
      const name = safeName(rawName, type === '5');
      if (names.has(name)) fail('Duplicate tar entry');
      const entry = { name, type, size: length, offset: dataOffset, mode: octal(header.subarray(100, 108)) & 0o777, link: pax?.linkpath || tarString(header.subarray(157, 257)) };
      if (type === '2' && (!entry.link || /[\x00-\x1f\x7f\\]/.test(entry.link) || path.posix.isAbsolute(entry.link) || /^[A-Za-z]:/.test(entry.link))) fail('Unsafe symlink target');
      records.push(entry);
      names.set(name, entry);
      pax = null;
    }
    offset = next;
  }
  if (!terminated) fail('Tar end marker missing');
  for (const root of BUILD_CONFIGURATION.outputs) if (names.get(root)?.type !== '5') fail('Artifact root directory missing');
  for (const entry of records) {
    if (entry.type !== '5') checkTextPayload(fd, entry);
    const ancestors = entry.name.split('/');
    ancestors.pop();
    while (ancestors.length) {
      if (names.get(ancestors.join('/'))?.type !== '5') fail('Archive entry has missing or non-directory ancestor');
      ancestors.pop();
    }
    if (entry.type === '2') {
      let target = safeLink(entry);
      const seen = new Set([entry.name]);
      for (;;) {
        safeName(target);
        const components = target.split('/');
        let redirected = false;
        for (let i = 1; i <= components.length; i++) {
          const prefix = components.slice(0, i).join('/');
          const node = names.get(prefix);
          if (!node) fail('Dangling archive symlink');
          if (node.type === '2') {
            if (seen.has(prefix)) fail('Archive symlink cycle');
            seen.add(prefix);
            target = path.posix.join(safeLink(node), ...components.slice(i));
            redirected = true;
            break;
          }
          if (i < components.length && node.type !== '5') fail('Symlink target traverses non-directory');
        }
        if (!redirected) break;
      }
    }
  }
  return records;
}

export function pack(repoRoot, env = process.env) {
  const current = inputs(repoRoot, env);
  const dir = artifactDirectory(repoRoot, env, true);
  const archive = path.join(dir, ARCHIVE);
  const manifestPath = path.join(dir, MANIFEST);
  if (fs.existsSync(archive) || fs.existsSync(manifestPath)) fail('Refusing to overwrite existing artifact');
  const backend = path.join(repoRoot, BACKEND);
  checkSourceTree(backend);
  command('tar', ['--format=posix', '--hard-dereference', '--sort=name', '-cf', archive, '-C', backend, ...BUILD_CONFIGURATION.outputs], repoRoot);
  const fd = fs.openSync(archive, 'r');
  try { inspectTar(fd); } finally { fs.closeSync(fd); }
  assert.deepEqual(inputs(repoRoot, env), current, 'Build inputs changed while packing');
  const archiveSha = fileHash(archive);
  const inputHash = buildInputHash(current);
  const manifest = { schema: 1, purpose: 'same-workflow-test-only', production_eligible: false, inputs: current, build_input_hash: inputHash, archive: { name: ARCHIVE, sha256: archiveSha, bytes: fs.statSync(archive).size } };
  const manifestBytes = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(manifestPath, manifestBytes, { flag: 'wx', mode: 0o600 });
  const consumer = current.consumer_workflow.slice('.github/workflows/'.length, -'.yml'.length);
  const outputs = { archive_sha256: archiveSha, manifest_sha256: hash(manifestBytes), build_input_hash: inputHash, producer_attempt: current.run_attempt,
    artifact_name: `ci-v2-backend-${current.run_id}-${current.run_attempt}-${consumer}` };
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, Object.entries(outputs).map(([k, v]) => `${k}=${v}\n`).join(''));
  return outputs;
}

function verified(repoRoot, env) {
  const expectedManifest = digestEnv(env, 'CI_V2_EXPECTED_MANIFEST_SHA256');
  const expectedArchive = digestEnv(env, 'CI_V2_EXPECTED_ARCHIVE_SHA256');
  const dir = artifactDirectory(repoRoot, env, false);
  const manifestPath = path.join(dir, MANIFEST);
  const archivePath = path.join(dir, ARCHIVE);
  for (const file of [manifestPath, archivePath]) if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) fail('Artifact files must be regular files');
  if (fs.statSync(manifestPath).size > 1024 * 1024) fail('Oversized manifest');
  const bytes = fs.readFileSync(manifestPath);
  if (hash(bytes) !== expectedManifest) fail('Manifest digest mismatch');
  const manifest = JSON.parse(bytes);
  if (manifest.schema !== 1 || manifest.purpose !== 'same-workflow-test-only' || manifest.production_eligible !== false || manifest.archive?.name !== ARCHIVE) fail('Unexpected artifact schema or purpose');
  const current = inputs(repoRoot, env);
  const producerAttempt = requireEnv(env, 'CI_V2_PRODUCER_ATTEMPT');
  if (!/^[1-9]\d*$/.test(producerAttempt) || !Number.isSafeInteger(Number(producerAttempt)) || Number(producerAttempt) > Number(current.run_attempt)) fail('Invalid or future producer attempt');
  // Successful producer jobs are not rerun by "rerun failed jobs". The original
  // needs outputs identify their exact attempt and digests; only that explicit
  // earlier producer is accepted. ImageVersion is retained as provenance but its
  // patch may vary under the fixed Linux text-only compatibility policy. Actual
  // OS distribution/release, ImageOS, Node/npm/ABI and all remaining fields must
  // still match. Full archive text/native checks below are mandatory even when
  // both image versions happen to be identical.
  const producerImageVersion = manifest.inputs?.runner_image_version;
  if (typeof producerImageVersion !== 'string' || !producerImageVersion || /[\r\n\0]/.test(producerImageVersion)) fail('Missing or invalid producer ImageVersion');
  const expectedInputs = { ...current, run_attempt: producerAttempt, runner_image_version: producerImageVersion };
  assert.deepEqual(manifest.inputs, expectedInputs, 'Artifact input provenance mismatch');
  if (manifest.build_input_hash !== buildInputHash(expectedInputs)) fail('Build input hash mismatch');
  if (manifest.archive.sha256 !== expectedArchive) fail('Expected archive digest differs from manifest');
  const fd = fs.openSync(archivePath, 'r');
  try {
    if (fs.fstatSync(fd).size !== manifest.archive.bytes || fdHash(fd) !== expectedArchive) fail('Archive digest or size mismatch');
    return { fd, manifest, entries: inspectTar(fd), expectedArchive, consumerAttempt: current.run_attempt, producerAttempt,
      compatibility: { policy: COMPATIBILITY_POLICY.version, producer_image_version: producerImageVersion, consumer_image_version: current.runner_image_version,
        image_version_difference_accepted: producerImageVersion !== current.runner_image_version, os_release: current.os_release, node_abi: current.node_abi, payload: COMPATIBILITY_POLICY.payload } };
  } catch (error) { fs.closeSync(fd); throw error; }
}
export function verify(repoRoot, env = process.env) {
  const value = verified(repoRoot, env);
  fs.closeSync(value.fd);
  return { verified: true, build_input_hash: value.manifest.build_input_hash, entries: value.entries.length, producer_attempt: value.producerAttempt, consumer_attempt: value.consumerAttempt, compatibility: value.compatibility, production_eligible: false };
}
export function restore(repoRoot, env = process.env) {
  const backend = path.join(repoRoot, BACKEND);
  for (const name of BUILD_CONFIGURATION.outputs) if (fs.existsSync(path.join(backend, name)) || fs.lstatSync(path.join(backend, name), { throwIfNoEntry: false })) fail('Restore destination must not already exist');
  const value = verified(repoRoot, env);
  const stage = fs.mkdtempSync(path.join(backend, '.ci-v2-restore-'));
  const installed = [];
  try {
    for (const entry of value.entries.filter(e => e.type === '5').sort((a, b) => a.name.length - b.name.length)) fs.mkdirSync(path.join(stage, entry.name), { mode: entry.mode | 0o700 });
    const buffer = Buffer.alloc(1024 * 1024);
    for (const entry of value.entries.filter(e => e.type === '0')) {
      const fd = fs.openSync(path.join(stage, entry.name), 'wx', entry.mode);
      try {
        let position = 0;
        while (position < entry.size) {
          const count = fs.readSync(value.fd, buffer, 0, Math.min(buffer.length, entry.size - position), entry.offset + position);
          if (!count) fail('Archive changed while restoring');
          fs.writeSync(fd, buffer, 0, count);
          position += count;
        }
        fs.fchmodSync(fd, entry.mode);
      } finally { fs.closeSync(fd); }
    }
    for (const entry of value.entries.filter(e => e.type === '2')) fs.symlinkSync(entry.link, path.join(stage, entry.name));
    for (const entry of value.entries.filter(e => e.type === '5')) fs.chmodSync(path.join(stage, entry.name), entry.mode | 0o700);
    if (fdHash(value.fd) !== value.expectedArchive) fail('Archive changed during restore');
    for (const name of BUILD_CONFIGURATION.outputs) {
      if (fs.lstatSync(path.join(backend, name), { throwIfNoEntry: false })) fail('Restore destination appeared concurrently');
      fs.renameSync(path.join(stage, name), path.join(backend, name));
      installed.push(name);
    }
    return { restored: true, build_input_hash: value.manifest.build_input_hash, entries: value.entries.length, producer_attempt: value.producerAttempt, consumer_attempt: value.consumerAttempt, compatibility: value.compatibility, production_eligible: false };
  } catch (error) {
    for (const name of installed) fs.rmSync(path.join(backend, name), { recursive: true, force: true });
    throw error;
  } finally {
    fs.closeSync(value.fd);
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const operation = { pack, verify, restore }[process.argv[2]];
    if (!operation || process.argv.length > 4) fail('Usage: node artifact.mjs pack|verify|restore [repository-root]');
    const root = process.argv[3] || command('git', ['rev-parse', '--show-toplevel'], process.cwd());
    process.stdout.write(`${JSON.stringify(operation(root))}\n`);
  } catch (error) { process.stderr.write(`CI artifact rejected: ${error.message}\n`); process.exitCode = 1; }
}
