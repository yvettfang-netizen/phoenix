import { randomUUID } from 'node:crypto';
import { withCanonicalAcademyContext } from './safe-context-pool.mjs';

/** Authentication and subject mapping are supplied by the existing trusted
 * session provider. The browser cannot select a Principal, role, or family. */
export function createAcademyRequestScope({appPool, binderPool, resolveSession}) {
  const uuid = (value) => typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
  const validate = (session) => session && uuid(session.principalId) && uuid(session.personId) &&
    typeof session.sessionId === 'string' && session.sessionId.length > 0 &&
    Number.isSafeInteger(session.expiresAt) && session.expiresAt > Date.now() &&
    (session.channel === 'FAMILY' ? uuid(session.familyId) :
      (session.channel === 'STAFF' || session.channel === 'STUDENT') && session.familyId === null);

  const sameSession = (a, b) => validate(b) && a.sessionId === b.sessionId &&
    a.principalId === b.principalId && a.personId === b.personId &&
    a.channel === b.channel && a.familyId === b.familyId;

  const deny = () => ({ok: false, code: 'AUTH_REQUIRED'});

  const untilAbort = async (work, signal) => {
    if (!signal) return work();
    signal.throwIfAborted();
    let rejectAbort;
    const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
    const onAbort = () => rejectAbort(signal.reason);
    signal.addEventListener('abort', onAbort, {once: true});
    try {
      return await Promise.race([work(), cancelled]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  };

  return async function run(request, operation, {
    read = false, signal = request?.signal, requestId = randomUUID(),
  } = {}) {
    const requestSignal = signal ?? request?.signal;
    requestSignal?.throwIfAborted();
    const session = {...await untilAbort(() => resolveSession(request), requestSignal)};
    if (!validate(session)) return deny();

    return withCanonicalAcademyContext(appPool, async client => {
      const current = await untilAbort(() => resolveSession(request), requestSignal);
      if (!sameSession(session, current)) return deny();
      const expires = new Date(Math.min(current.expiresAt, Date.now() + 30_000));
      const ticket = await untilAbort(() => binderPool.query(
        'SELECT auth.issue_context_ticket($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz,$6::uuid,$1::uuid) AS id',
        [session.principalId, session.personId, session.familyId, session.channel, expires, requestId],
      ), requestSignal);
      requestSignal?.throwIfAborted();
      if (ticket.rowCount !== 1 || !ticket.rows[0].id) return deny();

      // Consume the ticket in its own transaction. A failed business operation
      // cannot roll its redemption back into a reusable credential.
      requestSignal?.throwIfAborted();
      await client.query('SELECT auth.redeem_context_ticket($1::uuid,$2::uuid)', [
        ticket.rows[0].id, session.principalId,
      ]);
      requestSignal?.throwIfAborted();
      const bound = await client.query(
        `SELECT auth.current_principal_id()=$1::uuid AND auth.current_actor_person_id()=$2::uuid
          AND auth.current_family_id() IS NOT DISTINCT FROM $3::uuid AND auth.current_channel()=$4::text AS ok`,
        [session.principalId, session.personId, session.familyId, session.channel],
      );
      if (bound.rows[0]?.ok !== true ||
          !sameSession(session, await untilAbort(() => resolveSession(request), requestSignal))) return deny();

      requestSignal?.throwIfAborted();
      const value = await operation(client, session.channel, session);
      requestSignal?.throwIfAborted();
      if (read && !sameSession(session, await untilAbort(() => resolveSession(request), requestSignal))) return deny();
      return {ok: true, value};
    }, {signal: requestSignal});
  };
}
