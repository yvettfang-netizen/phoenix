import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { exerciseMaterials } from './material-http-cases.mjs'
import { createProjectRecoveryVerifier } from './project-restore-http-cases.mjs'

const [version, bin] = process.argv.slice(2)
assert(['16', '17'].includes(version) && path.isAbsolute(bin ?? ''), 'Usage: profile-http.mjs 16|17 absolute-postgres-bin-directory')
const root = fileURLToPath(new URL('../../../../', import.meta.url))
const serverRoot = path.join(root, 'Phoenix Compass/education compass/server')
const require = createRequire(path.join(serverRoot, 'package.json'))
const { Pool } = require('pg')
const { AppError } = require('./dist/domain/errors.js')
const { InMemoryRateLimiter } = require('./dist/http/rate-limiter.js')
const { startPrivateStudentHub } = require('./dist/student-application-hub/private-runtime.js')
const postgres = name => path.join(bin, name + (process.platform === 'win32' ? '.exe' : ''))
const openssl = process.env.STUDENT_HUB_TEST_OPENSSL || 'openssl'
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)))
function run(file, args, options) {
  const result = spawnSync(file, args, { ...options, env, encoding: 'utf8', windowsHide: true, timeout: 60000 })
  if (result.status !== 0) throw Error(path.basename(file) + ' failed: ' + (result.error?.code || result.stderr.trim().slice(0, 500)))
  return result.stdout
}
assert.match(run(postgres('initdb'), ['--version']), new RegExp('PostgreSQL\\) ' + version + '\\.'))
const temp = realpathSync(tmpdir())
const work = mkdtempSync(path.join(temp, 'phoenix-student-hub-test-'))
const data = path.join(work, 'data')
const log = path.join(work, 'postgres.log')
const unique = randomBytes(6).toString('hex')
const db = `phoenix_student_hub_test_${unique}`
const secrets = Array.from({ length: 6 }, () => randomBytes(32).toString('hex'))
const [migrationPassword, appPassword, binderPassword] = secrets
const pools = []
const pool = config => { const p = new Pool(config); pools.push(p); return p }
const id = n => '01920000-0000-7000-8000-' + n.toString(16).padStart(12, '0')
const studentId = n => 'stu_' + n.toString(16).padStart(32, '0')
let started = false, http, runtime
try {
  if (process.platform === 'win32') {
    const sid = run('whoami.exe', ['/user', '/fo', 'csv', '/nh']).match(/S-1-5-[0-9-]+/)?.[0]
    assert(sid)
    run('icacls.exe', [work, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F'])
  }
  mkdirSync(data)
  writeFileSync(path.join(work, 'pw'), migrationPassword + '\n', { mode: 0o600 })
  run(postgres('initdb'), ['-D', data, '-U', 'hub_test_migrator', '--auth=scram-sha-256',
    '--encoding=UTF8', '--locale=C', '--pwfile=' + path.join(work, 'pw')])
  run(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=Student Hub synthetic CA',
    '-keyout', 'ca.key', '-out', 'ca.crt'], { cwd: work })
  run(openssl, ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost',
    '-keyout', 'server.key', '-out', 'server.csr'], { cwd: work })
  writeFileSync(path.join(work, 'ext'), 'subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n')
  run(openssl, ['x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial',
    '-days', '1', '-extfile', 'ext', '-out', 'server.crt'], { cwd: work })
  for (const n of ['server.key', 'server.crt']) {
    writeFileSync(path.join(data, n), readFileSync(path.join(work, n)), { mode: 0o600 })
  }
  const slot = createServer().listen(0, '127.0.0.1')
  await once(slot, 'listening')
  const port = slot.address().port
  await new Promise((resolve, reject) => slot.close(error => error ? reject(error) : resolve()))
  writeFileSync(path.join(data, 'pg_hba.conf'),
    'hostssl all all 127.0.0.1/32 scram-sha-256\nhostnossl all all 127.0.0.1/32 reject\n', { mode: 0o600 })
  writeFileSync(path.join(data, 'postgresql.auto.conf'),
    `listen_addresses='127.0.0.1'\nport=${port}\nssl=on\nunix_socket_directories=''\n`)
  started = true
  run(postgres('pg_ctl'), ['-D', data, '-l', log, '-w', 'start'])
  const ca = readFileSync(path.join(work, 'ca.crt'), 'utf8')
  const config = (user, password, database = db, ssl = { ca, servername: 'localhost', rejectUnauthorized: true }) => ({
    host: '127.0.0.1', port, user, password, database, ssl, max: 3, connectionTimeoutMillis: 5000
  })
  const migrationRole = 'hub_test_migrator'
  const bootstrap = pool(config(migrationRole, migrationPassword, 'postgres'))
  await bootstrap.query(`CREATE DATABASE "${db}"`)
  const seed = pool(config(migrationRole, migrationPassword))
  const tls = await seed.query('SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()')
  assert.equal(tls.rows[0].ssl, true)
  await assert.rejects(pool(config(migrationRole, migrationPassword, db, false)).query('SELECT 1'), /pg_hba.conf/)
  await assert.rejects(pool(config(migrationRole, migrationPassword, db, {
    ca, rejectUnauthorized: true, servername: 'invalid.synthetic'
  })).query('SELECT 1'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' })
  console.log(`PASS PG${version} startup, TLS hostname rejection and plaintext denial`)
  const migrations = path.join(root, 'database/canonical/migrations')
  const files = readdirSync(migrations).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort()
  assert.equal(files.length, 37)
  async function populateSchema(connection, installRoles) {
    for (const file of files) {
      let sql = readFileSync(path.join(migrations, file), 'utf8')
      if (!installRoles) {
        // Schema restore runs in a separate database in this same isolated cluster.
        // Cluster roles are already present; preserve the object grants and policies.
        sql = sql.replace(/^CREATE ROLE [^;]+;/gm, '')
      }
      try { await connection.query(sql) }
      catch (error) { throw Error('Fresh migration failed: ' + file + ' (' + error.code + '). ' + error.message) }
    }
    for (const candidate of ['profile.sql', 'materials.sql', 'reviews.sql', 'project-snapshots.sql', 'project-discovery.sql', 'project-reviews.sql',
      'project-delivery.sql', 'project-material-reviews.sql', 'project-profile-reviews.sql', 'project-checklist.sql']) {
      let sql = readFileSync(path.join(root, 'database/canonical/forward-candidates/student-application-hub', candidate), 'utf8')
      if (!installRoles) sql = sql.replace(/^CREATE ROLE [^;]+;/gm, '')
      await connection.query(sql)
    }
  }
  await populateSchema(seed, true)
  const gatewayPrivileges = `
    GRANT USAGE ON SCHEMA auth TO hub_app,hub_binder;
    GRANT EXECUTE ON FUNCTION auth.issue_context_ticket(uuid,uuid,uuid,text,timestamptz,uuid,uuid) TO hub_binder;
  `
  await seed.query(`
    CREATE ROLE hub_app LOGIN NOINHERIT PASSWORD '${appPassword}';
    CREATE ROLE hub_binder LOGIN NOINHERIT PASSWORD '${binderPassword}';
    GRANT CONNECT ON DATABASE "${db}" TO hub_app,hub_binder;
    GRANT phoenix_canonical_student_hub TO hub_app WITH INHERIT FALSE,SET TRUE;
    ${gatewayPrivileges}
  `)
  const app = pool(config('hub_app', appPassword))
  const binder = pool(config('hub_binder', binderPassword))
  await assert.rejects(app.query('SELECT count(*) FROM education.student_hub_profile_revisions'), { code: '42501' })
  await assert.rejects(app.query('SELECT education.student_hub_list()'), { code: '42501' })
  await assert.rejects(binder.query('SELECT education.student_hub_list()'), { code: '42501' })
  const undo = await app.connect()
  try {
    await undo.query('SET ROLE phoenix_canonical_student_hub')
    await assert.rejects(undo.query('SELECT * FROM education.student_hub_profile_revisions'), { code: '42501' })
    await assert.rejects(undo.query('SELECT * FROM docs.student_hub_private_objects'), { code: '42501' })
    await assert.rejects(undo.query('SELECT * FROM education.student_hub_material_reviews'), { code: '42501' })
    await assert.rejects(undo.query('SELECT * FROM service.student_hub_project_snapshots'), { code: '42501' })
    await assert.rejects(undo.query('SELECT * FROM service.student_hub_project_material_reviews'), { code: '42501' })
    await assert.rejects(undo.query('SELECT * FROM service.student_hub_project_profile_reviews'), { code: '42501' })
    await assert.rejects(undo.query('SELECT auth.issue_context_ticket(NULL,NULL,NULL,NULL,NULL,NULL,NULL)'), { code: '42501' })
  } finally { await undo.query('RESET ROLE'); undo.release() }
  console.log(`PASS PG${version} all 37 formal migrations, isolated profile candidate and execute-only roles`)

  for (const f of [100, 101]) await seed.query('INSERT INTO core.families(family_id,display_name) VALUES($1,$2)', [id(f), 'Synthetic Family ' + f])
  for (const [n, f, name, capacity] of [
    [1, 100, 'Synthetic Parent A', 'ADULT_VERIFIED'],
    [2, 100, 'Synthetic Student A', 'MINOR_VERIFIED'],
    [3, 100, 'Synthetic Student B', 'MINOR_VERIFIED'],
    [4, 101, 'Synthetic External Parent', 'ADULT_VERIFIED'],
    [5, 101, 'Synthetic External Student', 'MINOR_VERIFIED'],
    [6, 100, 'Synthetic Adult Student', 'ADULT_VERIFIED'],
    [7, 100, 'Synthetic Ungranted Student', 'MINOR_VERIFIED']
  ]) {
    await seed.query('INSERT INTO core.people(person_id,display_name) VALUES($1,$2)', [id(n), name])
    await seed.query("INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES($1,$2,'FAMILY','ACTIVE')", [id(200 + n), id(n)])
    await seed.query("INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES($1,$2,$3,'MEMBER',now()-interval '1 day')", [id(1000 + n), id(f), id(n)])
    if (![1, 4].includes(n)) {
      await seed.query('INSERT INTO core.student_profiles(person_id) VALUES($1)', [id(n)])
      await seed.query("INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES('STUDENT_PROFILE',$1,$2)", [studentId(n), id(n)])
    }
    await seed.query("INSERT INTO core.civil_capacity_history(capacity_record_id,person_id,capacity_status,evidence_ref,verified_by_principal_id) VALUES($1,$2,$3,'synthetic://capacity',$4)", [id(1200 + n), id(n), capacity, id(200 + n)])
  }
  for (const [n, family, parent] of [[2, 100, 1], [3, 100, 1], [5, 101, 4]]) {
    await seed.query("INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) VALUES($1,$2,$3,$4,'VERIFIED','EDUCATION',now()-interval '1 day',now()+interval '1 day')", [id(1400 + n), id(family), id(parent), id(n)])
  }
  for (const [n, family, grantor] of [[2, 100, 1], [3, 100, 1], [5, 101, 4], [6, 100, 6]]) {
    await seed.query("INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES($1,$2,$3,$3,$4,'EDUCATION_CASE','EDUCATION','ACTIVE',now()-interval '1 hour',now()+interval '1 day')", [id(1500 + n), id(family), id(grantor), id(n)])
  }
  const tokens = new Map(secrets.slice(3).map((token, i) => [token, [[1, 100], [4, 101], [6, 100]][i]]))
  const staffTokens = new Map()
  const [parent, external, adult] = secrets.slice(3)
  const materialKey = randomBytes(32)
  let rateLimitTimeOffset = 0
  const nextRateLimitWindow = () => { rateLimitTimeOffset += 60_000 }
  async function closeRuntime(candidate = runtime) {
    if (!candidate) return
    await candidate.close()
    if (candidate === runtime) {
      runtime = undefined
      http = undefined
    }
  }
  async function coreResolve(header) {
    const token = header?.startsWith('Bearer ') && header.slice(7)
    const assertCurrent = async () => {
      if (!tokens.has(token) && !staffTokens.has(token)) throw new AppError(401, 'SIGN_IN_REQUIRED', '请登录')
    }
    await assertCurrent()
    const staff = staffTokens.get(token)
    if (staff) return { principalId: id(200 + staff.n), actorPersonId: id(staff.n), familyId: id(staff.family),
      channel: 'ADVISOR', profile: 'STAFF', organizationId: staff.organizationId, assertCurrent }
    const [n, family] = tokens.get(token)
    return { principalId: id(200 + n), actorPersonId: id(n), familyId: id(family), channel: 'FAMILY', profile: 'CUSTOMER', assertCurrent }
  }
  function runtimeOptions(database = db, key = materialKey, overrides = {}) {
    const databaseOverrides = overrides.database ?? {}
    const coreOverrides = overrides.core ?? {}
    const { database: _database, core: _core, ...topLevelOverrides } = overrides
    return {
      mode: 'private-staging',
      port: 0,
      database: {
        host: '127.0.0.1', port, name: database, serverName: 'localhost', ca, major: Number(version),
        ...databaseOverrides,
        app: { user: 'hub_app', password: appPassword, ...(databaseOverrides.app ?? {}) },
        binder: { user: 'hub_binder', password: binderPassword, ...(databaseOverrides.binder ?? {}) }
      },
      core: { resolve: coreResolve, assertReady: async () => {}, ...coreOverrides },
      activeKeyId: 'acceptance-v1',
      keyring: new Map([['acceptance-v1', key]]),
      retentionDays: 7,
      rateLimiter: new InMemoryRateLimiter(() => Date.now() + rateLimitTimeOffset),
      ...topLevelOverrides
    }
  }
  async function startHttp(database = db, key = materialKey) {
    await closeRuntime()
    runtime = await startPrivateStudentHub(runtimeOptions(database, key))
    http = runtime.server
  }
  async function expectRuntimeUnavailable(label, overrides = {}) {
    let candidate
    try {
      await assert.rejects(async () => {
        candidate = await startPrivateStudentHub(runtimeOptions(db, materialKey, overrides))
      }, error => {
        assert.equal(error?.code, 'STUDENT_HUB_PRIVATE_RUNTIME_UNAVAILABLE', label)
        assert.equal(error instanceof AppError, true, label + ' must reject with AppError')
        const serialized = JSON.stringify({ message: error.message, details: error.details, stack: error.stack })
        assert(!/synthetic-core-unavailable|invalid\.synthetic|hub_missing|does not exist|password/i.test(serialized),
          label + ' leaked a startup detail')
        for (const secret of [migrationPassword, appPassword, binderPassword]) assert(!serialized.includes(secret), label + ' leaked a credential')
        return true
      })
    } finally {
      if (candidate) await candidate.close()
    }
    console.log(`PASS PG${version} private runtime rejects ${label} with sanitized startup error`)
  }
  await expectRuntimeUnavailable('invalid configuration', { database: { port: -1 } })
  await expectRuntimeUnavailable('TLS hostname mismatch', { database: { serverName: 'invalid.synthetic' } })
  await expectRuntimeUnavailable('swapped application and binder roles', {
    database: {
      app: { user: 'hub_binder', password: binderPassword },
      binder: { user: 'hub_app', password: appPassword }
    }
  })
  await expectRuntimeUnavailable('missing application role', {
    database: { app: { user: 'hub_missing', password: randomBytes(32).toString('hex') } }
  })
  await expectRuntimeUnavailable('unhealthy Core callback', {
    core: { assertReady: async () => { throw new Error('synthetic-core-unavailable') } }
  })
  const requiredHubFunction = 'education.student_hub_project_profile_review(text,uuid,uuid,text,jsonb,uuid)'
  const revokeHubFunction = () => seed.query(`REVOKE EXECUTE ON FUNCTION ${requiredHubFunction} FROM phoenix_canonical_student_hub`)
  const restoreHubFunction = () => seed.query(`GRANT EXECUTE ON FUNCTION ${requiredHubFunction} TO phoenix_canonical_student_hub`)
  await revokeHubFunction()
  try {
    await expectRuntimeUnavailable('missing required Hub execute grant')
  } finally {
    await restoreHubFunction()
  }
  let coreReady = true
  const readinessRuntime = await startPrivateStudentHub(runtimeOptions(db, materialKey, {
    core: { assertReady: async () => { if (!coreReady) throw new Error('synthetic-core-readiness-failed') } }
  }))
  const readinessUri = `http://127.0.0.1:${readinessRuntime.server.address().port}`
  try {
    assert.equal(readinessRuntime.server.address().address, '127.0.0.1')
    const ready = await fetch(readinessUri + '/health')
    assert.equal(ready.status, 200)
    assert.deepEqual(await ready.json(), { ok: true })
    coreReady = false
    const failed = await fetch(readinessUri + '/health')
    assert.equal(failed.status, 503)
    const failedBody = await failed.json()
    assert.equal(failedBody.error?.code, 'SERVICE_NOT_READY')
    assert.doesNotMatch(JSON.stringify(failedBody), /synthetic-core-readiness-failed/)
    coreReady = true
    assert.equal((await fetch(readinessUri + '/health')).status, 200)
    await revokeHubFunction()
    try {
      const drift = await fetch(readinessUri + '/health')
      assert.equal(drift.status, 503)
      assert.equal((await drift.json()).error?.code, 'SERVICE_NOT_READY')
    } finally {
      await restoreHubFunction()
    }
    assert.equal((await fetch(readinessUri + '/health')).status, 200)
    const legacyAuth = await fetch(readinessUri + '/v1/auth/wechat/session', { method: 'POST' })
    assert.equal(legacyAuth.status, 404)
    assert.equal((await legacyAuth.json()).error?.code, 'ROUTE_NOT_FOUND')
    const legacyWorkbench = await fetch(readinessUri + '/v1/service-workbench/cases')
    assert.equal(legacyWorkbench.status, 404)
    assert.equal((await legacyWorkbench.json()).error?.code, 'ROUTE_NOT_FOUND')
  } finally {
    await readinessRuntime.close()
  }
  console.log(`PASS PG${version} private runtime loopback, Core and ACL drift readiness recovery, and legacy route isolation`)
  await startHttp()
  const uri = () => `http://127.0.0.1:${http.address().port}/v1/student-application-hub/students`
  const call = (token, n, body, headers = {}) => fetch(uri() + (n ? '/' + studentId(n) + '/profile' : ''), {
    method: body === undefined ? 'GET' : 'PUT',
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const save = (expectedRevision, entryMode = 'GUIDED', sections = { education: [{ school: 'Synthetic School', level: 'SECONDARY' }] }) =>
    ({ expectedRevision, entryMode, sections })
  const history = (token, n, before = '') => fetch(uri() + '/' + studentId(n) + '/profile/revisions' + before, {
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}) }
  })
  const applications = (token, n, before = '') => fetch(uri() + '/' + studentId(n) + '/applications' + before, {
    headers: { Authorization: 'Bearer ' + token }
  })
  const status = async (response, expected) => {
    const result = await response
    const body = await result.json()
    assert.equal(result.status, expected, 'unexpected HTTP status: ' + result.status + '/' + (body.error?.code ?? 'success'))
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    return body
  }
  assert.deepEqual((await status(call(parent), 200)).map(s => s.studentId), [studentId(2), studentId(3)])
  assert.deepEqual((await status(call(external), 200)).map(s => s.studentId), [studentId(5)])
  await status(call(undefined), 401)
  await status(call(external, 2), 403)
  await status(call(parent, 7), 403)
  await status(call(parent, 2, undefined, { 'x-family-id': id(101) }), 403)
  assert.equal((await status(call(parent, 2), 200)).revision, 0)
  assert.deepEqual(await status(history(parent, 2), 200), { items: [], nextBefore: null })
  await status(history(external, 2), 403)
  await status(history(undefined, 2), 401)
  await status(history(parent, 2, '/2147483648'), 422)
  const duplicate = await Promise.all([call(parent, 2, save(0)), call(parent, 2, save(0, 'RESUME_FIRST'))])
  assert.deepEqual(duplicate.map(r => r.status).sort(), [200, 409])
  for (const r of duplicate) await r.json()
  const priorEducation = {
    education: [{ school: 'Synthetic First School', level: 'SECONDARY', end: '2023-06' },
      { school: 'Synthetic Second School', level: 'UNDERGRADUATE', start: '2023-09' }],
    scores: [{ subject: 'Synthetic A', score: '0' }, { subject: 'Synthetic B', score: '52' }]
  }
  const second = await status(call(parent, 2, save(1, 'RESUME_FIRST', priorEducation)), 200)
  assert.equal(second.revision, 2)
  assert.deepEqual((await status(call(parent, 2), 200)).sections, priorEducation)
  const twoRevisions = await status(history(parent, 2), 200)
  assert.deepEqual(twoRevisions.items.map(item => item.revision), [2, 1])
  assert.equal(twoRevisions.nextBefore, null)
  assert.deepEqual(Object.keys(twoRevisions.items[0]).sort(), ['entryMode', 'review', 'revision', 'source', 'updatedAt'])
  assert.equal(twoRevisions.items[0].updatedAt, second.updatedAt)
  assert.equal((await status(call(parent, 3, save(0)), 200)).revision, 1)
  const adultRecord = await status(call(adult, 6, save(0)), 200)
  assert.equal(adultRecord.review, 'UNVERIFIED')
  assert.equal(adultRecord.source, 'SELF_REPORTED')
  await status(call(parent, 6), 403)
  await status(call(adult, 6, save(1, 'GUIDED', { essays: [{ title: 'Synthetic', reviewed: true }] })), 422)
  await status(call(external, 2, save(2)), 403)
  await assert.rejects(seed.query('UPDATE education.student_hub_profile_revisions SET sections=sections'),
    { code: 'P0001', message: 'EDUCATION_RECORD_APPEND_ONLY' })
  assert.deepEqual((await seed.query('SELECT revision FROM education.student_hub_profile_revisions WHERE student_person_id=$1 ORDER BY revision', [id(2)])).rows.map(r => r.revision), [1, 2])
  console.log(`PASS PG${version} real Family HTTP profile list/read/save, concurrent revisions, denial with zero business writes`)

  const previousApplication = id(1717)
  const currentApplication = id(1718)
  const foreignApplication = id(1720)
  const otherStudentApplication = id(1721)
  for (const [application, family, student, program, lifecycle, days] of [
    [previousApplication, id(100), id(2), 'Synthetic previous programme', 'DECIDED', 15],
    [currentApplication, id(100), id(2), 'Synthetic current programme', 'DRAFT', 3],
    [foreignApplication, id(101), id(5), 'Synthetic other household', 'DRAFT', 1],
    [otherStudentApplication, id(100), id(3), 'Synthetic archive programme', 'READY', 1]
  ]) {
    await seed.query(`INSERT INTO education.applications(application_id,family_id,student_person_id,institution_label,
      program_label,cycle_label,status,created_at) VALUES($1,$2,$3,'Synthetic Institution',$4,'2030 intake',$5,now()-make_interval(days=>$6))`,
    [application, family, student, program, lifecycle, days])
  }
  for (const lifecycle of ['READY', 'SUBMITTED']) {
    await seed.query('UPDATE education.applications SET status=$2 WHERE application_id=$1', [currentApplication, lifecycle])
  }
  const applicationHistory = await status(applications(parent, 2), 200)
  assert.deepEqual(applicationHistory.items.map(item => item.id), [currentApplication, previousApplication])
  assert.deepEqual(applicationHistory.items[0].events.map(event => event.status), ['SUBMITTED', 'READY', 'DRAFT'])
  assert.deepEqual(Object.keys(applicationHistory.items[0]).sort(), ['cycle','events','id','institution','program','status','updatedAt'])
  assert.deepEqual(Object.keys(applicationHistory.items[0].events[0]).sort(), ['changedAt','status'])
  assert.deepEqual((await status(applications(parent, 2, '/' + currentApplication), 200)).items.map(item => item.id), [previousApplication])
  await status(applications(parent, 2, '/' + foreignApplication), 422)
  await status(applications(external, 2), 403)

  await seed.query("INSERT INTO core.civil_capacity_history(capacity_record_id,person_id,capacity_status,evidence_ref,verified_by_principal_id) VALUES($1,$2,'ADULT_VERIFIED','synthetic://transition',$3)", [id(1692), id(2), id(202)])
  await status(call(parent, 2), 403)
  await status(history(parent, 2), 403)
  await status(applications(parent, 2), 403)
  await status(call(parent, 2, save(2)), 403)
  const studentSession = randomBytes(32).toString('hex')
  tokens.set(studentSession, [2, 100])
  await status(call(studentSession, 2), 403)
  await seed.query("INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES($1,$2,$3,$3,$3,'EDUCATION_CASE','EDUCATION','ACTIVE',now()-interval '1 hour',now()+interval '1 day')", [id(1702), id(100), id(2)])
  assert.equal((await status(call(studentSession, 2), 200)).revision, 2)
  assert.equal((await status(call(studentSession, 2, save(2)), 200)).revision, 3)
  // Synthetic extra revisions exercise the cursor without taking unrelated test
  // calls over the shared HTTP rate allowance. Normal writes were tested above.
  await seed.query(`INSERT INTO education.student_hub_profile_revisions
    (student_person_id,revision,family_id,entry_mode,sections,authored_by)
    SELECT $1,n,$2,'GUIDED','{}'::jsonb,$3 FROM generate_series(4,25) n`, [id(2), id(100), id(202)])
  const page = await status(history(studentSession, 2), 200)
  assert.deepEqual(page.items.map(item => item.revision), Array.from({ length: 20 }, (_, i) => 25 - i))
  assert.equal(page.nextBefore, 6)
  const older = await status(history(studentSession, 2, '/6'), 200)
  assert.deepEqual(older.items.map(item => item.revision), [5, 4, 3, 2, 1])
  assert.equal(older.nextBefore, null)
  assert.deepEqual(await status(history(studentSession, 2, '/1'), 200), { items: [], nextBefore: null })
  assert.equal((await status(applications(studentSession, 2), 200)).items[0].status, 'SUBMITTED')
  await seed.query("UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id=$1", [id(1702)])
  await status(call(studentSession, 2), 403)
  await status(history(studentSession, 2), 403)
  await status(applications(studentSession, 2), 403)
  console.log(`PASS PG${version} authorized multi-row profile, bounded revision and Canonical application history with no cross-family disclosure`)
  assert.equal((await status(call(parent, 3), 200)).revision, 1)
  async function schemaFor(database) {
    const connection = pool(config(migrationRole, migrationPassword, database))
    await populateSchema(connection, false)
    await connection.query(gatewayPrivileges)
    return connection
  }
  const recovery = { db, bootstrap, work, seed, schemaFor }
  await exerciseMaterials({
    ...recovery, version, uri, startHttp, id, studentId, parent, external, adult, status,
    fflate: require('fflate'), PNG: require('pngjs').PNG, profile: call
  })
  // The previous recovery case has selected the restored database. Use a fresh
  // HTTP composition over the isolated source for the extra project fixtures.
  await startHttp()
  const { exerciseProjects } = await import('./project-http-cases.mjs')
  const familyWeb = process.env.STUDENT_HUB_TEST_FAMILY_WEB === '1' ? await import('./family-web-http-cases.mjs') : null
  await exerciseProjects({
    version, uri, seed, id, studentId, parent, external, adult, status, profile: call,
    nextRateLimitWindow,
    verifyRecovery: createProjectRecoveryVerifier(recovery, { version, uri, startHttp, parent, external, fflate: require('fflate') }),
    verifyFamilyWeb: familyWeb && (projectEvidence => familyWeb.exerciseFamilyWeb({
      version, uri, parent, external, studentId, projectEvidence, fflate: require('fflate'), ca,
      key: readFileSync(path.join(work, 'server.key')), cert: readFileSync(path.join(work, 'server.crt'))
    })),
    fflate: require('fflate'), addStaffToken: (token, identity) => staffTokens.set(token, identity)
  })
  tokens.delete(parent)
  await status(call(parent, 3), 401)
  const audit = await seed.query("SELECT count(*)::int AS denied FROM audit.access_events WHERE resource_kind='STUDENT_HUB_PROFILE' AND decision='DENY'")
  assert.ok(audit.rows[0].denied >= 6)
  console.log(`PASS PG${version} verified adulthood fences guardian, adult consent uses same record, withdrawal and session loss block access`)
} finally {
  if (runtime) await runtime.close()
  await Promise.allSettled(pools.map(connection => connection.end()))
  if (started) run(postgres('pg_ctl'), ['-D', data, '-m', 'fast', '-w', 'stop'])
  assert.equal(path.dirname(realpathSync(work)), temp)
  assert.match(path.basename(work), /^phoenix-student-hub-test-/)
  rmSync(work, { recursive: true, force: true })
}
