import {createAcademyRequestScope} from './academy-request.mjs';

function project(rows) {
  const students = new Map();
  for (const row of rows) {
    if (!students.has(row.student_ref)) {
      if (students.size === 20) continue;
      students.set(row.student_ref, {ref:row.student_ref,name:row.student_name,plan:null,courses:[]});
    }
    const courses = students.get(row.student_ref).courses;
    if (courses.length === 20) continue;
    courses.push({
      title:row.course_title, teacherArrangement:null, practiceTitle:row.practice_title,
      status:'REVIEWED', feedback:{publication:'PUBLISHED',summary:row.official_summary,nextPractice:null},
    });
  }
  return {role:'PARENT',students:[...students.values()]};
}

/** Optional private binding for the existing Family Learning route.
 * Composes the Academy feedback projection with the trusted Guardian session. */
export function createAcademyFamilyLearningProvider({origin, appPool, binderPool, resolveBoundSession,
  withGuardianOperations = false}) {
  const base = new URL(origin);
  if (!['127.0.0.1','localhost'].includes(base.hostname) || base.origin !== origin) {
    throw new Error('ACADEMY_PILOT_REQUIRES_LOOPBACK');
  }
  return {
    async resolve(identity) {
      const resolveSession = () => resolveBoundSession(identity);
      const scope = createAcademyRequestScope({appPool,binderPool,resolveSession});
      const request = new Request(origin+'/api/family-learning');
      async function read() {
        const result = await scope(request, async (client, channel, session) => {
          if (channel !== 'FAMILY') return null;
          if (withGuardianOperations) {
            const {rows:[row]} = await client.query('SELECT academy.read_guardian_learning() AS learning');
            return row?.learning ?? null;
          }
          const parent = await client.query('SELECT auth.can_open_parent_view($1) AS ok',[session.familyId]);
          if (parent.rows[0]?.ok !== true) return null;
          const {rows} = await client.query('SELECT * FROM academy.list_askwise_published_for_family()');
          return project(rows);
        },{read:true});
        return result.ok ? result.value : null;
      }

      const snapshot = await read();
      if (!snapshot) return null;
      return {
        readAssignedProgress: async () => snapshot,
        async assertCurrent() {
          const current = await read();
          return current !== null && JSON.stringify(current) === JSON.stringify(snapshot);
        },
      };
    },
  };
}
