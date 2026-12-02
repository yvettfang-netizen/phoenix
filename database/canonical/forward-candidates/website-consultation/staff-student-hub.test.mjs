import assert from "node:assert/strict";
import { test } from "node:test";
import { createWebsiteConsultationStaffHandler } from "./staff-http.mjs";
import { createStaffStudentHubHandler } from "./staff-student-hub.mjs";

const staffOrigin = "https://staff.example.test";
const upstreamOrigin = "http://127.0.0.1:43127";
const projectId = "01920000-0000-7000-8000-000000006020";
const otherProjectId = "01920000-0000-7000-8000-000000006021";
const studentId = "stu_00000000000000000000000000000060";
const snapshotId = "01920000-0000-7000-8000-000000006022";
const reviewId = "01920000-0000-7000-8000-000000006023";
const materialId = "01920000-0000-7000-8000-000000006024";
const identity = { issuer: "https://broker.example.test/", subject: "usr_synthetic_staff" };
const bearer = "staff-test-bearer-token-00000000000000000000";

function listPath(project = projectId) {
  return `/internal/website-consultations/service-projects/${project}/student-application/snapshots`;
}

function snapshotPath(project = projectId, snapshot = snapshotId) {
  return `/internal/website-consultations/service-projects/${project}/student-application/students/${studentId}/projects/${project}/snapshots/${snapshot}`;
}

function reviewPath(project = projectId, snapshot = snapshotId) {
  return `${snapshotPath(project, snapshot)}/review`;
}

function makeBridge({ response, revokeAfterRead = false } = {}) {
  const calls = [];
  let assertionChecks = 0;
  const resolveProjectSession = async (verified, selectedProject) => {
    assert.deepEqual(verified, identity);
    assert.equal(selectedProject, projectId);
    return {
      token: bearer,
      assertCurrent: async () => {
        assertionChecks++;
        if (revokeAfterRead && assertionChecks > 1) throw new Error("revoked");
      },
    };
  };
  const fetchUpstream = async (url, init) => {
    calls.push({ url, init });
    if (response) return response;
    return new Response(JSON.stringify({ items: [{ projectId, snapshotId }] }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  };
  const handler = createStaffStudentHubHandler({ origin: staffOrigin, upstreamOrigin, resolveProjectSession, fetchUpstream });
  return { handler, calls, resolveProjectSession, fetchUpstream };
}

function request(path, init = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("origin")) headers.set("origin", staffOrigin);
  return new Request(staffOrigin + path, { ...init, headers });
}

test("translates a project snapshot collection through the scoped Core bearer", async () => {
  const { handler, calls } = makeBridge();
  const response = await handler(request(listPath()), identity);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [{ projectId, snapshotId }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${upstreamOrigin}/v1/student-application-hub/projects/${projectId}/snapshots`);
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.headers.get("authorization"), `Bearer ${bearer}`);
  assert.equal(calls[0].init.headers.has("x-role"), false);

  const cookieResponse = await handler(request(listPath(), { headers: { cookie: "staff_session=synthetic" } }), identity);
  assert.equal(cookieResponse.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init.headers.has("cookie"), false);
});

test("keeps the bridge private and rejects browser identity or cross-origin write headers", async () => {
  const first = makeBridge();
  const spoofed = await first.handler(request(listPath(), { headers: { authorization: "Bearer browser-value" } }), identity);
  assert.equal(spoofed.status, 403);
  assert.equal(first.calls.length, 0);

  const roleSpoofed = await first.handler(request(listPath(), { headers: { "x-role": "STAFF" } }), identity);
  assert.equal(roleSpoofed.status, 403);
  assert.equal(first.calls.length, 0);

  const second = makeBridge();
  const crossOrigin = await second.handler(request(reviewPath(), {
    method: "POST",
    headers: { origin: "https://evil.example.test", "content-type": "application/json" },
    body: JSON.stringify({ content: {}, expectedRevision: 0 }),
  }), identity);
  assert.equal(crossOrigin.status, 403);
  assert.equal(second.calls.length, 0);

  const third = makeBridge();
  const crossSite = await third.handler(request(listPath(), { headers: { "sec-fetch-site": "cross-site" } }), identity);
  assert.equal(crossSite.status, 403);
  assert.equal(third.calls.length, 0);
});

test("binds the selected project and rejects route confusion before upstream access", async () => {
  const { handler, calls } = makeBridge();
  const confused = await handler(request(snapshotPath(projectId, snapshotId).replace(`/projects/${projectId}/`, `/projects/${otherProjectId}/`)), identity);
  assert.equal(confused.status, 404);
  assert.equal(calls.length, 0);
});

test("forwards review JSON, bounds request bodies, and permits only allowlisted methods", async () => {
  const first = makeBridge();
  const body = JSON.stringify({
    content: { summary: "synthetic review", items: [{ assessment: "fit", sourceUrl: "https://source.example.test/program", title: "Synthetic programme" }] },
    expectedRevision: 0,
  });
  const reviewed = await first.handler(request(reviewPath(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  }), identity);
  assert.equal(reviewed.status, 200);
  assert.equal(first.calls[0].init.method, "POST");
  assert.equal(first.calls[0].init.headers.get("content-type"), "application/json");
  assert.equal(new TextDecoder().decode(first.calls[0].init.body), body);

  const second = makeBridge();
  const tooLarge = await second.handler(request(reviewPath(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: "x".repeat(256 * 1024), expectedRevision: 0 }),
  }), identity);
  assert.equal(tooLarge.status, 413);
  assert.equal(second.calls.length, 0);

  const third = makeBridge();
  const unsupported = await third.handler(request(listPath(), { method: "POST" }), identity);
  assert.equal(unsupported.status, 405);
  assert.equal(third.calls.length, 0);
});

test("returns private binary deliveries and rechecks revocation after buffering", async () => {
  const file = new Response(new Uint8Array([37, 80, 68, 70, 45, 49]), {
    status: 200,
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="application-review-${reviewId}.pdf"` },
  });
  const first = makeBridge({ response: file });
  const delivered = await first.handler(request(`${snapshotPath()}/review/exports/${reviewId}.pdf`), identity);
  assert.equal(delivered.status, 200);
  assert.deepEqual([...new Uint8Array(await delivered.arrayBuffer())], [37, 80, 68, 70, 45, 49]);
  assert.equal(delivered.headers.get("cache-control"), "private, no-store");
  assert.equal(delivered.headers.get("x-content-type-options"), "nosniff");

  const materialBytes = new Uint8Array([1, 2, 3, 4]);
  const materialBridge = makeBridge({ response: new Response(materialBytes, {
    status: 200,
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="application-material-${materialId}.pdf"` },
  }) });
  const material = await materialBridge.handler(request(`${snapshotPath()}/materials/${materialId}/download`), identity);
  assert.equal(material.status, 200);
  assert.deepEqual([...new Uint8Array(await material.arrayBuffer())], [...materialBytes]);
  assert.equal(materialBridge.calls[0].url,
    `${upstreamOrigin}/v1/student-application-hub/students/${studentId}/projects/${projectId}/snapshots/${snapshotId}/materials/${materialId}/download`);

  const invalidHeaders = makeBridge({ response: new Response(new Uint8Array([1]), {
    status: 200,
    headers: { "content-type": "application/pdf", "content-disposition": "attachment; filename=wrong.pdf" },
  }) });
  assert.equal((await invalidHeaders.handler(request(`${snapshotPath()}/review/exports/${reviewId}.pdf`), identity)).status, 503);

  const second = makeBridge({ revokeAfterRead: true });
  const revoked = await second.handler(request(listPath()), identity);
  assert.equal(revoked.status, 403);
  assert.equal(second.calls.length, 1);
});

test("runs the existing STAFF authenticator before entering the Student Hub bridge", async () => {
  let authenticated = 0;
  const direct = makeBridge();
  const staffHandler = createWebsiteConsultationStaffHandler({
    origin: staffOrigin,
    authenticateStaff: async () => { authenticated++; return identity; },
    gatewayPool: { connect: async () => { throw new Error("CRM pool must not be used"); } },
    contactKey: Buffer.alloc(32, 7),
    studentHub: {
      upstreamOrigin,
      resolveProjectSession: direct.resolveProjectSession,
      fetchUpstream: direct.fetchUpstream,
    },
  });
  // The bridge dependency is deliberately supplied through the existing staff
  // handler; this request must never reach the CRM pool or a browser identity.
  const response = await staffHandler(request(listPath()), identity);
  assert.equal(response.status, 200);
  assert.equal(authenticated, 1);
  assert.equal(direct.calls.length, 1);

  const workbench = await staffHandler(request(`/internal/website-consultations/workbench?serviceProject=${projectId}`), identity);
  assert.equal(workbench.status, 200);
  assert.equal(authenticated, 2);
  assert.equal(direct.calls.length, 2);
  assert.equal(direct.calls[1].url, `${upstreamOrigin}/v1/student-application-hub/projects/${projectId}/snapshots`);

  const extraQuery = await staffHandler(request(`/internal/website-consultations/workbench?serviceProject=${projectId}&unexpected=1`), identity);
  assert.equal(extraQuery.status, 404);
  assert.equal(authenticated, 2);

  const closedHandler = createWebsiteConsultationStaffHandler({
    origin: staffOrigin,
    authenticateStaff: async () => identity,
    gatewayPool: { connect: async () => { throw new Error("CRM pool must not be used"); } },
    contactKey: Buffer.alloc(32, 7),
  });
  assert.equal((await closedHandler(request(`/internal/website-consultations/workbench?serviceProject=${projectId}`))).status, 404);
});

test("does not follow upstream redirects and rejects unsafe bridge configuration", async () => {
  const redirecting = makeBridge({ response: new Response(null, { status: 302, headers: { location: "http://127.0.0.1:43127/private" } }) });
  const redirected = await redirecting.handler(request(listPath()), identity);
  assert.equal(redirected.status, 503);
  assert.equal(redirecting.calls.length, 1);

  assert.throws(() => createStaffStudentHubHandler({
    origin: staffOrigin,
    upstreamOrigin: "http://localhost:43127",
    resolveProjectSession: async () => ({ token: bearer, assertCurrent() {} }),
  }), /loopback HTTP/);
});
