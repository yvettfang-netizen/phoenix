const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Vary': 'Cookie',
};
const response = (status, body) => Response.json(body, {status, headers});
const failure = (status, code) => response(status, {error: code});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

async function readJson(request, maxBytes = 16_384) {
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
      if (bytes > maxBytes) {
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
    if (request.method==='POST' && browserOrigin!==trustedOrigin) return failure(403,'ORIGIN_DENIED');
    const release = operation.acquire?.();
    if (operation.acquire && !release) return failure(429,'ACADEMY_MEDIA_BUSY');
    try {
      return await dispatch(operation,request,url);
    } catch {
      return failure(503,'ACADEMY_UNAVAILABLE');
    } finally {
      release?.();
    }
  };

  async function dispatch(operation,request,url) {
    let input;
    if (request.method === 'GET') {
      if (new Set(url.searchParams.keys()).size !== [...url.searchParams.keys()].length) {
        return failure(400, 'INVALID_REQUEST');
      }
      input = Object.fromEntries(url.searchParams);
    } else {
      if (url.search) return failure(400,'INVALID_REQUEST');
      if (operation.readInput) {
        const parsed = await operation.readInput(request);
        if (parsed?.status) return failure(parsed.status,parsed.error);
        input = parsed;
      } else {
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
          return failure(400,'INVALID_REQUEST');
        }
        input = await readJson(request,operation.maxJsonBytes);
      }
    }
    if (!object(input) || !operation.validate(input)) return failure(400, 'INVALID_REQUEST');

    const result = await scope(request, (client,channel,_session,isCurrent) =>
      operation.execute(client,input,channel,isCurrent), {read:operation.method==='GET'});
    if (!result.ok) return failure(401,'AUTH_REQUIRED');
    if (result.value instanceof Response) {
      const secured = new Headers(result.value.headers);
      for (const [name,value] of Object.entries(headers)) secured.set(name,value);
      return new Response(result.value.body,{status:result.value.status,headers:secured});
    }
    const {status,body} = result.value;
    return response(status,body);
  }
}
