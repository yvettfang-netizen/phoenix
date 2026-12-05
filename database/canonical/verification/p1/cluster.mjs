import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {openNativeFixture} from '../academic-studio/native-fixture.mjs';
import {candidate,createCluster} from '../v0038/cluster.mjs';

export async function createP1Cluster(version) {
  const bin=process.env.P1_NATIVE_PG_BIN;
  if (bin===undefined) return createCluster(version);

  const root=process.cwd();
  const source=readFileSync(path.join(root,candidate));
  const candidateSha=createHash('sha256').update(source).digest('hex');
  const manifest=JSON.parse(readFileSync(path.join(root,path.dirname(candidate),'manifest.json'),'utf8'));
  assert.equal(candidateSha,manifest.sha256);
  const native=await openNativeFixture({bin,root,version,password:randomBytes(32).toString('hex')});
  const sql=statement=>native.sql(statement).stdout.trim();
  try {
    assert.equal(native.installFormal(),37);
    sql(source.toString('utf8'));
    sql(`INSERT INTO canonical_migrations.applied(migration_name,sha256) VALUES ('${path.basename(candidate)}','${candidateSha}');`);
    assert.equal(sql('SELECT count(*) FROM canonical_migrations.applied;'),'38');
    console.log(`PASS isolated ${native.actualVersion}: 37 formal migrations and the pinned 0038 candidate`);
    return {port:native.port,work:native.owned,version,candidateSha,sql,stop:native.stop,cleanup:native.stop,
      backend:'NATIVE_POSTGRESQL'};
  } catch (error) {
    native.stop();
    throw error;
  }
}
