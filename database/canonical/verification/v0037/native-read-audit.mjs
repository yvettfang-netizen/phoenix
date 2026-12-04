import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,realpathSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openNativeFixture} from '../academic-studio/native-fixture.mjs';
import {runReadAuditRegression} from './read-audit-regression.mjs';
import {runBrokerSessionRegression} from './broker-session-regression.mjs';
import {seedFamilyProjection} from './projection-fixture.mjs';
import './verify-source.mjs';

const root=fileURLToPath(new URL('../../../..',import.meta.url));
const version=process.argv[2];
assert(['16','17'].includes(version));
assert(process.env.FAMILY_NATIVE_PG_BIN,'An absolute path to matching reviewed PostgreSQL binaries is required');
const {Pool}=createRequire(path.join(root,'Phoenix Compass/education compass/server/package.json'))('pg');
const id=n=>`01910000-0000-7000-8000-${n.toString(16).padStart(12,'0')}`;
const issuer='https://family-projection.synthetic.invalid';
const familyKey=letter=>'fam_'+letter.repeat(32);
const password=()=>randomBytes(32).toString('hex');
const db=await openNativeFixture({root,version,bin:process.env.FAMILY_NATIVE_PG_BIN,password:password()});
const appPassword=password();
const binderPassword=password();
const sql=(fixture,statement)=>fixture.sql(statement).stdout.trim();
const connection=(fixture,user,secret)=>({host:'127.0.0.1',port:fixture.port,database:'phoenix_canonical_dev',
  user,password:secret});
const readServerLogs=()=>readFileSync(path.join(db.owned,'postgres.log'),'utf8');
const audit={db,sql,connection,Pool,appPassword,binderPassword,id,issuer,familyKey,randomUUID,readServerLogs};
const ledger=()=>sql(db,`SELECT encode(sha256(convert_to(string_agg(migration_name||sha256,',' ORDER BY migration_name),'UTF8')),'hex')
  FROM canonical_migrations.applied;`);
const auditEvidence=()=>sql(db,`SELECT encode(sha256(convert_to(string_agg(to_jsonb(a)::text,E'\n' ORDER BY event_id),'UTF8')),'hex')
  FROM audit.access_events a;`);
const clusterParent=realpathSync(path.join(root,'out','academy-consolidation'));

async function verifyOwnedProjection(stage) {
  await runReadAuditRegression(audit);
  const work=path.join(db.owned,stage);
  mkdirSync(work,{mode:0o700});
  const credentials=[];
  try {
    await runBrokerSessionRegression({...audit,root,work,
      assertOwned:()=>{
        assert.equal(path.dirname(realpathSync(db.owned)),clusterParent);
        assert.match(path.basename(db.owned),/^native-regression-[A-Za-z0-9]+$/);
        assert.equal(sql(db,'SHOW listen_addresses;'),'127.0.0.1');
      },
      save:(file,value)=>{
        assert.equal(path.dirname(file),work);
        writeFileSync(file,value,{mode:0o600,flag:'wx'});
        credentials.push(file);
      }});
  } finally {
    for (const file of credentials) unlinkSync(file);
    rmdirSync(work);
  }
}

try {
  assert.equal(db.installFormal(),37);
  const originalLedger=ledger();
  seedFamilyProjection(audit);
  console.log(`PASS installed 37 exact migrations and the shared synthetic Family projection fixture on ${db.actualVersion}`);
  await verifyOwnedProjection('fresh-broker');
  const preservedAudit=auditEvidence();
  assert.match(preservedAudit,/^[a-f0-9]{64}$/);

  db.stop();
  const saved=db.snapshot('family-read-audit');
  const {data}=db.archiveSnapshot(saved);
  db.start(data);
  assert.equal(auditEvidence(),preservedAudit);
  assert.equal(ledger(),originalLedger);
  await verifyOwnedProjection('restored-broker');
  assert.equal(ledger(),originalLedger);
  console.log('PASS Family read audit and broker HTTP after independent archive recovery; existing audit history and migration ledger preserved');
  console.log(JSON.stringify({result:'PASS',sourceSha:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
    sourceState:execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim()?'WORKING_TREE':'COMMITTED',
    postgres:db.actualVersion,scope:'NATIVE_FAMILY_SQL_AND_BROKER_HTTP',ledger:originalLedger,seededAuditPreserved:true}));
} finally {
  db.stop();
}
