import { websitePrivacyContent, websitePrivacyContentSha256 } from "../lib/website-privacy-content.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { handleWebsiteConsultation } from "../lib/website-consultation-intake.ts";
import { websitePrivacyPolicy } from "../lib/website-privacy-policy.mjs";

const origin = "https://preview.example";
test("one reviewed bilingual body requires exact content approval and a valid publication date", async () => {
  assert.equal(createHash("sha256").update(JSON.stringify(websitePrivacyContent)).digest("hex"), websitePrivacyContentSha256);
  for (const body of Object.values(websitePrivacyContent)) {
    const text = JSON.stringify(body);
    for (const value of ["凤启环球信息科技（深圳）有限公司", "nova@phoenixnova.com.cn", "180", "24", "30", "15"]) assert.ok(text.includes(value));
    assert.equal(body.sections.length, 13);
  }
  const approved = await websitePrivacyPolicy(env, "2025-01-01");
  assert.equal(approved.content, websitePrivacyContent);
  assert.equal(approved.effectiveDate, "2025-01-01");
  assert.equal(approved.contentSha256, websitePrivacyContentSha256);
  for (const date of [undefined, "2025-02-29", "2025-01-02"]) {
    assert.equal(await websitePrivacyPolicy({ ...env, WEBSITE_PRIVACY_LAUNCH_DATE: date }, "2025-01-01"), null);
  }
  for (const config of [
    { WEBSITE_PRIVACY_APPROVED: "false" },
    { WEBSITE_PRIVACY_CONTENT_SHA256: undefined },
    { WEBSITE_PRIVACY_CONTENT_SHA256: "0".repeat(64) },
    { WEBSITE_PRIVACY_POLICY_EN: "" },
    { WEBSITE_PRIVACY_POLICY_ZH: "An alternative body must not replace the source." },
  ]) assert.equal(await websitePrivacyPolicy({ ...env, ...config }, "2025-01-01"), null);
});

test("a changed rendered body invalidates the existing approval even if its manifest is not updated", async () => {
  const original = websitePrivacyContent.en.introduction;
  try {
    websitePrivacyContent.en.introduction = original + " Changed content.";
    assert.equal(await websitePrivacyPolicy(env, "2025-01-01"), null);
    const response = await handleWebsiteConsultation(request(), env, () => assert.fail("unapproved content must not send"));
    assert.equal(response.status, 503);
  } finally {
    websitePrivacyContent.en.introduction = original;
  }
  assert.ok(await websitePrivacyPolicy(env, "2025-01-01"));
});
const env = {
  WEBSITE_CONSULTATION_ENABLED: "true",
  WEBSITE_CONSULTATION_PUBLIC_ORIGIN: origin,
  WEBSITE_CONSULTATION_PRIVACY_ZH_URL: origin + "/zh/privacy",
  WEBSITE_CONSULTATION_PRIVACY_EN_URL: origin + "/en/privacy",
  WEBSITE_PRIVACY_APPROVED: "true",
  WEBSITE_PRIVACY_LAUNCH_DATE: "2025-01-01",
  WEBSITE_PRIVACY_VERSION: "website-consultation.v1",
  WEBSITE_PRIVACY_CONTENT_SHA256: websitePrivacyContentSha256,
  WEBSITE_CONSULTATION_RECEIVER_URL: "https://intake.example/v1/website-consultations",
  WEBSITE_CONSULTATION_RECEIVER_TOKEN: "test".repeat(8),
};
const input = {
  requestId: "016975e9-b87c-4a35-8185-d08146e60a90",
  locale: "zh",
  service: "wealth",
  email: "visitor@example.test",
  consent: true,
};
function request(data = input, source = origin, suffix = "") {
  return new Request(origin + "/api/website-consultations" + suffix, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: source },
    body: JSON.stringify(data),
  });
}

test("passes the selected service and idempotency key to the receiver", async () => {
  const response = await handleWebsiteConsultation(request(), env, async (url, options) => {
    assert.equal(url.href, env.WEBSITE_CONSULTATION_RECEIVER_URL);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["Idempotency-Key"], input.requestId);
    assert.deepEqual(JSON.parse(options.body), {
      schemaVersion: "website-consultation.v1",
      source: "phoenix-nova-website",
      consentVersion: "website-consultation.v1",
      requestId: input.requestId,
      locale: input.locale,
      service: input.service,
      email: input.email,
    });
    return Response.json({ status: "persisted", requestId: input.requestId });
  });
  assert.equal(response.status, 202);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("attributes the entry path independently of the submitted service direction", async () => {
  const response = await handleWebsiteConsultation(request(input, origin, "/education"), env, async (_url, options) => {
    const value = JSON.parse(options.body);
    assert.equal(value.source, "phoenix-nova-compass-education");
    assert.equal(value.service, "wealth");
    return Response.json({ status: "persisted", requestId: input.requestId });
  });
  assert.equal(response.status, 202);
});

test("rejects disabled intake, foreign origins, absent consent and unexpected personal fields", async () => {
  const unexpectedSend = () => assert.fail("receiver must not be called");
  for (const [req, config, status] of [
    [request(), {}, 503],
    [request(), { ...env, WEBSITE_CONSULTATION_PRIVACY_EN_URL: undefined }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_CONTENT_SHA256: undefined }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_CONTENT_SHA256: "0".repeat(64) }, 503],
    [request(), { ...env, WEBSITE_CONSULTATION_PRIVACY_EN_URL: origin + "/en/about" }, 503],
    [request(), { ...env, WEBSITE_CONSULTATION_PRIVACY_EN_URL: origin + "/en/privacy/" }, 503],
    [request(), { ...env, WEBSITE_CONSULTATION_PRIVACY_EN_URL: origin + "/en/privacy?draft=true" }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_POLICY_EN: "" }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_POLICY_EN: "Contact [privacy contact]." }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_POLICY_ZH: "请联系【隐私联系渠道】。" }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_APPROVED: undefined }, 503],
    [request(), { ...env, WEBSITE_PRIVACY_VERSION: "website-consultation.v2" }, 503],
    [request(), { ...env, WEBSITE_CONSULTATION_PRIVACY_ZH_URL: "https://elsewhere.example/zh/privacy" }, 503],
    [request(), { ...env, WEBSITE_CONSULTATION_PRIVACY_EN_URL: origin + "/zh/privacy" }, 503],
    [request(input, "https://elsewhere.example"), env, 403],
    [request({ ...input, consent: false }), env, 400],
    [request({ ...input, email: "bad address@example.test" }), env, 400],
    [request({ ...input, notes: "synthetic" }), env, 400],
    [request({ ...input, source: "phoenix-nova-compass-health" }), env, 400],
    [request(input, origin, "/unregistered"), env, 400],
    [request(input, origin, "?from=health"), env, 400],
    [request({ ...input, email: "x".repeat(2048) }), env, 400],
  ]) {
    let called = false;
    const result = await handleWebsiteConsultation(req, config, (...args) => {
      called = true;
      return unexpectedSend(...args);
    });
    assert.equal(called, false);
    assert.equal(result.status, status);
  }
});

test("reports receiver limits and conflicts and requires a matching persisted receipt", async () => {
  for (const [upstream, expected] of [
    [Response.json({ status: "accepted", requestId: input.requestId }), 503],
    [Response.json({ status: "persisted", requestId: "different" }), 503],
    [new Response(null, { status: 429 }), 429],
    [new Response(null, { status: 409 }), 409],
  ]) {
    const result = await handleWebsiteConsultation(request(), env, async () => upstream);
    assert.equal(result.status, expected);
  }
});
