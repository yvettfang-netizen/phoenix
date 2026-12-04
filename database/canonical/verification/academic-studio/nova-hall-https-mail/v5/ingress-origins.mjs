import {isIP} from 'node:net';

export const v5CallbackPath = '/__pilot/oidc/callback';
export const coreIssuerPath = '/canonical-identity';
export const coreJwksPath = '/.well-known/phoenix-canonical-jwks.json';

const dns = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function checkedHttpsOrigin(value) {
  if (typeof value !== 'string') throw new Error('An explicit HTTPS DNS origin is required');
  const parsed = new URL(value);
  if (parsed.protocol !== 'https:' || parsed.origin !== value ||
      parsed.username || parsed.password || !dns.test(parsed.hostname) ||
      parsed.hostname.length > 253 || parsed.hostname.endsWith('.localhost') || isIP(parsed.hostname)) {
    throw new Error('An exact non-loopback HTTPS DNS origin is required');
  }
  return parsed;
}

export function checkedDeploymentOrigins({origin, issuer, callbackUri}) {
  const v5 = checkedHttpsOrigin(origin);
  if (typeof issuer !== 'string') throw new Error('An explicit Core issuer is required');
  const provider = new URL(issuer);
  const core = checkedHttpsOrigin(provider.origin);
  if (core.hostname === v5.hostname || issuer !== core.origin + coreIssuerPath ||
      callbackUri !== v5.origin + v5CallbackPath) {
    throw new Error('Core and V5 require separate HTTPS hosts and an exact V5 callback');
  }
  return {v5,core};
}
