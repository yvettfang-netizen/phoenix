import {createHash, createPublicKey, randomBytes, timingSafeEqual, verify} from 'node:crypto';

const callbackPath = '/__pilot/oidc/callback';
const transactionCookie = '__Host-nova-oidc-login';
const sessionCookie = '__Host-nova-oidc-session';
const transactionLifetime = 300;
const sessionLifetime = 8 * 60 * 60;
const requestTimeout = 5000;
const statePattern = /^[A-Za-z0-9_-]{43}$/;
const invalidCodeCharacter = /[^\x21-\x7e]/;
const hashPattern = /^[0-9a-f]{64}$/;
const recoveryQuery = '?recover=1';
const loginPaths = new Map([
  ['/__pilot/login', ''], ['/__pilot/zh/login', '/zh'], ['/__pilot/en/login', '/en'],
]);
const pendingPaths = new Map([
  ['/__pilot/zh/pending-access', '/zh'], ['/__pilot/en/pending-access', '/en'],
]);
const channels = new Map([['teacher', 'STAFF'], ['student', 'STUDENT'], ['guardian', 'FAMILY']]);
const privateHeaders = {'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff', 'X-Robots-Tag':'noindex, nofollow'};
const recoveryStyles = `
body { margin: 0; background: #f5f7f6; color: #172b24; font: 1rem/1.5 system-ui, sans-serif; }
main { max-width: 27rem; margin: clamp(2rem, 12vmin, 6rem) auto 0; padding: 0 1.25rem; }
h1 { font-size: 1.5rem; }
a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 1rem;
    background: #14513d; color: #fff; border-radius: .35rem; font-weight: 600; }
a:focus-visible { outline: 3px solid #14513d; outline-offset: 3px; }
`;
const recoveryStyleHash = createHash('sha256').update(recoveryStyles).digest('base64');

const random = () => randomBytes(32).toString('base64url');
const digest = (input) => createHash('sha256').update(input).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
const allowedTransport = (url) => url.protocol === 'https:' ||
  (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));

function readCookie(request, name) {
  const parts = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim());
  const matches = parts.filter(part => part.startsWith(`${name}=`));
  const value = matches.length === 1 ? matches[0].slice(name.length + 1) : '';
  return statePattern.test(value) ? digest(value) : null;
}

function cookie(name, value, lifetime) {
  return `${name}=${value}; Path=/; Max-Age=${lifetime}; HttpOnly; Secure; SameSite=Lax`;
}

function redirect(location, ...cookies) {
  const headers = new Headers({...privateHeaders, Location:location});
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, {status:303, headers});
}

function status(code, ...cookies) {
  const headers = new Headers(privateHeaders);
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, {status:code, headers});
}

function json(value) {
  return Response.json(value, {headers:privateHeaders});
}

function signInNotice(english, title, message, action) {
  return new Response(`<!doctype html><html lang="${english ? 'en' : 'zh-CN'}"><head><meta charset="utf-8">` +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${title}</title><style>${recoveryStyles}</style></head><body><main><h1>${title}</h1><p>${message}</p>` +
    `<a href="/__pilot${english ? '/en' : '/zh'}/login">${action}</a></main></body></html>`, {headers:{
    ...privateHeaders, 'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':`default-src 'none'; style-src 'sha256-${recoveryStyleHash}'; frame-ancestors 'none'; base-uri 'none'`,
  }});
}

function loginRecovery(locale) {
  const english = locale === '/en';
  const title = english ? 'Restart sign-in' : '重新登录';
  return signInNotice(english, title, english ? 'You can finish signing in in your other tab, or start again here.' :
    '你可以回到之前的标签页完成登录，也可以在这里重新登录。', title);
}

function pendingAccess(locale) {
  const english = locale === '/en';
  return signInNotice(english, english ? 'Access pending' : '启明堂权限待开通', english ?
    'Your account is ready. A Nova Hall administrator will grant workspace access.' :
    '账号设置已完成。启明堂管理员将为你开通工作台权限。', english ? 'Return to sign-in' : '返回登录');
}

function constantEqual(actual, expected) {
  return typeof actual === 'string' && actual.length === expected.length &&
    /^[A-Za-z0-9_-]+$/.test(actual) && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function checkMetadata(document, issuerUrl) {
  const supports = (field, value) => Array.isArray(document[field]) && document[field].includes(value);
  if (document.issuer !== issuerUrl.href || !supports('response_types_supported', 'code') ||
    !supports('code_challenge_methods_supported', 'S256') || !supports('id_token_signing_alg_values_supported', 'ES256')) {
    throw new Error('OIDC metadata mismatch');
  }
  for (const field of ['authorization_endpoint', 'token_endpoint', 'jwks_uri',
    'introspection_endpoint', 'revocation_endpoint']) {
    if (typeof document[field] !== 'string') throw new Error('OIDC endpoint missing');
    const url = new URL(document[field]);
    if (url.origin !== issuerUrl.origin || url.username || url.password || url.search || url.hash) {
      throw new Error('OIDC endpoint outside configured issuer origin');
    }
  }
  return Object.freeze(document);
}

function verifyIdToken(token, jwks, {issuer, clientId, nonce}) {
  if (typeof token !== 'string' || token.length > 8192) throw new Error('OIDC ID token missing');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error('OIDC ID token is malformed');
  }
  const [header, claims] = parts.slice(0, 2).map(part => JSON.parse(Buffer.from(part, 'base64url')));
  if (header.alg !== 'ES256' || typeof header.kid !== 'string' || header.crit !== undefined ||
      header.jku !== undefined || header.jwk !== undefined || header.x5u !== undefined) {
    throw new Error('OIDC ID token header rejected');
  }
  const keys = jwks.keys?.filter(key => key.kid === header.kid && key.kty === 'EC' && key.crv === 'P-256' &&
    (key.use === undefined || key.use === 'sig') && (key.alg === undefined || key.alg === 'ES256'));
  const signature = Buffer.from(parts[2], 'base64url');
  if (keys?.length !== 1 || signature.length !== 64 || !verify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`),
    {key:createPublicKey({key:keys[0], format:'jwk'}), dsaEncoding:'ieee-p1363'}, signature)) {
    throw new Error('OIDC signature rejected');
  }
  const time = now();
  const audienceMatches = claims.aud === clientId ||
    (Array.isArray(claims.aud) && claims.aud.length === 1 && claims.aud[0] === clientId);
  if (claims.iss !== issuer || !audienceMatches || (claims.azp !== undefined && claims.azp !== clientId) ||
      typeof claims.sub !== 'string' || !claims.sub || typeof claims.sid !== 'string' || !claims.sid ||
      !constantEqual(claims.nonce, nonce) || !Number.isSafeInteger(claims.iat) ||
      !Number.isSafeInteger(claims.exp) || claims.iat > time + 30 ||
      claims.iat < time - transactionLifetime - 30 || claims.exp <= Math.max(time, claims.iat)) {
    throw new Error('OIDC ID token claims rejected');
  }
  return claims;
}

export function createV5OidcSession({origin, issuer, clientId, clientSecret, resolveActor,
  callbackUri = origin + callbackPath, fetchFromCore = fetch, allowPendingAccess = false, forwardLoginLocale = false}) {
  const v5 = new URL(origin);
  const core = new URL(issuer);
  if (!allowedTransport(v5) || v5.origin !== origin || !allowedTransport(core) ||
      core.href !== issuer || core.origin === origin || core.username || core.password || core.search || core.hash ||
      core.pathname === '/' || core.pathname.endsWith('/') || typeof clientId !== 'string' || !clientId ||
      typeof clientSecret !== 'string' || !clientSecret || typeof resolveActor !== 'function' ||
      callbackUri !== origin + callbackPath || typeof fetchFromCore !== 'function') {
    throw new Error('V5 requires independent trusted origins and a configured OIDC client');
  }
  const redirectUri = callbackUri;
  const formEncode = (value) => new URLSearchParams({v:value}).toString().slice(2);
  const basic = 'Basic ' + Buffer.from(`${formEncode(clientId)}:${formEncode(clientSecret)}`).toString('base64');
  const transactions = new Map();
  const sessions = new Map();
  let discovery;

  async function responseJson(url, fields) {
    const response = await fetchFromCore(url, {redirect:'error', signal:AbortSignal.timeout(requestTimeout),
      ...(fields ? {method:'POST', headers:{Authorization:basic}, body:new URLSearchParams(fields)} : {})});
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) {
      await response.body?.cancel();
      throw new Error('Core OIDC request failed');
    }
    return response.json();
  }

  function metadata() {
    discovery ??= responseJson(issuer + '/.well-known/openid-configuration')
      .then(document => checkMetadata(document, core))
      .catch(error => { discovery = undefined; throw error; });
    return discovery;
  }

  function removeExpired(records) {
    for (const [id, record] of records) if (record.expiry <= now()) records.delete(id);
  }

  async function actorFor(subject) {
    const actor = await resolveActor({issuer, subject});
    // Only an explicit null from the resolver means that access is still pending.
    if (actor === null) return null;
    if (actor && channels.get(actor.workspace) === actor.channel && actor.principalId && actor.personId &&
        (actor.channel === 'FAMILY' ? actor.familyId : actor.familyId == null)) return actor;
    return undefined;
  }

  async function activeToken(session) {
    const document = await metadata();
    const result = await responseJson(document.introspection_endpoint, {token:session.token});
    return result.active === true && result.sub === session.subject && result.sid === session.sid &&
      Number.isSafeInteger(result.exp) && result.exp > now() ? result.exp : null;
  }

  async function revokeToken(token) {
    const document = await metadata();
    await responseJson(document.revocation_endpoint, {token});
  }

  async function getSession(sessionHash) {
    const session = sessions.get(sessionHash);
    if (!session) return null;
    const expiry = session.expiry > now() && await activeToken(session);
    const actor = expiry && await actorFor(session.subject);
    if (!actor || sessions.get(sessionHash) !== session || Math.min(expiry, session.expiry) <= now()) {
      sessions.delete(sessionHash);
      return null;
    }
    return {session, actor, expiry:Math.min(expiry, session.expiry) * 1000};
  }

  async function begin(request, locale) {
    if (new URL(request.url).search) return status(400);
    try {
      const document = await metadata();
      removeExpired(transactions);
      transactions.delete(readCookie(request, transactionCookie));
      if (transactions.size >= 1024) return status(503);
      const id = random();
      const transaction = {state:random(), nonce:random(), verifier:random(), locale, expiry:now() + transactionLifetime};
      transactions.set(digest(id), transaction);
      const authorization = new URL(document.authorization_endpoint);
      authorization.search = new URLSearchParams({client_id:clientId, redirect_uri:redirectUri, response_type:'code',
        scope:'openid', state:transaction.state, nonce:transaction.nonce, code_challenge_method:'S256',
        code_challenge:createHash('sha256').update(transaction.verifier).digest('base64url')});
      if (forwardLoginLocale === true) authorization.searchParams.set('ui_locales',locale === '/zh' ? 'zh' : 'en');
      return redirect(authorization.href, cookie(transactionCookie, id, transactionLifetime));
    } catch {
      return status(503);
    }
  }

  async function complete(request) {
    const browserOrigin = request.headers.get('origin');
    if (browserOrigin !== null && browserOrigin !== origin) return status(403);
    const parameters = new URL(request.url).searchParams;
    const state = parameters.get('state');
    const code = parameters.get('code');
    if (parameters.getAll('state').length !== 1 || state?.length !== 43 || !statePattern.test(state) ||
        parameters.getAll('code').length !== 1 || !code || code.length > 512 || invalidCodeCharacter.test(code) || parameters.has('error') ||
        parameters.getAll('iss').length > 1 || (parameters.has('iss') && parameters.get('iss') !== issuer)) {
      return status(400);
    }
    const id = readCookie(request, transactionCookie);
    const transaction = transactions.get(id);
    const activeTransaction = transaction?.expiry > now();
    const clear = cookie(transactionCookie, '', 0);
    if (!activeTransaction || !constantEqual(state, transaction.state)) {
      // Unknown response fields can be ignored for a bound callback, but cannot restart sign-in.
      if ([...parameters.keys()].some(name => !['code', 'state', 'iss'].includes(name))) return status(400);
      if (activeTransaction) {
        // Following the recovery link must not replace another tab's pending transaction.
        return redirect(`/__pilot${transaction.locale || '/zh'}/login${recoveryQuery}`);
      }
      transactions.delete(id);
      return redirect(`/__pilot${transaction?.locale || '/zh'}/login`, clear);
    }
    transactions.delete(id);
    let token;
    let stored = false;
    try {
      const document = await metadata();
      const response = await responseJson(document.token_endpoint, {grant_type:'authorization_code', code,
        redirect_uri:redirectUri, code_verifier:transaction.verifier});
      if (response.token_type !== 'Bearer' || typeof response.access_token !== 'string' || !response.access_token ||
        !Number.isSafeInteger(response.expires_in) || response.expires_in <= 0) throw new Error('OIDC token response rejected');
      token = response.access_token;
      const claims = verifyIdToken(response.id_token, await responseJson(document.jwks_uri),
        {issuer, clientId, nonce:transaction.nonce});
      const session = {token, subject:claims.sub, sid:claims.sid, created:now()};
      const tokenExpiry = await activeToken(session);
      if (!tokenExpiry) return status(403, clear);
      const actor = await actorFor(claims.sub);
      const pending = actor === null && allowPendingAccess === true;
      if (!actor && !pending) return status(403, clear);
      removeExpired(sessions);
      const previousHash = readCookie(request, sessionCookie);
      const previous = sessions.get(previousHash);
      if (previous && previous.sid !== session.sid) await revokeToken(previous.token);
      sessions.delete(previousHash);
      if (pending) {
        const locale = transaction.locale === '/en' ? '/en' : '/zh';
        return redirect(`/__pilot${locale}/pending-access`, clear, cookie(sessionCookie, '', 0));
      }
      if (sessions.size >= 1024) return status(503, clear);
      const local = random();
      // The ID token proves this callback. The live Core token governs the session afterward.
      session.expiry = Math.min(tokenExpiry, session.created + response.expires_in, session.created + sessionLifetime);
      if (session.expiry <= now()) return status(401, clear);
      sessions.set(digest(local), session);
      stored = true;
      return redirect(`/__pilot${transaction.locale}/${actor.workspace}`, clear,
        cookie(sessionCookie, local, session.expiry - now()));
    } catch {
      return status(401, clear);
    } finally {
      if (token && !stored) await revokeToken(token).catch(() => {});
    }
  }

  async function signOut(request) {
    if (request.headers.get('origin') !== origin || new URL(request.url).search) return status(403);
    const id = readCookie(request, sessionCookie);
    const session = sessions.get(id);
    sessions.delete(id);
    const clear = [cookie(sessionCookie, '', 0), cookie(transactionCookie, '', 0)];
    transactions.delete(readCookie(request, transactionCookie));
    try {
      if (session) await revokeToken(session.token);
      return redirect('/__pilot/zh/login', ...clear);
    } catch {
      return status(503, ...clear);
    }
  }

  async function handle(request) {
    const target = new URL(request.url);
    if (target.origin !== origin) return status(403);
    if (loginPaths.has(target.pathname)) {
      if (request.method !== 'GET') return status(405);
      const locale = loginPaths.get(target.pathname);
      return target.search === recoveryQuery ? loginRecovery(locale) : begin(request, locale);
    }
    if (allowPendingAccess === true && pendingPaths.has(target.pathname)) {
      if (request.method !== 'GET') return status(405);
      return target.search ? status(400) : pendingAccess(pendingPaths.get(target.pathname));
    }
    if (target.pathname === callbackPath) return request.method === 'GET' ? complete(request) : status(405);
    if (target.pathname === '/__pilot/logout') return request.method === 'POST' ? signOut(request) : status(405);
    return null;
  }

  const auth = {
    origin,
    recordAccess:async () => {},
    async verifySession(request) {
      if (new URL(request.url).origin !== origin) return null;
      const hash = readCookie(request, sessionCookie);
      const result = await getSession(hash);
      return result && {id:result.session.subject, username:result.session.subject, token_hash:hash,
        created_at:result.session.created * 1000, valid_until:result.expiry};
    },
  };

  async function resolveBoundSession(identity) {
    if (!hashPattern.test(identity?.sessionHash ?? '')) return null;
    const result = await getSession(identity.sessionHash);
    if (!result || result.session.subject !== identity.customerId) return null;
    const {principalId, personId, channel, familyId} = result.actor;
    return {principalId, personId, channel, familyId:familyId ?? null,
      sessionId:result.session.sid, expiresAt:result.expiry};
  }

  async function handleAuth(request) {
    const target = new URL(request.url);
    if (target.origin !== origin || target.pathname !== '/core-pilot/session' || target.search || request.method !== 'GET') {
      return status(403);
    }
    try {
      const result = await getSession(readCookie(request, sessionCookie));
      return json({user:result ? {id:result.session.subject, workspace:result.actor.workspace} : null});
    } catch {
      return status(503);
    }
  }

  return {auth, resolveBoundSession, handleAuth, handle};
}
