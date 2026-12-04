import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import test from 'node:test';
import {createV5OidcSession} from './oidc-session.mjs';

const origin = 'https://learning.example.test';
const issuer = 'https://identity.example.test/canonical-identity';
const callbackUri = origin + '/__pilot/oidc/callback';
const clientId = 'v5-test-client';
const transactionName = '__Host-nova-oidc-login';
const sessionName = '__Host-nova-oidc-session';
const missingState = 'A'.repeat(43);
const mockCode = 'synthetic-authentication-code';
const pendingCode = 'synthetic-pending-account-code';

function fixture({allowPendingAccess, active = true, corruptSignature = false,
  resolveActor = async ({subject}) => subject === 'synthetic-student' ?
    {workspace:'student', channel:'STUDENT', principalId:'principal', personId:'person'} : null} = {}) {
  const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve:'P-256'});
  const exchangedCodes = [];
  const revokedTokens = [];
  const identities = new Map();
  const authorizations = new Map();
  const metadata = {issuer, authorization_endpoint:issuer+'/authorize', token_endpoint:issuer+'/token',
    jwks_uri:issuer+'/jwks', introspection_endpoint:issuer+'/session', revocation_endpoint:issuer+'/revoke',
    response_types_supported:['code'], code_challenge_methods_supported:['S256'], id_token_signing_alg_values_supported:['ES256']};
  const adapter = createV5OidcSession({origin, issuer, clientId, clientSecret:'synthetic-secret', allowPendingAccess, resolveActor,
    async fetchFromCore(endpoint, request) {
      if (endpoint === issuer+'/.well-known/openid-configuration') return Response.json(metadata);
      if (endpoint === metadata.jwks_uri) return Response.json({keys:[{...publicKey.export({format:'jwk'}), kid:'synthetic'}]});
      if (endpoint === metadata.revocation_endpoint) {
        const token = request.body.get('token');
        assert(identities.has(token));
        revokedTokens.push(token);
        return Response.json({ok:true});
      }
      if (endpoint === metadata.introspection_endpoint) {
        const token = request.body.get('token');
        return Response.json({active:active && !revokedTokens.includes(token), ...identities.get(token)});
      }
      const iat = Math.floor(Date.now() / 1000);
      assert.equal(endpoint, metadata.token_endpoint);
      const code = request.body.get('code');
      const token = `token-${code}`;
      const identity = {sub:code === pendingCode ? 'pending-student' : 'synthetic-student', sid:`sid-${code}`, exp:iat + 300};
      identities.set(token, identity);
      exchangedCodes.push(code);
      const authorization = authorizations.get(code);
      assert.equal(request.body.get('redirect_uri'), callbackUri);
      assert.equal(createHash('sha256').update(request.body.get('code_verifier')).digest('base64url'),
        authorization.searchParams.get('code_challenge'));
      const claims = {...identity, iss:issuer, aud:clientId, iat, nonce:authorization.searchParams.get('nonce')};
      const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
      const jwt = `${encode({alg:'ES256', kid:'synthetic'})}.${encode(claims)}`;
      const signature = sign('sha256', Buffer.from(jwt), {key:privateKey, dsaEncoding:'ieee-p1363'});
      if (corruptSignature) signature[0] ^= 1;
      return Response.json({access_token:token, token_type:'Bearer', expires_in:300,
        id_token:`${jwt}.${signature.toString('base64url')}`});
    }});

  async function begin(path = '/__pilot/zh/login', cookie) {
    const response = await adapter.handle(new Request(origin+path, {headers:cookie ? {cookie} : {}}));
    assert.equal(response.status, 303);
    const authorization = new URL(response.headers.get('location'));
    return {authorization, state:authorization.searchParams.get('state'), cookie:response.headers.get('set-cookie').split(';')[0]};
  }

  function callback(parameters, headers, base = callbackUri) {
    return adapter.handle(new Request(`${base}?${new URLSearchParams(parameters)}`, {headers}));
  }

  function exchange(login, code = pendingCode, previousSession) {
    authorizations.set(code, login.authorization);
    const cookie = [login.cookie, previousSession].filter(Boolean).join('; ');
    return callback({code, state:login.state}, {cookie});
  }

  return {adapter, begin, callback, exchange, authorizations, exchangedCodes, revokedTokens};
}

test('a cross-browser callback restarts at fixed login without exchanging a code or clearing a session', async () => {
  const {adapter, begin, callback, authorizations, exchangedCodes} = fixture();
  const login = await begin();
  authorizations.set(mockCode, login.authorization);
  const signedIn = await callback({code:mockCode, state:login.state}, {cookie:login.cookie});
  assert.equal(signedIn.status, 303);
  assert.equal(signedIn.headers.get('location'), '/__pilot/zh/student');
  const session = signedIn.headers.getSetCookie().find(cookie => cookie.startsWith(`${sessionName}=`)).split(';')[0];

  const response = await callback({code:mockCode, state:login.state}, {cookie:session});
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/__pilot/zh/login');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual(response.headers.getSetCookie(), [`${transactionName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`]);
  assert.deepEqual(exchangedCodes, [mockCode]);
  const identity = await adapter.auth.verifySession(new Request(origin+'/__pilot/zh/student', {headers:{cookie:session}}));
  assert.equal(identity.id, 'synthetic-student');
});

test('an expired transaction restarts at the fixed localized login', async t => {
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  const {begin, callback, exchangedCodes} = fixture();
  const login = await begin('/__pilot/en/login');
  time += 300_000;

  const response = await callback({code:mockCode, state:login.state, iss:issuer}, {cookie:login.cookie});
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/__pilot/en/login');
  assert.match(response.headers.get('set-cookie'), new RegExp(`^${transactionName}=; Path=/; Max-Age=0;`));
  assert.deepEqual(exchangedCodes, []);
});

test('opening a stale callback and following recovery preserves the newer tab transaction', async () => {
  const {adapter, begin, callback, authorizations, exchangedCodes} = fixture();
  const older = await begin();
  const newer = await begin('/__pilot/en/login', older.cookie);
  const headers = {cookie:newer.cookie};
  const response = await callback({code:mockCode, state:older.state}, headers);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/__pilot/en/login?recover=1');
  assert.deepEqual(response.headers.getSetCookie(), []);
  const recovery = await adapter.handle(new Request(origin+response.headers.get('location'), {headers}));
  assert.equal(recovery.status, 200);
  const markup = await recovery.text();
  assert.match(markup, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(markup, /href="\/__pilot\/en\/login"/);
  assert.match(markup, /min-height: 44px/);
  assert.deepEqual(recovery.headers.getSetCookie(), []);
  assert.deepEqual(exchangedCodes, []);

  authorizations.set(mockCode, newer.authorization);
  const signedIn = await callback({code:mockCode, state:newer.state}, headers);
  assert.equal(signedIn.status, 303);
  assert.equal(signedIn.headers.get('location'), '/__pilot/en/student');
  assert.deepEqual(exchangedCodes, [mockCode]);
});

test('malformed callbacks and foreign origins do not redirect or exchange a code', async () => {
  const {adapter, callback, exchangedCodes} = fixture();
  const good = [['code', mockCode], ['state', missingState]];
  const invalid = [[], [['code', mockCode]], [['state', missingState]],
    [['code', ' '], ['state', missingState]], [['code', mockCode], ['state', 'invalid']],
    [['code', `${mockCode}\n`], ['state', missingState]], [['code', mockCode], ['state', `${missingState}\n`]],
    [...good, ['state', missingState]], [...good, ['code', mockCode]],
    [...good, ['iss', issuer], ['iss', issuer]], [...good, ['iss', 'https://other.example.test']],
    [...good, ['error', 'access_denied']], [...good, ['redirect', 'https://other.example.test']]];
  for (const parameters of invalid) {
    const response = await callback(parameters);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('location'), null);
  }
  assert.equal((await callback(good, {origin:'https://other.example.test'})).status, 403);
  assert.equal((await callback(good, {origin:'null'})).status, 403);
  assert.equal((await callback(good, {}, 'https://other.example.test/__pilot/oidc/callback')).status, 403);
  assert.equal((await adapter.handle(new Request(origin+'/__pilot/zh/login?recover=2'))).status, 400);
  assert.deepEqual(exchangedCodes, []);
});

test('an active signed account awaiting a role sees localized pending access without a teaching session', async () => {
  for (const locale of ['zh', 'en']) {
    const {adapter, begin, exchange, revokedTokens} = fixture({allowPendingAccess:true});
    const response = await exchange(await begin(`/__pilot/${locale}/login`));
    const path = `/__pilot/${locale}/pending-access`;
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), path);
    assert.deepEqual(response.headers.getSetCookie(), [transactionName, sessionName].map(name =>
      `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`));
    assert.equal(revokedTokens.at(-1), `token-${pendingCode}`);
    const notice = await adapter.handle(new Request(origin+path));
    assert.equal(notice.status, 200);
    assert.equal(notice.headers.get('cache-control'), 'private, no-store');
    assert.equal(notice.headers.get('referrer-policy'), 'no-referrer');
    assert.match(notice.headers.get('content-security-policy'), /default-src 'none'/);
    assert.deepEqual(notice.headers.getSetCookie(), []);
    const markup = await notice.text();
    assert.match(markup, /width=device-width, initial-scale=1/);
    assert.match(markup, /min-height: 44px/);
    assert(markup.includes(`href="/__pilot/${locale}/login"`));
    assert(markup.includes(locale === 'zh' ? '启明堂权限待开通' : 'Access pending'));
    assert.doesNotMatch(markup, /pending-student|synthetic-pending-account-code|canonical-identity/);
    assert.equal(await adapter.auth.verifySession(new Request(`${origin}/__pilot/${locale}/student`)), null);
    assert.equal((await adapter.handle(new Request(origin+path+'?next=https://third-party.test'))).status, 400);
    assert.equal((await adapter.handle(new Request(origin+path, {method:'POST'}))).status, 405);
    assert.equal(revokedTokens.length, 1);
  }
});

test('pending access does not leave a previous account session active in the same browser', async () => {
  const {adapter, begin, exchange, revokedTokens} = fixture({allowPendingAccess:true});
  const signedIn = await exchange(await begin(), mockCode);
  assert.equal(signedIn.headers.get('location'), '/__pilot/zh/student');
  const previous = signedIn.headers.getSetCookie().find(cookie=>cookie.startsWith(`${sessionName}=`)).split(';')[0];
  const pending = await exchange(await begin('/__pilot/login'), pendingCode, previous);
  assert.equal(pending.headers.get('location'), '/__pilot/zh/pending-access');
  assert.deepEqual(revokedTokens, [`token-${mockCode}`, `token-${pendingCode}`]);
  assert.equal(await adapter.auth.verifySession(new Request(origin+'/__pilot/zh/student',{headers:{cookie:previous}})), null);
});

test('pending access stays off by default and fails closed for inactive, malformed or unverified accounts', async () => {
  for (const [configuration, expected] of [
    [{},403], [{allowPendingAccess:true,active:false,resolveActor:async()=>assert.fail('inactive token resolved an actor')},403],
    [{allowPendingAccess:true,resolveActor:async()=>undefined},403],
    [{allowPendingAccess:true,resolveActor:async()=>({workspace:'teacher',channel:'STUDENT',principalId:'p',personId:'u'})},403],
    [{allowPendingAccess:true,resolveActor:async()=>{throw new Error('resolver not available');}},401],
    [{allowPendingAccess:true,corruptSignature:true},401],
  ]) {
    const {adapter,begin,exchange,revokedTokens} = fixture(configuration);
    const denied = await exchange(await begin());
    assert.equal(denied.status, expected);
    assert.equal(denied.headers.get('location'), null);
    assert.equal(denied.headers.getSetCookie().some(cookie=>cookie.startsWith(`${sessionName}=`)), false);
    assert.deepEqual(revokedTokens, [`token-${pendingCode}`]);
    if (!configuration.allowPendingAccess) {
      assert.equal(await adapter.handle(new Request(origin+'/__pilot/zh/pending-access')), null);
    }
  }
});
