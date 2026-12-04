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
import {coreCallbackPath,resolveCoreNetwork} from './network.mjs';
import {startBroker} from './server.mjs';
import {signInEmailBudgetKey} from './store.mjs';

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

test('public Core deployment pins the HTTPS issuer, callback and loopback listener',() => {
  const origin = 'https://identity.pilot.example.test';
  const redirectUri = 'https://academy.pilot.example.test' + coreCallbackPath;
  const settings = {origin,redirectUri,mode:'private-staging',bindAddress:loopback,
    publicDeployment:{issuerOrigin:origin,callbackUrl:redirectUri,loopbackPort:41001}};
  const checked = resolveCoreNetwork(settings);
  assert.deepEqual(checked.deployment,{port:41001,sharedOrigin:false,exposeRecovery:false});
  assert.equal(checked.bind,loopback);
  assert.equal(checked.originUrl.origin,origin);
  assert.throws(() => resolveCoreNetwork({...settings,mode:'local-test'}),/HTTPS/);
  assert.throws(() => resolveCoreNetwork({...settings,bindAddress:'10.1.2.3'}),/explicit public/);
  assert.throws(() => resolveCoreNetwork({...settings,publicDeployment:{...settings.publicDeployment,loopbackPort:443}}),/explicit public/);
  assert.throws(() => resolveCoreNetwork({...settings,publicDeployment:{...settings.publicDeployment,issuerOrigin:redirectUri}}),/explicit public/);
  assert.throws(() => resolveCoreNetwork({...settings,publicDeployment:{...settings.publicDeployment,allowSameOrigin:true}}),/explicit public/);

  const unapprovedCallback = redirectUri + '/extra';
  assert.throws(() => resolveCoreNetwork({...settings,redirectUri:unapprovedCallback,
    publicDeployment:{...settings.publicDeployment,callbackUrl:unapprovedCallback}}),/explicit public/);
  const sameOrigin = origin + coreCallbackPath;
  assert.throws(() => resolveCoreNetwork({...settings,redirectUri:sameOrigin,publicDeployment:undefined}),/redirect/);
  assert.throws(() => resolveCoreNetwork({...settings,redirectUri:sameOrigin,
    publicDeployment:{...settings.publicDeployment,callbackUrl:sameOrigin}}),/explicit public/);
  assert.deepEqual(resolveCoreNetwork({...settings,redirectUri:sameOrigin,
    publicDeployment:{...settings.publicDeployment,callbackUrl:sameOrigin,allowSameOrigin:true,exposeRecovery:true}}).deployment,
  {port:41001,sharedOrigin:true,exposeRecovery:true});
});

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
    await assert.rejects(startBroker({...settings,trustLoopbackClientAddress:true}),/private staging loopback/);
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
    await assert.rejects(startBroker({...stageConfig,signingKey:privateKey,bindAddress:'10.1.2.3',
      trustLoopbackClientAddress:true}),/private staging loopback/);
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
    await broker.close();

    const publicOrigin = `https://${stagedHost}`;
    const publicCallback = publicOrigin+coreCallbackPath;
    const loopbackPort = await port();
    const publicSettings = {...stageConfig,origin:publicOrigin,redirectUri:publicCallback,stateDir:join(directory,'public'),
      signingKey:privateKey,publicDeployment:{issuerOrigin:publicOrigin,callbackUrl:publicCallback,loopbackPort,allowSameOrigin:true}};
    const fromProxy = (pathname,options = {},form) => direct(publicOrigin + pathname,{
      ca:stageTls.cert,port:loopbackPort,lookup(hostname,settings,done) {
        assert.equal(hostname,stagedHost);
        if (settings.all) done(null,[{address:loopback,family:4}]);
        else done(null,loopback,4);
      },...options,headers:{Host:stagedHost,...options.headers},
    },form);
    broker = await startBroker(publicSettings);
    assert.deepEqual(broker.server.address(),{address:loopback,family:'IPv4',port:loopbackPort});
    const publicDiscovery = await fromProxy('/canonical-identity/.well-known/openid-configuration');
    assert.equal(publicDiscovery.status,200);
    assert.equal(JSON.parse(publicDiscovery.body).issuer,`${publicOrigin}/canonical-identity`);
    const authorize = new URLSearchParams({response_type:'code',scope:'openid',client_id:clientId,redirect_uri:publicCallback,
      state:randomBytes(32).toString('base64url'),nonce:randomBytes(32).toString('base64url'),code_challenge_method:'S256',
      code_challenge:randomBytes(32).toString('base64url')});
    const open = await fromProxy('/canonical-identity/authorize?' + authorize);
    assert.equal(open.status,200);
    assert.match(open.headers['set-cookie'][0],/^__Secure-phx-core-authorize=/);
    assert.match(open.headers['set-cookie'][0],/; Path=\/canonical-identity\/authorize; HttpOnly; Secure; SameSite=Lax$/);
    assert.doesNotMatch(open.body,/Forgot your password/);
    assert.equal((await fromProxy('/canonical-identity/forgot')).status,404);
    assert.equal((await fromProxy('/canonical-identity/reset')).status,404);
    broker.store.invite(staged);
    const activation = new URL(message('activate',staged.sub).link);
    assert.equal(activation.origin,publicOrigin);
    const activated = await fromProxy(activation.pathname,{method:'POST',headers:{Origin:publicOrigin}},
      {token:activation.searchParams.get('token'),password:firstPassword,confirmation:firstPassword});
    assert.equal(activated.status,200);
    assert.match(activated.body,/href="https:\/\/core\.private\.example\.test\/__pilot\/zh\/login"/);
    const accepted = await fromProxy('/canonical-identity/authorize',{method:'POST',
      headers:{Origin:publicOrigin,Cookie:open.headers['set-cookie'][0].split(';')[0]}},
    {request:extractHidden(open.body,'request'),email:staged.email,password:firstPassword});
    assert.equal(accepted.status,303);
    const next = new URL(accepted.headers.location);
    assert.equal(next.origin+next.pathname,publicCallback);
    assert.match(accepted.headers['set-cookie'][0],/^__Secure-phx-core-authorize=; Max-Age=0; Path=\/canonical-identity\/authorize;/);
    await broker.close();

    broker = await startBroker({...publicSettings,publicDeployment:{...publicSettings.publicDeployment,exposeRecovery:true}});
    const recovery = await fromProxy('/canonical-identity/authorize?' + authorize);
    assert.match(recovery.body,/Forgot your password/);
    assert.equal((await fromProxy('/canonical-identity/forgot',{method:'POST',headers:{Origin:stageOrigin}},{email:staged.email})).status,403);
    const requestReset = email => fromProxy('/canonical-identity/forgot',{method:'POST',headers:{Origin:publicOrigin}},{email});
    const approvedReset = await requestReset(staged.email);
    const unrelatedReset = await requestReset('other@example.com');
    assert.equal(approvedReset.status,200);
    assert.equal(approvedReset.body,unrelatedReset.body);
    const reset = new URL(message('reset',staged.sub).link);
    assert.equal(reset.origin,publicOrigin);
    const resetForm = await fromProxy(reset.pathname+reset.search);
    assert.equal(resetForm.status,200);
    assert.match(resetForm.body,/Use 8 to 16 characters/);
    await broker.close();

    let now = Date.now();
    const rateSettings = {...publicSettings,stateDir:join(directory,'proxy-rate'),clock:() => now};
    const postSignIn = (headers, request = '', email = 'unlisted@example.test', password = 'test-only-invalid') =>
      fromProxy('/canonical-identity/authorize',{method:'POST',headers:{Origin:publicOrigin,...headers}},
        {request,email,password});
    const fillBudget = (key, used, limit, interval) => {
      for (let index = 0; index < used; index++) assert.equal(broker.store.recordBudget(key,limit,interval),true);
    };
    const trustedIp = '203.0.113.10';
    const otherIp = '2001:db8::16';
    broker = await startBroker(rateSettings);
    fillBudget('sign-in:' + loopback,30,30,60_000);
    now += 18_000;
    const untrusted = await postSignIn({'X-Phoenix-Client-IP':trustedIp});
    assert.equal(untrusted.status,429);
    assert.equal(untrusted.headers['retry-after'],'42');
    assert.match(untrusted.body,/Too many sign-in attempts\. Try again in 42 seconds\./);
    await broker.close();

    broker = await startBroker({...rateSettings,trustLoopbackClientAddress:true});
    fillBudget('sign-in:' + trustedIp,30,30,60_000);
    assert.equal((await postSignIn({'X-Forwarded-For':otherIp})).headers['retry-after'],'42');
    assert.equal((await postSignIn({'X-Phoenix-Client-IP':`${trustedIp}, ${otherIp}`})).status,429);
    assert.equal((await postSignIn({'X-Phoenix-Client-IP':'not-an-address'})).status,429);
    assert.equal((await postSignIn({'X-Phoenix-Client-IP':trustedIp})).headers['retry-after'],'60');
    assert.equal((await postSignIn({'X-Phoenix-Client-IP':otherIp})).status,401);

    broker.store.invite(staged);
    const rateActivation = new URL(message('activate',staged.sub).link);
    assert.equal((await fromProxy(rateActivation.pathname,{method:'POST',headers:{Origin:publicOrigin}},
      {token:rateActivation.searchParams.get('token'),password:firstPassword,confirmation:firstPassword})).status,200);
    const beginRateSignIn = async ip => {
      const forwarded = {'X-Phoenix-Client-IP':ip};
      const form = await fromProxy('/canonical-identity/authorize?' + authorize,{headers:forwarded});
      assert.equal(form.status,200);
      return {request:extractHidden(form.body,'request'),headers:{...forwarded,Cookie:form.headers['set-cookie'][0].split(';')[0]}};
    };
    const beforeRetry = await beginRateSignIn(otherIp);
    fillBudget(signInEmailBudgetKey(staged.email),7,8,300_000);
    const wrong = await postSignIn(beforeRetry.headers,beforeRetry.request,staged.email.toUpperCase());
    assert.equal(wrong.status,401);
    assert.equal(wrong.headers['retry-after'],undefined);
    const lockedEmail = await postSignIn(beforeRetry.headers,beforeRetry.request,staged.email,firstPassword);
    assert.equal(lockedEmail.status,429);
    assert.equal(lockedEmail.headers['retry-after'],'300');

    now += 300_001;
    const afterRetry = await beginRateSignIn(otherIp);
    fillBudget(signInEmailBudgetKey(staged.email),7,8,300_000);
    fillBudget('sign-in:' + otherIp,29,30,60_000);
    assert.equal((await postSignIn(afterRetry.headers,afterRetry.request,staged.email.toUpperCase(),firstPassword)).status,303);
    assert.equal((await postSignIn(afterRetry.headers,afterRetry.request,staged.email)).headers['retry-after'],'60');
    const newPeer = await beginRateSignIn('203.0.113.11');
    assert.equal((await postSignIn(newPeer.headers,newPeer.request,staged.email)).status,401);
  } finally {
    await broker?.close();
    const owned = await realpath(directory);
    assert.equal(dirname(owned),await realpath(testDirectory));
    assert.match(basename(owned),/^https-core-test-[A-Za-z0-9]+$/);
    await rm(owned,{recursive:true});
  }
});
