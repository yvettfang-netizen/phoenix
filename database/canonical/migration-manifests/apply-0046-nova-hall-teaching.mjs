import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';

const migrationName = '0046_nova_hall_teaching.sql';
const migrationUrl = new URL(`../migrations/${migrationName}`,import.meta.url);
const manifestUrl = new URL('0046-nova-hall-teaching.json',import.meta.url);

function readMigration() {
  const {version,migration,baseline} = JSON.parse(readFileSync(manifestUrl,'utf8'));
  assert.equal(version,1);
  assert.equal(migration.file,migrationName);
  assert.equal(baseline.count,37);
  const bytes = readFileSync(migrationUrl);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),migration.sha256,'NOVA_HALL_MIGRATION_CHECKSUM_MISMATCH');
  const source = bytes.toString('utf8');
  assert(source.startsWith('BEGIN;\n') && source.endsWith('COMMIT;\n'),'Unexpected 0046 transaction framing');
  return {body:source.slice('BEGIN;\n'.length,-'COMMIT;\n'.length),sha256:migration.sha256};
}

function targetConfig(config) {
  assert.equal(Object.keys(config).sort().join(','),'database,databaseOid,host,port,systemIdentifier,user');
  const {host,port,user,database,databaseOid,systemIdentifier} = config;
  assert.equal(typeof host,'string');
  assert(/^[A-Za-z0-9._:-]{1,253}$/u.test(host) || (isAbsolute(host) && !/[\u0000-\u001f]/u.test(host)),
    'An explicit PostgreSQL host or absolute local socket directory is required');
  assert(Number.isInteger(port) && port>=1 && port<=65535,'An explicit PostgreSQL port is required');
  assert.match(user,/^[A-Za-z_][A-Za-z0-9_.-]{0,62}$/u);
  assert.match(database,/^[A-Za-z_][A-Za-z0-9_.-]{0,62}$/u);
  assert.match(databaseOid,/^[1-9]\d{0,9}$/u);
  assert.match(systemIdentifier,/^[1-9]\d{0,19}$/u);
  return {host,port,user,database,databaseOid,systemIdentifier};
}

export async function applyNovaHallMigration({Client,target}) {
  const {databaseOid,systemIdentifier,...connection} = targetConfig(target);
  const {body,sha256} = readMigration();
  const db = new Client({...connection,application_name:'nova-hall-migration-0046',connectionTimeoutMillis:5000});
  await db.connect();
  try {
    await db.query("BEGIN; SET LOCAL search_path=pg_catalog; SET LOCAL lock_timeout='10s'; SET LOCAL statement_timeout='120s'");
    const {rows:[actual]} = await db.query(`SELECT current_database() AS database, current_user AS username,
      (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,
      (SELECT system_identifier::text FROM pg_control_system()) AS cluster,
      NOT pg_is_in_recovery() AND current_setting('transaction_read_only')='off' AS writable,
      EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='canonical_migrations' AND c.relname='applied'
          AND c.relkind='r' AND c.relowner=to_regrole(current_user)) AS owns_ledger`);
    assert(actual.database===connection.database && actual.username===connection.user && actual.oid===databaseOid &&
      actual.cluster===systemIdentifier && actual.writable,'NOVA_HALL_MIGRATION_TARGET_MISMATCH');
    assert(actual.owns_ledger,'NOVA_HALL_MIGRATION_REQUIRES_CANONICAL_LEDGER_OWNER');
    await db.query('SELECT pg_advisory_xact_lock(2202,1)');
    const {rows:[existing]} = await db.query('SELECT sha256 FROM canonical_migrations.applied WHERE migration_name=$1',[migrationName]);
    if (existing) {
      assert.equal(existing.sha256,sha256,'NOVA_HALL_MIGRATION_LEDGER_DRIFT');
      const {rows:[installed]} = await db.query(`SELECT to_regnamespace('academy') IS NOT NULL
        AND to_regclass('auth.novahall_identity_workspaces') IS NOT NULL
        AND to_regprocedure('auth.resolve_novahall_actor(text,text)') IS NOT NULL
        AND to_regprocedure('auth.register_novahall_actor(uuid,text,text,uuid,text,uuid)') IS NOT NULL
        AND to_regprocedure('auth.revoke_novahall_actor(uuid)') IS NOT NULL
        AND to_regprocedure('academy.read_guardian_learning()') IS NOT NULL
        AND to_regprocedure('learning.read_online_pilot_teacher_calendar(timestamptz,timestamptz)') IS NOT NULL AS ready`);
      assert(installed.ready,'NOVA_HALL_MIGRATION_LEDGER_SCHEMA_DRIFT');
      await db.query('COMMIT');
      return {status:'SKIP',migration:migrationName,sha256};
    }
    await db.query(`SELECT set_config('phoenix.nova_hall_target_db',$1,true),
      set_config('phoenix.nova_hall_target_oid',$2,true),set_config('phoenix.nova_hall_target_cluster',$3,true)`,
    [connection.database,databaseOid,systemIdentifier]);
    await db.query(body);
    await db.query('INSERT INTO canonical_migrations.applied(migration_name,sha256) VALUES($1,$2)',[migrationName,sha256]);
    await db.query('COMMIT');
    return {status:'APPLIED',migration:migrationName,sha256};
  } catch(error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [mode,configPath] = process.argv.slice(2);
  const driverManifest = process.env.CANONICAL_PG_DRIVER_MANIFEST;
  assert(mode==='--apply' && configPath && isAbsolute(configPath) && process.argv.length===4,
    'Usage: apply-0046-nova-hall-teaching.mjs --apply /absolute/target.json');
  assert(driverManifest && isAbsolute(driverManifest),'Set CANONICAL_PG_DRIVER_MANIFEST to an absolute package.json path');
  const {Client} = createRequire(driverManifest)('pg');
  const result = await applyNovaHallMigration({Client,target:JSON.parse(readFileSync(configPath,'utf8'))});
  console.log(`${result.status} ${result.migration} ${result.sha256}`);
}
