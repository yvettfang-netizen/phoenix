import {createAcademyHandler} from './academy-http.mjs';
import {createAcademyRequestScope} from './academy-request.mjs';
import {academySchedulingOperations} from './academy-scheduling.mjs';
import {createAcademyAssignmentOperations} from './academy-assignments.mjs';
import {createAcademyMediaOperations} from './academy-media.mjs';
import {academyLearningReportOperations} from './academy-learning-reports.mjs';

/** Private nonproduction composition for the existing website Academy route.
 * resolveBoundSession must consult the trusted live session source and map to
 * existing Core IDs. An account ID or session hash alone is not authorization. */
export function createAcademyPilotProvider({origin, appPool, binderPool, resolveBoundSession, suggestFeedback,
  lesson09TeacherGuide, resolveLesson09TeacherGuide, withStudentFeedback = false, mediaStore,
  withLearningReports = false, withMistakeReview = false}) {
  const target = new URL(origin);
  if (!['127.0.0.1', 'localhost'].includes(target.hostname) || target.origin !== origin) {
    throw new Error('ACADEMY_PILOT_REQUIRES_LOOPBACK');
  }
  if (mediaStore && !['get','put','discard'].every(method => typeof mediaStore[method]==='function')) {
    throw new TypeError('ACADEMY_MEDIA_STORE_INVALID');
  }
  if (resolveLesson09TeacherGuide !== undefined && typeof resolveLesson09TeacherGuide !== 'function') {
    throw new TypeError('ACADEMY_LESSON_GUIDE_RESOLVER_INVALID');
  }
  const mediaOperations = mediaStore ? createAcademyMediaOperations(mediaStore) : {};

  return {
    async handle(request, identity) {
      const scope = createAcademyRequestScope({
        appPool, binderPool,
        resolveSession: () => resolveBoundSession(identity),
      });
      const handle = createAcademyHandler({origin, scope, operations: {
        ...academySchedulingOperations,
        ...createAcademyAssignmentOperations(suggestFeedback, lesson09TeacherGuide, withStudentFeedback,Boolean(mediaStore),
          withStudentFeedback && withMistakeReview,resolveLesson09TeacherGuide),
        ...mediaOperations,
        ...(withLearningReports ? academyLearningReportOperations : {}),
      }});
      return handle(request);
    },
  };
}
