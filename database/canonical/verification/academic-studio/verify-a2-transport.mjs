import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {withCanonicalAcademyContext} from '../../forward-candidates/academic-studio/runtime/safe-context-pool.mjs';
import {createAcademyHandler} from '../../forward-candidates/academic-studio/runtime/academy-http.mjs';
import {createAcademyRequestScope} from '../../forward-candidates/academic-studio/runtime/academy-request.mjs';

const root=join(dirname(fileURLToPath(import.meta.url)),'../../../..');
const version=process.argv[2];
assert(['16','17'].includes(version),'PG16_OR_17_REQUIRED');

const waitTick=()=>new Promise(resolve=>setImmediate(resolve));
const id=n=>'01910000-0000-7000-8000-'+String(n).padStart(12,'0');

function clientWithQueries(queryOverride) {
  const client=new EventEmitter();
  const queries=[];
  client.query=queryOverride || (async sql=>{
    queries.push(sql);
    if(String(sql).includes('auth.current_principal_id() AS principal')) {
      return {rowCount:1,rows:[{principal:null,channel:null}]};
    }
    if(String(sql).includes('auth.current_principal_id()=$1')) return {rowCount:1,rows:[{ok:true}]};
    return {rowCount:1,rows:[]};
  });
  client.queries=queries;
  client.release=discard=>{client.released=discard;};
  return client;
}

async function testPreAbortedCheckout() {
  let connects=0;
  const reason=new Error('PRE_ABORTED');
  await assert.rejects(
    withCanonicalAcademyContext({connect(){connects++;}},async()=>null,{signal:AbortSignal.abort(reason)}),
    error=>error===reason,
  );
  assert.equal(connects,0,'pre-aborted request must not checkout a client');
}

async function testLateCheckoutIsDiscarded() {
  let callback;
  const pool={connect(next){callback=next;}};
  const controller=new AbortController();
  const pending=withCanonicalAcademyContext(pool,async()=>null,{signal:controller.signal});
  controller.abort(new Error('CLIENT_CANCELLED'));
  await assert.rejects(pending);
  const client=clientWithQueries();
  callback(null,client);
  await waitTick();
  assert.equal(client.released,true,'late checkout must be released with discard=true');
}

async function testAsyncClientErrorIsDiscarded() {
  let unblock;
  const firstQuery=new Promise(resolve=>{unblock=resolve;});
  const client=clientWithQueries(async sql=>{
    client.queries.push(sql);
    if(String(sql)==='ROLLBACK') return firstQuery;
    if(String(sql).includes('auth.current_principal_id() AS principal')) {
      return {rowCount:1,rows:[{principal:null,channel:null}]};
    }
    return {rowCount:1,rows:[]};
  });
  const pool={connect(next){next(null,client);}};
  const pending=withCanonicalAcademyContext(pool,async()=>null,{signal:AbortSignal.timeout(5000)});
  await waitTick();
  const reason=new Error('DB_CONNECTION_DROPPED');
  client.emit('error',reason);
  await assert.rejects(pending,error=>error===reason);
  unblock({rowCount:1,rows:[]});
  await waitTick();
  assert.equal(client.released,true,'async client error must discard the physical client');
}

async function testNormalScrubAndRelease() {
  const client=clientWithQueries();
  const pool={connect(next){next(null,client);}};
  const result=await withCanonicalAcademyContext(pool,async borrowed=>{
    await borrowed.query('SELECT 1');
    return 'OK';
  });
  assert.equal(result,'OK');
  assert.equal(client.released,false,'normal completion must return the client');
  assert.deepEqual(client.queries.slice(0,4),[
    'ROLLBACK','SET ROLE phoenix_canonical_app','SELECT auth.clear_context()',
    'SELECT auth.current_principal_id() AS principal, auth.current_channel() AS channel',
  ]);
  assert.equal(client.queries.at(-1),'SELECT auth.current_principal_id() AS principal, auth.current_channel() AS channel');
}

async function testHandlerRequestIdAndAbort() {
  const origin='http://127.0.0.1:39871';
  const captured={};
  const handler=createAcademyHandler({
    origin,
    scope:async(request,operation,options)=>{
      captured.request=request;
      captured.options=options;
      return {ok:true,value:await operation(null,'STUDENT')};
    },
    operations:{
      '/ok':{
        method:'GET',
        validate:()=>true,
        execute:async(_client, _input, channel)=>({status:200,body:{ok:true,channel}}),
      },
    },
  });
  const response=await handler(new Request(origin+'/ok',{headers:{origin}}));
  const requestId=response.headers.get('X-Request-ID');
  assert.equal(response.status,200);
  assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.equal(captured.options.requestId,requestId);
  assert(captured.options.signal instanceof AbortSignal);
  assert.equal(captured.request.signal.aborted,false);

  const spoofed=await handler(new Request(origin+'/ok',{
    headers:{origin,'X-Request-ID':'client-spoof'},
  }));
  assert.notEqual(spoofed.headers.get('X-Request-ID'),'client-spoof',
    'request ID must be generated by the server');

  const controller=new AbortController();
  controller.abort(new Error('CLIENT_ABORT'));
  const aborted=await handler(new Request(origin+'/ok',{headers:{origin},signal:controller.signal}));
  assert.equal(aborted.status,499);
  assert.deepEqual(await aborted.json(),{error:'CLIENT_CANCELLED'});
}

async function testStalledBodyAbortAndDeadline() {
  const origin='http://127.0.0.1:39875';
  let scoped=false;
  const handler=createAcademyHandler({
    origin,
    scope:async()=>{scoped=true;return {ok:true,value:{status:200,body:{ok:true}}};},
    operations:{
      '/slow-body-deadline':{method:'POST',validate:()=>true,execute:()=>null},
      '/slow-body-abort':{method:'POST',validate:()=>true,execute:()=>null},
    },
  });

  const deadlineState={};
  const deadlineBody=new ReadableStream({
    cancel(reason){deadlineState.reason=reason;},
  });
  const deadlineKeepAlive=setTimeout(()=>{},3_000);
  try {
    const response=await handler(new Request(origin+'/slow-body-deadline',{
      method:'POST',
      headers:{origin,'content-type':'application/json'},
      body:deadlineBody,
      duplex:'half',
    }));
    assert.equal(response.status,504,'stalled body must honor the request deadline');
    assert.equal((await response.json()).error,'REQUEST_DEADLINE_EXCEEDED');
    assert(deadlineState.reason,'deadline must cancel the stalled body reader');
  } finally {
    clearTimeout(deadlineKeepAlive);
  }

  const abortState={};
  const controller=new AbortController();
  const abortBody=new ReadableStream({
    cancel(reason){abortState.reason=reason;},
  });
  const pending=handler(new Request(origin+'/slow-body-abort',{
    method:'POST',
    headers:{origin,'content-type':'application/json'},
    body:abortBody,
    duplex:'half',
    signal:controller.signal,
  }));
  await new Promise(resolve=>setTimeout(resolve,20));
  controller.abort(new Error('STALL_CLIENT_ABORT'));
  const response=await pending;
  assert.equal(response.status,499,'client abort must cancel the stalled body reader');
  assert.deepEqual(await response.json(),{error:'CLIENT_CANCELLED'});
  assert(abortState.reason,'client abort must invoke reader.cancel');
  assert.equal(scoped,false,'stalled body must abort before scope execution');
}

async function testDeadline() {
  const origin='http://127.0.0.1:39872';
  const handler=createAcademyHandler({
    origin,
    scope:async()=>new Promise(()=>{}),
    operations:{'/slow':{method:'GET',validate:()=>true,execute:()=>null}},
  });
  // AbortSignal.timeout uses an unref'd timer; keep this unit process alive
  // until the production-equivalent 2500ms deadline fires.
  const keepAlive=setTimeout(()=>{},3_000);
  try {
    const response=await handler(new Request(origin+'/slow',{headers:{origin}}));
    assert.equal(response.status,504);
    assert.equal((await response.json()).error,'REQUEST_DEADLINE_EXCEEDED');
  } finally {
    clearTimeout(keepAlive);
  }
}

function scopeClient() {
  return clientWithQueries(async sql=>{
    scopeClient.lastQueries.push(sql);
    if(String(sql).includes('auth.current_principal_id() AS principal')) {
      return {rowCount:1,rows:[{principal:null,channel:null}]};
    }
    if(String(sql).includes('auth.redeem_context_ticket')) return {rowCount:1,rows:[]};
    if(String(sql).includes('auth.current_principal_id()=$1')) return {rowCount:1,rows:[{ok:true}]};
    return {rowCount:1,rows:[]};
  });
}
scopeClient.lastQueries=[];

async function testScopeCarriesRequestNonce() {
  const session={
    principalId:id(1),personId:id(2),sessionId:'synthetic-session',
    expiresAt:Date.now()+60_000,channel:'STUDENT',familyId:null,
  };
  const client=scopeClient();
  let issued;
  let redeemed=0;
  const appPool={connect(next){next(null,client);}};
  const binderPool={
    async query(_sql,params){issued=params;return {rowCount:1,rows:[{id:id(9)}]};},
  };
  const scope=createAcademyRequestScope({
    appPool,binderPool,resolveSession:async()=>({...session}),
  });
  const requestId='01910000-0000-7000-8000-000000009999';
  const result=await scope(new Request('http://127.0.0.1:39873/ok'),async()=>{
    redeemed++;
    return {answer:'OK'};
  },{read:true,requestId});
  assert.deepEqual(result,{ok:true,value:{answer:'OK'}});
  assert.equal(issued[5],requestId,'server request ID must become the context request nonce');
  assert.equal(redeemed,1);
}

async function testLateBinderTicketIsNotRedeemed() {
  const session={
    principalId:id(11),personId:id(12),sessionId:'late-session',
    expiresAt:Date.now()+60_000,channel:'STUDENT',familyId:null,
  };
  const client=scopeClient();
  let resolveTicket;
  let redeemed=0;
  const appPool={connect(next){next(null,client);}};
  const binderPool={
    query(){return new Promise(resolve=>{resolveTicket=resolve;});},
  };
  const scope=createAcademyRequestScope({
    appPool,binderPool,resolveSession:async()=>({...session}),
  });
  const controller=new AbortController();
  const pending=scope(
    new Request('http://127.0.0.1:39874/ok',{signal:controller.signal}),
    async()=>{redeemed++;return {answer:'NO'};},
    {read:true,signal:controller.signal,requestId:id(19)},
  );
  await waitTick();
  controller.abort(new Error('LATE_BINDER'));
  await assert.rejects(pending);
  resolveTicket({rowCount:1,rows:[{id:id(20)}]});
  await waitTick();
  assert.equal(redeemed,0,'late binder ticket must not execute the operation');
  assert.equal(client.released,true,'abort during ticket issuance must discard app client');
}

function testCandidateGuardAndLedger() {
  const auditPath=join(root,'database/canonical/forward-candidates/academic-studio/learning-card-read-audit-request-nonce.sql');
  const migrationPath=join(root,'database/canonical/migrations');
  assert(existsSync(auditPath),'audit nonce SQL must remain an unnumbered candidate');
  assert(!existsSync(join(migrationPath,'learning-card-read-audit-request-nonce.sql')),
    'audit nonce SQL must not enter formal migrations');
  const audit=readFileSync(auditPath,'utf8');
  assert.match(audit,/current_setting\('phoenix\.learning_card_audit_candidate', true\) IS DISTINCT FROM 'isolated'/);
  assert.match(audit,/current_database\(\) <> 'phoenix_canonical_dev'/);
  assert.match(audit,/audit\.record_write_decision/);
  const formal=readdirSync(migrationPath).filter(name=>/^\d{4}_.*\.sql$/.test(name));
  assert.equal(formal.length,37,'formal migration ledger input must remain 37 files');
}

await testPreAbortedCheckout();
await testLateCheckoutIsDiscarded();
await testAsyncClientErrorIsDiscarded();
await testNormalScrubAndRelease();
await testHandlerRequestIdAndAbort();
await testStalledBodyAbortAndDeadline();
await testDeadline();
await testScopeCarriesRequestNonce();
await testLateBinderTicketIsNotRedeemed();
testCandidateGuardAndLedger();
console.log('PASS A2 transport fixture (matrix label '+version+') abort/deadline/late-lease/error-discard/request-nonce/default-off guard');

