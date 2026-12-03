import type { Pool, PoolClient } from 'pg'
import { AppError } from '../domain/errors'
import { verifyStudentHubDatabaseRole, workbenchUuid, type WorkbenchIdentity } from '../services/service-workbench'
import type { StudentHubExecutor } from './profile-http'

export interface StudentHubProfileDependencies {
  app: Pool
  binder: Pool
  resolve(authorization: string | undefined): Promise<WorkbenchIdentity & { organizationId?: string }>
}
const monitoredPools = new WeakSet<Pool>()

/** Uses the existing Core resolver and a separate execute-only Canonical role. */
export function createStudentHubContextExecutor(deps: StudentHubProfileDependencies, scope: 'family' | 'project' = 'family') {
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
  const unavailable = () => new AppError(503, 'STUDENT_HUB_UNAVAILABLE', '学生资料暂不可用')
  for (const pool of [deps.app, deps.binder]) {
    if (monitoredPools.has(pool)) continue
    monitoredPools.add(pool)
    pool.on('error', () => undefined)
    pool.on('connect', client => client.on('error', () => undefined))
  }
  return async function execute<T>(
    authorization: string | undefined, denied: T, run: (client: PoolClient, organizationId?: string) => Promise<T>
  ): Promise<T> {
    const identity = await deps.resolve(authorization)
    const customer = identity.profile === 'CUSTOMER' && identity.channel === 'FAMILY'
    const staff = scope === 'project' && identity.profile === 'STAFF' && identity.channel === 'ADVISOR' &&
      typeof identity.organizationId === 'string' && uuid.test(identity.organizationId)
    if ((!customer && !staff) ||
      ![identity.principalId, identity.actorPersonId, identity.familyId].every(id => uuid.test(id))) return denied
    await identity.assertCurrent()
    let app: PoolClient | undefined, binder: PoolClient | undefined
    let appClean = false, binderClean = false, transaction = false
    try {
      binder = await deps.binder.connect()
      await verifyStudentHubDatabaseRole(binder, 'binder')
      app = await deps.app.connect()
      await verifyStudentHubDatabaseRole(app, 'app')
      await app.query('SET ROLE phoenix_canonical_student_hub')
      await verifyStudentHubDatabaseRole(app, 'workbench')
      await app.query('SELECT auth.clear_context()')
      const { rows: [{ ticket }] } = await binder.query(
        "SELECT auth.issue_context_ticket($1,$2,$3,$4,clock_timestamp()+interval '30 seconds',$5,$1) AS ticket",
        [identity.principalId, identity.actorPersonId, identity.familyId, customer ? 'FAMILY' : 'ADVISOR', workbenchUuid()]
      )
      await app.query('SELECT auth.redeem_context_ticket($1,$2)', [ticket, identity.principalId])
      await app.query('BEGIN')
      transaction = true
      await app.query("SET LOCAL statement_timeout='3000ms'")
      const result = await run(app, staff ? identity.organizationId : undefined)
      await identity.assertCurrent()
      await app.query('COMMIT')
      transaction = false
      await identity.assertCurrent()
      return result
    } catch (error) {
      if (app && transaction) await app.query('ROLLBACK').catch(() => undefined)
      throw error instanceof AppError ? error : unavailable()
    } finally {
      if (app) {
        try {
          await app.query('SELECT auth.clear_context()')
          await app.query('DISCARD ALL')
          appClean = true
        } catch { /* Drop any connection whose context could not be cleared. */ }
        app.release(!appClean)
      }
      if (binder) {
        try { await binder.query('DISCARD ALL'); binderClean = true } catch { /* Drop the connection. */ }
        binder.release(!binderClean)
      }
    }
  }
}

export function createStudentHubProfileExecutor(deps: StudentHubProfileDependencies,
  execute = createStudentHubContextExecutor(deps)): StudentHubExecutor {
  return (authorization, command) => execute(authorization, { status: 'DENY' }, async app => {
    if (command.kind === 'history' || command.kind === 'applications') {
      const statement = command.kind === 'history' ? 'SELECT education.student_hub_profile_history($1,$2) AS result'
        : 'SELECT education.student_hub_application_history($1,$2) AS result'
      const { rows: [{ result }] } = await app.query(statement, [command.studentId, command.before])
      return result
    }
    const statement = command.kind === 'list' ? 'SELECT education.student_hub_list() AS result' :
      command.kind === 'read' ? 'SELECT education.student_hub_profile($1) AS result' :
        'SELECT education.student_hub_save($1,$2,$3,$4::jsonb) AS result'
    const values = command.kind === 'list' ? [] : command.kind === 'read' ? [command.studentId] :
      [command.studentId, command.expectedRevision, command.entryMode, JSON.stringify(command.sections)]
    const { rows: [{ result }] } = await app.query(statement, values)
    return result
  })
}
