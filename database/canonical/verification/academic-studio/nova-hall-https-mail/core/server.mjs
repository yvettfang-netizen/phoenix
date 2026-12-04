import {createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, timingSafeEqual, X509Certificate} from 'node:crypto';
import {lstatSync, readFileSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {isIP} from 'node:net';
import {isAbsolute, join} from 'node:path';
import {resolveCoreNetwork} from './network.mjs';
import {novaHallSignIn} from './nova-hall-login.mjs';
import {
  approveRecipients, ensurePrivateDirectory, newPasswordMaxLength, newPasswordMinLength,
  normalizeEmail, opaqueFormat, openBrokerStore, registrationAddress, signInEmailBudgetKey, validNewPassword,
} from './store.mjs';

export const ISSUER_PATH = '/canonical-identity';
const JWKS_PATH = '/.well-known/phoenix-canonical-jwks.json';
const authorizePath = ISSUER_PATH + '/authorize';
const discoveryPath = ISSUER_PATH + '/.well-known/openid-configuration';
const registerPath = ISSUER_PATH + '/register';
const forgotPath = ISSUER_PATH + '/forgot';
const loginLogoPath = ISSUER_PATH + '/assets/phoenix-nova.png';
const loginAoyuPath = ISSUER_PATH + '/assets/askwise-world.webp';
const loginLogoDigest = 'c566aa2813a1d08d02c71230c7e2360ba2c681a056f1a7fdb900c2a40396b4da';
const loginAoyuDigest = '86c06e599fe33d934ad777fee92f52f9b92a5d3723661fb71a33f995ba5ae9ad';
const loginRoles = new Set(['student','guardian','teacher']);
const loginLocales = new Set(['zh','en']);
const signupOrigin = 'https://uat.phoenixnova.com.cn';
const hostAuthorizationCookie = {name:'__Host-core-authorize',path:'/'};
const scopedAuthorizationCookie = {name:'__Secure-phx-core-authorize',path:authorizePath};
const bodyLimit = 8 * 1024;
const minute = 60_000;
const correlation = /^[A-Za-z0-9._~-]{16,256}$/;
const clientName = /^[A-Za-z0-9._-]{3,80}$/;
const loopbackBinds = new Set(['127.0.0.1', '::1']);

const htmlEscape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const base64urlJson = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const secretDigest = value => createHash('sha256').update(value).digest();
const securityPolicy = (formTarget = '') => "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" +
  formTarget + "; frame-ancestors 'none'; base-uri 'none'";

function send(response, status, contentType, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'strict-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': securityPolicy(),
    ...headers,
  });
  response.end(body);
}

function json(response, status, value, headers) {
  send(response, status, 'application/json; charset=utf-8', JSON.stringify(value), headers);
}

function page(response, status, title, markup, headers, locale = 'en') {
  send(response, status, 'text/html; charset=utf-8', [
    '<!doctype html><html lang="',locale === 'zh' ? 'zh-Hans' : 'en','"><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>', htmlEscape(title), ' | Phoenix Core</title>',
    '<style>',
    'body{font:1rem/1.45 system-ui,sans-serif;color:#172420;background:#f4f7f5;margin:0}',
    'main{box-sizing:border-box;width:calc(100% - 1.5rem);max-width:30rem;margin:clamp(1rem,12vh,6rem) auto;padding:clamp(1rem,4vw,2rem);background:white;border:1px solid #c7d7cf;border-radius:.75rem;overflow-wrap:anywhere}',
    'h1{line-height:1.2;margin-top:0}label{display:block;margin:.9rem 0 .3rem}input{box-sizing:border-box;width:100%;min-height:44px;padding:.65rem;font:inherit;border:1px solid #6a7e74;border-radius:.25rem}',
    'button{min-height:44px;margin:1.25rem 0;padding:.65rem 1rem;background:#19553f;border:0;border-radius:.25rem;color:white;font:inherit;cursor:pointer}a{color:#19553f}[role=alert]{color:#8a1d1d}',
    '.account-links{display:flex;flex-wrap:wrap;gap:4px 18px}.account-links a{display:inline-flex;align-items:center;min-height:44px}',
    'a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid #19553f;outline-offset:2px}',
    '</style><main><h1>', htmlEscape(title), '</h1>', markup, '</main></html>',
  ].join(''), headers);
}

const emailField = '<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required maxlength="254">';
const newPasswordField = '<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="new-password" required maxlength="128">';
const repeatPasswordField = '<label for="confirmation">Confirm password</label><input id="confirmation" name="confirmation" type="password" autocomplete="new-password" required maxlength="128">';
const passwordLength = `${newPasswordMinLength} to ${newPasswordMaxLength} characters`;
const invalidMailLink = '<p>This link has expired or has already been used.</p>';

function hidden(name, value) {
  return '<input type="hidden" name="' + name + '" value="' + htmlEscape(value) + '">';
}

function showSignIn(response, request, {status = 200, message, headers, recoveryEnabled, registrationEnabled} = {}) {
  page(response, status, 'Sign in', [
    message ? '<p role="alert">' + htmlEscape(message) + '</p>' : '',
    '<form method="post" action="', authorizePath, '">', hidden('request', request),
    emailField, '<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="128">',
    '<button type="submit">Sign in</button></form>',
    recoveryEnabled || registrationEnabled ? '<div class="account-links">' : '',
    recoveryEnabled ? `<a href="${ISSUER_PATH}/forgot">Forgot your password?</a>` : '',
    registrationEnabled ? `<a href="${registerPath}">Create an account / 注册账号</a>` : '',
    recoveryEnabled || registrationEnabled ? '</div>' : '',
  ].join(''), headers);
}

function showPassword(response, kind, token, {status = 200, message} = {}) {
  const title = kind === 'activate' ? 'Set your password' : 'Reset your password';
  page(response, status, title, [
    message ? '<p role="alert">' + htmlEscape(message) + '</p>' : '',
    `<p>Use ${passwordLength}.</p><form method="post" action="`, ISSUER_PATH, '/', kind, '">', hidden('token', token),
    newPasswordField, repeatPasswordField, '<button type="submit">Set password</button></form>',
  ].join(''));
}

function validateTlsForOrigin(tls, hostname) {
  if (!tls?.key || !tls.cert) throw new Error('Core TLS key and certificate are required');
  const certificate = new X509Certificate(tls.cert);
  const now = Date.now();
  const matches = isIP(hostname) ? certificate.checkIP(hostname)
    : certificate.checkHost(hostname, {subject:'never',partialWildcards:false,multiLabelWildcards:false});
  if (!matches || !(Date.parse(certificate.validFrom) <= now && now <= Date.parse(certificate.validTo))) {
    throw new Error('Core TLS certificate must be current and match the configured origin');
  }
}

function loadSigningKey(stateDir) {
  const filename = join(ensurePrivateDirectory(stateDir), 'local-oidc-signing.pem');
  const readKey = () => {
    const file = lstatSync(filename);
    if (!file.isFile() || file.isSymbolicLink() || (process.platform !== 'win32' && (file.mode & 0o077))) {
      throw new Error('Core signing key must be private');
    }
    return createPrivateKey(readFileSync(filename));
  };
  try {
    return readKey();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const {privateKey} = generateKeyPairSync('ec', {namedCurve:'prime256v1'});
  try {
    writeFileSync(filename, privateKey.export({type:'pkcs8',format:'pem'}), {flag:'wx',mode:0o600});
    return privateKey;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return readKey();
  }
}

function strictParams(params) {
  const form = Object.create(null);
  for (const [name, value] of params) {
    if (Object.hasOwn(form, name)) return null;
    form[name] = value;
  }
  return form;
}

async function readForm(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') {
    request.resume();
    return null;
  }
  const body = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= bodyLimit) body.push(chunk);
  }
  if (size > bodyLimit) return null;
  return strictParams(new URLSearchParams(Buffer.concat(body, size).toString('utf8')));
}

function verifiesClient(request, form, clientId, secret) {
  let submittedId = form.client_id;
  let submittedSecret = form.client_secret;
  const authorization = request.headers.authorization;
  if (authorization) {
    const encoded = /^Basic ([a-z0-9+/]+={0,2})$/i.exec(authorization)?.[1];
    if (!encoded || submittedSecret !== undefined) return false;
    const decoded = Buffer.from(encoded, 'base64').toString('utf8');
    const separator = decoded.indexOf(':');
    if (separator < 1) return false;
    try {
      const basicId = decodeURIComponent(decoded.slice(0, separator).replaceAll('+',' '));
      if (submittedId !== undefined && submittedId !== basicId) return false;
      submittedId = basicId;
      submittedSecret = decodeURIComponent(decoded.slice(separator + 1).replaceAll('+',' '));
    } catch { return false; }
  }
  return submittedId === clientId && typeof submittedSecret === 'string' &&
    timingSafeEqual(secretDigest(submittedSecret), secret);
}

function authorizationBinding(request, {name}) {
  const prefix = name + '=';
  const values = (request.headers.cookie ?? '').split(';').map(part => part.trim())
    .filter(part => part.startsWith(prefix)).map(part => part.slice(prefix.length));
  return values.length === 1 ? values[0] : undefined;
}

function authCookie(value, lifetime, {name,path}) {
  return `${name}=${value}; Max-Age=${lifetime}; Path=${path}; HttpOnly; Secure; SameSite=Lax`;
}

export function validateLoginLogo(bytes) {
  if (!Buffer.isBuffer(bytes) || createHash('sha256').update(bytes).digest('hex') !== loginLogoDigest) {
    throw new Error('Nova Hall sign-in logo must match the approved Phoenix Nova horizontal asset');
  }
  return Buffer.from(bytes);
}

export function validateLoginAoyuArt(bytes) {
  if (!Buffer.isBuffer(bytes) || createHash('sha256').update(bytes).digest('hex') !== loginAoyuDigest) {
    throw new Error('Nova Hall Aoyu artwork must match the approved Four Realms derivative');
  }
  return Buffer.from(bytes);
}

export async function startBroker({origin, clientId, clientSecret, redirectUri, stateDir, tls, approvedRecipients,
  mailFactory, signingKey: managedSigningKey, bindAddress, publicDeployment, mode = 'local-test', clock = Date.now,
  mailIntervalMs = mode === 'private-staging' ? 1000 : null, trustLoopbackClientAddress = false, registrationEnabled = false,
  novaHallLoginLogo,novaHallAoyuArt}) {
  const {originUrl,redirectUrl,hostname,bind,port,deployment} =
    resolveCoreNetwork({origin,redirectUri,bindAddress,mode,publicDeployment});
  if (typeof trustLoopbackClientAddress !== 'boolean' ||
      (trustLoopbackClientAddress && (mode !== 'private-staging' || !loopbackBinds.has(bind)))) {
    throw new Error('trusted loopback client addresses require a private staging loopback listener');
  }
  if (typeof registrationEnabled !== 'boolean' || (registrationEnabled && mode !== 'local-test' &&
      (origin !== signupOrigin || bind !== '127.0.0.1' || !deployment?.sharedOrigin))) {
    throw new Error('registration requires the configured Nova Hall UAT deployment or a local test fixture');
  }
  if (!clientName.test(clientId ?? '') || typeof clientSecret !== 'string' ||
      !/^[a-zA-Z0-9_-]{32,256}$/.test(clientSecret) || typeof stateDir !== 'string' || !isAbsolute(stateDir) ||
      typeof mailFactory !== 'function' ||
      (mode === 'private-staging' && !managedSigningKey) ||
      (mailIntervalMs !== null && !(Number.isInteger(mailIntervalMs) && mailIntervalMs >= 100 && mailIntervalMs <= 60_000))) {
    throw new Error('invalid Core HTTPS, client, state or mail configuration');
  }
  validateTlsForOrigin(tls, hostname);
  const loginLogo = novaHallLoginLogo === undefined ? undefined : validateLoginLogo(novaHallLoginLogo);
  const loginAoyuArt = novaHallAoyuArt === undefined ? undefined : validateLoginAoyuArt(novaHallAoyuArt);
  const authorizationCookie = deployment?.sharedOrigin ? scopedAuthorizationCookie : hostAuthorizationCookie;
  const recoveryEnabled = deployment?.exposeRecovery ?? true;
  const signInHref = htmlEscape(new URL('/__pilot/zh/login',redirectUrl.origin).href);
  const signInLink = `<a href="${signInHref}">Sign in to Nova Hall / 登录启明堂</a>`;
  const registerLinks = `<div class="account-links"><a href="${registerPath}">Request a new verification email / 重发验证邮件</a>${signInLink}</div>`;
  const completion = deployment ?
    `<p>${signInLink}</p>` :
    '<p>Return to the teaching site to sign in with your password.</p>';
  const approved = approveRecipients(approvedRecipients, mode);
  if (approved.students.size && !loginLogo) throw new Error('Student ID invitations require the Nova Hall sign-in form');
  const secret = secretDigest(clientSecret);
  const issuer = origin + ISSUER_PATH;
  const loginPolicy = {'Content-Security-Policy':securityPolicy(' ' + redirectUrl.origin)};
  function renderAuthorization(response, requestToken, {role='guardian',locale='zh',status=200,headers={},
    message,retryAfter} = {}) {
    if (!loginLogo) {
      return showSignIn(response,requestToken,{status,message,headers:{...loginPolicy,...headers},
        recoveryEnabled,registrationEnabled});
    }
    const {body,csp} = novaHallSignIn({locale,role,authorizePath,requestToken,message,retryAfter,brandImage:loginLogoPath,
      aoyuImage:loginAoyuArt ? loginAoyuPath : undefined,
      formRedirectOrigin:redirectUrl.origin,registrationHref:registrationEnabled ? registerPath : undefined,
      recoveryHref:recoveryEnabled ? forgotPath : undefined});
    return send(response,status,'text/html; charset=utf-8',body,{...headers,'Content-Security-Policy':csp});
  }
  const signingKey = !managedSigningKey ? loadSigningKey(stateDir)
    : managedSigningKey.type === 'private' ? managedSigningKey : createPrivateKey(managedSigningKey);
  if (signingKey.asymmetricKeyType !== 'ec' || signingKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Core ID tokens require a P-256 signing key');
  }
  const publicKey = createPublicKey(signingKey);
  const key = publicKey.export({format:'jwk'});
  const fingerprint = createHash('sha256').update(publicKey.export({format:'der',type:'spki'})).digest('base64url');
  const kid = 'nova-hall-' + fingerprint;
  const jwks = {keys:[{...key,kid,alg:'ES256',use:'sig',key_ops:['verify']}]};
  const metadata = {
    issuer,
    authorization_endpoint: issuer + '/authorize',
    token_endpoint: issuer + '/token',
    introspection_endpoint: issuer + '/session',
    revocation_endpoint: issuer + '/revoke',
    jwks_uri: origin + JWKS_PATH,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['ES256'],
    scopes_supported: ['openid'],
    claims_supported: ['iss','sub','aud','nonce','iat','exp','sid'],
    token_endpoint_auth_methods_supported: ['client_secret_basic','client_secret_post'],
    introspection_endpoint_auth_methods_supported: ['client_secret_basic','client_secret_post'],
    revocation_endpoint_auth_methods_supported: ['client_secret_basic','client_secret_post'],
    code_challenge_methods_supported: ['S256'],
  };

  function idToken(session) {
    const {sub,sid,nonce,iat,exp} = session;
    const data = base64urlJson({alg:'ES256',typ:'JWT',kid}) + '.' +
      base64urlJson({iss:issuer,sub,aud:clientId,nonce,iat,exp:Math.min(exp,iat+300),sid});
    const signed = sign('sha256', Buffer.from(data), {key:signingKey,dsaEncoding:'ieee-p1363'});
    return data + '.' + signed.toString('base64url');
  }

  function clientBudgetKey(request, action) {
    const peer = request.socket.remoteAddress;
    const forwarded = request.headers['x-phoenix-client-ip'];
    const fromLoopback = loopbackBinds.has(peer) || peer === '::ffff:127.0.0.1';
    const address = trustLoopbackClientAddress && fromLoopback && typeof forwarded === 'string' && isIP(forwarded)
      ? forwarded : peer;
    return action + ':' + address;
  }

  function permit(request, action, limit, duration = minute) {
    return store.recordBudget(clientBudgetKey(request, action), limit, duration);
  }

  function registrationForm(response, status = 200) {
    return page(response,status,'Create a Nova Hall account / 注册启明堂账号',[
      status === 400 ? '<p role="alert">Enter a valid email address. / 请输入有效的邮箱地址。</p>' : '',
      '<p>Use an email address you can open. / 请输入可收信的邮箱。</p>',
      `<form method="post" action="${registerPath}"><label for="email">Email / 邮箱</label>`,
      '<input id="email" name="email" type="email" autocomplete="email" autocapitalize="none" required maxlength="254">',
      '<button type="submit">Send verification email / 发送验证邮件</button></form>',
      '<p>The Nova Hall team grants access to classes and workspaces separately.</p>',
      '<p lang="zh-CN">启明堂团队会另行开通班级和工作台权限。</p>',
      `<div class="account-links">${signInLink}</div>`,
    ].join(''));
  }

  function acceptRegistration(request, response, form) {
    if (Object.keys(form).length !== 1 || !normalizeEmail(form.email)) return registrationForm(response,400);
    const address = registrationAddress(form.email, mode);
    if (address && permit(request,'registration-request',5,15*minute) &&
        store.recordBudget('registration-address:' + address,2,15*minute) &&
        store.recordBudget('registration-global-hour',20,60*minute) &&
        store.recordBudget('registration-global-day',60,24*60*minute)) {
      try { store.requestRegistration(address); }
      catch { process.emitWarning('Core could not queue a registration email.', {code:'CORE_REGISTRATION_QUEUE'}); }
    }
    return page(response,200,'Check your email / 请查收邮件',[
      '<p>If the address is eligible, you’ll receive a single-use verification link valid for 30 minutes.</p>',
      '<p lang="zh-CN">如果该邮箱可注册，你会收到一次性验证链接，有效期为 30 分钟。</p>',
      '<p>Check spam or wait a few minutes before requesting another link.</p>',
      '<p lang="zh-CN">若未收到，可检查垃圾邮件，或几分钟后再请求新链接。</p>',
      registerLinks,
    ].join(''));
  }

  function expiredLink(response, action) {
    return page(response,410,'Link unavailable',invalidMailLink +
      (registrationEnabled && action === 'activate' ?
        '<p lang="zh-CN">此验证链接已过期或已使用。</p>' + registerLinks : ''));
  }

  function openAuthorization(request, response, url) {
    const params = strictParams(url.searchParams);
    if (!permit(request,'auth-start',60)) return json(response,429,{error:'rate_limited'});
    if (!params || params.response_type !== 'code' || params.scope !== 'openid' ||
        params.client_id !== clientId || params.redirect_uri !== redirectUri || params.code_challenge_method !== 'S256' ||
        !opaqueFormat.test(params.code_challenge ?? '') || !correlation.test(params.state ?? '') ||
        !correlation.test(params.nonce ?? '') || (params.response_mode && params.response_mode !== 'query')) {
      return json(response,400,{error:'invalid_request'});
    }
    const auth = store.beginAuthorization({
      state:params.state,nonce:params.nonce,challenge:params.code_challenge,redirect:redirectUri,client:clientId,
    });
    const locale = params.ui_locales === 'en' ? 'en' : 'zh';
    return renderAuthorization(response,auth.request,{locale,
      headers:{'Set-Cookie':authCookie(auth.binding,300,authorizationCookie)}});
  }

  async function acceptPassword(request, response, form) {
    const selected = Boolean(loginLogo && (form.role !== undefined || form.identifier !== undefined ||
      form.ui_locale !== undefined));
    if (selected && (Object.keys(form).length !== 5 || !loginRoles.has(form.role) ||
        !loginLocales.has(form.ui_locale) || typeof form.identifier !== 'string' ||
        typeof form.password !== 'string' || !opaqueFormat.test(form.request ?? ''))) {
      return json(response,400,{error:'invalid_request'});
    }
    const locale = selected ? form.ui_locale : loginLogo ? 'zh' : 'en';
    const role = selected ? form.role : 'guardian';
    const student = selected && role === 'student';
    const address = student ? null : normalizeEmail(selected ? form.identifier : form.email);
    const identity = student ? {studentId:form.identifier} : {email:address};
    const budgetKey = student ? store.studentSignInBudgetKey(form.identifier) : signInEmailBudgetKey(address);
    const retryAfter = store.budgetRetrySeconds(clientBudgetKey(request,'sign-in'),30,minute) ||
      store.budgetRetrySeconds(budgetKey,8,5*minute);
    if (retryAfter) {
      const unit = retryAfter === 1 ? 'second' : 'seconds';
      const message = locale === 'zh' ? `登录尝试过多，请在 ${retryAfter} 秒后再试。` :
        `Too many sign-in attempts. Try again in ${retryAfter} ${unit}.`;
      return renderAuthorization(response,form.request ?? '',{role,locale,status:429,message:loginLogo ? undefined : message,
        retryAfter,
        headers:{'Retry-After':String(retryAfter)}});
    }

    const signedIn = await store.signIn({
      request:form.request,binding:authorizationBinding(request,authorizationCookie),...identity,password:form.password,
    });
    if (!signedIn) {
      const message = locale === 'zh' ? '登录失败。请检查账号与密码，或返回登录入口重试。' :
        'Sign-in failed. Check your details or restart sign-in.';
      return renderAuthorization(response,form.request ?? '',{role,locale,status:401,message});
    }
    const next = new URL(signedIn.redirect);
    next.searchParams.set('code',signedIn.code);
    next.searchParams.set('state',signedIn.state);
    return send(response,303,'text/plain; charset=utf-8','', {
      Location:next.href,
      'Set-Cookie':authCookie('',0,authorizationCookie),
    });
  }

  function showRecovery(response,url) {
    const params = loginLogo ? strictParams(url.searchParams) : {};
    if (!params || Object.keys(params).some(key=>!['role','locale'].includes(key)) ||
        (params.role !== undefined && !loginRoles.has(params.role)) ||
        (params.locale !== undefined && !loginLocales.has(params.locale))) {
      return json(response,400,{error:'invalid_request'});
    }
    const locale = params.locale ?? (loginLogo ? 'zh' : 'en');
    const zh = locale === 'zh';
    const field = params.role === 'student' ?
      '<label for="studentId">'+(zh ? 'Student ID（学生编号）' : 'Student ID')+'</label>'+
      '<input id="studentId" name="studentId" type="text" autocapitalize="characters" spellcheck="false" autocomplete="username" required maxlength="32">' :
      zh ? '<label for="email">电子邮箱</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254">' :
        emailField;
    return page(response,200,zh ? '重设密码' : 'Reset your password','<form method="post" action="'+forgotPath+'">'+
      (loginLogo ? hidden('ui_locale',locale) : '')+field+
      '<button type="submit">'+(zh ? '发送重设链接' : 'Send reset link')+'</button></form>',undefined,locale);
  }

  function acceptRecovery(request,response,form) {
    const student = Boolean(loginLogo && Object.hasOwn(form,'studentId'));
    const locale = loginLogo && loginLocales.has(form.ui_locale) ? form.ui_locale : 'en';
    if (student && (Object.keys(form).length !== 2 || !loginLocales.has(form.ui_locale))) {
      return json(response,400,{error:'invalid_request'});
    }
    const address = student ? null : normalizeEmail(form.email);
    if (permit(request,'reset-request',15)) {
      if (student && store.recordBudget(store.studentResetBudgetKey(form.studentId),3,15*minute)) {
        store.requestStudentReset(form.studentId);
      } else if (address && store.recordBudget('reset-email:' + address,3,15*minute)) {
        store.requestReset(address);
      }
    }
    return locale === 'zh' ? page(response,200,'请查收邮件',
      '<p>如账号可以重设密码，系统会向登记邮箱发送链接。学生账号的邮件发往获授权的监护邮箱。</p>',undefined,locale) :
      page(response,200,'Check your email',student ?
        '<p>If this account is eligible, a reset link is sent to the authorized guardian mailbox.</p>' :
        '<p>If this address has an activated account, a reset link has been sent.</p>');
  }

  function machineEndpoint(request, response, form, pathname) {
    const action = pathname.slice(ISSUER_PATH.length + 1);
    if (!verifiesClient(request,form,clientId,secret)) {
      const status = permit(request,'client-denied:' + action,90) ? 401 : 429;
      return json(response,status,{error:'invalid_client'},{'WWW-Authenticate':'Basic realm="Phoenix Core"'});
    }
    if (action === 'session') return json(response,200,store.session(clientId,form.token));
    if (action === 'revoke') {
      store.revoke(clientId,form.token);
      return json(response,200,{});
    }
    if (form.grant_type !== 'authorization_code') return json(response,400,{error:'unsupported_grant_type'});
    const session = store.redeem({code:form.code,verifier:form.code_verifier,redirect:form.redirect_uri,client:clientId});
    if (!session) return json(response,400,{error:'invalid_grant'});
    return json(response,200,{
      id_token:idToken(session),access_token:session.accessToken,token_type:'Bearer',expires_in:session.exp-session.iat,
    });
  }

  async function handle(request,response) {
    if (request.headers.host !== originUrl.host || !request.url?.startsWith('/') || request.url.startsWith('//')) {
      request.resume();
      return json(response,400,{error:'invalid_request'});
    }
    const url = new URL(request.url, origin);
    if (url.origin !== origin) return json(response,400,{error:'invalid_request'});
    const {pathname} = url;
    const action = pathname.slice(ISSUER_PATH.length + 1);
    const reset = pathname === ISSUER_PATH + '/reset';
    const mailPage = pathname === ISSUER_PATH + '/activate' || reset;
    const forgot = pathname === forgotPath;
    const register = pathname === registerPath;
    if (pathname === loginLogoPath && loginLogo && !url.search) {
      if (request.method !== 'GET') {
        request.resume();
        return json(response,405,{error:'method_not_allowed'},{Allow:'GET'});
      }
      return send(response,200,'image/png',loginLogo,{'Cache-Control':'public, max-age=3600'});
    }
    if (pathname === loginAoyuPath && loginLogo && loginAoyuArt && !url.search) {
      if (request.method !== 'GET') {
        request.resume();
        return json(response,405,{error:'method_not_allowed'},{Allow:'GET'});
      }
      return send(response,200,'image/webp',loginAoyuArt,{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    }
    if ((!recoveryEnabled && (forgot || reset)) || (!registrationEnabled && register)) {
      request.resume();
      return json(response,404,{error:'not_found'});
    }
    if (register && request.headers.origin !== undefined && request.headers.origin !== origin) {
      request.resume();
      return json(response,403,{error:'invalid_origin'});
    }
    if (register && url.search) {
      request.resume();
      return json(response,400,{error:'invalid_request'});
    }
    if (request.method === 'GET') {
      if (pathname === JWKS_PATH) return json(response,200,jwks);
      if (pathname === discoveryPath) return json(response,200,metadata);
      if (pathname === authorizePath) return openAuthorization(request,response,url);
      if (register) return registrationForm(response);
      if (forgot) return showRecovery(response,url);
      if (mailPage) {
        const token = strictParams(url.searchParams)?.token;
        if (!store.linkIsActive(action,token)) return expiredLink(response,action);
        return showPassword(response,action,token);
      }
    }
    if (request.method === 'POST') {
      const machine = ['token','session','revoke'].some(item => pathname === ISSUER_PATH + '/' + item);
      if (!machine && !mailPage && !forgot && !register && pathname !== authorizePath) {
        request.resume();
        return json(response,404,{error:'not_found'});
      }
      if (!machine && request.headers.origin !== origin) {
        request.resume();
        return json(response,403,{error:'invalid_origin'});
      }
      const form = await readForm(request);
      if (!form) return json(response,400,{error:'invalid_request'});
      if (machine) return machineEndpoint(request,response,form,pathname);
      if (pathname === authorizePath) return acceptPassword(request,response,form);
      if (register) return acceptRegistration(request,response,form);
      if (forgot) return acceptRecovery(request,response,form);
      if (!permit(request,'set-password',20)) {
        return page(response,429,'Please try again later','<p>Open the link again to set your password.</p>');
      }
      if (!store.linkIsActive(action,form.token)) return expiredLink(response,action);
      if (form.password !== form.confirmation || !validNewPassword(form.password)) {
        return showPassword(response,action,form.token,{
          status:400,message:`Enter matching passwords of ${passwordLength} and avoid commonly used passwords.`,
        });
      }
      if (!await store.setPassword(action,form.token,form.password)) {
        if (!store.linkIsActive(action,form.token)) return expiredLink(response,action);
        return showPassword(response,action,form.token,{status:429,message:'Please try again later.'});
      }
      const title = action === 'activate' ? 'Password set' : 'Password reset';
      return page(response,200,title,completion);
    }
    return json(response,404,{error:'not_found'});
  }

  const server = createServer({key:tls.key, cert:tls.cert, minVersion:'TLSv1.2', handshakeTimeout:5000,
    headersTimeout:5000, requestTimeout:10_000, keepAliveTimeout:1000, maxHeaderSize:8192},(request,response) => {
    Promise.resolve(handle(request,response)).catch(() => {
      if (!response.headersSent) json(response,500,{error:'server_error'});
      else response.end();
    });
  });
  const store = openBrokerStore({directory:stateDir, issuer, clock, approved, mailFactory, mode});
  try {
    await new Promise((resolveListen,rejectListen) => {
      server.once('error',rejectListen);
      server.listen(port,bind,() => {
        server.off('error',rejectListen);
        resolveListen();
      });
    });
    if (mailIntervalMs !== null) store.mail.start({intervalMs:mailIntervalMs});
  } catch (error) {
    if (server.listening) await new Promise(resolveClose => server.close(resolveClose));
    await store.close();
    throw error;
  }
  let closing;
  return {server,issuer,store,mail:store.mail,close:() => {
    closing ??= new Promise((resolveClose,rejectClose) => {
      server.close(error => error ? rejectClose(error) : resolveClose());
      server.closeIdleConnections();
    }).finally(() => store.close());
    return closing;
  }};
}
