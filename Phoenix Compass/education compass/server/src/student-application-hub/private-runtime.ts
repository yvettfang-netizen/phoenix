import type { Server } from 'node:http'
import { isIP } from 'node:net'
import { Pool } from 'pg'
import { AppError } from '../domain/errors'
import { createAppServer } from '../http/app'
import type { RateLimiter } from '../http/rate-limiter'
import { verifyStudentHubDatabaseRole } from '../services/service-workbench'
import { createStudentHubMaterialHandler } from './material-http'
import { createStudentHubMaterialServiceFromCore, type StudentHubMaterialDependencies } from './material-store'
import { createStudentHubProfileHandler } from './profile-http'
import { createStudentHubContextExecutor, createStudentHubProfileExecutor, type StudentHubProfileDependencies } from './profile-store'
import { createStudentHubProjectHandler } from './project-http'

interface CanonicalLogin {
  user: string
  password: string
}

interface StagingDatabase {
  host: string
  port: number
  name: string
  serverName: string
  ca: string
  major: 16 | 17
  app: CanonicalLogin
  binder: CanonicalLogin
}

type CoreIdentity = Awaited<ReturnType<StudentHubProfileDependencies['resolve']>>

interface ApprovedCoreSessions {
  // The host owns this adapter and resolves only tokens from its existing Core
  // session provider. The signal permits transport cancellation on timeout.
  resolve(authorization: string, signal: AbortSignal): Promise<CoreIdentity>
  assertReady(signal: AbortSignal): Promise<void>
}

export interface PrivateStudentHubOptions extends StudentHubMaterialDependencies {
  mode: 'private-staging'
  port: number
  database: StagingDatabase
  core: ApprovedCoreSessions
  rateLimiter?: RateLimiter
}

const loopback = '127.0.0.1'
const dnsName = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i
const pgIdentifier = /^[a-z][a-z0-9_]{0,62}$/
const stagingName = /(?:^|_)(?:staging|test|ci|uat|dev)(?:_|$)/
const opaqueBearer = /^Bearer [A-Za-z0-9_-]{32,256}$/
const unavailable = () => new AppError(503, 'STUDENT_HUB_PRIVATE_RUNTIME_UNAVAILABLE', '学生资料服务暂未就绪')
const signIn = () => new AppError(401, 'SIGN_IN_REQUIRED', '请重新登录')
const denied = () => new AppError(403, 'STUDENT_HUB_ACCESS_DENIED', '无法访问学生资料')

function validLogin(login: CanonicalLogin | undefined) {
  return Boolean(login && typeof login.user === 'string' && pgIdentifier.test(login.user) &&
    typeof login.password === 'string' && login.password.length > 0 && login.password.length <= 4096)
}

function validate(options: PrivateStudentHubOptions) {
  const database = options?.database
  if (options?.mode !== 'private-staging' || !Number.isInteger(options.port) || options.port < 0 || options.port > 65535 ||
      typeof options.core?.resolve !== 'function' || typeof options.core?.assertReady !== 'function' ||
      !database || typeof database.host !== 'string' || (!isIP(database.host) && !dnsName.test(database.host)) ||
      typeof database.serverName !== 'string' || !dnsName.test(database.serverName) ||
      (!isIP(database.host) && database.host.toLowerCase() !== database.serverName.toLowerCase()) ||
      !Number.isInteger(database.port) || database.port < 1 || database.port > 65535 ||
      typeof database.name !== 'string' || !pgIdentifier.test(database.name) || !stagingName.test(database.name) ||
      typeof database.ca !== 'string' || !database.ca.includes('-----BEGIN CERTIFICATE-----') ||
      Buffer.byteLength(database.ca, 'utf8') > 256 * 1024 || ![16, 17].includes(database.major) ||
      !validLogin(database.app) || !validLogin(database.binder) ||
      database.app.user === database.binder.user || database.app.password === database.binder.password) throw unavailable()
}

async function coreCall<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      Promise.resolve().then(() => run(controller.signal)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(unavailable())
          controller.abort()
        }, 5000)
      })
    ])
  } catch (error) {
    if (error instanceof AppError && error.status === 401) throw signIn()
    if (error instanceof AppError && error.status === 403) throw denied()
    throw unavailable()
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function resolveCore(core: ApprovedCoreSessions): StudentHubProfileDependencies['resolve'] {
  return async authorization => {
    if (typeof authorization !== 'string' || !opaqueBearer.test(authorization)) throw signIn()
    const identity = await coreCall(signal => core.resolve(authorization, signal))
    if (!identity || !['CUSTOMER', 'STAFF'].includes(identity.profile) ||
        typeof identity.assertCurrent !== 'function') throw denied()
    return {
      principalId: identity.principalId, actorPersonId: identity.actorPersonId, familyId: identity.familyId,
      channel: identity.channel, profile: identity.profile, organizationId: identity.organizationId,
      async assertCurrent() {
        // Keep the original Core binding and check revocation at every existing
        // execution checkpoint, including just before any response is released.
        if (await coreCall(() => identity.assertCurrent()) !== undefined) throw signIn()
      }
    }
  }
}

function connectPool(database: StagingDatabase, login: CanonicalLogin, role: 'app' | 'binder') {
  return new Pool({
    host: database.host, port: database.port, database: database.name,
    user: login.user, password: login.password,
    ssl: { ca: database.ca, servername: database.serverName, rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    options: '-c search_path=pg_catalog',
    application_name: `phoenix_student_hub_${role}`,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, query_timeout: 6000,
    idleTimeoutMillis: 10000, max: 4
  })
}

async function checkDatabase(pool: Pool, database: StagingDatabase, role: 'app' | 'binder') {
  const client = await pool.connect()
  let reusable = false
  try {
    const { rows: [current] } = await client.query(`
      SELECT current_database() AS name, session_user AS login, current_setting('server_version_num')::int AS version,
        concat(inet_server_addr(), ':', inet_server_port(), '/', extract(epoch FROM pg_postmaster_start_time())) AS instance,
        ssl FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()
    `)
    if (current?.name !== database.name || current.login !== database[role].user ||
        Math.floor(current.version / 10000) !== database.major || current.ssl !== true ||
        typeof current.instance !== 'string' || !current.instance) throw unavailable()
    await verifyStudentHubDatabaseRole(client, role)
    if (role === 'app') {
      await client.query('SET ROLE phoenix_canonical_student_hub')
      await verifyStudentHubDatabaseRole(client, 'workbench')
    }
    await client.query('DISCARD ALL')
    reusable = true
    return current.instance as string
  } finally {
    client.release(!reusable)
  }
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, loopback, () => {
      server.off('error', reject)
      resolve()
    })
  })
}

/**
 * Trusted host composition for the existing Hub handlers. The normal
 * application launcher never calls this and request input cannot enable it.
 */
export async function startPrivateStudentHub(options: PrivateStudentHubOptions) {
  validate(options)
  const { core, activeKeyId, keyring, retentionDays } = options
  const database = { ...options.database, app: { ...options.database.app }, binder: { ...options.database.binder } }
  const app = connectPool(database, database.app, 'app')
  const binder = connectPool(database, database.binder, 'binder')
  const closePools = () => Promise.allSettled([app.end(), binder.end()])
  try {
    const deps = { app, binder, resolve: resolveCore(core) }
    const executeFamily = createStudentHubContextExecutor(deps)
    const materials = createStudentHubMaterialServiceFromCore({ ...deps, activeKeyId, keyring, retentionDays }, executeFamily)
    let checking: Promise<void> | undefined
    const readiness = () => {
      if (!checking) {
        checking = (async () => {
          const [coreResult, appResult, binderResult] = await Promise.allSettled([
            coreCall(signal => core.assertReady(signal)), checkDatabase(app, database, 'app'), checkDatabase(binder, database, 'binder')
          ])
          if (coreResult.status !== 'fulfilled' || coreResult.value !== undefined ||
              appResult.status !== 'fulfilled' || binderResult.status !== 'fulfilled' ||
              appResult.value !== binderResult.value) throw unavailable()
        })().finally(() => { checking = undefined })
      }
      return checking
    }
    await readiness()
    const server = createAppServer({
      isolatedCanonical: true, studentHubOnly: true, readiness, rateLimiter: options.rateLimiter,
      studentHubProfile: createStudentHubProfileHandler(createStudentHubProfileExecutor(deps, executeFamily)),
      studentHubMaterials: createStudentHubMaterialHandler(materials),
      studentHubProjects: createStudentHubProjectHandler(deps, keyring)
    })
    await listen(server, options.port)
    let shuttingDown: Promise<void> | undefined
    return {
      server,
      close() {
        if (!shuttingDown) {
          shuttingDown = new Promise<void>(resolve => { server.close(() => resolve()) })
            .finally(async () => { await closePools() })
        }
        return shuttingDown
      }
    }
  } catch {
    await closePools()
    throw unavailable()
  }
}
