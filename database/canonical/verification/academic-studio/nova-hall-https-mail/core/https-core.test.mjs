import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash, generateKeyPairSync, randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdtemp, realpath, rm} from 'node:fs/promises';
import {request} from 'node:https';
import {createServer} from 'node:net';
import {basename, dirname, join} from 'node:path';
import {test} from 'node:test';
import {checkServerIdentity} from 'node:tls';
import {fileURLToPath} from 'node:url';
import {startBroker} from './server.mjs';

const testDirectory = dirname(fileURLToPath(import.meta.url));
const loopback = '127.0.0.1';
const owner = {email:'teacher-pilot@example.invalid',sub:'teacher-pilot'};
const other = {email:'guardian-pilot@example.invalid',sub:'guardian-pilot'};
const clientId = 'nova-hall-https-test';
const clientSecret = randomBytes(32).toString('base64url');
const clientAuthorization = 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

function certificates(subjectAltName = `IP:${loopback}`) {
  const bundledOpenSsl = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const openssl = process.env.NOVA_OPENSSL ?? (existsSync(bundledOpenSsl) ? bundledOpenSsl : 'openssl');
  const pem = execFileSync(openssl, ['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1',
    '-subj','/CN=Core HTTPS local test','-addext',`subjectAltName=${subjectAltName}`,
    '-addext','extendedKeyUsage=serverAuth','-keyout','-','-out','-'],
  {encoding:'ascii',stdio:['ignore','pipe','ignore'],timeout:12_000});
  return {
    key:pem.match(/-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/)?.[0],
    cert:pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/)?.[0],
  };
}

async function port() {
  const listener = createServer().listen(0,loopback);
  await once(listener,'listening');
  const address = listener.address();
  await new Promise(resolve => listener.close(resolve));
  return address.port;
}

function direct(url, {ca, ...options} = {}, form) {
  const body = form && new URLSearchParams(form).toString();
  const headers = {...options.headers, ...(body ? {'Content-Type':'application/x-www-form-urlencoded'} : {})};
  return new Promise((resolve,reject) => {
    const outgoing = request(url,{...options,ca,headers,agent:false,timeout:5000},incoming => {
      const chunks = [];
      incoming.on('data',chunk => chunks.push(chunk));
      incoming.on('error',reject);
      const authorized = incoming.socket.authorized;
      const protocol = incoming.socket.getProtocol();
      incoming.on('end',() => resolve({status:incoming.statusCode,headers:incoming.headers,
        body:Buffer.concat(chunks).toString('utf8'),authorized,protocol}));
    });
    outgoing.on('error',reject);
    outgoing.on('timeout',() => outgoing.destroy(new Error('Core HTTPS request timed out')));
    outgoing.end(body);
  });
}

function extractHidden(html, field) {
  const result = new RegExp(`name="${field}" value="([A-Za-z0-9_-]+)"`).exec(html)?.[1];
  assert(result);
  return result;
}

test('Core runs on trusted loopback HTTPS and commits mail atomically with token state',async () => {
  const directory = await mkdtemp(join(testDirectory,'https-core-test-'));
  const tls = certificates();
  const origin = `https://${loopback}:${await port()}`;
  const redirectUri = `https://${loopback}:${await port()}/__pilot/oidc/callback`;
  let broker, database, failQueue;
  const mailFactory = ({db,issuer}) => {
    database = db;
    db.exec('CREATE TABLE IF NOT EXISTS test_mail(sub TEXT, kind TEXT, message TEXT, PRIMARY KEY(sub,kind)) STRICT');
    return {
      enqueue(message) {
        assert.equal(new URL(message.link).origin,new URL(issuer).origin);
        db.prepare('INSERT INTO test_mail(sub,kind,message) VALUES(?,?,?)').run(message.sub,message.kind,JSON.stringify(message));
        if (failQueue) throw new Error('controlled queue failure');
      },
      invalidate(sub,kind) {
        if (kind) db.prepare('DELETE FROM test_mail WHERE sub=? AND kind=?').run(sub,kind);
        else db.prepare('DELETE FROM test_mail WHERE sub=?').run(sub);
      },
      start() {},
      async stop() {},
      async dispatchDue() {},
    };
  };
  const settings = {origin,clientId,clientSecret,redirectUri,stateDir:directory,tls,mailFactory,
    approvedRecipients:[owner,other]};
  const message = (kind,sub = owner.sub) => {
    const row = database.prepare('SELECT message FROM test_mail WHERE sub=? AND kind=?').get(sub,kind);
    return row ? JSON.parse(row.message) : null;
  };
  try {
    await assert.rejects(startBroker({...settings,origin:origin.replace('https:','http:')}),/HTTPS/);
    await assert.rejects(startBroker({...settings,origin:origin.replace(loopback,'localhost')}),/certificate/);
    await assert.rejects(startBroker({...settings,approvedRecipients:[{...owner,email:'recipient@example.com'}]}),/approved mail/);
    broker = await startBroker(settings);
    const issuer = broker.issuer;
    await assert.rejects(direct(`${issuer}/.well-known/openid-configuration`),/self-signed|certificate/);
    const trusted = await direct(`${issuer}/.well-known/openid-configuration`,{ca:tls.cert});
    assert(trusted.authorized && /^TLSv1\.[23]$/.test(trusted.protocol));
    assert.equal(trusted.status,200);
    assert.equal(JSON.parse(trusted.body).issuer,issuer);
    const wrongHost = await direct(`${issuer}/.well-known/openid-configuration`,{ca:tls.cert,
      checkServerIdentity:(_name,certificate) => checkServerIdentity(loopback,certificate),
      headers:{Host:'unexpected.example.test','X-Forwarded-Host':new URL(origin).host}});
    assert.equal(wrongHost.status,400);
    assert.equal((await direct(`${issuer}/inbox`,{ca:tls.cert})).status,404);
    assert.throws(() => broker.store.invite({email:'no-approval@example.invalid'}),/approved roster/);
    assert.throws(() => broker.store.invite({...owner,sub:other.sub}),/approved roster/);
    failQueue = true;
    assert.throws(() => broker.store.invite(owner),/controlled queue failure/);
    assert.equal(database.prepare('SELECT count(*) AS count FROM accounts').get().count,0);
    assert.equal(message('activate'),null);
    failQueue = false;
    assert.deepEqual(broker.store.invite(owner), owner);
    const firstInvite = message('activate');
    broker.store.invite(owner);
    assert.notEqual(firstInvite.link,message('activate').link);
    assert.equal((await direct(firstInvite.link,{ca:tls.cert})).status,410);

    const browserPost = (path,form,headers) => direct(`${issuer}${path}`,
      {ca:tls.cert,method:'POST',headers:{Origin:origin,...headers}},form);
    const machine = (path,form) => direct(`${issuer}${path}`,
      {ca:tls.cert,method:'POST',headers:{Authorization:clientAuthorization}},form);
    async function setPassword(kind,password) {
      const {link} = message(kind);
      const linkBody = await direct(link,{ca:tls.cert});
      assert.equal(linkBody.status,200);
      assert.match(linkBody.body,/Use 8 to 16 characters/);
      const token = extractHidden(linkBody.body,'token');
      const invalid = ['a'.repeat(7),'a'.repeat(17),'Password'];
      for (const candidate of invalid) {
        const rejected = await browserPost('/' + kind,{token,password:candidate,confirmation:candidate});
        assert.equal(rejected.status,400);
        assert.match(rejected.body,/Enter matching passwords of 8 to 16 characters/);
      }
      assert.equal((await browserPost('/' + kind,{token,password,confirmation:password})).status,200);
      assert.equal((await direct(link,{ca:tls.cert})).status,410);
      assert.equal(message(kind),null);
    }
    const firstPassword = randomBytes(6).toString('base64url');
    await setPassword('activate',firstPassword);

    async function signIn(password,expected = 303) {
      const verifier = randomBytes(32).toString('base64url');
      const state = randomBytes(24).toString('base64url');
      const params = new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:redirectUri,
        scope:'openid',state,nonce:randomBytes(24).toString('base64url'),code_challenge_method:'S256',
        code_challenge:createHash('sha256').update(verifier).digest('base64url')});
      const start = await direct(`${issuer}/authorize?${params}`,{ca:tls.cert});
      assert.equal(start.status,200);
      const [cookie] = start.headers['set-cookie'];
      assert.match(cookie,/^__Host-core-authorize=/);
      assert.match(cookie,/Path=\/; HttpOnly; Secure; SameSite=Lax$/);
      const form = {email:owner.email,password,request:extractHidden(start.body,'request')};
      const result = await browserPost('/authorize',form,{Cookie:cookie.split(';')[0]});
      assert.equal(result.status,expected);
      if (expected !== 303) return;
      const callback = new URL(result.headers.location);
      assert.equal(callback.origin + callback.pathname,redirectUri);
      assert.equal(callback.searchParams.get('state'),state);
      const code = callback.searchParams.get('code');
      const grant = {grant_type:'authorization_code',redirect_uri:redirectUri,code,code_verifier:verifier};
      assert.equal((await machine('/token',{...grant,redirect_uri:redirectUri + '/unregistered'})).status,400);
      const granted = await machine('/token',grant);
      assert.equal(granted.status,200);
      return JSON.parse(granted.body).access_token;
    }

    const old = await signIn(firstPassword);
    assert.equal(JSON.parse((await machine('/session',{token:old})).body).active,true);
    const normal = await browserPost('/forgot',{email:owner.email});
    const unknown = await browserPost('/forgot',{email:'unknown@example.invalid'});
    assert.equal(normal.body,unknown.body);
    const newPassword = '🔑' + randomBytes(12).toString('base64url').slice(0,15);
    await setPassword('reset',newPassword);
    assert.equal(JSON.parse((await machine('/session',{token:old})).body).active,false);
    await signIn(firstPassword,401);
    const activeAfterReset = await signIn(newPassword);

    await broker.close();
    broker = await startBroker({...settings,approvedRecipients:[other]});
    assert.equal(JSON.parse((await machine('/session',{token:activeAfterReset})).body).active,false);
    await broker.close();
    broker = await startBroker(settings);
    assert.equal(JSON.parse((await machine('/session',{token:activeAfterReset})).body).active,false);
    await broker.close();

    const stagedHost = 'core.private.example.test';
    const stageOrigin = `https://${stagedHost}:${await port()}`;
    const stageTls = certificates(`DNS:${stagedHost}`);
    const staged = {email:'approved@example.com',sub:'approved-staff'};
    const stageConfig = {...settings,origin:stageOrigin,stateDir:join(directory,'staging'),mode:'private-staging',
      redirectUri:'https://learn.private.example.test/__pilot/oidc/callback',tls:stageTls,
      approvedRecipients:[staged],mailIntervalMs:null};
    await assert.rejects(startBroker(stageConfig),/configuration/);
    const {privateKey} = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    broker = await startBroker({...stageConfig,signingKey:privateKey});
    const discovery = await direct(`${broker.issuer}/.well-known/openid-configuration`,{
      ca:stageTls.cert,
      lookup(hostname,options,done) {
        assert.equal(hostname,stagedHost);
        if (options.all) done(null,[{address:loopback,family:4}]);
        else done(null,loopback,4);
      },
    });
    assert.equal(discovery.status,200);
    assert(discovery.authorized);
    assert.deepEqual(broker.store.invite(staged),staged);
    assert.equal(new URL(message('activate',staged.sub).link).origin,stageOrigin);
    assert.throws(() => broker.store.invite({email:'other@example.com',sub:staged.sub}),/approved roster/);
  } finally {
    await broker?.close();
    const owned = await realpath(directory);
    assert.equal(dirname(owned),await realpath(testDirectory));
    assert.match(basename(owned),/^https-core-test-[A-Za-z0-9]+$/);
    await rm(owned,{recursive:true});
  }
});
