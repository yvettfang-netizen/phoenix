import assert from 'node:assert/strict';
import {spawnSync, execFileSync} from 'node:child_process';
import {randomBytes, createHash} from 'node:crypto';
import {cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, realpathSync, unlinkSync} from 'node:fs';
import path from 'node:path';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

// Fresh owned loopback cluster only; never accepts a database URL or an existing
// data directory. Retains non-secret evidence and stopped data for follow-up.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const require=createRequire(process.env.ACADEMY_PG_DRIVER_MANIFEST ?? path.join(root,'Phoenix Compass/education compass/server/package.json'));
const {Client}=require('pg');
const bin=process.env.EDUCATION_LIVE_PG_BIN;
assert(bin && path.isAbsolute(bin), 'Set EDUCATION_LIVE_PG_BIN to reviewed native PostgreSQL binaries');
const version=execFileSync(path.join(bin,'postgres.exe'),['--version'],{encoding:'utf8',windowsHide:true}).trim();
assert(/PostgreSQL\) (16|17)\./.test(version),'Actual PG16 or PG17 server required');
const base=path.join(root,'out','academy-consolidation'); mkdirSync(base,{recursive:true});
const work=mkdtempSync(path.join(base,'native-')); const owned=realpathSync(work);
assert.equal(path.dirname(owned),realpathSync(base));
const password=randomBytes(32).toString('base64url');
const pwfile=path.join(work,'init-password'); writeFileSync(pwfile,password+'\n',{flag:'wx',mode:0o600});
// Remove inherited Windows ACLs before writing/starting a synthetic cluster.
if(process.platform==='win32'){
  const sid=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8',windowsHide:true}).match(/S-1-5-[0-9-]+/)?.[0];
  assert(sid,'Windows user SID required');
  execFileSync('icacls.exe',[work,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F'],{stdio:'ignore',windowsHide:true});
  execFileSync('icacls.exe',[pwfile,'/inheritance:r','/grant:r','*'+sid+':F'],{stdio:'ignore',windowsHide:true});
}
const report={schemaVersion:'academy-combination-native.v1',startedAt:new Date().toISOString(),
  sourceSha:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',windowsHide:true}).trim(),
  sourceState:execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8',windowsHide:true}).trim()?'WORKING_TREE':'COMMITTED',
  verifierSha256:createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex'),
  postgres:version,scope:'SYNTHETIC_FRESH_LOOPBACK_ONLY',checks:[],status:'RUNNING',stopped:false};
const hash=x=>createHash('sha256').update(x).digest('hex');
const check=(name,value)=>{assert(value,name);report.checks.push({name,status:'PASS'});console.log('PASS '+name);};
const run=(exe,args)=>{
  // A Windows PostgreSQL daemon can inherit pg_ctl's pipe handles. Do not keep
  // a synchronous caller waiting for EOF from the long-lived server process.
  const r=spawnSync(path.join(bin,exe),args,{encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:5e6,
    ...(exe==='pg_ctl.exe'?{stdio:'ignore'}:{})});
  // Errors contain no connection strings, SQL parameters or generated secrets.
  if(r.status!==0)throw new Error(exe+' failed ('+r.status+'): '+String(r.stderr||r.error||'').replaceAll(password,'[REDACTED]').slice(-1200));
  return r.stdout;
};
const data=path.join(work,'data'); let activeData=data,started=false,client;
try{
  run('initdb.exe',['-D',data,'--username=phoenix_bootstrap','--auth=scram-sha-256','--pwfile='+pwfile,'--encoding=UTF8','--locale=C']);
  unlinkSync(pwfile);
  const port=await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(error=>error?reject(error):resolve(p));});});
  const start=directory=>{
    assert.equal(path.dirname(realpathSync(directory)),owned);
    run('pg_ctl.exe',['-D',directory,'-l',path.join(work,'postgres.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start']);
    activeData=directory;
    started=true;
  };
  const connect=async()=>{
    const db=new Client({host:'127.0.0.1',port,user:'phoenix_bootstrap',password,database:'phoenix_canonical_dev',connectionTimeoutMillis:5000});
    await db.connect();
    return db;
  };
  const stop=async()=>{
    await client.end();
    client=undefined;
    run('pg_ctl.exe',['-D',activeData,'-w','-m','fast','stop']);
    started=false;
  };
  const snapshot=(source,label)=>{
    assert.equal(started,false);
    assert.equal(path.dirname(realpathSync(source)),owned);
    const target=path.join(owned,label);
    cpSync(source,target,{recursive:true,errorOnExist:true,force:false});
    return target;
  };
  start(data);
  client=new Client({host:'127.0.0.1',port,user:'phoenix_bootstrap',password,database:'postgres',connectionTimeoutMillis:5000});
  await client.connect(); await client.query('CREATE DATABASE phoenix_canonical_dev'); await client.end();
  client=await connect();
  check('server is loopback-only',(await client.query('SHOW listen_addresses')).rows[0].listen_addresses==='127.0.0.1');
  check('fresh database has no application schemas',(await client.query("SELECT count(*)::int AS n FROM pg_namespace WHERE nspname IN ('core','auth','learning')")).rows[0].n===0);
  const directory=path.join(root,'database/canonical/migrations');
  const files=readdirSync(directory).filter(n=>/^00(?:0[1-9]|[12][0-9]|3[0-7])_.*\.sql$/.test(n)).sort();assert.equal(files.length,37);
  report.migrations=[];
  for(const name of files){
    const bytes=readFileSync(path.join(directory,name)),digest=hash(bytes);
    await client.query(bytes.toString('utf8'));
    await client.query('INSERT INTO canonical_migrations.applied(migration_name,sha256) VALUES($1,$2)',[name,digest]);
    report.migrations.push({name,sha256:digest});
  }
  check('formal 0001–0037 fresh install',(await client.query('SELECT count(*)::int AS n FROM canonical_migrations.applied')).rows[0].n===37);
  const ledger=(await client.query('SELECT migration_name,sha256 FROM canonical_migrations.applied ORDER BY migration_name')).rows;
  check('ledger equals current raw source bytes',ledger.every((r,i)=>r.migration_name===report.migrations[i].name && r.sha256.trim()===report.migrations[i].sha256));
  const candidates=[
    ['001_identity_context.sql','phoenix.academic_studio_candidate'],
    ['scheduling-b0.sql','phoenix.academic_scheduling_candidate'],
    ['assessments-c0.sql','phoenix.academic_assessment_candidate']
  ];
  report.candidates=[];
  const protectedRead="SELECT md5(pg_get_functiondef('learning.can_read_sensitive(uuid,uuid,uuid)'::regprocedure)) AS digest";
  const original=(await client.query(protectedRead)).rows[0].digest;
  const probe='01910000-0000-7000-8000-000000000101';
  await client.query("INSERT INTO core.people(person_id,display_name) VALUES($1,'Synthetic recovery probe')",[probe]);
  await stop();
  const preCandidate=snapshot(data,'pre-candidate-backup');
  start(data);
  client=await connect();
  for(const [name,setting] of candidates){
    const bytes=readFileSync(path.join(root,'database/canonical/forward-candidates/academic-studio',name));
    await client.query(`SET ${setting}='isolated'`);
    await client.query(bytes.toString('utf8'));
    report.candidates.push({name,sha256:hash(bytes)});
    let denied=false;
    try{await client.query(bytes.toString('utf8'));}catch(error){
      await client.query('ROLLBACK');
      if(!/ALREADY_PRESENT|S1_OVERLAP/.test(error.message))throw error;
      denied=true;
    }
    check(name+' duplicate installation refused atomically',denied);
  }
  check('combined candidate keeps exactly one new Learning read authority',(await client.query(protectedRead)).rows[0].digest!==original);
  check('combined candidate preserves formal raw migration ledger',JSON.stringify((await client.query('SELECT migration_name,sha256 FROM canonical_migrations.applied ORDER BY migration_name')).rows)===JSON.stringify(ledger));
  for(const name of ['learning.academy_staff_grants','learning.room','learning.schedule_slot_participant','education.assessment_attempt','education.assessment_result']){
    const result=await client.query("SELECT relrowsecurity AND relforcerowsecurity AND NOT has_table_privilege('phoenix_canonical_app',oid,'SELECT') AND NOT has_table_privilege('phoenix_canonical_app',oid,'INSERT') AS ok FROM pg_class WHERE oid=$1::regclass",[name]);
    check(name+' forces RLS and denies direct app reads and inserts',result.rows[0].ok);
  }
  check('combined candidate preserves the Core ticket issuer',Boolean((await client.query("SELECT to_regprocedure('auth.issue_context_ticket(uuid,uuid,uuid,text,timestamptz,uuid,uuid)') IS NOT NULL AS ok")).rows[0].ok));
  await client.query("INSERT INTO core.student_profiles(person_id) VALUES($1)",[probe]);
  await client.query("INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES($1,$2,'FAMILY','ACTIVE')",
    ['01910000-0000-7000-8000-000000000102',probe]);
  await client.query("INSERT INTO education.assessment_attempt(attempt_id,student_person_id,instrument_code,instrument_version,source_kind,sitting_date,recorded_by_principal_id) VALUES($1,$2,'IELTS','SYNTHETIC_V1','SELF_REPORTED',CURRENT_DATE,$3)",
    ['01910000-0000-7000-8000-000000000103',probe,'01910000-0000-7000-8000-000000000102']);
  const after=(await client.query(protectedRead)).rows[0].digest;
  await stop();
  const candidateRestore=snapshot(data,'candidate-recovery');
  start(candidateRestore);
  client=await connect();
  check('cold recovery preserves candidate function and assessment fixture',(await client.query(protectedRead)).rows[0].digest===after &&
    (await client.query('SELECT instrument_code FROM education.assessment_attempt')).rows[0].instrument_code==='IELTS');
  await client.query('SET ROLE phoenix_canonical_app');
  check('restored application connection has no inherited identity',(await client.query('SELECT auth.current_principal_id() IS NULL AS ok')).rows[0].ok);
  await client.query('RESET ROLE');
  await stop();
  const rollbackRestore=snapshot(preCandidate,'pre-candidate-recovery');
  start(rollbackRestore);
  client=await connect();
  const probeRow=await client.query('SELECT display_name FROM core.people WHERE person_id=$1',[probe]);
  check('pre-install recovery restores original read function and preserves preexisting probe',
    (await client.query(protectedRead)).rows[0].digest===original && probeRow.rows[0].display_name==='Synthetic recovery probe');
  check('pre-install recovery has no candidate objects and keeps the formal ledger',
    (await client.query("SELECT to_regclass('learning.academy_staff_grants') IS NULL AND to_regclass('learning.room') IS NULL AND to_regclass('education.assessment_attempt') IS NULL AS ok")).rows[0].ok &&
    JSON.stringify((await client.query('SELECT migration_name,sha256 FROM canonical_migrations.applied ORDER BY migration_name')).rows)===JSON.stringify(ledger));
  for(const [name,setting] of candidates){
    await client.query(`SET ${setting}='isolated'`);
    await client.query(readFileSync(path.join(root,'database/canonical/forward-candidates/academic-studio',name),'utf8'));
  }
  check('all candidates reinstall on the recovered pre-install baseline',
    (await client.query(protectedRead)).rows[0].digest===after &&
    (await client.query("SELECT to_regclass('learning.room') IS NOT NULL AND to_regclass('education.assessment_attempt') IS NOT NULL AS ok")).rows[0].ok);
  report.recoveryMethod='COLD_SYNTHETIC_CLUSTER_COPY_INTO_DISTINCT_OWNED_DIRECTORIES';
  report.status='PASS';
}catch(error){report.status='FAIL';report.failure=String(error.message).replaceAll(password,'[REDACTED]');throw error;}
finally{
  await client?.end().catch(()=>{});
  if(started){
    assert.equal(realpathSync(work),owned);
    assert.equal(path.dirname(path.resolve(activeData)),owned);
    run('pg_ctl.exe',['-D',activeData,'-w','-m','fast','stop']);
    report.stopped=true;
  }
  report.finishedAt=new Date().toISOString();
  writeFileSync(path.join(work,'combination-evidence.json'),JSON.stringify(report,null,2)+'\n');
  console.log('EVIDENCE '+path.join(work,'combination-evidence.json'));
}
