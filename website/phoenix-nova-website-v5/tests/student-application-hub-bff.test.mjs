import assert from 'node:assert/strict';
import test from 'node:test';
import { handleStudentApplicationHub } from '../lib/student-application-hub-bff.ts';

const origin = 'http://127.0.0.1:4677';
const upstream = 'http://127.0.0.1:4678';
const token = 's'.repeat(43);
const student = 'students/stu_' + 'a'.repeat(32);
const project = '01920000-0000-7000-8000-000000001234';
const snapshot = '01920000-0000-7000-8000-000000001235';
const review = '01920000-0000-7000-8000-000000001236';
const share = student + '/projects/' + project + '/snapshots';
const profileReviewResource = share + '/' + snapshot + '/profile-review';
const exportResource = share + '/' + snapshot + '/review/exports/' + review + '.pdf';
const values = {
  FAMILY_P1_ENABLED: '1', SERVICE_WORKBENCH_ENABLED: 'true', CUSTOMER_CANONICAL_BRIDGE_ENABLED: 'true',
  STUDENT_APPLICATION_HUB_ENABLED: 'true', STUDENT_APPLICATION_HUB_API_ORIGIN: upstream,
};

function fixture() {
  const session = { id: 'synthetic-customer', username: 'fixture', token_hash: 'a'.repeat(64), created_at: Date.now(),
    valid_until: Date.now() + 60000 };
  const audits = [];
  let active = true, authorized = true;
  return {
    config: { origin, async verifySession() { return active ? session : null; },
      async recordAccess(_id, action) { audits.push(action); } },
    provider: { async resolve(identity) {
      assert.deepEqual(identity, { customerId: session.id, sessionHash: session.token_hash });
      return { token, async assertCurrent() { if (!authorized) throw Error('mapping revoked'); } };
    } },
    audits, signOut() { active = false; }, revoke() { authorized = false; },
  };
}
const request = (resource, init) => new Request(origin + '/api/student-application-hub/' + resource, init);
const respond = (req, resource, f, pass, flags = values, mode = 'development') =>
  handleStudentApplicationHub(req, flags, mode, resource, f.config, f.provider, pass);
const forbiddenUpstream = async () => assert.fail('denied request did not reach the upstream');

test('Student Hub uses the existing gated Family OS session and rejects foreign inputs', async () => {
  const f = fixture();
  assert.equal((await respond(request('students'), 'students', f, forbiddenUpstream, values, 'production')).status, 404);
  assert.equal((await respond(request('students'), 'students', f, forbiddenUpstream,
    { ...values, FAMILY_P1_UI_REVIEW: '1' })).status, 404);
  for (const header of ['authorization','x-family-id','x-student-id','x-principal-id','x-organization-id','x-role']) {
    assert.equal((await respond(request('students', { headers: { [header]: 'synthetic-untrusted' } }), 'students', f,
      forbiddenUpstream)).status, 403);
  }
  assert.equal((await respond(request('students?debug=1'), 'students', f, forbiddenUpstream)).status, 403);
  assert.equal((await respond(request('students', { headers: { origin: 'https://foreign.example' } }), 'students', f,
    forbiddenUpstream)).status, 403);
  const approve = share + '/' + snapshot + '/review/approve';
  assert.equal((await respond(request(approve, { method: 'POST', headers: { origin } }), approve, f, forbiddenUpstream)).status, 404);
  f.signOut();
  assert.equal((await respond(request('students'), 'students', f, forbiddenUpstream)).status, 401);
});

test('Student Hub forwards bounded multipart bytes and authorized saved snapshot lists', async () => {
  const f = fixture();
  const material = student + '/materials';
  const body = new FormData();
  body.set('category', 'RESUME');
  body.set('file', new File([new Uint8Array([37, 80, 68, 70])], 'synthetic.pdf', { type: 'application/pdf' }));
  const response = await respond(request(material, {
    method: 'POST', body, headers: { origin, 'Idempotency-Key': 'synthetic-resume-upload' },
  }), material, f, async (url, init) => {
    assert.equal(url.href, upstream + '/v1/student-application-hub/' + material);
    assert.equal(init.headers.get('authorization'), 'Bearer ' + token);
    assert.equal(init.headers.get('idempotency-key'), 'synthetic-resume-upload');
    assert.equal(init.headers.has('cookie'), false);
    assert.equal(init.redirect, 'error');
    const uploaded = await new Response(init.body, { headers: init.headers }).formData();
    assert.equal(uploaded.get('category'), 'RESUME');
    assert.deepEqual(new Uint8Array(await uploaded.get('file').arrayBuffer()), new Uint8Array([37, 80, 68, 70]));
    return Response.json({ revision: 1 }, { status: 201 });
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { revision: 1 });
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const listing = await respond(request(share), share, f, async (url, init) => {
    assert.equal(url.href, upstream + '/v1/student-application-hub/' + share);
    assert.equal(init.headers.has('idempotency-key'), false);
    return Response.json({ items: [{ id: snapshot }] });
  });
  assert.equal(listing.status, 200);
  assert.deepEqual(await listing.json(), { items: [{ id: snapshot }] });
  assert.deepEqual(f.audits, ['CANONICAL_ACCESS_ATTEMPT','CANONICAL_ACCESS_PREPARED',
    'CANONICAL_ACCESS_ATTEMPT','CANONICAL_ACCESS_PREPARED']);
  const oversized = request(material, { method: 'POST', body, headers: {
    origin, 'Idempotency-Key': 'synthetic-resume-upload', 'Content-Length': String(20 * 1024 * 1024),
  } });
  assert.equal((await respond(oversized, material, f, forbiddenUpstream)).status, 413);
});

test('Student Hub releases the correct file only while the existing session and mapping remain current', async () => {
  for (const condition of ['active','expired','revoked','wrong-file']) {
    const f = fixture();
    const result = await respond(request(exportResource), exportResource, f, async () => {
      if (condition === 'expired') f.signOut();
      if (condition === 'revoked') f.revoke();
      const id = condition === 'wrong-file' ? snapshot : review;
      return new Response('%PDF-1.4 PDF_TEST_MARKER', { headers: {
        'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="application-review-' + id + '.pdf"',
        'Set-Cookie': 'backend_cookie=ignore',
      } });
    });
    assert.equal(result.status, condition === 'active' ? 200 : condition === 'expired' ? 401 : 503);
    assert.equal((await result.text()).includes('PDF_TEST_MARKER'), condition === 'active');
    assert.equal(result.headers.get('set-cookie'), null);
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  }
});

test('Family Hub reads profile decisions only for the exact allowed route and rechecks its session', async () => {
  const f = fixture();
  const read = await respond(request(profileReviewResource), profileReviewResource, f, async (url, init) => {
    assert.equal(url.href, upstream + '/v1/student-application-hub/' + profileReviewResource);
    assert.equal(init.method, 'GET');
    assert.equal(init.headers.get('authorization'), 'Bearer ' + token);
    return Response.json({ profileRevision: 2, canReview: false, decisions: [] });
  });
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), { profileRevision: 2, canReview: false, decisions: [] });
  assert.equal(read.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await respond(request(profileReviewResource, { method: 'POST', headers: { origin } }),
    profileReviewResource, f, forbiddenUpstream)).status, 405);
  assert.equal((await respond(request(profileReviewResource + '/extra'),
    profileReviewResource + '/extra', f, forbiddenUpstream)).status, 404);
  const retired = await respond(request(profileReviewResource), profileReviewResource, f, async () => {
    f.signOut();
    return Response.json({ profileRevision: 2, canReview: false, decisions: [{ note: 'Synthetic private note' }] });
  });
  assert.equal(retired.status, 401);
  assert.ok(!(await retired.text()).includes('Synthetic private note'));
});

test('Only the exact profile review GET has the larger, bounded decision response budget', async () => {
  const response = size => async () => new Response(JSON.stringify({ result: 'x'.repeat(size) }),
    { headers: { 'Content-Type': 'application/json' } });
  const allowed = await respond(request(profileReviewResource), profileReviewResource, fixture(), response(600 * 1024));
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).result.length, 600 * 1024);
  const other = await respond(request(share), share, fixture(), response(600 * 1024));
  assert.equal(other.status, 503);
  const oversized = await respond(request(profileReviewResource), profileReviewResource, fixture(), response(1024 * 1024));
  assert.equal(oversized.status, 503);
});

test('Family project discovery is read-only and scoped to the exact student route on every page', async () => {
  const list = student + '/projects';
  const next = list + '/before/' + project;
  const f = fixture();
  const payload = { items: [{ id: project, title: 'Synthetic education project', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: null };
  for (const resource of [list, next]) {
    const response = await respond(request(resource), resource, f, async (url, init) => {
      assert.equal(url.href, upstream + '/v1/student-application-hub/' + resource);
      assert.equal(init.method, 'GET');
      assert.equal(init.headers.get('authorization'), 'Bearer ' + token);
      return Response.json(payload);
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), payload);
  }
  for (const resource of ['projects', list + '/before/not-a-uuid', list + '/' + project]) {
    const absent = await respond(request(resource), resource, f, forbiddenUpstream);
    assert.equal(absent.status, 404);
  }
  const write = await respond(request(list, { method: 'POST', headers: { origin } }), list, f, forbiddenUpstream);
  assert.equal(write.status, 405);
  const revoked = await respond(request(next), next, f, async () => {
    f.signOut();
    return Response.json(payload);
  });
  assert.equal(revoked.status, 401);
  assert.ok(!(await revoked.text()).includes(payload.items[0].title));
});
