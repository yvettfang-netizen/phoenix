import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {applyNovaHallMigration} from '../../migration-manifests/apply-0046-nova-hall-teaching.mjs';
import {openNativeFixture} from './native-fixture.mjs';

const [version] = process.argv.slice(2);
assert(['16','17'].includes(version));
const root = fileURLToPath(new URL('../../../../',import.meta.url));
const require = createRequire(process.env.ACADEMY_PG_DRIVER_MANIFEST ??
  new URL('../../../../Phoenix Compass/education compass/server/package.json',import.meta.url));
const {Client} = require('pg');
const password = randomBytes(32).toString('hex');
const fixture = await openNativeFixture({bin:process.env.ACADEMY_NATIVE_PG_BIN,root,version,password,
  scratchParent:process.env.ACADEMY_NATIVE_PG_SCRATCH});
const database = 'phoenix_nova_hall_migration_test';
const source = readFileSync(new URL('../../migrations/0046_nova_hall_teaching.sql',import.meta.url),'utf8');
const historicalSha = '29c153177b4177cc279fe2494e2be563bd6250f6564c57fc62e381df1c7decb2';
const baselineEnd = '0037_scoped_public_id_projection_read_audit.sql';
const familyId = '01930000-0000-7000-8000-000000100001';
let owner;

try {
  assert.equal(fixture.installFormal(),37);
  fixture.sql(`ALTER DATABASE phoenix_canonical_dev RENAME TO ${database}`,false,'postgres');
  const connection = {host:'127.0.0.1',port:fixture.port,user:'phoenix_bootstrap',database};
  class FixtureClient extends Client {
    constructor(config) { super({...config,password}); }
  }
  owner = new FixtureClient(connection);
  await owner.connect();
  const {rows:[identity]} = await owner.query(`SELECT
    (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS "databaseOid",
    (SELECT system_identifier::text FROM pg_control_system()) AS "systemIdentifier"`);
  const target = {...connection,...identity};
  const apply = (overrides={}) => applyNovaHallMigration({Client:FixtureClient,target:{...target,...overrides}});
  async function assertClean(stage) {
    const {rows:[row]} = await owner.query(`SELECT count(*)::int AS count,
      to_regnamespace('academy') IS NULL AS academy_absent,
      to_regclass('learning.academy_staff_grants') IS NULL AS grants_absent,
      to_regclass('learning.online_pilot_detail') IS NULL AS scheduling_absent,
      to_regprocedure('auth.resolve_novahall_actor(text,text)') IS NULL AS binding_absent
      FROM canonical_migrations.applied`);
    assert.deepEqual(row,{count:37,academy_absent:true,grants_absent:true,scheduling_absent:true,binding_absent:true},stage);
  }

  await assert.rejects(owner.query(source),/NOVA_HALL_MIGRATION_TARGET_MISMATCH/u);
  await owner.query('ROLLBACK');
  await assert.rejects(apply({databaseOid:String(Number(identity.databaseOid)+1)}),/NOVA_HALL_MIGRATION_TARGET_MISMATCH/u);
  await assert.rejects(apply({systemIdentifier:String(BigInt(identity.systemIdentifier)-1n)}),/NOVA_HALL_MIGRATION_TARGET_MISMATCH/u);
  await assertClean('unbound/wrong target');
  console.log('PASS unbound invocation, wrong database OID and wrong cluster identity refused');

  await owner.query('UPDATE canonical_migrations.applied SET sha256=$1 WHERE migration_name=$2',['0'.repeat(64),baselineEnd]);
  await assert.rejects(apply(),/NOVA_HALL_MIGRATION_REQUIRES_EXACT_CANONICAL_0037_LEDGER/u);
  await owner.query('UPDATE canonical_migrations.applied SET sha256=$1 WHERE migration_name=$2',[historicalSha,baselineEnd]);
  await owner.query('CREATE SCHEMA academy');
  await assert.rejects(apply(),/NOVA_HALL_MIGRATION_PARTIAL_OR_EXISTING_CANDIDATE_REFUSED/u);
  await owner.query('DROP SCHEMA academy');
  await assertClean('ledger drift and partially present candidate');
  console.log('PASS changed historical digest and partial candidate refused');

  // Simulate an installation-time database error after early Academy DDL.
  await owner.query(`CREATE FUNCTION public.abort_0046_fixture() RETURNS event_trigger LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'FIXTURE_FAILURE_AFTER_EARLY_DDL'; END $$;
    CREATE EVENT TRIGGER abort_0046_fixture ON ddl_command_start WHEN TAG IN ('CREATE SCHEMA')
    EXECUTE FUNCTION public.abort_0046_fixture()`);
  await assert.rejects(apply(),/FIXTURE_FAILURE_AFTER_EARLY_DDL/u);
  await owner.query('DROP EVENT TRIGGER abort_0046_fixture; DROP FUNCTION public.abort_0046_fixture()');
  await assertClean('failure after early DDL');
  console.log('PASS late DDL failure left schema, historical ledger and new ledger entry unmodified');

  await owner.query('INSERT INTO core.families(family_id,display_name) VALUES ($1,$2)',[familyId,'Synthetic preserved family']);
  const [first,second] = await Promise.all([apply(),apply()]);
  assert.deepEqual([first.status,second.status].sort(),['APPLIED','SKIP']);
  assert.equal(first.sha256,second.sha256);
  assert.equal((await apply()).status,'SKIP');
  const {rows:[installed]} = await owner.query(`SELECT (SELECT count(*)::int FROM canonical_migrations.applied) AS count,
    (SELECT display_name FROM core.families WHERE family_id=$1) AS family,
    (SELECT count(*)::int FROM learning.academy_staff_grants) AS staff_grants,
    (SELECT count(*)::int FROM academy.askwise_assignment) AS assignments,
    to_regclass('education.assessment_attempt') IS NULL AS unrelated_assessment_absent`,[familyId]);
  assert.deepEqual(installed,{count:38,family:'Synthetic preserved family',staff_grants:0,assignments:0,unrelated_assessment_absent:true});
  console.log('PASS concurrent apply and retry record exactly one 0046, preserve existing data and seed no Academy rows');

  for (const [login,role] of [
    ['academy_migration_binder','phoenix_canonical_context_binder'],['academy_migration_app','phoenix_canonical_app'],
  ]) {
    await owner.query(`CREATE ROLE ${login} LOGIN NOINHERIT PASSWORD '${password}';
      GRANT CONNECT ON DATABASE ${database} TO ${login};
      GRANT ${role} TO ${login} WITH INHERIT FALSE,SET TRUE`);
  }
  const binder = new FixtureClient({...connection,user:'academy_migration_binder'});
  const app = new FixtureClient({...connection,user:'academy_migration_app'});
  try {
    await Promise.all([binder.connect(),app.connect()]);
    await Promise.all([binder.query('SET ROLE phoenix_canonical_context_binder'),app.query('SET ROLE phoenix_canonical_app')]);
    const {rows:[grants]} = await owner.query(`SELECT
      has_function_privilege('phoenix_canonical_app','learning.read_online_pilot_teacher_calendar(timestamptz,timestamptz)','EXECUTE')
      AND has_function_privilege('phoenix_canonical_app','academy.read_guardian_learning()','EXECUTE')
      AND has_function_privilege('phoenix_canonical_app','academy.read_askwise_attempt_media(uuid)','EXECUTE')
      AND has_function_privilege('phoenix_canonical_context_binder','auth.resolve_novahall_actor(text,text)','EXECUTE')
      AND NOT has_function_privilege('phoenix_canonical_app','auth.resolve_novahall_actor(text,text)','EXECUTE')
      AND NOT has_function_privilege('phoenix_canonical_context_binder','academy.read_guardian_learning()','EXECUTE')
      AND NOT has_table_privilege('phoenix_canonical_app','academy.askwise_attempt','SELECT,INSERT,UPDATE,DELETE') AS separated`);
    assert(grants.separated);
    await assert.rejects(app.query("SELECT * FROM auth.resolve_novahall_actor('https://example.invalid','unbound')"),/permission denied/u);
    await assert.rejects(binder.query('SELECT academy.read_guardian_learning()'),/permission denied/u);
    const unbound = await binder.query("SELECT * FROM auth.resolve_novahall_actor('https://example.invalid','unbound')");
    assert.deepEqual(unbound.rows,[]);
    const {assertNovaHallActorResolution} = await import('./nova-hall-https-mail/v5/nova-hall-actor-fixture.mjs');
    await assertNovaHallActorResolution({
      ownerQuery:owner.query.bind(owner),binderQuery:binder.query.bind(binder),appQuery:app.query.bind(app),
    });
    console.log(`PASS PostgreSQL ${version} 0046 permission separation and real Canonical actor resolution`);
  } finally {
    await Promise.all([binder.end(),app.end()]);
  }
} finally {
  await owner?.end();
  fixture.stop();
}
