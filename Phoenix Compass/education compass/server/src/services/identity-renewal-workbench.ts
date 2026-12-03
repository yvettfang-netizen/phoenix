import type { Pool, PoolClient } from 'pg'
import { AppError } from '../domain/errors'
import { verifyWorkbenchDatabaseRole, workbenchUuid, type WorkbenchDependencies, type WorkbenchIdentity } from './service-workbench'

type Completion = NonNullable<WorkbenchDependencies['completeIdentityRenewal']>
type Reader = NonNullable<WorkbenchDependencies['readIdentityRenewal']>
type ReminderPlan = { recipientPrincipalId: string; offsets: readonly number[] }
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ticketId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const supportedOffsets = new Set([365, 180, 90, 60, 30, 14, 7, 1])

export function createIdentityRenewalWorkbenchAccess(deps: {
  renewal: Pool
  binder: Pool
  /** Resolves existing reminder preferences in the trusted host, where available. */
  resolveReminderPlan: (identity: Parameters<Completion>[0], input: Parameters<Completion>[1]) => Promise<ReminderPlan | null>
}): { completeIdentityRenewal: Completion; readIdentityRenewal: Reader } {
  const unavailable = () => new AppError(503, 'WORKBENCH_UNAVAILABLE', '续签复核暂不可用')
  deps.renewal.on('error', () => {})
  async function issueTicket(identity: WorkbenchIdentity) {
    const binder = await deps.binder.connect()
    let clean = false
    try {
      await verifyWorkbenchDatabaseRole(binder, 'binder')
      const { rows } = await binder.query<{ ticket: string }>(
        `SELECT auth.issue_context_ticket($1,$2,$3,'ADVISOR',clock_timestamp()+interval '30 seconds',$4,$1) AS ticket`,
        [identity.principalId, identity.actorPersonId, identity.familyId, workbenchUuid()],
      )
      const ticket = rows[0]?.ticket
      if (!ticket || !ticketId.test(ticket)) throw unavailable()
      await binder.query('DISCARD ALL')
      clean = true
      return ticket
    } finally {
      binder.release(!clean)
    }
  }
  function hasRenewalScope(identity: WorkbenchIdentity, projectId: string) {
    return identity.channel === 'ADVISOR' && identity.profile !== 'CUSTOMER' &&
      [identity.principalId, identity.actorPersonId, identity.familyId, projectId].every(value => id.test(value))
  }

  async function run(identity: WorkbenchIdentity, operation: (client: PoolClient) => Promise<Record<string, unknown> | undefined>) {
    await identity.assertCurrent()
    const client = await deps.renewal.connect()
    let clean = false
    try {
      // The dedicated caller has only typed commands. Reject an overprivileged
      // runtime connection before binding a Canonical staff context to it.
      const { rows } = await client.query<{ ok: boolean }>(`
        SELECT current_user=session_user AND rolcanlogin
          AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
          AND NOT has_database_privilege(current_database(),'CREATE')
          AND pg_has_role('phoenix_identity_journey_renewal','USAGE')
          AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid
            AND (m.roleid<>'phoenix_identity_journey_renewal'::regrole OR m.admin_option
              OR m.set_option OR NOT m.inherit_option))
          AND NOT EXISTS (SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
            WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
              AND t.relkind IN ('r','p','v','m','f')
              AND (t.relowner=r.oid OR has_table_privilege(t.oid,'SELECT,INSERT,UPDATE,DELETE,TRIGGER')
                OR has_any_column_privilege(t.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
          AND NOT EXISTS (SELECT FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
            AND (n.nspowner=r.oid OR has_schema_privilege(n.oid,'CREATE,USAGE WITH GRANT OPTION')
              OR (n.nspname NOT IN ('auth','identity') AND has_schema_privilege(n.oid,'USAGE'))))
          AND NOT EXISTS (SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
            WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
              AND (f.proowner=r.oid OR (has_schema_privilege(n.oid,'USAGE') AND has_function_privilege(f.oid,'EXECUTE')
                AND (has_function_privilege(f.oid,'EXECUTE WITH GRANT OPTION') OR f.oid NOT IN (
                  'auth.clear_context()'::regprocedure, 'auth.redeem_context_ticket(uuid,uuid)'::regprocedure,
                  'identity.create_journey_renewal_review_task(uuid,uuid,integer,text,uuid)'::regprocedure,
                  'identity.apply_journey_service_renewal(uuid,uuid,uuid,smallint[],uuid[],integer,uuid)'::regprocedure,
                  'identity.complete_journey_workbench_renewal(uuid,uuid,integer,uuid,uuid,uuid,smallint[],uuid[])'::regprocedure,
                  'identity.read_journey_workbench_renewals(uuid)'::regprocedure))))) AS ok
        FROM pg_roles r WHERE rolname=current_user`)
      if (rows[0]?.ok !== true) throw unavailable()
      await client.query('SELECT auth.clear_context()')
      const ticket = await issueTicket(identity)
      await client.query('BEGIN')
      await client.query("SET LOCAL statement_timeout='3000ms'")
      await client.query('SELECT auth.redeem_context_ticket($1,$2)', [ticket, identity.principalId])
      await identity.assertCurrent()
      const result = await operation(client)
      if (!result) throw unavailable()
      await identity.assertCurrent()
      await client.query('COMMIT')
      await client.query('SELECT auth.clear_context()')
      await client.query('DISCARD ALL')
      clean = true
      await identity.assertCurrent()
      return result
    } catch (error) {
      if (!clean) {
        try { await client.query('ROLLBACK') } catch { /* The uncertain connection is discarded below. */ }
      }
      throw error instanceof AppError ? error : unavailable()
    } finally {
      client.release(!clean)
    }
  }

  const readIdentityRenewal: Reader = async (identity, projectId) => {
    if (!hasRenewalScope(identity, projectId)) return { status: 'DENY' }
    return run(identity, async client => {
      const { rows } = await client.query<{ result: Record<string, unknown> }>(
        'SELECT identity.read_journey_workbench_renewals($1) AS result', [projectId])
      return rows[0]?.result
    })
  }

  const completeIdentityRenewal: Completion = async (identity, input) => {
    if (!hasRenewalScope(identity, input.projectId) || !id.test(input.taskId)) return { status: 'DENY' }
    await identity.assertCurrent()
    const plan = await deps.resolveReminderPlan(identity, input)
    const offsets = plan?.offsets ?? []
    if (plan && (!id.test(plan.recipientPrincipalId) || !Array.isArray(offsets) || !offsets.length ||
      new Set(offsets).size !== offsets.length || offsets.some(days => !supportedOffsets.has(days)))) throw unavailable()
    return run(identity, async client => {
      const { rows } = await client.query<{ result: Record<string, unknown> }>(`
        SELECT identity.complete_journey_workbench_renewal($1,$2,$3,$4,$5,$6,$7::smallint[],$8::uuid[]) AS result`,
      [input.projectId, input.taskId, input.revision, workbenchUuid(), workbenchUuid(),
        plan?.recipientPrincipalId ?? null, offsets, offsets.map(workbenchUuid)])
      return rows[0]?.result
    })
  }
  return { completeIdentityRenewal, readIdentityRenewal }
}
