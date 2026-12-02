import type { AuthConfig } from './customer-auth';
import { withCustomerCanonicalSession, type CustomerCanonicalProvider } from './customer-canonical-bridge';
import { readPrivateHubServiceProjects } from './service-workbench-bff';
import { allowedHubWebRequest, forwardStudentApplicationHub, hubPrivateHeaders, hubWebFailure } from './student-application-hub-bff';

const apiPrefix = '/api/student-application-hub/';
export const privateStudentHubSessionPath = '/_internal/student-application-hub/session';
const familyPaths = /^\/(zh|en)\/family-center(?:\/student-application)?\/?$/;
const requestHeaders = ['cookie', 'origin', 'sec-fetch-site', 'content-type', 'content-length', 'idempotency-key'];
const gatewayErrors = new Set([400, 401, 403, 404, 405, 408, 409, 413, 415, 422, 429, 503]);
const downloadTypes = new Set(['application/pdf', 'image/png', 'image/jpeg', 'application/octet-stream',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
type PrivateGateway = { fetch(request: Request): Promise<Response> };

function exactHttpsOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value ? value : null;
  } catch { return null; }
}

function privateGateway(values: Record<string, unknown>, origin: string | null): PrivateGateway | null {
  if (!origin || exactHttpsOrigin(values.STUDENT_HUB_PRIVATE_WEB_ORIGIN) !== origin ||
      values.STUDENT_HUB_PRIVATE_WEB_ENABLED !== 'true' || values.STUDENT_APPLICATION_HUB_ENABLED !== 'true' ||
      values.FAMILY_P1_UI_REVIEW === '1' || values.FAMILY_CENTER_MAINTENANCE_ENABLED === 'true') return null;
  const binding = values.STUDENT_HUB_PRIVATE_WEB as Partial<PrivateGateway> | undefined;
  return typeof binding?.fetch === 'function' ? binding as PrivateGateway : null;
}

export function privateStudentHubPage(url: URL, values: Record<string, unknown>): boolean {
  return familyPaths.test(url.pathname) && privateGateway(values, url.origin) !== null;
}

/** Worker-only client for a nonpublic first-party service binding. */
export async function handlePrivateStudentHubWebRequest(request: Request, values: Record<string, unknown>): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(apiPrefix)) return null;
  const gateway = privateGateway(values, url.origin);
  if (!gateway) return null;
  if (!allowedHubWebRequest(request, url)) return hubWebFailure(403, 'ACCESS_DENIED');
  if (['POST', 'PUT', 'DELETE'].includes(request.method) && request.headers.get('origin') !== url.origin)
    return hubWebFailure(403, 'ORIGIN_REQUIRED');
  const headers = new Headers();
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  try {
    const response = await gateway.fetch(new Request(request, { headers, redirect: 'manual', signal: AbortSignal.timeout(26000) }));
    const type = response.headers.get('content-type');
    const disposition = response.headers.get('content-disposition');
    const json = type && /^application\/json(?:\s*;|$)/i.test(type);
    const download = response.status === 200 && type && downloadTypes.has(type) && disposition?.startsWith('attachment; filename="');
    if ((response.status === 200 || response.status === 201) && response.body && type && (json || download)) {
      const safeHeaders = new Headers(hubPrivateHeaders);
      safeHeaders.set('content-type', type);
      if (download && disposition) safeHeaders.set('content-disposition', disposition);
      return new Response(response.body, { status: response.status, headers: safeHeaders });
    }
    if (gatewayErrors.has(response.status) && json)
      return new Response(response.body, { status: response.status, headers: { ...hubPrivateHeaders, 'Content-Type': 'application/json; charset=utf-8' } });
    void response.body?.cancel().catch(() => undefined);
  } catch { /* The browser never sees private transport details. */ }
  return hubWebFailure(503, 'STUDENT_HUB_UNAVAILABLE');
}

/** The website Worker overwrites the origin hint from its Request.url. Never use a forwarded host. */
export async function privateStudentHubPageSession(values: Record<string, unknown>, headers: Headers):
  Promise<'unconfigured' | 'active' | 'signed-out' | 'unavailable'> {
  const origin = headers.get('x-phoenix-request-origin');
  if (!origin) return 'unconfigured';
  const gateway = privateGateway(values, origin);
  if (!gateway) return 'unconfigured';
  const url = new URL(privateStudentHubSessionPath, origin);
  if (!allowedHubWebRequest(new Request(url, { headers }), url)) return 'unavailable';
  const cookie = headers.get('cookie');
  if (!cookie) return 'signed-out';
  try {
    const response = await gateway.fetch(new Request(url, { headers: { cookie }, redirect: 'manual', signal: AbortSignal.timeout(5000) }));
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 204) return 'active';
    if (response.status === 401) return 'signed-out';
  } catch { /* Keep pages closed while the private service is unavailable. */ }
  return 'unavailable';
}

/** Install only on the private service side. Configure the existing Core verifier and mapping
 * in the same trusted host composition as the loopback Student Hub and Service Project APIs. */
export function createPrivateStudentHubWeb(options: {
  auth: AuthConfig;
  customer: CustomerCanonicalProvider;
  hubApiOrigin: string;
  serviceProjectApiOrigin: string;
}): PrivateGateway {
  const { auth, customer, hubApiOrigin, serviceProjectApiOrigin } = options;
  const origin = exactHttpsOrigin(auth.origin);
  if (!origin || typeof auth.verifySession !== 'function' || typeof auth.recordAccess !== 'function' ||
      typeof customer?.resolve !== 'function') throw new Error('PRIVATE_STUDENT_HUB_WEB_CONFIG_INVALID');
  return {
    async fetch(request) {
      const url = new URL(request.url);
      if (url.origin !== origin || !allowedHubWebRequest(request, url)) return hubWebFailure(403, 'ACCESS_DENIED');
      if (url.pathname === privateStudentHubSessionPath) {
        if (request.method !== 'GET') return hubWebFailure(405, 'METHOD_NOT_ALLOWED');
        return withCustomerCanonicalSession(request, auth, customer, async () =>
          new Response(null, { status: 204, headers: hubPrivateHeaders }));
      }
      if (!url.pathname.startsWith(apiPrefix)) return hubWebFailure(404, 'NOT_FOUND');
      const resource = url.pathname.slice(apiPrefix.length);
      if (resource === 'projects') {
        if (request.method !== 'GET') return hubWebFailure(405, 'METHOD_NOT_ALLOWED');
        return withCustomerCanonicalSession(request, auth, customer,
          token => readPrivateHubServiceProjects(request, serviceProjectApiOrigin, origin, token));
      }
      return forwardStudentApplicationHub(request, resource, auth, customer, hubApiOrigin);
    },
  };
}
