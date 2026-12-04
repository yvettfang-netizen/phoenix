import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {basename,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {createVerificationCertificates} from '../verify/certificates.mjs';
import {createV5CoreBackchannel} from './core-backchannel.mjs';
import {checkedDeploymentOrigins} from './ingress-origins.mjs';
import {createV5OidcSession} from './oidc-session.mjs';
import {createV5IngressHandler} from './serve-v5-ingress.mjs';
import {openV5HttpsTransport} from './transport-https.mjs';

const origin = 'https://learning.example.org';
const issuer = 'https://identity.example.org/canonical-identity';
const callbackUri = origin+'/__pilot/oidc/callback';
const bundledOpenSsl = 'C:/Program Files/Git/usr/bin/openssl.exe';
const openssl = process.env.NOVA_V5_OPENSSL ?? (existsSync(bundledOpenSsl) ? bundledOpenSsl : 'openssl');
const scratch = realpathSync(fileURLToPath(new URL('.',import.meta.url)));

function temp() { return mkdtempSync(join(scratch,'v5-ingress-test-')); }
function clean(path) {
  const resolved = realpathSync(path);
  assert.equal(dirname(resolved),scratch);
  assert.match(basename(resolved),/^v5-ingress-test-[A-Za-z0-9]+$/);
  rmSync(resolved,{recursive:true});
}

test('exact callback, independent HTTPS hosts and non-loopback authority are required', () => {
  assert.equal(checkedDeploymentOrigins({origin,issuer,callbackUri}).v5.origin,origin);
  for (const invalid of [
    {callbackUri:callbackUri+'?ambiguous=1'}, {callbackUri:origin+'/elsewhere'},
    {issuer:origin+':9443/canonical-identity'}, {issuer:'https://identity.example.org/other-issuer'},
    {origin:'https://127.0.0.1'}, {origin:'https://child.localhost'}, {origin:'http://learning.example.org'},
    {origin:origin+'/'},
  ]) assert.throws(() => checkedDeploymentOrigins({origin,issuer,callbackUri,...invalid}));
});

test('ingress denies foreign or forged authority and gates workspaces and exact assets by role', async () => {
  const seen = [];
  const core = {
    async handle(request) {
      if (new URL(request.url).pathname === '/__pilot/oidc/callback') return new Response(null,{status:400});
      return null;
    },
    async handleAuth(request) {
      const workspace = request.headers.get('cookie')?.split('=')[1];
      return Response.json({user:workspace ? {workspace} : null});
    },
  };
  const handle = createV5IngressHandler({origin,core,teaching:{
    async academy(request) {
      seen.push({url:request.url,origin:request.headers.get('origin'),body:await request.text()});
      return new Response(null,{status:201});
    },
    async familyLearning() { return new Response(null,{status:401}); },
  },workbench:{
    render({workspace,locale}) {
      return new Response(`<h1>${locale}/${workspace}</h1>`,{headers:{'Content-Type':'text/html','Set-Cookie':'should-not-escape=1'}});
    },
    asset(path) { return new Response(path,{headers:{'Content-Type':path.endsWith('.webp')?'image/webp':'text/plain'}}); },
  }});
  const request = (path,options={}) => handle(new Request(origin+path,options));
  assert.equal((await handle(new Request('https://other.example.org/__pilot/zh/teacher'))).status,403);
  assert.equal((await request('/__pilot/zh/teacher')).status,303);
  assert.equal((await request('/__pilot/zh/teacher',{headers:{Cookie:'session=student'}})).status,403);
  assert.equal((await request('/__pilot/zh/teacher',{headers:{Cookie:'session=teacher','X-Role':'admin'}})).status,403);
  const workspace = await request('/__pilot/zh/teacher',{headers:{Cookie:'session=teacher'}});
  assert.equal(await workspace.text(),'<h1>zh/teacher</h1>');
  assert.equal(workspace.headers.get('referrer-policy'),'strict-origin');
  assert.equal(workspace.headers.has('set-cookie'),false);
  assert.equal((await request('/__pilot/assets/workbench.js')).status,401);
  assert.equal((await request('/__pilot/assets/workbench.js',{headers:{Cookie:'session=teacher'}})).status,200);
  assert.equal((await request('/__pilot/assets/askwise-world.webp')).status,401);
  const studentArt = await request('/__pilot/assets/askwise-world.webp',{headers:{Cookie:'session=student'}});
  assert.equal(studentArt.status,200);
  assert.equal(studentArt.headers.get('content-type'),'image/webp');
  assert.equal(studentArt.headers.get('cache-control'),'private, no-store');
  assert.equal((await request('/__pilot/assets/askwise-world.webp',{headers:{Cookie:'session=teacher'}})).status,403);
  assert.equal((await request('/__pilot/assets/other.js',{headers:{Cookie:'session=teacher'}})).status,404);
  assert.equal((await request('/brand/official/v3/phoenix-nova-bilingual-b@2x.png')).status,200);
  assert.equal((await request('/__pilot/oidc/callback')).status,400);
  assert.equal((await request('/canonical-identity/token')).status,404);
  assert.equal((await request('/__pilot/simulated-room')).status,404);
  assert.equal((await request('/api/family-learning')).status,401);
  const apiPath = '/api/academy/lessons/create';
  const submit = metadata => request(apiPath,{method:'POST',headers:{'Content-Type':'application/json',...metadata},body:'{"test":true}'});
  assert.equal((await submit({})).status,403);
  assert.equal((await submit({Origin:'null'})).status,403);
  assert.equal((await submit({Origin:'https://other.example.org'})).status,403);
  assert.equal((await submit({Origin:origin})).status,201);
  assert.deepEqual(seen,[{url:'https://localhost'+apiPath,origin:'https://localhost',body:'{"test":true}'}]);
});

test('machine endpoints stay on the trusted Core TLS hop and reject unauthorized operations', async () => {
  const directory = temp();
  let server;
  try {
    const {core:tls} = createVerificationCertificates(openssl,directory,{coreDns:'identity.example.org'});
    const called = [];
    const metadata = {issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',
      jwks_uri:'https://identity.example.org/.well-known/phoenix-canonical-jwks.json',
      introspection_endpoint:issuer+'/session',revocation_endpoint:issuer+'/revoke',
      response_types_supported:['code'],code_challenge_methods_supported:['S256'],
      id_token_signing_alg_values_supported:['ES256']};
    server = createServer({key:tls.key,cert:tls.cert},(request,response) => {
      called.push({path:request.url,host:request.headers.host,auth:request.headers.authorization});
      request.resume();
      response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(metadata));
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const port = server.address().port;
    const fetchCore = createV5CoreBackchannel({issuer,port,ca:tls.ca});
    const auth = 'Basic '+Buffer.from('test-client:synthetic-password').toString('base64');
    const session = createV5OidcSession({origin,issuer,callbackUri,clientId:'test-client',
      clientSecret:'synthetic-password',resolveActor:async () => null,fetchFromCore:fetchCore});
    const login = await session.handle(new Request(origin+'/__pilot/zh/login'));
    assert.equal(login.status,303);
    const next = new URL(login.headers.get('location'));
    assert.equal(next.origin+next.pathname,issuer+'/authorize');
    assert.equal(next.searchParams.get('redirect_uri'),callbackUri);
    assert.equal(next.searchParams.get('code_challenge_method'),'S256');
    assert.equal((await fetchCore(issuer+'/token',{method:'POST',headers:{authorization:auth},body:new URLSearchParams('test=true')})).status,200);
    await assert.rejects(fetchCore(issuer+'/authorize'));
    await assert.rejects(fetchCore(issuer+'/session?different=1',{method:'POST',headers:{authorization:auth},body:new URLSearchParams()}));
    await assert.rejects(fetchCore(issuer+'/revoke',{method:'POST',body:new URLSearchParams()}));
    await assert.rejects(fetchCore(issuer+'/.well-known/openid-configuration',{headers:{authorization:auth}}));
    await assert.rejects(createV5CoreBackchannel({issuer:'https://other.example.org/canonical-identity',port,ca:tls.ca})(
      'https://other.example.org/canonical-identity/.well-known/openid-configuration'));
    assert.deepEqual(called,[
      {path:'/canonical-identity/.well-known/openid-configuration',host:'identity.example.org',auth:undefined},
      {path:'/canonical-identity/token',host:'identity.example.org',auth},
    ]);
  } finally {
    if (server?.listening) await new Promise(ok => server.close(ok));
    clean(directory);
  }
});

test('the loopback HTTPS listener requires an authenticated proxy and the configured Host', async () => {
  const directory = temp();
  let service;
  try {
    const {core:tls} = createVerificationCertificates(openssl,directory,{coreDns:'learning.example.org'});
    const proxy = join(directory,'proxy');
    mkdirSync(proxy);
    const {ca:proxyClientCa} = createVerificationCertificates(openssl,proxy);
    writeFileSync(join(proxy,'client.cnf'),'[req]\nprompt=no\ndistinguished_name=dn\n[dn]\nCN=Isolated ingress test client\n[client]\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\nbasicConstraints=CA:FALSE\n');
    const run = (...args) => execFileSync(openssl,args,{cwd:proxy,stdio:'ignore'});
    run('req','-new','-newkey','rsa:2048','-nodes','-config','client.cnf','-keyout','proxy.key','-out','proxy.csr');
    run('x509','-req','-days','1','-in','proxy.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial',
      '-extfile','client.cnf','-extensions','client','-out','proxy.crt');
    const clientTls = {key:readFileSync(join(proxy,'proxy.key')),cert:readFileSync(join(proxy,'proxy.crt'))};
    service = await openV5HttpsTransport(request => Response.json({origin:new URL(request.url).origin,
      forwarded:request.headers.get('x-forwarded-host')}),{tls,ingress:{origin,proxyClientCa}});
    assert.equal(service.origin,origin);
    await assert.rejects(service.request('/__pilot/zh/login'));
    await assert.rejects(service.request('/__pilot/zh/login',{clientTls:{cert:tls.cert,key:tls.key}}));
    const valid = await service.request('/__pilot/zh/login',{clientTls,headers:{'X-Forwarded-Host':'outside.example.org'}});
    assert.deepEqual(await valid.json(),{origin,forwarded:null});
    assert.equal((await service.request('/__pilot/zh/login',{clientTls,headers:{Host:'outside.example.org'}})).status,400);
    assert.equal((await service.request('/__pilot/../other',{clientTls})).status,400);
  } finally {
    try { await service?.close(); }
    finally { clean(directory); }
  }
});
