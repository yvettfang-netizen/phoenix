import assert from 'node:assert/strict';
import test from 'node:test';
import { createV5Worker } from './worker-fixture.mjs';

const origin = 'https://family-staging.example.test';
const activeCookie = 'phoenix_family_session=synthetic-active';
const internalSessionPath = '/_internal/student-application-hub/session';
const studentListPath = '/api/student-application-hub/students';
const profilePath = studentListPath + '/stu_' + 'a'.repeat(32) + '/profile';

const privateBindings = {
  STUDENT_HUB_PRIVATE_WEB_ENABLED: 'true',
  STUDENT_HUB_PRIVATE_WEB_ORIGIN: origin,
  STUDENT_APPLICATION_HUB_ENABLED: 'true',
  // The private web candidate is deliberately explicit about the existing
  // Family/Core flags. It must not create a second identity or data store.
  FAMILY_P1_ENABLED: '1',
  FAMILY_CENTER_V2_ENABLED: 'true',
  CANONICAL_CUSTOMER_AUTH_ENABLED: '1',
  CUSTOMER_CANONICAL_BRIDGE_ENABLED: 'true',
};

function privateGateway({ session = 'active', api = 'json' } = {}) {
  const state = { session, api };
  const calls = [];
  const service = async request => {
    const url = new URL(request.url);
    const headers = Object.fromEntries(request.headers.entries());
    calls.push({ path: url.pathname, origin: url.origin, method: request.method, headers });

    if (state.session === 'down') throw new Error('private gateway unavailable');
    if (url.pathname === internalSessionPath) {
      assert.equal(request.method, 'GET');
      if (state.session === 'active' && headers.cookie === activeCookie)
        return new Response(null, { status: 204 });
      return new Response(null, { status: 401 });
    }
    if (url.pathname === studentListPath || url.pathname === profilePath) {
      if (state.session !== 'active' || headers.cookie !== activeCookie)
        return Response.json({ error: { code: 'SIGN_IN_REQUIRED' } }, { status: 401 });
      if (state.api === 'redirect') {
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://outside.example.invalid', 'Set-Cookie': 'private=secret' },
        });
      }
      if (state.api === 'wrong-mime') return new Response('not-json', {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      });
      if (url.pathname === profilePath && request.method === 'PUT') {
        return Response.json({ saved: (await request.json()).revision === 3 }, {
          headers: { 'Set-Cookie': 'private=ignore' },
        });
      }
      return Response.json({ items: [] });
    }
    return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  };
  return { calls, service, state };
}

function workerWithGateway(gateway, bindings = {}) {
  return createV5Worker({ ...privateBindings, ...bindings }, {
    serviceBindings: { STUDENT_HUB_PRIVATE_WEB: gateway.service },
  });
}

function cookieRequest(cookie = activeCookie, extra = {}) {
  return { ...extra, headers: { cookie, ...(extra.headers || {}) } };
}

test('the built default Family OS Worker keeps the private student Hub closed', async t => {
  const worker = createV5Worker();
  t.after(() => worker.dispose());
  const defaultOrigin = 'http://127.0.0.1:4677';
  for (const locale of ['zh', 'en']) {
    const page = await worker.dispatchFetch(defaultOrigin + '/' + locale + '/family-center/student-application');
    assert.equal(page.status, 404);
    assert.doesNotMatch(await page.text(), /data-testid="student-application-hub"/);
  }
  const api = await worker.dispatchFetch(defaultOrigin + studentListPath);
  assert.equal(api.status, 404);
  assert.equal(api.headers.get('cache-control'), 'private, no-store');
});

test('private staging serves the authenticated Family Hub page and a JSON student read', async t => {
  const gateway = privateGateway();
  const worker = workerWithGateway(gateway);
  t.after(() => worker.dispose());

  const home = await worker.dispatchFetch(origin + '/zh/family-center', cookieRequest());
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('cache-control'), 'private, no-store');
  assert.match(await home.text(), /family-center\/student-application/);

  const direct = await worker.dispatchFetch(origin + '/en/family-center/student-application', cookieRequest());
  assert.equal(direct.status, 200);
  assert.equal(direct.headers.get('cache-control'), 'private, no-store');
  assert.match(await direct.text(), /data-testid="student-application-hub"/);

  const api = await worker.dispatchFetch(origin + studentListPath, cookieRequest());
  assert.equal(api.status, 200);
  assert.match(api.headers.get('content-type') || '', /^application\/json(?:;|$)/i);
  assert.deepEqual(await api.json(), { items: [] });

  const sessions = gateway.calls.filter(call => call.path === internalSessionPath);
  assert.equal(sessions.length, 2, 'both rendered pages check the current session through the binding');
  for (const call of sessions) {
    assert.equal(call.origin, origin);
    assert.equal(call.headers.cookie, activeCookie);
    assert.equal(call.headers.authorization, undefined);
  }
  const forwarded = gateway.calls.find(call => call.path === studentListPath);
  assert.ok(forwarded, 'the allowed read must reach the private binding');
  assert.equal(forwarded.origin, origin);
  assert.equal(forwarded.method, 'GET');
  assert.equal(forwarded.headers.cookie, activeCookie);
  assert.equal(forwarded.headers.authorization, undefined);
  for (const header of ['x-customer-id', 'x-family-id', 'x-student-id', 'x-project-id', 'x-principal-id', 'x-role'])
    assert.equal(forwarded.headers[header], undefined, `client scope header ${header} must not reach the binding`);

  const mutation = { method: 'PUT', body: JSON.stringify({ revision: 3 }) };
  const missingOrigin = await worker.dispatchFetch(origin + profilePath, cookieRequest(activeCookie, mutation));
  assert.equal(missingOrigin.status, 403);
  assert.equal(gateway.calls.filter(call => call.path === profilePath).length, 0);
  const saved = await worker.dispatchFetch(origin + profilePath, cookieRequest(activeCookie, {
    ...mutation, headers: { Origin: origin, 'content-type': 'application/json' },
  }));
  assert.equal(saved.status, 200);
  assert.equal(saved.headers.get('set-cookie'), null);
  assert.deepEqual(await saved.json(), { saved: true });
});

test('private staging fails closed for missing, revoked, and unavailable sessions', async t => {
  const gateway = privateGateway({ session: 'missing' });
  const worker = workerWithGateway(gateway);
  t.after(() => worker.dispose());

  const unauthenticated = await worker.dispatchFetch(origin + studentListPath, cookieRequest(''));
  assert.equal(unauthenticated.status, 401);
  assert.equal(gateway.calls.filter(call => call.path === studentListPath).length, 1);
  const closedPage = await worker.dispatchFetch(origin + '/zh/family-center/student-application', cookieRequest('', { redirect: 'manual' }));
  assert.notEqual(closedPage.status, 200);
  assert.doesNotMatch(await closedPage.text(), /data-testid="student-application-hub"/);

  gateway.state.session = 'revoked';
  const revoked = await worker.dispatchFetch(origin + studentListPath, cookieRequest());
  assert.equal(revoked.status, 401);
  assert.equal(gateway.calls.filter(call => call.path === studentListPath).length, 2);

  gateway.state.session = 'down';
  const unavailable = await worker.dispatchFetch(origin + studentListPath, cookieRequest());
  assert.equal(unavailable.status, 503);
  assert.equal(gateway.calls.filter(call => call.path === studentListPath).length, 3);
  const unavailablePage = await worker.dispatchFetch(origin + '/en/family-center', cookieRequest());
  assert.notEqual(unavailablePage.status, 200);
  assert.doesNotMatch(await unavailablePage.text(), /data-testid="student-application-hub"/);
});

test('private web boundary uses the exact Request URL and rejects cross-origin or scope spoofing', async t => {
  const gateway = privateGateway();
  const worker = workerWithGateway(gateway);
  t.after(() => worker.dispose());

  const before = gateway.calls.length;
  const wrongHost = await worker.dispatchFetch('https://evil.example.test' + studentListPath, {
    headers: { cookie: activeCookie, 'x-forwarded-host': 'family-staging.example.test' },
  });
  assert.notEqual(wrongHost.status, 200);
  assert.equal(gateway.calls.length, before);
  const wrongPageHost = await worker.dispatchFetch('https://evil.example.test/en/family-center/student-application',
    cookieRequest(activeCookie, { headers: { 'x-phoenix-request-origin': origin } }));
  assert.equal(wrongPageHost.status, 404);
  assert.equal(gateway.calls.length, before);

  const foreignOrigin = await worker.dispatchFetch(origin + studentListPath, {
    headers: { cookie: activeCookie, Origin: 'https://evil.example.test' },
  });
  assert.equal(foreignOrigin.status, 403);
  assert.equal(gateway.calls.length, before);

  for (const header of ['Authorization', 'X-Customer-Id', 'X-Family-Id', 'X-Student-Id', 'X-Project-Id', 'X-Principal-Id', 'X-Role']) {
    const response = await worker.dispatchFetch(origin + studentListPath, cookieRequest(activeCookie, {
      headers: { [header]: 'client-supplied' },
    }));
    assert.equal(response.status, 403, `${header} must be rejected at the Worker boundary`);
  }
  assert.equal(gateway.calls.length, before);

  // The Worker-derived origin hint must not be supplied by a caller. The
  // actual Request URL remains authoritative and is the only origin sent on.
  const spoofedHint = await worker.dispatchFetch(origin + studentListPath, cookieRequest(activeCookie, {
    headers: { 'x-phoenix-request-origin': 'https://evil.example.test' },
  }));
  assert.equal(spoofedHint.status, 200);
  const last = gateway.calls.at(-1);
  assert.equal(last.origin, origin);
  assert.equal(last.headers['x-phoenix-request-origin'], undefined);

  const directInternal = await worker.dispatchFetch(origin + internalSessionPath, cookieRequest());
  assert.notEqual(directInternal.status, 204);
  assert.equal(gateway.calls.filter(call => call.path === internalSessionPath).length, 0,
    'the public Worker must never expose the private session path');
  const crossedRoot = await worker.dispatchFetch(origin + '/api/student-application-hub-evil/students', cookieRequest());
  assert.notEqual(crossedRoot.status, 200);
  assert.equal(gateway.calls.filter(call => call.path === '/api/student-application-hub-evil/students').length, 0);
});

test('private binding redirects and non-JSON responses are sanitized', async t => {
  const gateway = privateGateway({ api: 'redirect' });
  const worker = workerWithGateway(gateway);
  t.after(() => worker.dispose());

  const redirected = await worker.dispatchFetch(origin + studentListPath, cookieRequest());
  assert.equal(redirected.status, 503);
  assert.equal(redirected.headers.get('location'), null);
  assert.equal(redirected.headers.get('set-cookie'), null);
  assert.doesNotMatch(await redirected.text(), /outside\.example|private=secret/);

  gateway.state.api = 'wrong-mime';
  const wrongMime = await worker.dispatchFetch(origin + studentListPath, cookieRequest());
  assert.equal(wrongMime.status, 503);
  assert.match(await wrongMime.text(), /STUDENT_HUB_UNAVAILABLE/);
});
