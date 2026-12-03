import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import test from 'node:test'

const testDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(testDirectory, '../../../../')
const serverRoot = path.join(repositoryRoot, 'Phoenix Compass', 'education compass', 'server')
const servicePath = path.join(serverRoot, 'dist', 'services', 'service-workbench.js')
const appPath = path.join(serverRoot, 'dist', 'http', 'app.js')
const errorsPath = path.join(serverRoot, 'dist', 'domain', 'errors.js')

const projectId = '11111111-1111-7111-8111-111111111111'
const taskId = '22222222-2222-7222-8222-222222222222'
const eventId = '33333333-3333-7333-8333-333333333333'
const principalId = '44444444-4444-7444-8444-444444444444'
const actorPersonId = '55555555-5555-7555-8555-555555555555'
const familyId = '66666666-6666-7666-8666-666666666666'
const ticket = randomUUID()
const credentials = Object.fromEntries(['staff', 'customer', 'mixed'].map(profile =>
  [profile, 'Bearer ' + randomBytes(32).toString('base64url')]))
const reviewData = { schemaVersion: 'workbench-renewal-review.v1', projectId, revision: 7, tasks: [{ taskId, ready: true }] }

const allowSnapshot = (identity, overrides = {}) => ({
  status: 'ALLOW',
  data: {
    schemaVersion: 'service-workbench.v1',
    project: {
      id: projectId,
      domain: 'IDENTITY',
      status: 'ACTIVE',
      opened: true,
      staff: true,
      write: true,
      revision: 7,
      viewerPrincipalId: identity.principalId,
      ...overrides
    },
    tasks: [{
      id: taskId,
      status: 'IN_PROGRESS',
      audience: 'STAFF',
      assignee: identity.principalId
    }]
  }
})

function identityFor(profile, channel = profile === 'CUSTOMER' ? 'FAMILY' : 'ADVISOR') {
  return {
    principalId,
    actorPersonId,
    familyId,
    profile,
    channel,
    async assertCurrent() {}
  }
}

function poolClient(kind, state) {
  return {
    on() { return this },
    async query(sql, params = []) {
      state.queries.push({ kind, sql: String(sql), params })
      const text = String(sql)
      if (text.includes('SELECT NOT (rolsuper')) return { rows: [{ ok: true }] }
      if (kind === 'binder' && text.includes('auth.issue_context_ticket')) return { rows: [{ ticket }] }
      if (text.includes('service.workbench_customer_snapshot')) return { rows: [{ result: { status: 'DENY' } }] }
      if (text.includes('service.workbench_snapshot')) return { rows: [{ result: state.snapshot }] }
      if (text.includes('service.workbench_command')) {
        state.genericCalls += 1
        return { rows: [{ result: { status: 'ALLOW', data: { untouched: true } } }] }
      }
      return { rows: [{}] }
    },
    release() { state.released += 1 }
  }
}

function pool(kind, state) {
  return {
    on() { return this },
    async connect() { return poolClient(kind, state) },
    async end() {}
  }
}

function makeHarness(load, options = {}) {
  const state = {
    queries: [],
    released: 0,
    genericCalls: 0,
    writerCalls: [],
    readerCalls: [],
    snapshot: undefined,
    identity: identityFor(options.profile ?? 'STAFF', options.channel),
    safetyCalls: []
  }
  state.snapshot = allowSnapshot(state.identity, options.snapshotOverrides)
  const { AppError, createServiceWorkbench, createAppServer } = load
  const app = pool('app', state)
  const binder = pool('binder', state)
  const deps = {
    app,
    binder,
    objects: { async put() {}, async get() { return Buffer.alloc(0) } },
    mode: 'private-staging',
    resolve: async (authorization) => {
      if (authorization === credentials.customer) return state.identity = identityFor('CUSTOMER', 'FAMILY')
      if (authorization === credentials.staff) return state.identity = identityFor('STAFF', options.channel ?? 'ADVISOR')
      if (authorization === credentials.mixed) return state.identity = identityFor('STAFF', 'ADVISOR')
      throw new AppError(401, 'UNAUTHENTICATED', '未登录')
    },
    projectSafetyGuard: async (_client, identity, guardedProject) => {
      state.safetyCalls.push({ identity, project: guardedProject })
      if (options.guardDenied) throw new AppError(403, 'ACCESS_DENIED', 'denied')
    }
  }
  if (options.writer !== false) {
    deps.completeIdentityRenewal = async (identity, input) => {
      state.writerCalls.push({ identity, input })
      if (options.writerError) throw new Error('untrusted writer secret must not escape')
      if (options.writerStatus === 'CONFLICT') return { status: 'CONFLICT' }
      if (options.writerStatus === 'INVALID') return { status: 'INVALID' }
      return { status: 'ALLOW', replayed: Boolean(options.replayed), result: { eventId, taskId: input.taskId, revision: input.revision + 1, privateField: 'must-not-escape' } }
    }
  }
  if (options.reader !== false) {
    deps.readIdentityRenewal = async (identity, scopedProject) => {
      state.readerCalls.push({ identity, projectId: scopedProject })
      return options.readResult ?? { status: 'ALLOW', data: reviewData }
    }
  }
  const workbench = createServiceWorkbench(deps)
  const server = createAppServer({ serviceWorkbench: workbench })
  return { state, server }
}

async function start(harness) {
  await new Promise((resolve, reject) => harness.server.listen(0, '127.0.0.1', error => error ? reject(error) : resolve()))
  const address = harness.server.address()
  assert.ok(address && typeof address === 'object')
  return `http://127.0.0.1:${address.port}`
}

async function stop(harness) {
  await new Promise(resolve => harness.server.close(() => resolve()))
}

async function command(origin, body, { token = credentials.staff, marker } = {}) {
  const headers = {
    authorization: token,
    'content-type': 'application/json',
    'idempotency-key': randomUUID()
  }
  if (marker !== undefined) headers['x-phoenix-customer-bridge'] = marker
  const response = await fetch(`${origin}/v1/service-workbench/projects/${projectId}/commands`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  })
  return { status: response.status, body: await response.json() }
}

test('renewal review is private, exact and tied to the authorized snapshot revision', async () => {
  const require = createRequire(pathToFileURL(servicePath))
  const load = { ...require(errorsPath), ...require(servicePath), ...require(appPath) }
  const cases = [
    { options: {}, status: 200, calls: 1 },
    { options: { reader: false }, status: 404, calls: 0 },
    { options: { writer: false }, status: 404, calls: 0 },
    { options: { guardDenied: true }, status: 403, calls: 0 },
    { options: { snapshotOverrides: { write: false } }, status: 403, calls: 0 },
    { options: {}, token: credentials.customer, status: 403, calls: 0 },
    { options: { readResult: { status: 'DENY' } }, status: 403, calls: 1 },
    { options: { readResult: { status: 'ALLOW', data: { ...reviewData, revision: 8 } } }, status: 409, calls: 1 },
    { options: { readResult: { status: 'ALLOW', data: { ...reviewData, leakedField: 'ignored' } } }, status: 503, calls: 1 },
    { options: { readResult: { status: 'ALLOW', data: { ...reviewData, tasks: [{ taskId: eventId, ready: true }] } } }, status: 503, calls: 1 },
  ]
  for (const scenario of cases) {
    const harness = makeHarness(load, scenario.options)
    const origin = await start(harness)
    try {
      const response = await fetch(`${origin}/v1/service-workbench/projects/${projectId}/renewal-review`, {
        headers: { authorization: scenario.token ?? credentials.staff },
      })
      assert.equal(response.status, scenario.status, JSON.stringify(scenario.options))
      assert.equal(harness.state.readerCalls.length, scenario.calls)
      assert.equal(harness.state.writerCalls.length, 0)
      if (scenario.status === 200) {
        assert.match(response.headers.get('cache-control'), /no-store/)
        assert.deepEqual(await response.json(), reviewData)
      }
    } finally {
      await stop(harness)
    }
  }
})

test('identity renewal command is a private, minimal, revision-safe HTTP extension', async () => {
  const require = createRequire(pathToFileURL(servicePath))
  const load = {
    ...require(errorsPath),
    ...require(servicePath),
    ...require(appPath)
  }

  const valid = makeHarness(load)
  const validOrigin = await start(valid)
  try {
    const accepted = await command(validOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } })
    assert.equal(accepted.status, 200)
    assert.deepEqual(accepted.body, { status: 'ALLOW', result: { eventId, taskId, revision: 8 }, replayed: false })
    assert.equal(valid.state.writerCalls.length, 1)
    assert.deepEqual(valid.state.writerCalls[0].input, { projectId, taskId, revision: 7 })
    assert.equal(valid.state.safetyCalls.at(-1).project, projectId)
    assert.ok(valid.state.queries.some(query => query.kind === 'binder' && query.sql.includes('auth.issue_context_ticket')))
    assert.ok(valid.state.queries.some(query => query.sql.includes('SELECT NOT (rolsuper')))
    assert.ok(valid.state.queries.some(query => query.sql.includes('service.workbench_snapshot')))

    const generic = await command(validOrigin, { kind: 'PROJECT_STATUS', payload: { status: 'IN_PROGRESS' } })
    assert.equal(generic.status, 200)
    assert.deepEqual(generic.body, { status: 'ALLOW', data: { untouched: true } })
    assert.equal(valid.state.genericCalls, 1)
    assert.equal(valid.state.writerCalls.length, 1)

    const browserFields = await command(validOrigin, {
      kind: 'IDENTITY_RENEWAL_COMPLETE',
      payload: { taskId, revision: 7, decision: 'APPROVE', date: '2099-01-01', identity: principalId, actorPersonId }
    })
    assert.equal(browserFields.status, 422)
    assert.equal(browserFields.body.error.code, 'INVALID_COMMAND')
    assert.equal(valid.state.writerCalls.length, 1)

    const unknownBody = await command(validOrigin, {
      kind: 'IDENTITY_RENEWAL_COMPLETE',
      payload: { taskId, revision: 7 },
      identity: principalId
    })
    assert.equal(unknownBody.status, 422)
    assert.equal(unknownBody.body.error.code, 'INVALID_COMMAND')
    assert.equal(valid.state.writerCalls.length, 1)
  } finally {
    await stop(valid)
  }

  const absent = makeHarness(load, { writer: false })
  const absentOrigin = await start(absent)
  try {
    const response = await command(absentOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } })
    assert.equal(response.status, 404)
    assert.equal(response.body.error.code, 'NOT_FOUND')
  } finally {
    await stop(absent)
  }

  const customer = makeHarness(load, { profile: 'CUSTOMER' })
  const customerOrigin = await start(customer)
  try {
    const familyDenied = await command(customerOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } }, { token: credentials.customer })
    assert.equal(familyDenied.status, 403)
    assert.equal(familyDenied.body.error.code, 'ACCESS_DENIED')
    const customerBridgeDenied = await command(customerOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } }, { token: credentials.customer, marker: 'p1' })
    assert.equal(customerBridgeDenied.status, 403)
    assert.equal(customerBridgeDenied.body.error.code, 'ACCESS_DENIED')
    assert.equal(customer.state.writerCalls.length, 0)
  } finally {
    await stop(customer)
  }

  const wrongDomain = makeHarness(load, { snapshotOverrides: { domain: 'EDUCATION' } })
  const wrongDomainOrigin = await start(wrongDomain)
  try {
    const response = await command(wrongDomainOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } })
    assert.equal(response.status, 403)
    assert.equal(response.body.error.code, 'ACCESS_DENIED')
    assert.equal(wrongDomain.state.writerCalls.length, 0)
  } finally {
    await stop(wrongDomain)
  }

  const mixed = makeHarness(load, { guardDenied: true })
  const mixedOrigin = await start(mixed)
  try {
    const response = await command(mixedOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } }, { token: credentials.mixed })
    assert.equal(response.status, 403)
    assert.equal(response.body.error.code, 'ACCESS_DENIED')
    assert.equal(mixed.state.writerCalls.length, 0)
  } finally {
    await stop(mixed)
  }

  const stale = makeHarness(load)
  const staleOrigin = await start(stale)
  try {
    const response = await command(staleOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 6 } })
    assert.equal(response.status, 409)
    assert.equal(response.body.error.code, 'REVISION_OR_IDEMPOTENCY_CONFLICT')
    assert.equal(stale.state.writerCalls.length, 0)
  } finally {
    await stop(stale)
  }

  const writerConflict = makeHarness(load, { writerStatus: 'CONFLICT' })
  const writerConflictOrigin = await start(writerConflict)
  try {
    const response = await command(writerConflictOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } })
    assert.equal(response.status, 409)
    assert.equal(response.body.error.code, 'REVISION_OR_IDEMPOTENCY_CONFLICT')
    assert.equal(writerConflict.state.writerCalls.length, 1)
  } finally {
    await stop(writerConflict)
  }

  const untrusted = makeHarness(load, { writerError: true })
  const untrustedOrigin = await start(untrusted)
  try {
    const response = await command(untrustedOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } })
    assert.equal(response.status, 503)
    assert.equal(response.body.error.code, 'WORKBENCH_UNAVAILABLE')
    assert.doesNotMatch(JSON.stringify(response.body), /untrusted writer secret/i)
  } finally {
    await stop(untrusted)
  }

  const replay = makeHarness(load, { replayed: true, snapshotOverrides: { revision: 8 } })
  replay.state.snapshot.data.tasks[0].status = 'COMPLETED'
  const replayOrigin = await start(replay)
  try {
    const response = await command(replayOrigin, { kind: 'IDENTITY_RENEWAL_COMPLETE', payload: { taskId, revision: 7 } })
    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { status: 'ALLOW', result: { eventId, taskId, revision: 8 }, replayed: true })
  } finally {
    await stop(replay)
  }
})

test('renewal adapters use bound tickets and revalidate before committing', async () => {
  const require = createRequire(pathToFileURL(servicePath))
  const { createIdentityRenewalWorkbenchAccess } = require('./identity-renewal-workbench.js')
  const { AppError } = require(errorsPath)
  const response = { status: 'ALLOW', result: { eventId, taskId, revision: 8 }, replayed: false }
  const binderState = { queries: [], released: 0 }
  const calls = []
  let blockGuard = false, revokeOnWrite = false, revoked = false
  const renewal = {
    on() {},
    async connect() {
      return {
        async query(sql, params) {
          calls.push({ sql, params })
          if (sql.includes('SELECT current_user=session_user')) return { rows: [{ ok: !blockGuard }] }
          if (sql.includes('SELECT identity.read_journey_workbench_renewals')) return { rows: [{ result: { status: 'ALLOW', data: reviewData } }] }
          if (sql.includes('SELECT identity.complete_journey_workbench_renewal')) {
            if (revokeOnWrite) revoked = true
            return { rows: [{ result: response }] }
          }
          return { rows: [] }
        },
        release(destroy) { calls.push({ sql: 'RELEASE', destroy }) },
      }
    },
  }
  const identity = identityFor('STAFF')
  identity.assertCurrent = async () => { if (revoked) throw new AppError(403, 'ACCESS_DENIED', 'revoked') }
  let reminderPlans = 0
  const { completeIdentityRenewal: writer, readIdentityRenewal: reader } = createIdentityRenewalWorkbenchAccess({
    renewal, binder: pool('binder', binderState),
    async resolveReminderPlan() { reminderPlans++; return { recipientPrincipalId: familyId, offsets: [14, 7] } },
  })
  assert.deepEqual(await reader(identity, projectId), { status: 'ALLOW', data: reviewData })
  const read = calls.find(({ sql }) => sql.includes('SELECT identity.read_journey_workbench_renewals'))
  assert.deepEqual(read.params, [projectId])
  assert.ok(calls.some(({ sql, params }) => sql.startsWith('SELECT auth.redeem_context_ticket') && params[0] === ticket))
  assert.ok(!calls.some(({ sql }) => sql.includes('SELECT identity.complete_journey_workbench_renewal')))
  assert.equal(reminderPlans, 0)
  calls.length = 0
  const input = { projectId, taskId, revision: 7 }
  assert.deepEqual(await writer(identity, input), response)
  const write = calls.find(({ sql }) => sql.includes('SELECT identity.complete_journey_workbench_renewal'))
  assert.deepEqual(write.params.slice(0, 3), [projectId, taskId, 7])
  assert.deepEqual(write.params.slice(5, 7), [familyId, [14, 7]])
  assert.equal(new Set(write.params[7]).size, 2)
  assert.ok(calls.some(({ sql }) => sql === 'COMMIT'))
  assert.ok(calls.some(({ sql, params }) => sql.startsWith('SELECT auth.redeem_context_ticket') && params[0] === ticket))

  calls.length = 0
  revokeOnWrite = true
  await assert.rejects(writer(identity, input), error => error.status === 403)
  assert.ok(calls.some(({ sql }) => sql === 'ROLLBACK'))
  assert.ok(!calls.some(({ sql }) => sql === 'COMMIT'))
  assert.equal(calls.at(-1).destroy, true)

  revoked = false
  blockGuard = true
  const issued = binderState.queries.filter(({ sql }) => sql.includes('SELECT auth.issue_context_ticket')).length
  await assert.rejects(writer(identity, input), error => error.status === 503)
  assert.equal(binderState.queries.filter(({ sql }) => sql.includes('SELECT auth.issue_context_ticket')).length, issued)
})
