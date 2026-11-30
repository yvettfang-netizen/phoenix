import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rmdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, beforeEach, mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { preparePg } from './fake-pg.mjs';

const requestId = '01940000-0115-7000-a000-000000000123';
const detail = 'projects/01940000-0115-7000-a000-000000000033';
const actor = { id: 'education-adviser', role: 'adviser', org: 'phoenix-private-staging', caseKey: 'education' };
const refusal = { status: 403, data: { error: 'SCOPE_DENIED' } };
const unavailable = { status: 503, data: { error: 'EDUCATION_ADAPTER_UNAVAILABLE' } };
const assignmentMessage = 'CONTEXT_ADVISOR_ASSIGNMENT_INVALID';
const pgError = (code, message) => Object.assign(new Error(message), { code });
const pgEntry = fileURLToPath(new URL('./fake-pg.mjs', import.meta.url));
let socketRoot;
let socketServer;
let platformMock;
let runtime;

before(async () => {
  preparePg();
  let socket;
  if (process.platform === 'win32') {
    socket = join(import.meta.dirname, 'fake-canonical-socket');
    platformMock = mock.module('node:fs/promises', {
      exports: {
        realpath: async path => path,
        lstat: async path => ({ mode: 0o700, isSocket: () => basename(path) === '.s.PGSQL.5432' }),
      },
    });
  } else {
    socketRoot = await realpath(await mkdtemp(join(tmpdir(), 'phoenix-adviser-')));
    socket = join(socketRoot, 'pg');
    await mkdir(socket, { mode: 0o700 });
    socketServer = createServer();
    await new Promise((resolve, reject) => {
      socketServer.once('error', reject);
      socketServer.listen(join(socket, '.s.PGSQL.5432'), resolve);
    });
  }
  const { createEducationRuntime } = await import('../education-runtime.mjs');
  runtime = await createEducationRuntime({ socket, pgEntry });
});

after(async () => {
  if (runtime) await runtime.close();
  if (socketServer?.listening) await new Promise(resolve => socketServer.close(resolve));
  if (socketRoot) {
    await rmdir(join(socketRoot, 'pg'));
    await rmdir(socketRoot);
  }
  platformMock?.restore();
});

function request(resource = 'projects') {
  return runtime.readNativeWorkbench(resource, actor, requestId);
}

function steps(fixture) {
  return fixture.calls.map(({ step }) => step);
}

beforeEach(() => preparePg());

test('refuses an expired adviser assignment during ticket issuance', async () => {
  const failure = pgError('P0001', assignmentMessage);
  const fixture = preparePg({ failAt: 'issue', failure });
  assert.deepEqual(await request(), refusal);
  assert.deepEqual(steps(fixture), ['portal', 'connect:binder', 'set:binder', 'issue']);
  assert.equal(fixture.releases.length, 1);
  assert.equal(fixture.releases[0].role, 'binder');
  assert.equal(fixture.releases[0].error.cause, failure);
});

test('refuses assignment revocation between issuance and redemption', async () => {
  const failure = pgError('P0001', assignmentMessage);
  const fixture = preparePg({ failAt: 'redeem', failure });
  assert.deepEqual(await request(detail), refusal);
  assert.deepEqual(steps(fixture), [
    'portal', 'connect:binder', 'set:binder', 'issue', 'reset:binder', 'connect:workbench', 'set:workbench', 'redeem',
  ]);
  assert.equal(fixture.releases.length, 2);
  assert.deepEqual(fixture.releases[0], { role: 'binder', error: undefined });
  assert.equal(fixture.releases[1].role, 'workbench');
  assert.equal(fixture.releases[1].error.cause, failure);
});

for (const [label, failAt, code, message, discardedRole] of [
  ['keeps a different PostgreSQL exception as unavailable', 'issue', 'P0001', 'OTHER_PG_EXCEPTION', 'binder'],
  ['refuses to classify an error message prefix as a denial', 'issue', 'P0001', assignmentMessage + '_OTHER', 'binder'],
  ['keeps a different SQLSTATE as unavailable', 'redeem', '42501', assignmentMessage, 'workbench'],
  ['keeps an invalid ticket as unavailable', 'redeem', 'P0001', 'CONTEXT_TICKET_INVALID_OR_ALREADY_USED', 'workbench'],
  ['keeps the same exception from a projection as unavailable', 'projection', 'P0001', assignmentMessage, 'workbench'],
  ['keeps a pool connection failure as unavailable', 'connect:workbench', 'ECONNRESET', 'synthetic connection reset', null],
]) {
  test(label, async () => {
    const failure = pgError(code, message);
    const fixture = preparePg({ failAt, failure });
    assert.deepEqual(await request(), unavailable);
    assert.equal(steps(fixture).at(-1), failAt);
    const discards = fixture.releases.filter(release => release.error);
    assert.deepEqual(discards, discardedRole ? [{ role: discardedRole, error: failure }] : []);
    if (failAt !== 'projection') assert(!steps(fixture).includes('projection'));
  });
}

test('preserves a Canonical projection denial without discarding the clean client', async () => {
  const fixture = preparePg({ projectionStatus: 'DENY' });
  assert.deepEqual(await request(detail), { status: 403, data: { error: 'PROJECT_SCOPE_REQUIRED' } });
  assert.deepEqual(steps(fixture).slice(-3), ['projection', 'clear', 'reset:workbench']);
  assert.deepEqual(fixture.releases, [
    { role: 'binder', error: undefined }, { role: 'workbench', error: undefined },
  ]);
});

test('keeps the same ticket exception as unavailable for a family request', async () => {
  const failure = pgError('P0001', assignmentMessage);
  const fixture = preparePg({ failAt: 'issue', failure });
  const parent = { ...actor, id: 'education-parent', role: 'parent' };
  const errorLog = mock.method(console, 'error', () => {});
  try {
    assert.deepEqual(await runtime.readNativeFamilySummary(parent, requestId), unavailable);
    assert.equal(fixture.calls.at(-1).parameters[3], 'FAMILY');
    assert.deepEqual(fixture.releases, [{ role: 'binder', error: failure }]);
  } finally {
    errorLog.mock.restore();
  }
});

test('retains the request nonce and clears context on an authorized same-case read', async () => {
  const fixture = preparePg();
  const result = await request(detail);
  assert.equal(result.status, 200);
  assert.equal(result.data.project.id, detail.slice('projects/'.length));
  assert.equal(result.data.project.write, false);
  assert.equal(result.data.project.manage, false);
  assert.deepEqual(fixture.calls.find(call => call.step === 'issue').parameters.slice(-2), ['ADVISOR', requestId]);
  assert.deepEqual(steps(fixture).slice(-3), ['projection', 'clear', 'reset:workbench']);
  assert.deepEqual(fixture.releases, [
    { role: 'binder', error: undefined }, { role: 'workbench', error: undefined },
  ]);
});
