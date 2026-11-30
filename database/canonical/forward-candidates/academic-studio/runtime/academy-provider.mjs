import {createAcademyHandler} from './academy-http.mjs';
import {createAcademyRequestScope} from './academy-request.mjs';
import {academySchedulingOperations} from './academy-scheduling.mjs';
import {createAcademyAssignmentOperations} from './academy-assignments.mjs';

/** Private nonproduction composition for the existing website Academy route.
 * resolveBoundSession must consult the trusted live session source and map to
 * existing Core IDs. An account ID or session hash alone is not authorization. */
export function createAcademyPilotProvider({origin, appPool, binderPool, resolveBoundSession, suggestFeedback}) {
  const target = new URL(origin);
  if (!['127.0.0.1', 'localhost'].includes(target.hostname) || target.origin !== origin) {
    throw new Error('ACADEMY_PILOT_REQUIRES_LOOPBACK');
  }

  return {
    async handle(request, identity) {
      const scope = createAcademyRequestScope({
        appPool, binderPool,
        resolveSession: () => resolveBoundSession(identity),
      });
      const handle = createAcademyHandler({origin, scope, operations: {
        ...academySchedulingOperations, ...createAcademyAssignmentOperations(suggestFeedback),
      }});
      return handle(request);
    },
  };
}
