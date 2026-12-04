import {isIP} from 'node:net';

export const coreCallbackPath = '/__pilot/oidc/callback';

const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
const dnsHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const deploymentKeys = new Set(['issuerOrigin','callbackUrl','loopbackPort','allowSameOrigin','exposeRecovery']);

function readUrl(value,label,mode) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error(label + ' must be a valid HTTPS URL'); }
  const validHost = mode === 'local-test' ? loopbackHosts.has(url.hostname) && url.port : dnsHostname.test(url.hostname);
  if (url.protocol !== 'https:' || !validHost || url.username || url.password || url.hash) {
    throw new Error(label + ' must use the approved HTTPS origin for this environment');
  }
  return url;
}

function isPrivateBind(address) {
  if (address === '127.0.0.1' || address === '::1') return true;
  if (isIP(address) !== 4) return false;
  const [first,second] = address.split('.').map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

function publicEndpoint(url) {
  return !url.port && url.hostname.length <= 253 && !/(?:^|\.)(?:local|localhost)$/.test(url.hostname);
}

function readDeployment(deployment,{origin,originUrl,redirectUri,redirectUrl,bind,mode}) {
  const fail = () => { throw new Error('invalid explicit public Core deployment'); };
  if (!deployment || typeof deployment !== 'object' || Array.isArray(deployment) ||
      Object.keys(deployment).some(key => !deploymentKeys.has(key))) fail();
  const {issuerOrigin,callbackUrl,loopbackPort,allowSameOrigin = false,exposeRecovery = false} = deployment;
  const sharedOrigin = redirectUrl.origin === origin;
  if (mode !== 'private-staging' || bind !== '127.0.0.1' || !publicEndpoint(originUrl) || !publicEndpoint(redirectUrl) ||
      issuerOrigin !== origin || callbackUrl !== redirectUri || redirectUrl.pathname !== coreCallbackPath ||
      !Number.isInteger(loopbackPort) || loopbackPort < 1024 || loopbackPort > 65535 ||
      allowSameOrigin !== sharedOrigin || typeof exposeRecovery !== 'boolean') fail();
  return {port:loopbackPort,sharedOrigin,exposeRecovery};
}

export function resolveCoreNetwork({origin,redirectUri,bindAddress,mode = 'local-test',publicDeployment}) {
  if (!['local-test','private-staging'].includes(mode)) throw new Error('invalid Core runtime mode');
  const originUrl = readUrl(origin,'CORE_ORIGIN',mode);
  if (origin !== originUrl.origin) throw new Error('CORE_ORIGIN must contain only scheme, host and port');
  const redirectUrl = readUrl(redirectUri,'CORE_REDIRECT_URI',mode);
  const hostname = originUrl.hostname.replace(/^\[|\]$/g,'');
  const bind = bindAddress ?? (hostname === '::1' ? '::1' : '127.0.0.1');
  if (redirectUri !== redirectUrl.href || redirectUrl.search || !isPrivateBind(bind) ||
      (mode === 'local-test' && bind !== (hostname === '::1' ? '::1' : '127.0.0.1')) ||
      (publicDeployment === undefined && redirectUrl.origin === origin)) {
    throw new Error('invalid Core HTTPS origin, redirect or bind address');
  }
  const deployment = publicDeployment === undefined ? null :
    readDeployment(publicDeployment,{origin,originUrl,redirectUri,redirectUrl,bind,mode});
  return {originUrl,redirectUrl,hostname,bind,port:deployment?.port ?? Number(originUrl.port || 443),deployment};
}
