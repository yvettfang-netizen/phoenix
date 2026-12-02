import type { AuthConfig } from './customer-auth';
import { customerBridgeEnabled, withCustomerCanonicalSession, type CustomerCanonicalProvider } from './customer-canonical-bridge';
import { familyP1Enabled } from './family-p1-session';

type Bindings = Record<string, unknown>;
const keyPattern = /^[A-Za-z0-9_-]{16,96}$/;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const student = 'students/stu_[0-9a-f]{32}';
const materials = student + '/materials';
const version = materials + '/' + uuid + '/versions/(' + uuid + ')';
const shares = student + '/projects/' + uuid + '/snapshots';
const snapshot = shares + '/' + uuid;
const protectedHeaders = ['authorization','x-customer-id','x-family-id','x-student-id','x-project-id','x-principal-id',
  'x-role','x-channel','x-source-system','x-organization-id','x-org-id','x-phoenix-customer-bridge'];
const jsonLimit = 512 * 1024;
const profileReviewJsonLimit = 1024 * 1024;
const fileLimit = 10 * 1024 * 1024;
export const hubPrivateHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
export const hubWebFailure = (status: number, code: string) => Response.json({ error: { code } }, { status, headers: hubPrivateHeaders });
const fail = hubWebFailure;

export function allowedHubWebRequest(request: Request, url: URL) {
  const origin = request.headers.get('origin');
  return !url.search && (origin === null || origin === url.origin) &&
    request.headers.get('sec-fetch-site') !== 'cross-site' && !protectedHeaders.some(name => request.headers.has(name));
}

export function studentApplicationHubEnabled(values: Bindings, mode: string | undefined) {
  return familyP1Enabled(values, mode) && customerBridgeEnabled(values, mode) &&
    values.STUDENT_APPLICATION_HUB_ENABLED === 'true' && values.FAMILY_P1_UI_REVIEW !== '1' &&
    values.FAMILY_CENTER_MAINTENANCE_ENABLED !== 'true';
}

const matches = (resource: string, path: string) => new RegExp('^' + path + '$').exec(resource);
function matchResource(resource: string) {
  if (resource === 'students') return { methods: ['GET'] };
  if (matches(resource, student + '/profile')) return { methods: ['GET','PUT'] };
  if (matches(resource, student + '/profile/revisions(?:/[1-9][0-9]{0,9})?')) return { methods: ['GET'] };
  if (matches(resource, student + '/applications(?:/' + uuid + ')?')) return { methods: ['GET'] };
  if (matches(resource, student + '/projects(?:/before/' + uuid + ')?')) return { methods: ['GET'] };
  if (matches(resource, materials)) return { methods: ['GET','POST'], multipart: true };
  if (matches(resource, materials + '/' + uuid)) return { methods: ['PUT'], multipart: true };
  if (matches(resource, version)) return { methods: ['DELETE'] };
  if (matches(resource, version + '/field-review')) return { methods: ['GET','POST'] };
  if (matches(resource, student + '/projects/' + uuid + '/checklist/(enrolled|graduated|undetermined)')) return { methods: ['GET'] };
  if (matches(resource, shares)) return { methods: ['GET','POST'], idempotent: true };
  if (matches(resource, snapshot)) return { methods: ['GET','DELETE'] };
  if (matches(resource, snapshot + '/review')) return { methods: ['GET'] };
  if (matches(resource, snapshot + '/profile-review')) return { methods: ['GET'], responseJsonLimit: profileReviewJsonLimit };
  if (matches(resource, snapshot + '/materials/' + uuid + '/review')) return { methods: ['GET'] };
  const attachment = matches(resource, version + '/download') ?? matches(resource, snapshot + '/materials/(' + uuid + ')/download');
  if (attachment) return { methods: ['GET'], fileId: attachment[1] };
  const report = matches(resource, snapshot + '/review/exports/(' + uuid + ')\\.(pdf|xlsx)');
  return report ? { methods: ['GET'], fileId: report[1], format: report[2] } : null;
}

class HubBodyError extends Error {
  constructor(readonly tooLarge: boolean) { super(tooLarge ? 'body too large' : 'body unavailable'); }
}

async function readBounded(message: Request | Response, limit: number, timeout = 12000): Promise<ArrayBuffer> {
  const header = message.headers.get('content-length');
  if (header !== null && (!/^\d+$/.test(header) || Number(header) > limit)) throw new HubBodyError(true);
  const reader = message.body?.getReader();
  if (!reader) throw new HubBodyError(false);
  const chunks: Uint8Array[] = [];
  let length = 0;
  let expired = false;
  const timer = setTimeout(() => { expired = true; void reader.cancel().catch(() => undefined); }, timeout);
  try {
    for (;;) {
      const next = await reader.read();
      if (expired) throw new HubBodyError(false);
      if (next.done) break;
      length += next.value.byteLength;
      if (length > limit) { void reader.cancel().catch(() => undefined); throw new HubBodyError(true); }
      chunks.push(next.value);
    }
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

type FetchUpstream = typeof fetch;

export async function handleStudentApplicationHub(request: Request, values: Bindings, mode: string | undefined,
  resource: string, config: AuthConfig | null, provider: CustomerCanonicalProvider | undefined,
  fetchUpstream: FetchUpstream = fetch): Promise<Response> {
  if (!studentApplicationHubEnabled(values, mode)) return fail(404, 'NOT_FOUND');
  const url = new URL(request.url);
  if (!['127.0.0.1','localhost'].includes(url.hostname)) return fail(403, 'ACCESS_DENIED');
  return forwardStudentApplicationHub(request, resource, config, provider, values.STUDENT_APPLICATION_HUB_API_ORIGIN, fetchUpstream);
}

/** Trusted server compositions supply the customer verifier and private API endpoint. */
export async function forwardStudentApplicationHub(request: Request, resource: string, config: AuthConfig | null,
  provider: CustomerCanonicalProvider | undefined, apiOrigin: unknown, fetchUpstream: FetchUpstream = fetch): Promise<Response> {
  const url = new URL(request.url);
  if (!allowedHubWebRequest(request, url)) return fail(403, 'ACCESS_DENIED');
  const route = matchResource(resource);
  if (!route) return fail(404, 'NOT_FOUND');
  if (!route.methods.includes(request.method)) return fail(405, 'METHOD_NOT_ALLOWED');
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return fail(403, 'ORIGIN_REQUIRED');
  let upstream: URL;
  try {
    if (typeof apiOrigin !== 'string') return fail(503, 'STUDENT_HUB_UNAVAILABLE');
    upstream = new URL(apiOrigin);
  } catch { return fail(503, 'STUDENT_HUB_UNAVAILABLE'); }
  if (upstream.protocol !== 'http:' || upstream.hostname !== '127.0.0.1' || !upstream.port ||
      upstream.username || upstream.password || upstream.pathname !== '/' || upstream.search || upstream.hash)
    return fail(503, 'STUDENT_HUB_UNAVAILABLE');

  return withCustomerCanonicalSession(request, config, provider, async token => {
    const headers = new Headers({ Authorization: 'Bearer ' + token, 'Cache-Control': 'no-store' });
    let body: ArrayBuffer | undefined;
    if (request.method === 'POST' || request.method === 'PUT') {
      const type = request.headers.get('content-type') ?? '';
      const permitted = route.multipart ? /^multipart\/form-data\s*;\s*boundary=/i : /^application\/json(?:\s*;|$)/i;
      if (!permitted.test(type) || type.length > 256) return fail(415, 'INVALID_CONTENT_TYPE');
      if (route.multipart || route.idempotent) {
        const key = request.headers.get('idempotency-key') ?? '';
        if (!keyPattern.test(key)) return fail(400, 'IDEMPOTENCY_KEY_REQUIRED');
        headers.set('Idempotency-Key', key);
      }
      try { body = await readBounded(request, route.multipart ? fileLimit + 65536 : jsonLimit, 5000); }
      catch (error) {
        return error instanceof HubBodyError && error.tooLarge ? fail(413, 'BODY_TOO_LARGE') : fail(400, 'BODY_UNAVAILABLE');
      }
      headers.set('Content-Type', type);
    }
    const response = await fetchUpstream(new URL('/v1/student-application-hub/' + resource, upstream),
      { method: request.method, headers, body, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(18000) });
    if (!response.ok) {
      const allowed = [400,401,403,404,405,408,409,413,415,422,429];
      const status = allowed.includes(response.status) ? response.status : 503;
      void response.body?.cancel().catch(() => undefined);
      return fail(status, status === 409 ? 'REVISION_CONFLICT' : status === 401 ? 'SIGN_IN_REQUIRED' :
        status === 403 ? 'ACCESS_DENIED' : status === 422 ? 'INVALID_INPUT' : status === 503 ? 'STUDENT_HUB_UNAVAILABLE' : 'REQUEST_REJECTED');
    }
    const mime = response.headers.get('content-type') ?? '';
    if (route.fileId) {
      const disposition = response.headers.get('content-disposition') ?? '';
      const file = new RegExp('^attachment; filename="(?:application-material-|application-review-|material-)' + route.fileId + '\\.(pdf|docx|png|jpg|xlsx)"$').exec(disposition);
      const expected: Record<string,string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
      if (response.status !== 200 || !file || (route.format ? file[1] !== route.format || mime !== expected[route.format] :
          file[1] === 'xlsx' || (mime !== expected[file[1]] && mime !== 'application/octet-stream'))) return fail(503, 'STUDENT_HUB_UNAVAILABLE');
      return new Response(await readBounded(response, fileLimit), {
        headers: { ...hubPrivateHeaders, 'Content-Type': mime, 'Content-Disposition': disposition },
      });
    }
    if (![200,201].includes(response.status) || !/^application\/json(?:\s*;|$)/i.test(mime))
      return fail(503, 'STUDENT_HUB_UNAVAILABLE');
    const responseJsonLimit = 'responseJsonLimit' in route && typeof route.responseJsonLimit === 'number'
      ? route.responseJsonLimit : jsonLimit;
    return new Response(await readBounded(response, responseJsonLimit), { status: response.status,
      headers: { ...hubPrivateHeaders, 'Content-Type': 'application/json; charset=utf-8' } });
  });
}
