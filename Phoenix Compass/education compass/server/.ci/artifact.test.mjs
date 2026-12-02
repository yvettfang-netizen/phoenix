import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { BACKEND, COMPATIBILITY_POLICY, buildInputHash, pack, parseOsRelease, restore, verify, hash } from './artifact.mjs';

function run(cwd, command, args) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'phoenix-artifact-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'repo');
  const backend = path.join(root, BACKEND);
  const artifact = path.join(temp, 'artifact');
  fs.mkdirSync(backend, { recursive: true });
  fs.writeFileSync(path.join(root, '.gitignore'), 'node_modules/\ndist/\n.ci-v2-restore-*/\n');
  fs.writeFileSync(path.join(backend, 'package.json'), '{"name":"artifact-test","private":true}\n');
  fs.writeFileSync(path.join(backend, 'package-lock.json'), '{"name":"artifact-test","lockfileVersion":3}\n');
  fs.writeFileSync(path.join(backend, 'source.ts'), 'export const answer = 42;\n');
  run(root, 'git', ['init', '-q']);
  run(root, 'git', ['add', '.']);
  run(root, 'git', ['-c', 'user.name=CI Test', '-c', 'user.email=ci@example.invalid', 'commit', '-qm', 'artifact fixture']);
  const sha = run(root, 'git', ['rev-parse', 'HEAD']);
  fs.mkdirSync(path.join(backend, 'node_modules/tool/bin'), { recursive: true });
  fs.mkdirSync(path.join(backend, 'node_modules/.bin'), { recursive: true });
  fs.mkdirSync(path.join(backend, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(backend, 'node_modules/tool/bin/tool'), '#!/bin/sh\nprintf 42\n', { mode: 0o755 });
  fs.symlinkSync('../tool/bin/tool', path.join(backend, 'node_modules/.bin/tool'));
  fs.writeFileSync(path.join(backend, 'dist/index.js'), 'module.exports = 42;\n');
  // Exercise PAX long names and non-ASCII names that tar's basic header cannot fit.
  const longPath = path.join(backend, 'node_modules/tool', 'x'.repeat(90), 'y'.repeat(90));
  fs.mkdirSync(longPath, { recursive: true });
  fs.writeFileSync(path.join(longPath, '教育服务.txt'), 'fixture\n');
  const env = {
    CI_V2_ARTIFACT_DIR: artifact,
    CI_V2_SOURCE_SHA: sha, CI_V2_HEAD_SHA: sha, CI_V2_BASE_SHA: sha, CI_V2_MERGE_SHA: sha,
    GITHUB_REPOSITORY: 'test/phoenix', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1',
    GITHUB_WORKFLOW: 'test-workflow', GITHUB_WORKFLOW_REF: 'test/phoenix/.github/workflows/test.yml@refs/pull/1/merge',
    GITHUB_REF: 'refs/pull/1/merge', GITHUB_EVENT_NAME: 'pull_request',
    ImageOS: 'ubuntu24', ImageVersion: 'test-image-1',
  };
  const result = pack(root, env);
  const expected = { ...env, CI_V2_EXPECTED_ARCHIVE_SHA256: result.archive_sha256, CI_V2_EXPECTED_MANIFEST_SHA256: result.manifest_sha256, CI_V2_PRODUCER_ATTEMPT: result.producer_attempt };
  return { root, backend, artifact, env, expected, result };
}
function emptyOutputs(f) {
  for (const name of ['node_modules', 'dist']) fs.rmSync(path.join(f.backend, name), { recursive: true });
}
function signManifest(f, mutate) {
  const file = path.join(f.artifact, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file));
  mutate(manifest);
  const bytes = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(file, bytes);
  f.expected.CI_V2_EXPECTED_MANIFEST_SHA256 = hash(bytes);
}
function tarHeader(name, type = '0', content = '', link = '') {
  const header = Buffer.alloc(512);
  const put = (value, start, count) => header.write(value, start, count, 'utf8');
  put(name, 0, 100); put('0000755\0', 100, 8); put('0000000\0', 108, 8); put('0000000\0', 116, 8);
  put(Buffer.byteLength(content).toString(8).padStart(11, '0') + '\0', 124, 12);
  put('00000000000\0', 136, 12); header.fill(32, 148, 156);
  put(type, 156, 1); put(link, 157, 100); put('ustar\0', 257, 6); put('00', 263, 2);
  const sum = [...header].reduce((a, b) => a + b, 0);
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return Buffer.concat([header, Buffer.from(content), Buffer.alloc((512 - Buffer.byteLength(content) % 512) % 512)]);
}
function maliciousArtifact(f, entries) {
  const bytes = Buffer.concat([tarHeader('node_modules/', '5'), tarHeader('dist/', '5'), ...entries, Buffer.alloc(1024)]);
  fs.writeFileSync(path.join(f.artifact, 'backend.tar'), bytes);
  const digest = hash(bytes);
  signManifest(f, m => { m.archive.sha256 = digest; m.archive.bytes = bytes.length; });
  f.expected.CI_V2_EXPECTED_ARCHIVE_SHA256 = digest;
}

test('pack/verify/restore preserves exact test bytes, long names, executable bit and internal .bin links', t => {
  const f = fixture(t);
  assert.equal(verify(f.root, f.expected).verified, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.artifact, 'manifest.json'))).production_eligible, false);
  emptyOutputs(f);
  const result = restore(f.root, f.expected);
  assert.equal(result.restored, true);
  assert.equal(fs.readFileSync(path.join(f.backend, 'dist/index.js'), 'utf8'), 'module.exports = 42;\n');
  assert.equal(fs.readlinkSync(path.join(f.backend, 'node_modules/.bin/tool')), '../tool/bin/tool');
  assert.equal(fs.statSync(path.join(f.backend, 'node_modules/tool/bin/tool')).mode & 0o777, 0o755);
  assert.equal(run(f.backend, path.join(f.backend, 'node_modules/.bin/tool'), []), '42');
  assert.throws(() => restore(f.root, f.expected), /must not already exist/);
});

test('missing job-output hashes and forged manifest/archive digests fail closed', t => {
  const f = fixture(t);
  assert.throws(() => verify(f.root, f.env), /Missing or invalid CI_V2_EXPECTED/);
  assert.throws(() => verify(f.root, { ...f.expected, CI_V2_EXPECTED_MANIFEST_SHA256: 'a'.repeat(64) }), /Manifest digest mismatch/);
  assert.throws(() => verify(f.root, { ...f.expected, CI_V2_EXPECTED_ARCHIVE_SHA256: 'a'.repeat(64) }), /Expected archive digest differs/);
  fs.appendFileSync(path.join(f.artifact, 'manifest.json'), ' ');
  assert.throws(() => verify(f.root, f.expected), /Manifest digest mismatch/);
});

test('archive byte tampering fails before writing output', t => {
  const f = fixture(t);
  emptyOutputs(f);
  const file = path.join(f.artifact, 'backend.tar');
  const bytes = fs.readFileSync(file); bytes[1536] ^= 1; fs.writeFileSync(file, bytes);
  assert.throws(() => restore(f.root, f.expected), /Archive digest or size mismatch/);
  assert.equal(fs.existsSync(path.join(f.backend, 'dist')), false);
  assert.equal(fs.existsSync(path.join(f.backend, 'node_modules')), false);
});

test('every supplied execution identity and build environment must match the producer', t => {
  const f = fixture(t);
  for (const key of ['GITHUB_REPOSITORY', 'GITHUB_WORKFLOW', 'GITHUB_WORKFLOW_REF', 'GITHUB_REF', 'GITHUB_EVENT_NAME', 'ImageOS']) {
    assert.throws(() => verify(f.root, { ...f.expected, [key]: `different-${f.expected[key]}` }), /provenance mismatch/, key);
  }
  assert.throws(() => verify(f.root, { ...f.expected, CI_V2_SOURCE_SHA: 'a'.repeat(40) }), /Actual git HEAD differs/);
  for (const key of ['CI_V2_HEAD_SHA', 'CI_V2_BASE_SHA', 'CI_V2_MERGE_SHA']) {
    assert.throws(() => verify(f.root, { ...f.expected, [key]: 'a'.repeat(40) }), /provenance mismatch/, key);
  }
  assert.throws(() => verify(f.root, { ...f.expected, GITHUB_RUN_ID: '2' }), /provenance mismatch/);
  assert.throws(() => verify(f.root, { ...f.expected, NODE_ENV: 'production' }), /provenance mismatch/);
});

test('runtime, architecture, lockfile, configuration and build hash cannot be forged in a signed manifest', t => {
  const f = fixture(t);
  const original = fs.readFileSync(path.join(f.artifact, 'manifest.json'));
  for (const field of ['node', 'npm', 'os', 'arch', 'lockfile_sha256', 'tested_sha', 'tested_tree_sha', 'backend_tree_sha']) {
    fs.writeFileSync(path.join(f.artifact, 'manifest.json'), original);
    signManifest(f, m => { m.inputs[field] = 'forged'; });
    assert.throws(() => verify(f.root, f.expected), /provenance mismatch/, field);
  }
  fs.writeFileSync(path.join(f.artifact, 'manifest.json'), original);
  signManifest(f, m => { m.inputs.build_configuration.commands = ['echo fake']; });
  assert.throws(() => verify(f.root, f.expected), /provenance mismatch/);
  fs.writeFileSync(path.join(f.artifact, 'manifest.json'), original);
  signManifest(f, m => { m.build_input_hash = 'a'.repeat(64); });
  assert.throws(() => verify(f.root, f.expected), /Build input hash mismatch/);
});

test('dirty and untracked source cannot be given clean commit provenance', t => {
  const f = fixture(t);
  fs.appendFileSync(path.join(f.backend, 'source.ts'), '//changed\n');
  assert.throws(() => verify(f.root, f.expected), /git diff/);
  run(f.root, 'git', ['checkout', '--', '.']);
  fs.writeFileSync(path.join(f.backend, 'extra.ts'), 'untracked\n');
  assert.throws(() => verify(f.root, f.expected), /Untracked backend build inputs/);
});

test('new checked-out commit cannot reuse an older artifact', t => {
  const f = fixture(t);
  fs.appendFileSync(path.join(f.backend, 'source.ts'), '//new commit\n');
  run(f.root, 'git', ['add', '.']);
  run(f.root, 'git', ['-c', 'user.name=CI Test', '-c', 'user.email=ci@example.invalid', 'commit', '-qm', 'next source']);
  assert.throws(() => verify(f.root, f.expected), /Actual git HEAD differs/);
});

test('trusted hashes do not authorize traversal, absolute paths, symlink escapes or special files', t => {
  const f = fixture(t);
  const attacks = [
    [tarHeader('../escape.txt', '0', 'escape')],
    [tarHeader('/tmp/escape.txt', '0', 'escape')],
    [tarHeader('node_modules/../../escape.txt', '0', 'escape')],
    [tarHeader('node_modules/a', '2', '', '../../outside')],
    [tarHeader('node_modules/a', '2', '', '/tmp/outside')],
    [tarHeader('node_modules/a', '2', '', 'lib/../target')],
    [tarHeader('node_modules/a', '1', '', 'dist/file')],
    [tarHeader('node_modules/a', '3')],
    [tarHeader('node_modules/a', '0', '1'), tarHeader('node_modules/a', '0', '2')],
    [tarHeader('node_modules/a', '2', '', 'b'), tarHeader('node_modules/b', '2', '', 'a')],
    [tarHeader('node_modules/a', '2', '', 'missing')],
    [tarHeader('node_modules/a', '2', '', 'b'), tarHeader('node_modules/b', '5'), tarHeader('node_modules/a/file', '0', 'escape')],
  ];
  emptyOutputs(f);
  for (const entries of attacks) {
    maliciousArtifact(f, entries);
    assert.throws(() => restore(f.root, f.expected), /archive|Archive|Symlink|symlink|tar|Unsupported|Ambiguous/);
    assert.equal(fs.existsSync(path.join(f.backend, 'node_modules')), false);
    assert.equal(fs.existsSync(path.join(f.backend, 'dist')), false);
  }
});

test('producer rejects source symlinks outside output roots and preserves existing artifacts', t => {
  const f = fixture(t);
  assert.throws(() => pack(f.root, f.env), /overwrite existing artifact/);
  fs.symlinkSync('../source.ts', path.join(f.backend, 'node_modules/escape'));
  assert.throws(() => pack(f.root, { ...f.env, CI_V2_ARTIFACT_DIR: `${f.artifact}-second` }), /Source symlink escapes/);
});

test('producer publishes only digest outputs, allowing consumer trust independent of downloaded manifest', t => {
  const f = fixture(t);
  const output = path.join(f.artifact, '..', 'github-output');
  const value = pack(f.root, { ...f.env, CI_V2_ARTIFACT_DIR: `${f.artifact}-outputs`, GITHUB_OUTPUT: output });
  const text = fs.readFileSync(output, 'utf8');
  for (const [key, digest] of Object.entries(value)) assert.ok(text.includes(`${key}=${digest}\n`));
  assert.equal(text.trim().split('\n').length, 5);
  assert.equal(value.artifact_name, 'ci-v2-backend-123-1-test');
});

test('reusable consumers in one caller run use distinct artifact names and reject each other before extraction', t => {
  const f = fixture(t);
  const firstEnv = { ...f.env, CI_V2_FALLBACK_CONSUMER: '.github/workflows/family-service-p1.yml', CI_V2_ARTIFACT_DIR: `${f.artifact}-family` };
  const secondEnv = { ...f.env, CI_V2_FALLBACK_CONSUMER: '.github/workflows/canonical-0037-read-audit.yml', CI_V2_ARTIFACT_DIR: `${f.artifact}-audit` };
  const first = pack(f.root, firstEnv);
  const second = pack(f.root, secondEnv);
  assert.notEqual(first.artifact_name, second.artifact_name);
  assert.equal(first.build_input_hash, second.build_input_hash, 'execution namespace does not invent a different construction fingerprint');
  const expected = { ...firstEnv, CI_V2_EXPECTED_ARCHIVE_SHA256: first.archive_sha256, CI_V2_EXPECTED_MANIFEST_SHA256: first.manifest_sha256, CI_V2_PRODUCER_ATTEMPT: first.producer_attempt };
  assert.equal(verify(f.root, expected).verified, true);
  assert.throws(() => verify(f.root, { ...expected, CI_V2_FALLBACK_CONSUMER: secondEnv.CI_V2_FALLBACK_CONSUMER }), /provenance mismatch/);
  assert.throws(() => pack(f.root, { ...firstEnv, CI_V2_FALLBACK_CONSUMER: '../other.yml' }), /Invalid backend consumer workflow/);
});

test('failed-job retry accepts only an explicit matching earlier producer in the same run', t => {
  const f = fixture(t);
  const retry = { ...f.expected, GITHUB_RUN_ATTEMPT: '2' };
  const result = verify(f.root, retry);
  assert.equal(result.producer_attempt, '1');
  assert.equal(result.consumer_attempt, '2');
  assert.throws(() => verify(f.root, { ...retry, CI_V2_PRODUCER_ATTEMPT: undefined }), /Missing or invalid CI_V2_PRODUCER_ATTEMPT/);
  assert.throws(() => verify(f.root, { ...retry, CI_V2_PRODUCER_ATTEMPT: '3' }), /future producer attempt/);
  assert.throws(() => verify(f.root, { ...retry, CI_V2_PRODUCER_ATTEMPT: '2' }), /provenance mismatch/);
  assert.throws(() => verify(f.root, { ...retry, CI_V2_PRODUCER_ATTEMPT: '0' }), /producer attempt/);
  assert.throws(() => verify(f.root, { ...retry, GITHUB_RUN_ID: '124' }), /provenance mismatch/);
  emptyOutputs(f);
  assert.equal(restore(f.root, retry).restored, true);
});

test('same build inputs keep an audit hash across runs and attempts without authorizing cross-run restore', t => {
  const f = fixture(t);
  const nextEnv = { ...f.env, GITHUB_RUN_ID: '124', GITHUB_RUN_ATTEMPT: '2', CI_V2_ARTIFACT_DIR: `${f.artifact}-new-run` };
  const next = pack(f.root, nextEnv);
  assert.equal(next.build_input_hash, f.result.build_input_hash);
  assert.notEqual(next.manifest_sha256, f.result.manifest_sha256);
  const firstManifest = JSON.parse(fs.readFileSync(path.join(f.artifact, 'manifest.json')));
  const nextManifest = JSON.parse(fs.readFileSync(path.join(nextEnv.CI_V2_ARTIFACT_DIR, 'manifest.json')));
  assert.notEqual(nextManifest.inputs.run_id, firstManifest.inputs.run_id);
  assert.notEqual(nextManifest.inputs.run_attempt, firstManifest.inputs.run_attempt);
  // Other event/ref provenance also does not change the construction fingerprint.
  const differentProvenance = { ...firstManifest.inputs, repository: 'another/repo', workflow: 'another', workflow_ref: 'another/ref', github_ref: 'refs/pull/2/merge', event: 'workflow_dispatch', source_sha: '1'.repeat(40), head_sha: '2'.repeat(40), base_sha: '3'.repeat(40), merge_sha: '4'.repeat(40) };
  assert.equal(buildInputHash(differentProvenance), firstManifest.build_input_hash);
  for (const field of ['tested_sha', 'tested_tree_sha', 'backend_tree_sha', 'lockfile_sha256', 'package_sha256', 'node', 'npm', 'os', 'arch', 'runner_image_os', 'os_release', 'node_abi', 'compatibility_policy', 'build_environment', 'build_configuration']) {
    assert.notEqual(buildInputHash({ ...firstManifest.inputs, [field]: 'changed' }), firstManifest.build_input_hash, field);
  }
  emptyOutputs(f);
  assert.throws(() => restore(f.root, { ...f.expected, GITHUB_RUN_ID: '124', GITHUB_RUN_ATTEMPT: '2' }), /provenance mismatch/);
  assert.equal(fs.existsSync(path.join(f.backend, 'node_modules')), false);
  assert.equal(fs.existsSync(path.join(f.backend, 'dist')), false);
});

test('OS compatibility identity comes from machine-readable release fields without shell evaluation', t => {
  assert.deepEqual(parseOsRelease('NAME="Ubuntu Linux"\nID=ubuntu\nVERSION_ID="26.04"\n'), { id: 'ubuntu', version_id: '26.04' });
  assert.deepEqual(parseOsRelease("ID='debian'\nVERSION_ID=13\n"), { id: 'debian', version_id: '13' });
  for (const source of ['ID=ubuntu\n', 'VERSION_ID=26.04\n', 'ID=ubuntu\nID=debian\nVERSION_ID=26.04\n', 'ID=$(uname)\nVERSION_ID=26.04\n']) assert.throws(() => parseOsRelease(source), /OS release/);
  const f = fixture(t);
  const manifest = JSON.parse(fs.readFileSync(path.join(f.artifact, 'manifest.json')));
  assert.deepEqual(manifest.inputs.os_release, parseOsRelease(fs.readFileSync('/etc/os-release', 'utf8')));
  assert.deepEqual(manifest.inputs.node_abi, Object.fromEntries(['modules', 'v8', 'openssl', 'uv'].map(key => [key, process.versions[key]])));
  assert.deepEqual(manifest.inputs.compatibility_policy, COMPATIBILITY_POLICY);
});

test('Linux text-only payload crosses image patches while retaining both image versions and strict run identity', t => {
  const f = fixture(t);
  const nextEnv = { ...f.env, ImageVersion: 'different-image-patch', CI_V2_ARTIFACT_DIR: `${f.artifact}-image-patch` };
  const next = pack(f.root, nextEnv);
  assert.equal(next.build_input_hash, f.result.build_input_hash);
  assert.notEqual(next.manifest_sha256, f.result.manifest_sha256);
  const consumer = { ...f.expected, ImageVersion: nextEnv.ImageVersion };
  const result = verify(f.root, consumer);
  assert.equal(result.compatibility.policy, COMPATIBILITY_POLICY.version);
  assert.equal(result.compatibility.producer_image_version, f.env.ImageVersion);
  assert.equal(result.compatibility.consumer_image_version, nextEnv.ImageVersion);
  assert.equal(result.compatibility.image_version_difference_accepted, true);
  assert.throws(() => verify(f.root, { ...consumer, GITHUB_RUN_ID: '999' }), /provenance mismatch/);
  assert.throws(() => verify(f.root, { ...consumer, ImageOS: 'different-distribution-image' }), /provenance mismatch/);
  emptyOutputs(f);
  assert.deepEqual(restore(f.root, consumer).compatibility, result.compatibility);
  assert.equal(run(f.backend, path.join(f.backend, 'node_modules/.bin/tool'), []), '42');
});

test('image patch policy cannot mask actual OS release, Node ABI or compatibility-policy mismatch', t => {
  const f = fixture(t);
  const original = fs.readFileSync(path.join(f.artifact, 'manifest.json'));
  const changes = [
    m => { m.inputs.os_release.id = 'different-linux'; },
    m => { m.inputs.os_release.version_id = '999.0'; },
    ...['modules', 'v8', 'openssl', 'uv'].map(key => m => { m.inputs.node_abi[key] = 'different-abi'; }),
    m => { m.inputs.compatibility_policy.version = 'unreviewed-policy-v2'; },
    m => { m.inputs.compatibility_policy.payload = 'native-allowed'; },
    m => { delete m.inputs.os_release; },
    m => { delete m.inputs.node_abi; },
    m => { delete m.inputs.compatibility_policy; },
  ];
  for (const change of changes) {
    fs.writeFileSync(path.join(f.artifact, 'manifest.json'), original);
    signManifest(f, change);
    assert.throws(() => verify(f.root, { ...f.expected, ImageVersion: 'different-image-patch' }), /provenance mismatch/);
  }
});

const nativePayloads = [
  ...['addon.node', 'library.so', 'library.so.1.2', 'library.DLL', 'library.dylib', 'library.a', 'library.o', 'library.obj', 'library.lib', 'native.exe', 'compiled.wasm'].map(name => ({ name, bytes: Buffer.from('text does not excuse a native extension\n') })),
  ...['7f454c46', 'feedface', 'cefaedfe', 'feedfacf', 'cffaedfe', 'cafebabe', 'bebafeca', 'cafebabf', 'bfbafeca', '0061736d', '4d5a', '50450000'].map(magic => ({ name: 'renamed-payload.js', bytes: Buffer.from(magic, 'hex') })),
  { name: 'renamed-archive.json', bytes: Buffer.from('!<arch>\n') },
  { name: 'renamed-thin-archive.json', bytes: Buffer.from('!<thin>\n') },
  { name: 'unknown-binary.txt', bytes: Buffer.from([0xff, 0x80]) },
  { name: 'nul-payload.txt', bytes: Buffer.from([0x61, 0, 0x62]) },
];

test('producer rejects native extensions, ELF/PE/Mach-O/ar/wasm signatures and non-text payloads before attesting', t => {
  const f = fixture(t);
  for (const [index, payload] of nativePayloads.entries()) {
    const file = path.join(f.backend, 'node_modules/tool', payload.name);
    fs.writeFileSync(file, payload.bytes);
    const artifactDir = `${f.artifact}-forbidden-${index}`;
    assert.throws(() => pack(f.root, { ...f.env, CI_V2_ARTIFACT_DIR: artifactDir }), /artifact .*forbidden/, payload.name);
    assert.equal(fs.existsSync(path.join(artifactDir, 'manifest.json')), false);
    fs.unlinkSync(file);
  }
});

test('consumer refuses native or binary payloads even with matching trusted hashes and compatible image patches', t => {
  const f = fixture(t);
  emptyOutputs(f);
  for (const payload of nativePayloads) {
    maliciousArtifact(f, [tarHeader(`node_modules/${payload.name}`, '0', payload.bytes)]);
    const consumer = { ...f.expected, ImageVersion: 'different-image-patch' };
    assert.throws(() => verify(f.root, consumer), /artifact .*forbidden/, payload.name);
    assert.throws(() => restore(f.root, consumer), /artifact .*forbidden/, payload.name);
    assert.equal(fs.existsSync(path.join(f.backend, 'node_modules')), false);
    assert.equal(fs.existsSync(path.join(f.backend, 'dist')), false);
  }
});
