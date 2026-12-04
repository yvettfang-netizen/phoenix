import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import {request} from 'node:https';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {startBroker} from './server.mjs';

const loopback = '127.0.0.1';
const register = '/canonical-identity/register';
const endpoint = '/canonical-identity/authorize';
const clientId = 'nova-hall-registration-test';
const owner = {email:'approved@example.invalid',sub:'approved-person'};
const address = 'new-student@example.invalid';

function certificates() {
  const bundled = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const openssl = process.env.NOVA_OPENSSL ?? (existsSync(bundled) ? bundled : 'openssl');
  const pem = execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=Nova Hall registration HTTP fixture','-addext',`subjectAltName=IP:${loopback}`,
    '-addext','extendedKeyUsage=serverAuth','-keyout','-','-out','-'],
  {encoding:'ascii',stdio:['ignore','pipe','ignore'],timeout:12_000});
  return {key:pem.match(/-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/)[0],
    cert:pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/)[0]};
}

async function availablePort() {
  const socket = createServer().listen(0,loopback);
  await once(socket,'listening');
  const {port} = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

function call(url, ca, {method = 'GET', origin, body} = {}) {
  const headers = origin ? {Origin:origin} : {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    headers['Content-Length'] = Buffer.byteLength(body);
  }
  return new Promise((resolve,reject) => {
    const outgoing = request(url,{ca,headers,method,agent:false,timeout:5000},incoming => {
      incoming.setEncoding('utf8');
      let text = '';
      incoming.on('data',chunk => { text += chunk; });
      incoming.on('error',reject);
      incoming.on('end',() => resolve({status:incoming.statusCode,headers:incoming.headers,body:text}));
    });
    outgoing.on('error',reject);
    outgoing.on('timeout',() => outgoing.destroy(new Error('Registration HTTP request timed out')));
    outgoing.end(body);
  });
}

test('Core registration is scoped, email-only, origin-bound and neutral through signup and retry',async t => {
  const directory = await mkdtemp(join(tmpdir(),'novahall-core-registration-'));
  let broker, db;
  t.after(async () => {
    await broker?.close();
    await rm(directory,{recursive:true,force:true});
  });
  const tls = certificates();
  const origin = `https://${loopback}:${await availablePort()}`;
  const redirectUri = `https://${loopback}:${await availablePort()}/__pilot/oidc/callback`;
  let now = Date.now();
  const settings = {origin,redirectUri,clientId,tls,stateDir:directory,clock:() => now,
    clientSecret:randomBytes(32).toString('base64url'),approvedRecipients:[owner],mailIntervalMs:null,
    mailFactory({db:connection}) {
      db = connection;
      db.exec('CREATE TABLE IF NOT EXISTS test_registration_mail (sub TEXT, kind TEXT, message TEXT, PRIMARY KEY(sub,kind))');
      return {enqueue(message) {
        db.prepare('INSERT INTO test_registration_mail VALUES(?,?,?)').run(message.sub,message.kind,JSON.stringify(message));
      },invalidate(sub,kind) {
        if (kind) db.prepare('DELETE FROM test_registration_mail WHERE sub=? AND kind=?').run(sub,kind);
        else db.prepare('DELETE FROM test_registration_mail WHERE sub=?').run(sub);
      },start() {},async stop() {},async dispatchDue() {}};
    }};
  const get = (path,options) => call(origin+path,tls.cert,options);
  const form = (path,fields,options) => get(path,{method:'POST',origin,body:new URLSearchParams(fields).toString(),...options});
  const authorize = new URLSearchParams({response_type:'code',scope:'openid',client_id:clientId,redirect_uri:redirectUri,
    state:'S'.repeat(43),nonce:'N'.repeat(43),code_challenge_method:'S256',code_challenge:'C'.repeat(43)});

  await assert.rejects(startBroker({...settings,registrationEnabled:'true'}),/registration requires/);
  await assert.rejects(startBroker({...settings,registrationEnabled:true,mode:'private-staging',
    origin:'https://unrelated.private.example.com',redirectUri:'https://training.private.example.com/__pilot/oidc/callback'}),
  /registration requires/);
  broker = await startBroker(settings);
  assert.equal((await get(register)).status,404);
  assert.doesNotMatch((await get(endpoint+'?'+authorize)).body,/Create an account/);
  await broker.close();

  broker = await startBroker({...settings,registrationEnabled:true});
  assert.match((await get(endpoint+'?'+authorize)).body,/href="\/canonical-identity\/register"/);
  const signup = await get(register);
  assert.equal(signup.status,200);
  assert.equal(signup.headers['referrer-policy'],'strict-origin');
  assert.equal(signup.headers['cache-control'],'no-store');
  assert.match(signup.body,/name="viewport"/);
  assert.match(signup.body,/action="\/canonical-identity\/register"/);
  assert.match(signup.body,/\/__pilot\/zh\/login/);
  assert.doesNotMatch(signup.body,/name="(?:password|role|sub|redirect)"/);
  assert.equal((await get(register,{origin:'https://unrelated.example.invalid'})).status,403);
  assert.equal((await form(register,{email:address},{origin:undefined})).status,403);
  assert.equal((await form(register,{email:address},{origin:'null'})).status,403);
  assert.equal((await form(register+'?next=other',{email:address})).status,400);
  assert.equal((await form(register,{email:address,role:'teacher'})).status,400);
  assert.equal((await form(register,[['email',address],['email',owner.email]])).status,400);

  const received = await form(register,{email:address});
  assert.equal(received.status,200);
  assert.match(received.body,/valid for 30 minutes/);
  assert.doesNotMatch(received.body,new RegExp(address));
  const mail = () => db.prepare('SELECT message FROM test_registration_mail').all().map(row => JSON.parse(row.message));
  assert.equal(mail().length,1);
  let issued = mail()[0];
  assert.equal(issued.email,address);
  assert.equal(issued.kind,'activate');
  assert.equal(issued.expiresAt,now+30*60_000);
  assert.equal((await form(register,{email:'external@example.com'})).body,received.body);
  assert.equal((await form(register,{email:address.toUpperCase()})).body,received.body);
  assert.equal(mail()[0].link,issued.link);

  now += 61_000;
  assert.equal((await form(register,{email:address})).body,received.body);
  assert.equal(mail()[0].link,issued.link,'per-address budget keeps the pending token unchanged');
  now += 15*60_000;
  assert.equal((await form(register,{email:address})).body,received.body);
  assert.notEqual(mail()[0].link,issued.link);
  const staleLink = new URL(issued.link);
  assert.equal((await get(staleLink.pathname+staleLink.search)).status,410);
  issued = mail()[0];
  const activation = new URL(issued.link);
  const token = activation.searchParams.get('token');
  assert.equal((await get(activation.pathname+activation.search)).status,200);
  const password = randomBytes(12).toString('base64url');
  assert.equal((await form(activation.pathname,{token,password,confirmation:password})).status,200);
  const usedLink = await get(activation.pathname+activation.search);
  assert.equal(usedLink.status,410);
  assert.match(usedLink.body,/Request a new verification email/);
  assert.equal((await form(register,{email:address})).body,received.body);
  assert.deepEqual(mail(),[],'active accounts cannot request another activation');

  for (let index=0; index<20; index++) broker.store.recordBudget('registration-global-hour',20,60*60_000);
  assert.equal((await form(register,{email:'next-student@example.invalid'})).body,received.body);
  assert.deepEqual(mail(),[],'global hourly budget blocks queuing without disclosing the reason');

  now += 61*60_000;
  for (let index=0; index<60; index++) broker.store.recordBudget('registration-global-day',60,24*60*60_000);
  assert.equal((await form(register,{email:'daily-test@example.invalid'})).body,received.body);
  assert.deepEqual(mail(),[],'global daily budget blocks queuing without disclosing the reason');

  now += 24*60*60_000;
  for (let index=0; index<5; index++) broker.store.recordBudget(`registration-request:${loopback}`,5,15*60_000);
  assert.equal((await form(register,{email:'client-test@example.invalid'})).body,received.body);
  assert.deepEqual(mail(),[],'per-client budget blocks queuing without disclosing the reason');
});
