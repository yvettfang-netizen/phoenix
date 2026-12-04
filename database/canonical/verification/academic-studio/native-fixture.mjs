import assert from 'node:assert/strict';
import {spawnSync, execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

// Never connects to a supplied database or data directory.
export async function openNativeFixture({bin, root, version, password, scratchParent}) {
  assert(path.isAbsolute(bin), 'Absolute POSIX or Windows PostgreSQL bin directory required');
  const parent=scratchParent ?? path.join(root,'out','academy-consolidation');
  assert(path.isAbsolute(parent), 'Absolute scratch parent directory required');
  mkdirSync(parent,{recursive:true});
  const owned=realpathSync(mkdtempSync(path.join(parent,'native-regression-')));
  assert.equal(path.dirname(owned),realpathSync(parent));
  const data=path.join(owned,'data');
  const pwfile=path.join(owned,'init-password');
  if(process.platform==='win32'){
    const account=execFileSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8',windowsHide:true});
    const sid=account.match(/S-1-5-[0-9-]+/)?.[0];
    assert(sid,'Windows user SID required');
    execFileSync('icacls.exe',[owned,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F'],{stdio:'ignore',windowsHide:true});
  }
  const exe=name=>path.join(bin,name+(process.platform==='win32'?'.exe':''));
  function run(file,args,{input,allowFailure=false,quiet=false}={}){
    const result=spawnSync(file,args,{input,encoding:'utf8',timeout:60000,
      maxBuffer:12*1024*1024,windowsHide:true,
      env:{...process.env,PGPASSWORD:password,PGCLIENTENCODING:'UTF8'},
      ...(quiet?{stdio:'ignore'}:{})});
    if(result.error)throw result.error;
    if(result.status!==0 && !allowFailure){
      throw Error(path.basename(file)+' failed: '+String(result.stderr??'').replaceAll(password,'[REDACTED]').slice(-1300));
    }
    return {status:result.status, stdout:result.stdout??'', stderr:result.stderr??''};
  }
  const actualVersion=run(exe('postgres'),['--version']).stdout.trim();
  assert.match(actualVersion,new RegExp('PostgreSQL\\) '+version+'\\.'));
  const port=await new Promise((resolve,reject)=>{
    const server=createServer();
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{
      const selected=server.address().port;
      server.close(error=>error?reject(error):resolve(selected));
    });
  });
  const driver=process.env.ACADEMY_PG_DRIVER_MANIFEST ??
    path.join(root,'Phoenix Compass/education compass/server/package.json');
  const script=fileURLToPath(new URL('./native-sql.mjs',import.meta.url));
  function checkedDirectory(directory) {
    assert.equal(realpathSync(owned),owned);
    const target=realpathSync(directory);
    assert.equal(path.dirname(target),owned);
    return target;
  }
  let activeData=data;
  const control=(...args)=>run(exe('pg_ctl'),['-D',checkedDirectory(activeData),'-w',...args],{quiet:true});
  let started=false;
  const start=(directory=data)=>{
    assert.equal(started,false);
    activeData=checkedDirectory(directory);
    const log=path.join(owned,'postgres.log');
    try {
      // All fixture clients use loopback TCP; do not depend on or expose a host socket directory.
      control('-l',log,'-o','-h 127.0.0.1 -p '+port+' -c unix_socket_directories=','start');
    } catch (error) {
      const startup=existsSync(log) ? readFileSync(log,'utf8').split(/\r?\n/)
        .filter(line=>/\bFATAL:/.test(line)).slice(-1)[0]?.replaceAll(password,'[REDACTED]') : '';
      throw new Error(startup ? 'Disposable PostgreSQL startup failed: '+startup : String(error),{cause:error});
    }
    started=true;
  };
  const stop=()=>{
    if(!started)return;
    control('-m','fast','stop');
    started=false;
  };
  const snapshot=label=>{
    assert.equal(started,false);
    assert.match(label,/^[a-z][a-z0-9-]{1,60}$/);
    const target=path.join(owned,label);
    assert(!existsSync(target));
    cpSync(checkedDirectory(activeData),target,{recursive:true,errorOnExist:true,force:false});
    if(process.platform!=='win32') chmodSync(checkedDirectory(target),0o700);
    return target;
  };
  const archiveSnapshot=(source,companion)=>{
    assert.equal(started,false);
    const ownedSource=checkedDirectory(source);
    const ownedCompanion=companion ? checkedDirectory(companion) : undefined;
    const archive=path.join(owned,'teaching-recovery.tar.gz');
    const data=path.join(owned,'transported-candidate');
    const extraction=ownedCompanion ? path.join(owned,'transported-package') : data;
    assert(!existsSync(archive) && !existsSync(data) && !existsSync(extraction));
    mkdirSync(extraction,{mode:0o700});
    const tar=process.platform==='win32' ? 'tar.exe' : 'tar';
    const entries=ownedCompanion ? [owned,path.basename(ownedSource),path.basename(ownedCompanion)] : [ownedSource,'.'];
    run(tar,['-czf',archive,'-C',...entries]);
    run(tar,['-xzf',archive,'-C',checkedDirectory(extraction)]);
    if (ownedCompanion) renameSync(path.join(extraction,path.basename(ownedSource)),data);
    return {archive,data,companion:ownedCompanion ? path.join(extraction,path.basename(ownedCompanion)) : undefined};
  };
  const sql=(input,allowFailure=false,database='phoenix_canonical_dev')=>
    run(process.execPath,[script,String(port),database,driver],{input,allowFailure});
  function installFormal() {
    const migrations=path.join(root,'database/canonical/migrations');
    const files=readdirSync(migrations).filter(name=>/^00(?:0[1-9]|[12][0-9]|3[0-7])_.*\.sql$/.test(name)).sort();
    assert.equal(files.length,37);
    for(const name of files){
      assert.match(name,/^[\w.]+$/);
      const source=readFileSync(path.join(migrations,name));
      const sha=createHash('sha256').update(source).digest('hex');
      sql(source.toString('utf8'));
      sql("INSERT INTO canonical_migrations.applied(migration_name,sha256) VALUES('"+name+"','"+sha+"');");
    }
    return files.length;
  }
  try {
    writeFileSync(pwfile,password+'\n',{flag:'wx',mode:0o600});
    try {
      run(exe('initdb'),['-D',data,'--username=phoenix_bootstrap','--auth=scram-sha-256',
        '--pwfile='+pwfile,'--encoding=UTF8','--locale=C']);
    } finally {
      unlinkSync(pwfile);
    }
    start();
    assert.equal(sql('SHOW listen_addresses;',false,'postgres').stdout.trim(),'127.0.0.1');
    assert.equal(sql('SHOW unix_socket_directories;',false,'postgres').stdout.trim(),'');
    sql('CREATE DATABASE phoenix_canonical_dev;',false,'postgres');
    return {port, owned, actualVersion, sql, installFormal, start, stop, snapshot, archiveSnapshot};
  } catch(error) {
    stop();
    throw error;
  }
}
