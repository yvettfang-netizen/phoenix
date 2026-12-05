import {createAcademyPilotProvider} from './academy-provider.mjs';
import {createAcademyFamilyLearningProvider} from './academy-family-learning.mjs';

const appRole='phoenix_canonical_app';
const binderRole='phoenix_canonical_context_binder';
const clearContext='auth.clear_context()';
const ticketIssuer='auth.issue_context_ticket(uuid, uuid, uuid, text, timestamp with time zone, uuid, uuid)';
const appFunctions=[
  'auth.redeem_context_ticket(uuid, uuid)',
  'auth.current_principal_id()',
  'auth.current_actor_person_id()',
  'auth.current_family_id()',
  'auth.current_channel()',

  'learning.read_online_pilot_teacher_calendar(timestamp with time zone, timestamp with time zone)',
  'learning.read_online_pilot_student_calendar(timestamp with time zone, timestamp with time zone)',
  'learning.set_online_pilot_availability(uuid, timestamp with time zone, timestamp with time zone)',
  'learning.read_online_pilot_student_join(uuid)',
  'learning.create_online_pilot_slot(uuid, uuid, timestamp with time zone, text, text, uuid, uuid, uuid, uuid, text, integer)',
  'learning.reschedule_online_pilot_slot(uuid, timestamp with time zone, text)',
  'learning.cancel_online_pilot_slot(uuid, uuid, text)',
  'learning.complete_online_pilot_slot(uuid, uuid, text, text)',

  'academy.list_askwise_teacher_roster()',
  'academy.list_askwise_teacher_work()',
  'academy.list_askwise_teacher_exercises(uuid)',
  'academy.list_askwise_student_assignments()',
  'academy.create_askwise_exercise_version(uuid, uuid, uuid, text, integer, text, jsonb, text)',
  'academy.review_askwise_exercise_version(uuid, uuid, uuid, text)',
  'academy.publish_askwise_exercise(uuid, uuid, uuid, uuid, uuid)',
  'academy.submit_askwise_attempt(uuid, uuid, uuid, uuid, jsonb, uuid)',
  'academy.read_askwise_attempt_for_teacher(uuid)',
  'academy.review_askwise_attempt(uuid, uuid, uuid, uuid, text, text, integer, text)',
  'academy.publish_askwise_review(uuid, uuid, uuid)',
  'academy.read_askwise_published_review(uuid)',
  'academy.list_askwise_student_feedback(uuid)',
  'academy.list_askwise_student_mistakes()',

  'academy.read_askwise_attempt_media(uuid)',
  'academy.list_askwise_student_media(uuid)',
  'academy.submit_askwise_attempt_media(uuid, uuid, uuid, uuid, text, text, text, integer, uuid)',
  'academy.read_learning_report_workspace()',
  'academy.change_learning_report(text, text, uuid, uuid, uuid, text, text, uuid)',
  'academy.read_guardian_learning()',
];
const askwiseFunctions=[
  'academy.read_askwise_hint_basis(uuid)',
  'academy.record_askwise_hint(uuid, uuid, integer, integer, text)',
  'academy.append_askwise_teacher_suggestion(uuid, uuid, uuid, text, jsonb, text)',
];

async function inspectPool(pool,role,required,forbidden) {
  try {
    const {rows:[row]}=await pool.query(`WITH capabilities AS (
      SELECT f.signature,f.required,n.oid AS schema_oid,p.oid AS function_oid
      FROM (SELECT unnest($2::text[]) AS signature,true AS required
        UNION ALL SELECT unnest($3::text[]),false) f
      LEFT JOIN pg_namespace n ON n.nspname=split_part(f.signature,'.',1)
      LEFT JOIN pg_proc p ON p.pronamespace=n.oid AND p.proname=split_part(split_part(f.signature,'(',1),'.',2)
        AND oidvectortypes(p.proargtypes)=substring(f.signature FROM '\\((.*)\\)$')
    ), attempts AS (
      SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='academy' AND c.relname='askwise_attempt'
    )
    SELECT current_user::text AS active_role, session_user::text AS login,
      json_build_array(current_database(),inet_server_addr(),inet_server_port(),pg_postmaster_start_time()) AS database,
      pg_has_role(session_user,$1::name,'SET') AND NOT EXISTS (
        SELECT FROM pg_roles r WHERE (r.rolname=session_user OR pg_has_role(session_user,r.oid,'MEMBER'))
        AND (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
          OR r.rolname NOT IN (session_user,$1))
      ) AS allowed_login,
      ARRAY(SELECT signature FROM capabilities WHERE required AND (
        NOT coalesce(has_function_privilege($1,function_oid,'EXECUTE'),false)
        OR NOT coalesce(has_schema_privilege($1,schema_oid,'USAGE'),false)) ORDER BY signature) AS missing,
      NOT EXISTS (SELECT FROM capabilities WHERE NOT required AND (
        has_function_privilege($1,function_oid,'EXECUTE')
        OR has_function_privilege(session_user,function_oid,'EXECUTE'))) AS no_extra_functions,
      NOT EXISTS (SELECT FROM attempts WHERE
        has_table_privilege($1,oid,'SELECT,INSERT,UPDATE,DELETE')
        OR has_table_privilege(session_user,oid,'SELECT,INSERT,UPDATE,DELETE')) AS no_raw_attempt_access`,[role,required,forbidden]);
    if (!row) throw new Error('Missing database role snapshot');
    return row;
  } catch {
    throw new Error('ACADEMY_RUNTIME_DATABASE_UNAVAILABLE');
  }
}

/** Assemble the existing route bindings for a private host. The caller owns both
 * pools and supplies the live Core mapping and private guide/media sources.
 * Startup checks use only catalogue reads and do not issue authorization tickets. */
export async function createPrivateAcademyTeachingBindings({mode,origin,auth,appPool,binderPool,
  resolveBoundSession,resolveLesson09TeacherGuide,mediaStore,suggestFeedback}) {
  if (mode!=='development') throw new Error('ACADEMY_RUNTIME_DEVELOPMENT_REQUIRED');
  const target=new URL(origin);
  if (!['127.0.0.1','localhost'].includes(target.hostname) || !['http:','https:'].includes(target.protocol) ||
      target.origin!==origin) throw new Error('ACADEMY_PILOT_REQUIRES_LOOPBACK');
  if (auth?.origin!==origin || typeof auth.verifySession!=='function' || typeof auth.recordAccess!=='function' ||
      typeof resolveBoundSession!=='function') throw new Error('ACADEMY_RUNTIME_CORE_SESSION_REQUIRED');
  if (typeof appPool?.connect!=='function' || typeof appPool.query!=='function' || typeof binderPool?.query!=='function') {
    throw new Error('ACADEMY_RUNTIME_CANONICAL_POOLS_REQUIRED');
  }
  if (typeof resolveLesson09TeacherGuide!=='function') throw new Error('ACADEMY_RUNTIME_PRIVATE_GUIDE_REQUIRED');
  if (!mediaStore || !['get','put','discard'].every(method=>typeof mediaStore[method]==='function')) {
    throw new Error('ACADEMY_MEDIA_STORE_INVALID');
  }
  const requiredAppFunctions=[clearContext,...appFunctions];
  if (typeof suggestFeedback==='function') requiredAppFunctions.push(...askwiseFunctions);
  const [app,binder]=await Promise.all([
    inspectPool(appPool,appRole,requiredAppFunctions,[ticketIssuer]),
    inspectPool(binderPool,binderRole,[ticketIssuer],[...appFunctions,...askwiseFunctions]),
  ]);
  const safe=row=>row.allowed_login===true && row.no_extra_functions===true && row.no_raw_attempt_access===true;
  if (!safe(app) || ![appRole,app.login].includes(app.active_role)) throw new Error('ACADEMY_RUNTIME_APP_ROLE_INVALID');
  if (!safe(binder) || binder.active_role!==binderRole) throw new Error('ACADEMY_RUNTIME_BINDER_ROLE_INVALID');
  if (JSON.stringify(app.database)!==JSON.stringify(binder.database)) throw new Error('ACADEMY_RUNTIME_DATABASE_MISMATCH');
  if (app.missing.length || binder.missing.length) {
    throw new Error('ACADEMY_RUNTIME_CANONICAL_FEATURES_MISSING',{cause:{app:app.missing,binder:binder.missing}});
  }

  const shared={origin,appPool,binderPool,resolveBoundSession};
  return Object.freeze({
    FAMILY_P1_ENABLED:'1',
    CANONICAL_CUSTOMER_AUTH_ENABLED:'1',
    ACADEMY_PILOT_ENABLED:'true',
    CUSTOMER_AUTH_ORIGIN:origin,
    CANONICAL_CUSTOMER_AUTH_PROVIDER:auth,
    ACADEMY_PILOT_PROVIDER:createAcademyPilotProvider({...shared,suggestFeedback,resolveLesson09TeacherGuide,mediaStore,
      withStudentFeedback:true,withLearningReports:true,withMistakeReview:true}),
    FAMILY_LEARNING_PROVIDER:createAcademyFamilyLearningProvider({...shared,withGuardianOperations:true}),
  });
}
