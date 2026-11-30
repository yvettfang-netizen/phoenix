import {randomUUID} from 'node:crypto';

const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Vary': 'Cookie',
};
const response = (status, body, requestId) => Response.json(body, {
  status,
  headers: requestId ? {...headers, 'X-Request-ID': requestId} : headers,
});
const failure = (status, code, requestId) => response(status, {error: code}, requestId);

async function untilAbort(work, signal) {
  signal.throwIfAborted();
  let rejectAbort;
  const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(signal.reason);
  signal.addEventListener('abort', onAbort, {once: true});
  try {
    return await Promise.race([work(), cancelled]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

async function readJson(request, signal) {
  signal?.throwIfAborted();
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let text = '';
  let bytes = 0;
  let cancelPromise;
  const cancelReader = reason => {
    if (!cancelPromise) {
      cancelPromise = Promise.resolve().then(() => reader.cancel(reason)).catch(() => {});
    }
    return cancelPromise;
  };
  const readChunk = async () => {
    if (!signal) return reader.read();
    signal.throwIfAborted();
    let rejectAbort;
    const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
    const onAbort = () => {
      void cancelReader(signal.reason);
      rejectAbort(signal.reason);
    };
    signal.addEventListener('abort', onAbort, {once: true});
    try {
      return await Promise.race([reader.read(), cancelled]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  };
  try {
    while (true) {
      signal?.throwIfAborted();
      const {value, done} = await readChunk();
      signal?.throwIfAborted();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > 16_384) {
        await cancelReader();
        return null;
      }
      text += decoder.decode(value, {stream: true});
    }
  } catch (error) {
    if (signal?.aborted) {
      await cancelReader(signal.reason);
      throw error;
    }
    return null;
  } finally {
    if (cancelPromise) await cancelPromise;
    reader.releaseLock();
  }
}

/** Same-origin transport for a server-owned set of scoped Canonical handlers. */
export function createAcademyHandler({origin, scope, operations}) {
  const trustedOrigin = new URL(origin).origin;
  const routes = new Map(Object.entries(operations));

  return async function handleAcademy(request) {
    const requestId = randomUUID();
    const clientSignal = request.signal ?? new AbortController().signal;
    const deadline = AbortSignal.timeout(2500);
    const signal = AbortSignal.any([clientSignal, deadline]);
    const fail = (status, code) => failure(status, code, requestId);

    try {
      signal.throwIfAborted();
      const url = new URL(request.url);
      const browserOrigin = request.headers.get('origin');
      if (url.origin !== trustedOrigin || (browserOrigin && browserOrigin !== trustedOrigin) ||
        request.headers.get('sec-fetch-site') === 'cross-site') {
        return fail(403, 'ORIGIN_DENIED');
      }

      const operation = routes.get(url.pathname);
      if (!operation) return fail(404, 'NOT_FOUND');
      if (request.method !== operation.method) return fail(405, 'METHOD_NOT_ALLOWED');

      let input;
      if (request.method === 'GET') {
        if (new Set(url.searchParams.keys()).size !== [...url.searchParams.keys()].length) {
          return fail(400, 'INVALID_REQUEST');
        }
        input = Object.fromEntries(url.searchParams);
      } else {
        if (browserOrigin !== trustedOrigin) return fail(403, 'ORIGIN_DENIED');
        if (url.search || request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
          return fail(400, 'INVALID_REQUEST');
        }
        input = await readJson(request, signal);
      }
      signal.throwIfAborted();
      if (!object(input) || !operation.validate(input)) return fail(400, 'INVALID_REQUEST');

      const result = await untilAbort(
        () => scope(request, (client, channel) => operation.execute(client, input, channel),
          {read: operation.method === 'GET', signal, requestId}),
        signal,
      );
      signal.throwIfAborted();
      if (!result.ok) return fail(401, 'AUTH_REQUIRED');
      const {status, body} = result.value;
      return response(status, body, requestId);
    } catch (error) {
      if (deadline.aborted) return fail(504, 'REQUEST_DEADLINE_EXCEEDED');
      if (clientSignal.aborted) return fail(499, 'CLIENT_CANCELLED');
      return fail(503, 'ACADEMY_UNAVAILABLE');
    }
  };
}

