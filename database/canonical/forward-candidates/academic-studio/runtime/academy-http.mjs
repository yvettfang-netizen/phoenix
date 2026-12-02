const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Vary': 'Cookie',
};
const response = (status, body) => Response.json(body, {status, headers});
const failure = (status, code) => response(status, {error: code});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let text = '';
  let bytes = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > 16_384) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, {stream: true});
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

/** Same-origin transport for a server-owned set of scoped Canonical handlers. */
export function createAcademyHandler({origin, scope, operations}) {
  const trustedOrigin = new URL(origin).origin;
  const routes = new Map(Object.entries(operations));

  return async function handleAcademy(request) {
    const url = new URL(request.url);
    const browserOrigin = request.headers.get('origin');
    if (url.origin !== trustedOrigin || (browserOrigin && browserOrigin !== trustedOrigin) ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
      return failure(403, 'ORIGIN_DENIED');
    }

    const operation = routes.get(url.pathname);
    if (!operation) return failure(404, 'NOT_FOUND');
    if (request.method !== operation.method) return failure(405, 'METHOD_NOT_ALLOWED');

    let input;
    if (request.method === 'GET') {
      if (new Set(url.searchParams.keys()).size !== [...url.searchParams.keys()].length) {
        return failure(400, 'INVALID_REQUEST');
      }
      input = Object.fromEntries(url.searchParams);
    } else {
      if (browserOrigin !== trustedOrigin) return failure(403, 'ORIGIN_DENIED');
      if (url.search || request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        return failure(400, 'INVALID_REQUEST');
      }
      input = await readJson(request);
    }
    if (!object(input) || !operation.validate(input)) return failure(400, 'INVALID_REQUEST');

    try {
      const result = await scope(request, (client, channel) => operation.execute(client, input, channel),
        {read: operation.method === 'GET'});
      if (!result.ok) return failure(401, 'AUTH_REQUIRED');
      const {status, body} = result.value;
      return response(status, body);
    } catch {
      return failure(503, 'ACADEMY_UNAVAILABLE');
    }
  };
}
