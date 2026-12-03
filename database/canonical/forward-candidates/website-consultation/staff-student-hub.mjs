import { URL } from "node:url";

const projectUuid = "[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const studentId = "stu_[a-f0-9]{32}";
const opaqueUuid = "[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const route = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/(.+)$");
const projectList = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/snapshots$");
const studentSnapshot = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")$");
const review = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")/review$");
const approve = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")/review/approve$");
const exportFile = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")/review/exports/(" + opaqueUuid + "\\.(pdf|xlsx))$");
const material = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")/materials/(" + opaqueUuid + ")/download$");
const materialReview = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")/materials/(" + opaqueUuid + ")/review$");
const profileReview = new RegExp("^/internal/website-consultations/service-projects/(" + projectUuid + ")/student-application/students/(" + studentId + ")/projects/(" + projectUuid + ")/snapshots/(" + opaqueUuid + ")/profile-review$");

const hiddenHeaders = [
  "authorization", "x-customer-id", "x-family-id", "x-student-id", "x-project-id",
  "x-principal-id", "x-role", "x-channel", "x-source-system", "x-organization-id", "x-org-id",
  "x-phoenix-customer-bridge",
];
const jsonMaxBytes = 256 * 1024;
const binaryMaxBytes = 10 * 1024 * 1024;
const profileReviewJsonMaxBytes = 1024 * 1024;
const upstreamTimeoutMs = 18_000;
const reply = (status, body) => Response.json(body, { status, headers: {
  "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
} });

function configuredLoopback(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("Invalid Student Hub upstream origin"); }
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/" ||
      url.search || url.hash || url.username || url.password) throw new Error("Student Hub upstream must be pinned loopback HTTP");
  return url.origin;
}

function validOpaqueToken(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,256}$/.test(value);
}

const binaryMimes = Object.freeze({
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png",
  jpg: "image/jpeg",
});

function privateHeaders(contentType, contentDisposition) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  if (contentType) headers.set("Content-Type", contentType);
  if (contentDisposition) headers.set("Content-Disposition", contentDisposition);
  return headers;
}

export function isStudentHubStaffPath(pathname) {
  return route.test(pathname);
}

function resolveRoute(pathname) {
  let match = projectList.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/projects/${match[1]}/snapshots`, methods: ["GET"] };
  match = studentSnapshot.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}`, methods: ["GET"], exactProject: match[3] };
  match = review.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}/review`, methods: ["GET", "POST"], exactProject: match[3], json: true };
  match = approve.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}/review/approve`, methods: ["POST"], exactProject: match[3], json: true };
  match = exportFile.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}/review/exports/${match[5]}`, methods: ["GET"], exactProject: match[3], binary: { kind: "review", id: match[5].slice(0, -match[6].length - 1), format: match[6] } };
  match = material.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}/materials/${match[5]}/download`, methods: ["GET"], exactProject: match[3], binary: { kind: "material", id: match[5] } };
  match = materialReview.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}/materials/${match[5]}/review`, methods: ["GET", "POST"], exactProject: match[3], json: true };
  match = profileReview.exec(pathname);
  if (match) return { projectId: match[1], upstream: `/v1/student-application-hub/students/${match[2]}/projects/${match[3]}/snapshots/${match[4]}/profile-review`, methods: ["GET", "POST"], exactProject: match[3], json: true, profileReview: true };
  return null;
}

class BodyReadError extends Error {
  constructor(tooLarge) { super(tooLarge ? "STUDENT_HUB_BODY_TOO_LARGE" : "STUDENT_HUB_BODY_UNAVAILABLE"); this.tooLarge = tooLarge; }
}

async function readBounded(message, maxBytes, timeoutMs = 5_000) {
  const declared = message.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) throw new BodyReadError(true);
  const reader = message.body?.getReader();
  if (!reader) throw new BodyReadError(false);
  const chunks = [];
  let length = 0;
  let expired = false;
  const timer = setTimeout(() => { expired = true; void reader.cancel().catch(() => undefined); }, timeoutMs);
  try {
    for (;;) {
      const next = await reader.read();
      if (expired) throw new BodyReadError(false);
      if (next.done) break;
      length += next.value.byteLength;
      if (length > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new BodyReadError(true);
      }
      chunks.push(next.value);
    }
  } catch (error) {
    if (error instanceof BodyReadError) throw error;
    throw new BodyReadError(false);
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

/**
 * Staff-only server bridge. `resolveProjectSession` is supplied by the
 * existing Core broker composition and must bind the authenticated staff
 * issuer/subject to the selected project and organization. It returns a
 * short-lived opaque Canonical bearer plus a live assertion check.
 */
export function createStaffStudentHubHandler({ origin, upstreamOrigin, resolveProjectSession, fetchUpstream = fetch }) {
  if (typeof origin !== "string" || !origin.startsWith("https:") || new URL(origin).origin !== origin ||
      typeof resolveProjectSession !== "function") throw new Error("Invalid Student Hub staff bridge configuration");
  const upstreamAt = configuredLoopback(upstreamOrigin);
  return async function handle(request, identity) {
    const url = new URL(request.url);
    const target = resolveRoute(url.pathname);
    if (!target || url.origin !== origin || url.search) return reply(404, { code: "NOT_FOUND" });
    if (target.exactProject && target.exactProject !== target.projectId) return reply(404, { code: "NOT_FOUND" });
    if (!target.methods.includes(request.method)) return reply(405, { code: "METHOD_NOT_ALLOWED" });
    if (hiddenHeaders.some(name => request.headers.has(name))) return reply(403, { code: "ACCESS_DENIED" });
    if (request.headers.get("sec-fetch-site") === "cross-site") return reply(403, { code: "ACCESS_DENIED" });
    const sourceOrigin = request.headers.get("origin");
    if (sourceOrigin !== null && sourceOrigin !== origin) return reply(403, { code: "ACCESS_DENIED" });
    if (request.method !== "GET" && sourceOrigin !== origin) return reply(403, { code: "ORIGIN_REQUIRED" });
    if (!identity || typeof identity.issuer !== "string" || typeof identity.subject !== "string") return reply(401, { code: "STAFF_AUTH_REQUIRED" });
    let session;
    try { session = await resolveProjectSession(Object.freeze({ issuer: identity.issuer, subject: identity.subject }), target.projectId); } catch { return reply(403, { code: "PROJECT_SCOPE_REQUIRED" }); }
    if (!session || !validOpaqueToken(session.token) || typeof session.assertCurrent !== "function") return reply(403, { code: "PROJECT_SCOPE_REQUIRED" });
    try {
      if (await session.assertCurrent() === false) throw new Error("STAFF_SESSION_REVOKED");
    } catch { return reply(403, { code: "PROJECT_SCOPE_REQUIRED" }); }
    const requestHeaders = new Headers({ Authorization: `Bearer ${session.token}`, Accept: target.binary ? "application/pdf, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.openxmlformats-officedocument.wordprocessingml.document, image/png, image/jpeg" : "application/json" });
    let body;
    if (request.method === "POST") {
      const contentType = request.headers.get("content-type") || "";
      if (!target.json || contentType.length > 256 || !/^application\/json(?:\s*;|$)/i.test(contentType)) return reply(415, { code: "JSON_REQUIRED" });
      try { body = await readBounded(request, jsonMaxBytes); }
      catch (error) { return reply(String(error?.message) === "STUDENT_HUB_BODY_TOO_LARGE" ? 413 : 400, { code: String(error?.message) === "STUDENT_HUB_BODY_TOO_LARGE" ? "BODY_TOO_LARGE" : "INVALID_BODY" }); }
      requestHeaders.set("Content-Type", "application/json");
    }
    let upstream;
    try {
      upstream = await fetchUpstream(upstreamAt + target.upstream, {
        method: request.method, headers: requestHeaders, body, redirect: "error", cache: "no-store",
        signal: AbortSignal.timeout(upstreamTimeoutMs),
      });
    } catch { return reply(503, { code: "STUDENT_HUB_UPSTREAM_UNAVAILABLE" }); }
    if (upstream.status >= 300 && upstream.status < 400) {
      void upstream.body?.cancel().catch(() => undefined);
      return reply(503, { code: "STUDENT_HUB_UPSTREAM_REDIRECT" });
    }
    if (upstream.ok && target.profileReview && ((request.method === "GET" && upstream.status !== 200) ||
      (request.method === "POST" && upstream.status !== 201))) {
      void upstream.body?.cancel().catch(() => undefined);
      return reply(503, { code: "STUDENT_HUB_UPSTREAM_UNAVAILABLE" });
    }
    if (!upstream.ok) {
      void upstream.body?.cancel().catch(() => undefined);
      const allowed = new Set([400, 401, 403, 404, 405, 408, 409, 413, 415, 422, 429]);
      const status = allowed.has(upstream.status) ? upstream.status : 503;
      return reply(status, { code: status === 503 ? "STUDENT_HUB_UPSTREAM_UNAVAILABLE" : "STUDENT_HUB_REQUEST_REJECTED" });
    }
    let bytes;
    let contentType;
    let contentDisposition;
    if (target.binary) {
      if (upstream.status !== 200) return reply(503, { code: "STUDENT_HUB_UPSTREAM_UNAVAILABLE" });
      contentType = upstream.headers.get("content-type") || "";
      contentDisposition = upstream.headers.get("content-disposition") || "";
      if (target.binary.kind === "review") {
        const expectedDisposition = `attachment; filename="application-review-${target.binary.id}.${target.binary.format}"`;
        if (contentType !== binaryMimes[target.binary.format] || contentDisposition !== expectedDisposition) {
          void upstream.body?.cancel().catch(() => undefined);
          return reply(503, { code: "STUDENT_HUB_UPSTREAM_UNAVAILABLE" });
        }
      } else {
        const file = /^attachment; filename="application-material-([0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(pdf|docx|png|jpg)"$/.exec(contentDisposition);
        if (!file || file[1] !== target.binary.id || contentType !== binaryMimes[file[2]]) {
          void upstream.body?.cancel().catch(() => undefined);
          return reply(503, { code: "STUDENT_HUB_UPSTREAM_UNAVAILABLE" });
        }
      }
      try { bytes = await readBounded(upstream, binaryMaxBytes, upstreamTimeoutMs); }
      catch (error) { return reply(error?.tooLarge ? 502 : 503, { code: error?.tooLarge ? "STUDENT_HUB_UPSTREAM_RESPONSE_TOO_LARGE" : "STUDENT_HUB_UPSTREAM_UNAVAILABLE" }); }
    } else {
      contentType = upstream.headers.get("content-type") || "";
      if (![200, 201].includes(upstream.status) || !/^application\/json(?:\s*;|$)/i.test(contentType)) {
        void upstream.body?.cancel().catch(() => undefined);
        return reply(503, { code: "STUDENT_HUB_UPSTREAM_UNAVAILABLE" });
      }
      const responseMaxBytes = target.profileReview ? profileReviewJsonMaxBytes : jsonMaxBytes;
      try { bytes = await readBounded(upstream, responseMaxBytes, upstreamTimeoutMs); }
      catch (error) { return reply(error?.tooLarge ? 502 : 503, { code: error?.tooLarge ? "STUDENT_HUB_UPSTREAM_RESPONSE_TOO_LARGE" : "STUDENT_HUB_UPSTREAM_UNAVAILABLE" }); }
    }
    try {
      if (await session.assertCurrent() === false) throw new Error("STAFF_SESSION_REVOKED");
    } catch { return reply(403, { code: "PROJECT_SCOPE_REQUIRED" }); }
    return new Response(bytes, {
      status: upstream.status,
      headers: target.binary ? privateHeaders(contentType, contentDisposition) : privateHeaders("application/json; charset=utf-8"),
    });
  };
}
