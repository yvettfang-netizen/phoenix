import assert from 'node:assert/strict';
import {nativeWorkbenchGrant, readNativeWorkbenchProjection} from "./native-workbench-reader.mjs";
import { randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const database = 'phoenix_crm115_resume_fixture';
const originalRequest = '85e00fb9-6e59-4acb-bbf9-b8fab2bf34a1';
const originalLead = '01a2269a-ede1-7c4c-89bf-aea454d29517';
const project = '01940000-0115-7000-a000-000000000033';
const family = '01940000-0115-7000-a000-000000000010';
const operationPrincipal = '01940000-0115-7000-a000-000000000024';
export const educationRoles = ['resume115_portal','resume115_binder','resume115_workbench','resume115_ops_feed','resume115_operations'];
const roleNames = new Set(['parent','student','staff','adviser','founder','agent']);
const surfaces = new Set(['parent','student','identity','crm','workbench','nova','operations']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const binderRole = 'phoenix_canonical_context_binder';
const workbenchRole = 'phoenix_canonical_service_workbench';
const operationsRole = 'phoenix_canonical_app';
const denied = () => ({status:403,data:{error:'SCOPE_DENIED'}});
const unavailable = () => ({status:503,data:{error:'EDUCATION_ADAPTER_UNAVAILABLE'}});

class AdviserAssignmentDenied extends Error {}

async function queryContext(client, statement, parameters, channel) {
  try {
    return await client.query(statement, parameters);
  } catch (error) {
    if (channel === 'ADVISOR' && error?.code === 'P0001' && error.message === 'CONTEXT_ADVISOR_ASSIGNMENT_INVALID') {
      throw new AdviserAssignmentDenied('Adviser assignment is unavailable', { cause: error });
    }
    throw error;
  }
}

export async function createEducationRuntime({ socket, pgEntry, passwords = {}, publishOperations = false }) {
  assert.ok(isAbsolute(socket) && isAbsolute(pgEntry));
  assert.equal(await realpath(socket),socket);
  assert.notEqual(socket,'/run/phoenix-crm115-aabf-pg');
  assert.equal((await lstat(dirname(socket))).mode & 0o077,0);
  assert.ok((await lstat(join(socket,'.s.PGSQL.5432'))).isSocket());
  const pg = await import(pathToFileURL(pgEntry));
  const { Pool } = pg.default ?? pg;
  const pools = Object.fromEntries(educationRoles.map(user => [user,new Pool({ host:socket,port:5432,database,user,
    password:passwords[user],max:1,connectionTimeoutMillis:3000,statement_timeout:6000,
    idleTimeoutMillis:1500,application_name:'education-private-seven' })]));
  for (const pool of Object.values(pools)) pool.on('error',()=>{});
  const close = () => Promise.all(Object.values(pools).map(pool => pool.end()));

  async function issueTicket({principalId,actorPersonId,familyId,channel},requestId) {
    const binder = await pools.resume115_binder.connect();
    try {
      await binder.query(`SET ROLE ${binderRole}`);
      const result = await queryContext(binder, `SELECT auth.issue_context_ticket($1,$2,$3,$4,
        clock_timestamp()+interval '40 seconds',$5,$1) AS ticket`, [principalId,actorPersonId,familyId,channel,requestId], channel);
      await binder.query('RESET ROLE');
      binder.release();
      return result.rows[0].ticket;
    } catch (error) { binder.release(error); throw error; }
  }

  async function scoped(login, targetRole, identity, requestId, run) {
    const ticket = await issueTicket(identity,requestId);
    const client = await pools[login].connect();
    try {
      await client.query(`SET ROLE ${targetRole}`);
      await queryContext(client, 'SELECT auth.redeem_context_ticket($1,$2)', [ticket,identity.principalId], identity.channel);
      const result = await run(client);
      await client.query('SELECT auth.clear_context()');
      await client.query('RESET ROLE');
      client.release();
      return result;
    } catch (error) { client.release(error); throw error; }
  }

  async function readNativeWorkbench(resource, actor, requestId) {
    const denial = nativeWorkbenchGrant(actor, 'education', project, resource, requestId);
    if (denial) return denial;
    try {
      const {rows} = await pools.resume115_portal.query('SELECT issue115_private.read_portal($1,$2,$3,$4) AS result',
        [actor.id,actor.role,'workbench',requestId]);
      const grant = rows[0]?.result;
      if (grant?.decision !== 'ALLOW' || grant.data?.projectId !== project) return denied();
      return await scoped('resume115_workbench',workbenchRole,{...grant.data,channel:'ADVISOR'},requestId,async client => {
        const {rows} = await client.query('SELECT service.workbench_staging_staff_mixed_health($1) AS mixed',[project]);
        if (rows[0]?.mixed !== false) return denied();
        return readNativeWorkbenchProjection(client,resource,project,'EDUCATION');
      });
    } catch (error) {
      return error instanceof AdviserAssignmentDenied ? denied() : unavailable();
    }
  }

  async function runOperationsSource() {
    const { rows } = await pools.resume115_ops_feed.query('SELECT * FROM issue115_private.source_events()');
    const expected = [['7','CONTRACT_SIGNED'],['8','PAYMENT_CONFIRMED'],['9','OPENING_APPROVED']];
    assert.deepEqual(rows.map(row => [String(row.source_version),row.event_kind]),expected);
    for (const row of rows) {
      assert.equal(row.project_id,project);
      assert.match(row.source_event,/^SYNTHETIC-115-PRIVATE-OPS-000[7-9]$/);
      assert.match(row.external_reference,/^SYNTHETIC-115-PRIVATE-OPS-V1-[7-9]$/);
      assert.match(row.evidence_sha256,/^[a-f0-9]{64}$/);
    }
    const identity = {principalId:operationPrincipal,actorPersonId:null,familyId:family,channel:'INTERNAL'};
    async function publishOnce() {
      return scoped('resume115_operations',operationsRole,identity,randomUUID(),async client => {
        await client.query('BEGIN');
        for (const event of rows) {
          const result = await client.query('SELECT service.record_workbench_commercial_event($1,$2,$3,$4,$5,$6,$7,$8) AS accepted',
            [event.event_id,project,event.source_event,event.event_kind,event.external_reference,event.evidence_sha256,event.source_version,event.occurred_at]);
          assert.equal(result.rows[0].accepted,true,`source version ${event.source_version}`);
        }
        await client.query('COMMIT');
      });
    }
    await publishOnce();
    await publishOnce();
    const result = await read('operations',{id:'education-staff',role:'staff',org:'phoenix-private-staging',caseKey:'education'},randomUUID());
    assert.equal(result.status,200);
    assert.deepEqual(result.data.sourceVersions,[7,8,9]);
    assert.equal(result.data.events.length,9);
    return {source:'phoenix_operations',scope:'synthetic-private',idempotentReplay:true,sourceVersions:[7,8,9],
      events:result.data.events,additions:rows.map(row=>({type:row.event_kind,version:Number(row.source_version),
        fingerprint:row.evidence_sha256,occurredAt:row.occurred_at}))};
  }

  async function read(surface, actor, requestId) {
    if (!uuid.test(requestId ?? '')) return {status:400,data:{error:'INVALID_REQUEST_ID'}};
    if (surface==='website') return {status:200,data:{available:true}};
    if (!actor) return {status:401,data:{error:'AUTH_REQUIRED'}};
    if (actor.caseKey!=='education' || actor.org!=='phoenix-private-staging' || !roleNames.has(actor.role)
      || actor.id!==`education-${actor.role}` || !surfaces.has(surface)) return denied();
    try {
      const bound = (await pools.resume115_portal.query('SELECT issue115_private.read_portal($1,$2,$3,$4) AS result',
        [actor.id,actor.role,surface,requestId])).rows[0].result;
      if (bound?.decision!=='ALLOW') return denied();
      const metadata = {caseKey:'education',requestId};
      if (surface==='parent' || surface==='student') {
        const summary = await scoped('resume115_workbench',workbenchRole,{...bound.data,channel:'FAMILY'},requestId,
          async client => (await client.query('SELECT service.workbench_summary(10,NULL,NULL) AS result')).rows[0].result);
        if (summary?.status!=='ALLOW') return denied();
        const match = summary.data.projects.find(item => item.service_project_id===project && item.compass==='EDUCATION');
        if (!match) return denied();
        return {status:200,data:{...metadata,projectId:project,projectStatus:match.status,
          projects:[{projectId:project,title:match.name,status:match.status,stage:match.current_stage,domain:match.compass}]}};
      }
      if (surface==='workbench') {
        const snapshot = await scoped('resume115_workbench',workbenchRole,{...bound.data,channel:'ADVISOR'},requestId,async client => {
          const { rows } = await client.query('SELECT service.workbench_staging_staff_mixed_health($1) AS mixed',[project]);
          if (rows[0].mixed!==false) return null;
          return (await client.query('SELECT service.workbench_snapshot($1) AS result',[project])).rows[0].result;
        });
        if (snapshot?.status!=='ALLOW' || snapshot.data.project.staff!==true) return denied();
        const item = snapshot.data.project;
        return {status:200,data:{...metadata,originalRequest,leadId:originalLead,projectId:project,projectStatus:item.status,
          assigned:true,taskStatus:snapshot.data.tasks.find(task=>task.id==='01940000-0115-7000-a000-000000000034')?.status}};
      }
      return {status:200,data:{...metadata,...bound.data}};
    } catch (error) {
      if (error instanceof AdviserAssignmentDenied) return denied();
      // No SQL body, credential, or internal case detail is exposed to a browser.
      console.error('education adapter operation failed',surface,/^[A-Z0-9]{5}$/.test(error.code??'')?error.code:'UNKNOWN');
      return unavailable();
    }
  }

  async function readNativeFamilySummary(actor, requestId) {
    if (!actor) return {status:401,data:{error:'SESSION_REQUIRED'}};
    if (!uuid.test(requestId ?? '') || actor.caseKey !== 'education' || actor.org !== 'phoenix-private-staging' ||
        !['parent','student'].includes(actor.role) || actor.id !== `education-${actor.role}`) return denied();
    try {
      const bound = (await pools.resume115_portal.query('SELECT issue115_private.read_portal($1,$2,$3,$4) AS result',
        [actor.id,actor.role,actor.role,requestId])).rows[0].result;
      if (bound?.decision !== 'ALLOW') return denied();
      const result = await scoped('resume115_workbench',workbenchRole,{...bound.data,channel:'FAMILY'},requestId,
        async client => (await client.query('SELECT service.workbench_summary(20,NULL,NULL) AS result')).rows[0].result);
      if (result?.status !== 'ALLOW' || !Array.isArray(result.data?.projects) || result.data.projects.length !== 1 ||
          result.data.projects[0].service_project_id !== project || result.data.projects[0].compass !== 'EDUCATION') return denied();
      return {status:200,data:result.data};
    } catch (error) {
      console.error('education native family summary failed',/^[A-Z0-9]{5}$/.test(error.code??'')?error.code:'UNKNOWN');
      return unavailable();
    }
  }

  try {
    const { rows } = await pools.resume115_portal.query(`SELECT current_database() AS db,inet_server_addr() IS NULL AS socket,
      current_setting('listen_addresses') AS network,to_regprocedure('issue115_private.read_portal(text,text,text,uuid)') IS NOT NULL AS bound`);
    assert.deepEqual(rows,[{db:database,socket:true,network:'',bound:true}]);
    const operationsReceipt = publishOperations ? await runOperationsSource() : null;
    return {read,readNativeWorkbench,readNativeFamilySummary,close,runOperationsSource,operationsReceipt};
  } catch (error) { await close(); throw error; }
}
