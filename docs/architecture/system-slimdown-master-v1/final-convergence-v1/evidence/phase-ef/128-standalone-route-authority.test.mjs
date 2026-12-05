import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// Evidence-only harness. Imports the already built application, not copied
// route logic. Synthetic providers are injected inside workerd via Cloudflare's
// documented withEnv() API; this file is never included in the candidate tree.
const website = process.env.PHOENIX_TEST_WEBSITE ?? '/workspace/scratch/e0eb0a633109/work/website-four-realms-standalone/website/phoenix-nova-website-v5';
const require = createRequire(join(website, 'package.json'));
const { Miniflare, convertV4MiniflareOptions } = require('miniflare');
const root = join(website, 'dist/server');
const files = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]);
const origin = 'https://four-realms.synthetic.invalid';
const memberRef = 'member_' + 'a'.repeat(24);
const entry = `
import app from './index.js';
import {withEnv} from 'cloudflare:workers';

export default {
 async fetch(incoming, baseEnv, ctx) {
  const scenario=incoming.headers.get('x-test-scenario');
  const headers=new Headers(incoming.headers);
  headers.delete('x-test-scenario');
  const request=new Request(incoming,{headers});
  let grantActive=true, sessionActive=true, verified=0, reads=0, writes=0;
  const audit=[];
  const identity={customerId:'synthetic-self',sessionHash:'synthetic-session'};
  const authorized=value=>value.customerId===identity.customerId&&value.sessionHash===identity.sessionHash;
  const data=()=>({records:[{id:'01910000-0000-7000-8100-000000000001',
   from:new Date().getUTCFullYear()+'-01-01',untilBefore:new Date().getUTCFullYear()+'-02-01',
   place:'HK',absenceReason:null,expectedReturnOn:null,source:'OFFICIAL_RECORD'}],canReport:true});
  const scope=()=>({
   async assertCurrent(){return grantActive;},
   async listAuthorized(){
    reads++;
    if(scenario==='revoke-grant-during-read')grantActive=false;
    if(scenario==='revoke-session-during-read')sessionActive=false;
    return data();
   }
  });
  const provider={
   async resolveRead(value){return authorized(value)&&scenario!=='deny-grant'?scope():null;},
   async resolveReport(){writes++;return null;},
   async resolveMember(value,ref){
    return authorized(value)&&ref==='${memberRef}'&&scenario!=='deny-grant'?scope():null;
   }
  };
  const auth={
   marker:'provider-this',
   async verifySession(){
    if(this.marker!=='provider-this')throw Error('Verifier lost its bound authority');
    verified++;
    if(scenario==='signed-out'||!sessionActive)return null;
    return {id:identity.customerId,username:'Synthetic self',token_hash:identity.sessionHash,
     created_at:Date.now()-1000,valid_until:Date.now()+60000};
   },
   async recordAccess(actor,action){
    if(this.marker!=='provider-this'||actor!==identity.customerId)throw Error('Wrong audit authority');
    audit.push(action);
   }
  };
  const bindings=scenario==='default-off'?{}:{
   CANONICAL_CUSTOMER_AUTH_ENABLED:'1',CUSTOMER_AUTH_ORIGIN:'${origin}',
   ...(scenario==='missing-authority'?{}:{CANONICAL_CUSTOMER_AUTH_PROVIDER:auth}),
   FAMILY_IDENTITY_RESIDENCE_ENABLED:'true',FAMILY_IDENTITY_RESIDENCE_PROVIDER:provider,
   FAMILY_IDENTITY_PROFILE_ENABLED:'true',FAMILY_IDENTITY_MEMBER_RESIDENCE_ENABLED:'true',
   FAMILY_IDENTITY_MEMBER_RESIDENCE_PROVIDER:provider
  };
  const response=await withEnv(bindings,()=>app.fetch(request,{...baseEnv,...bindings},ctx));
  const result=new Response(response.body,response);
  result.headers.set('x-test-provider-calls',JSON.stringify({verified,reads,writes,audit}));
  return result;
 }
};
`;
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: [{ type: 'ESModule', path: join(root, 'standalone-route-evidence-entry.mjs'), contents: entry },
    ...files(root).filter(path => path.endsWith('.js')).map(path => ({ type: 'ESModule', path }))],
  modulesRoot: root,
  compatibilityDate: '2026-03-17',
  compatibilityFlags: ['nodejs_compat'],
}));
test.after(async () => mf.dispose());

const routes = [
  { path: '/api/family-services/identity-residence', method: 'GET' },
  { path: '/api/family-services/identity-member-residence', method: 'POST' },
];
for (const route of routes) {
  for (const [scenario, status, code] of [
    ['default-off', 404, 'NOT_FOUND'],
    ['missing-authority', 503, 'RESIDENCE_UNAVAILABLE'],
    ['signed-out', 401, 'SIGN_IN_REQUIRED'],
    ['allowed', 200, null],
    ['deny-grant', 403, 'ACCESS_DENIED'],
    ['revoke-grant-during-read', 403, 'ACCESS_DENIED'],
    ['revoke-session-during-read', 401, 'SIGN_IN_REQUIRED'],
    ['cross-origin', 403, 'ACCESS_DENIED'],
    ['forged-family-header', 403, 'ACCESS_DENIED'],
  ]) {
    test(`${route.method} ${route.path}: ${scenario}`, async () => {
      const headers = { 'x-test-scenario': scenario };
      if (route.method === 'POST') Object.assign(headers, { origin, 'content-type': 'application/json' });
      if (scenario === 'cross-origin') headers.origin = 'https://unrelated.synthetic.invalid';
      if (scenario === 'forged-family-header') headers['x-family-id'] = 'forged-family';
      const response = await mf.dispatchFetch(origin + route.path, {
        method: route.method, headers,
        ...(route.method === 'POST' ? { body: JSON.stringify({ memberRef }) } : {}),
      });
      const body = await response.json();
      assert.equal(response.status, status, JSON.stringify(body));
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const calls = JSON.parse(response.headers.get('x-test-provider-calls'));
      assert.equal(calls.writes, 0, 'Reading residence must not acquire write authority');
      if (code) {
        assert.deepEqual(body, { error: { code } }, 'Denied responses must not release records');
        if (['default-off', 'missing-authority', 'cross-origin', 'forged-family-header'].includes(scenario)) {
          assert.equal(calls.verified, 0);
          assert.equal(calls.reads, 0);
        }
        if (scenario === 'deny-grant') assert.equal(calls.reads, 0);
        if (scenario.startsWith('revoke-')) {
          assert.equal(calls.reads, 1);
          assert.equal(calls.verified, 2, 'Session must be checked again after data read');
        }
      } else {
        assert.equal(body.records.length, 1);
        assert.equal(body.years.length, 7);
        assert.equal(body.canReport, false, 'Read grant cannot enable residence reporting');
        assert.equal(calls.verified, 2);
        assert.equal(calls.reads, 1);
        assert.equal(calls.audit.length, 2);
      }
    });
  }
}

test('self residence POST retains separate reporting gate when read is authorized', async () => {
  const response = await mf.dispatchFetch(origin + '/api/family-services/identity-residence', {
    method: 'POST', headers: { 'x-test-scenario': 'allowed', origin, 'content-type': 'application/json' },
    body: JSON.stringify({ from: '2026-01-01', untilBefore: '2026-02-01', place: 'HK', absenceReason: null, expectedReturnOn: null }),
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: { code: 'ACCESS_DENIED' } });
  const calls = JSON.parse(response.headers.get('x-test-provider-calls'));
  assert.equal(calls.writes, 0);
  assert.equal(calls.reads, 0);
});
