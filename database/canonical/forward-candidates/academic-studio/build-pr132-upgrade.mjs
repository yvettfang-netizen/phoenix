import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const readCandidate = file => readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n');

// These PostgreSQL function bodies come from the verified PR #132 source tree
// 0d5c47f840bac2dee0f242754434a61a26a59537. Also check submit and list, which
// provide the retained attempt predecessor and must already be installed.
const baselineFunctions = [
  ['academy.create_askwise_exercise_version(uuid,uuid,uuid,text,integer,text,jsonb,text)','31f3e964ea8cade9a1a8543805a5cfcc639b566b4ff73144db0bbae2c059e893'],
  ['academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text)','6a97bf74509721ffd39a76cc5721dd5a613e04229c37e4ecf86c885fe390f88b'],
  ['academy.read_askwise_published_review(uuid)','e929e2c93a934ba063a381eb5a947904103acad501c54f6fd073e320c4e14ff5'],
  ['academy.submit_askwise_attempt(uuid,uuid,uuid,uuid,jsonb,uuid)','daa0e6e43b2dd1121712b1f6c47d86c5418e21cd54bb44f237292cfbc4fde459'],
  ['academy.list_askwise_student_assignments()','79bed4878a19752fd836b1ec6e528b17d42eb55fbe921cc9d5e5fdf39a7ed535'],
  ['learning.read_online_pilot_student_calendar(timestamptz,timestamptz)','8d75b34059b667c8e2a20f20dd910b0daa1c828ec9fa012700d0b5d88365008d'],
];

function routine(source,name,{replace=false,sqlReturn=false}={}) {
  const prefix=`\nCREATE FUNCTION ${name}(`;
  const chunks=source.split(prefix);
  assert.equal(chunks.length,2,`Expected one authoritative definition for ${name}`);
  const ending=sqlReturn ? '\nEND;' : '\n$fn$;';
  const stop=chunks[1].indexOf(ending);
  assert(stop>=0,`Missing expected routine terminator for ${name}`);
  return `CREATE ${replace ? 'OR REPLACE ' : ''}FUNCTION ${name}(${chunks[1].slice(0,stop+ending.length)}`;
}

function transactionalCandidate(file,flag) {
  const lines=readCandidate(file).trimEnd().split('\n');
  const start=lines.indexOf('BEGIN;');
  assert(start>=0 && lines.at(-1)==='COMMIT;',`Expected outer transaction in ${file}`);
  return `SET LOCAL phoenix.${flag} = 'isolated';\n${lines.slice(start+1,-1).join('\n')}`;
}

export function buildPr132Upgrade() {
  const assignments=readCandidate('askwise-assignments.sql');
  const calendar=readCandidate('scheduling-online-pilot.sql');
  const expected=baselineFunctions.map(([signature,digest])=>`    ('${signature}','${digest}')`).join(',\n');

  return [
    `-- Unnumbered, isolated upgrade from the verified PR #132 candidate.
BEGIN;
SET LOCAL search_path = pg_catalog;

DO $upgrade_guard$
BEGIN
  IF current_database() <> 'phoenix_canonical_dev'
     OR current_setting('phoenix.academic_pr132_upgrade_candidate',true) IS DISTINCT FROM 'isolated' THEN
    RAISE EXCEPTION 'PR132_UPGRADE_REQUIRES_ISOLATED_CANONICAL_COPY';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('phoenix.academic_pr132_upgrade_candidate'));
  IF (SELECT count(*) FROM canonical_migrations.applied) <> 37
     OR NOT EXISTS (SELECT FROM canonical_migrations.applied
       WHERE migration_name = '0037_scoped_public_id_projection_read_audit.sql')
     OR NOT EXISTS (SELECT FROM pg_class c
       WHERE c.oid = 'academy.askwise_official_review'::regclass
         AND c.relowner = to_regrole(current_user) AND c.relrowsecurity AND c.relforcerowsecurity)
     OR EXISTS (SELECT FROM pg_attribute a
       WHERE a.attrelid = 'academy.askwise_official_review'::regclass
         AND NOT a.attisdropped AND a.attname IN ('mistake_reason','points','max_points'))
     OR to_regclass('academy.askwise_review_publication_assignment_idx') IS NOT NULL
     OR to_regprocedure('academy.list_askwise_teacher_roster()') IS NULL
     OR to_regprocedure('academy.list_askwise_teacher_work()') IS NULL
     OR to_regprocedure('academy.read_askwise_hint_basis(uuid)') IS NULL
     OR to_regprocedure('academy.list_askwise_student_mistakes()') IS NOT NULL
     OR EXISTS (
       SELECT FROM (VALUES
${expected}
       ) AS baseline(signature,digest)
       LEFT JOIN pg_proc p ON p.oid = to_regprocedure(baseline.signature)
       WHERE p.oid IS NULL OR p.proowner <> to_regrole(current_user) OR NOT p.prosecdef
         OR encode(sha256(convert_to(replace(p.prosrc,E'\\r\\n',E'\\n'),'UTF8')),'hex') <> baseline.digest
     ) THEN
    RAISE EXCEPTION 'PR132_UPGRADE_SOURCE_MISMATCH';
  END IF;
END
$upgrade_guard$;

ALTER TABLE academy.askwise_official_review
  ADD COLUMN mistake_reason text CHECK (mistake_reason IS NULL OR (
    decision IN ('NEEDS_REVISION','INCORRECT')
    AND length(mistake_reason)<=500 AND mistake_reason ~ '[^[:space:]]'
  )),
  ADD COLUMN points integer,
  ADD COLUMN max_points integer,
  ADD CHECK ((points IS NULL AND max_points IS NULL)
    OR (points IS NOT NULL AND max_points IS NOT NULL
      AND max_points BETWEEN 1 AND 1000 AND points BETWEEN 0 AND max_points));

CREATE INDEX askwise_review_publication_assignment_idx
  ON academy.askwise_review_publication(assignment_id, exercise_version_id, attempt_id, published_at DESC, publication_id DESC);`,
    routine(assignments,'academy.project_classroom_plan'),
    routine(assignments,'academy.project_student_prompt',{replace:true,sqlReturn:true}),
    routine(assignments,'academy.askwise_rubric_max_points',{sqlReturn:true}),
    routine(assignments,'academy.list_askwise_teacher_exercises'),
    routine(assignments,'academy.create_askwise_exercise_version',{replace:true}),
    'DROP FUNCTION academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text);',
    routine(assignments,'academy.review_askwise_attempt'),
    'DROP FUNCTION academy.read_askwise_published_review(uuid);',
    routine(assignments,'academy.read_askwise_published_review'),
    'DROP FUNCTION learning.read_online_pilot_student_calendar(timestamptz,timestamptz);',
    routine(calendar,'learning.read_online_pilot_student_calendar'),
    `REVOKE ALL ON FUNCTION academy.project_classroom_plan(jsonb,text),
  academy.project_student_prompt(jsonb),academy.askwise_rubric_max_points(jsonb),
  academy.list_askwise_teacher_exercises(uuid),
  academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text),
  academy.read_askwise_published_review(uuid),learning.read_online_pilot_student_calendar(timestamptz,timestamptz)
  FROM PUBLIC,phoenix_canonical_app,phoenix_canonical_reader,phoenix_canonical_context_binder;
GRANT EXECUTE ON FUNCTION academy.list_askwise_teacher_exercises(uuid),
  academy.review_askwise_attempt(uuid,uuid,uuid,uuid,text,text,integer,text),
  academy.read_askwise_published_review(uuid),learning.read_online_pilot_student_calendar(timestamptz,timestamptz)
  TO phoenix_canonical_app;
GRANT EXECUTE ON FUNCTION academy.read_askwise_published_review(uuid) TO phoenix_canonical_reader;`,
    transactionalCandidate('askwise-student-feedback.sql','academic_student_feedback_candidate'),
    transactionalCandidate('askwise-attempt-media.sql','academic_attempt_media_candidate'),
    transactionalCandidate('askwise-guardian-operations.sql','academic_guardian_operations_candidate'),
    transactionalCandidate('learning-report-workspace.sql','academic_learning_report_candidate'),
    'COMMIT;\n',
  ].join('\n\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) process.stdout.write(buildPr132Upgrade());
