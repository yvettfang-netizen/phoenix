import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createV5Worker } from "./worker-fixture.mjs";
import { assertBrandMarkup, assertBrandSource } from "./brand-integrity.mjs";

const request = (worker, path) => worker.dispatchFetch(`http://localhost${path}`, {
  headers: { accept: "text/html" },
  redirect: "manual",
});

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasAttribute = (tag, attribute, value) => {
  const expected = value === undefined ? `\\b${attribute}(?:\\s*=|\\s|>)` : `\\b${attribute}=[\"']${escapeRegExp(value)}[\"']`;
  return new RegExp(`<${tag}\\b[^>]*${expected}`, "i");
};
const testIdCount = (html, id) => (html.match(new RegExp(`data-testid=[\"']${escapeRegExp(id)}[\"']`, "gi")) ?? []).length;
const educationLanding = html => /data-education-landing(?:[=\s>])/i.test(html);
const unavailableCopy = /(?:尚未|暂未|未开放|未接通|不可用|not open|not connected|unavailable|not available)/i;
const noQuestionnaireRoute = /href=["'][^"']*\/education\/(?:assessment|result|questionnaire)(?:["'/?#])/i;
const noSensitiveField = /<form\b|type=["'](?:file|email|tel|password)["']|name=["'](?:student|email|passport|identity|phone)/i;

function assertSeoMarkup(html, locale) {
  assert.match(html, /<title>[^<]+<\/title>/i, `${locale}: document title is missing`);
  assert.match(html, /<meta\b(?=[^>]*\bname=["']description["'])(?=[^>]*\bcontent=["'][^"']+)[^>]*>/i, `${locale}: description metadata is missing`);
  const hallName = locale === "zh" ? "启明堂" : "Nova Hall";
  assert.match(html, new RegExp(`<meta\\b(?=[^>]*\\bname=["']description["'])(?=[^>]*\\bcontent=["'][^"']*${hallName})[^>]*>`, "i"));
  assert.match(html, /<meta\b(?=[^>]*\bproperty=["']og:title["'])(?=[^>]*\bcontent=["'][^"']+)[^>]*>/i, `${locale}: og:title metadata is missing`);
  assert.match(html, /<meta\b(?=[^>]*\bproperty=["']og:description["'])(?=[^>]*\bcontent=["'][^"']+)[^>]*>/i, `${locale}: og:description metadata is missing`);
  assert.match(html, /<meta\b(?=[^>]*\bproperty=["']og:image["'])(?=[^>]*\bcontent=["'][^"']*education-hero)[^>]*>/i, `${locale}: education Open Graph image is missing`);
  assert.match(html, /<meta\b(?=[^>]*\bname=["']twitter:card["'])(?=[^>]*\bcontent=["']summary_large_image["'])[^>]*>/i, `${locale}: Twitter card metadata is missing`);
  assert.match(html, /<meta\b(?=[^>]*\bname=["']robots["'])(?=[^>]*\bcontent=["'][^"']*noindex)[^>]*>/i, `${locale}: candidate route must remain noindex`);
}

function assertLocaleNavigation(html, locale) {
  const otherLocale = locale === "zh" ? "en" : "zh";
  // Lookaheads deliberately make this independent of SSR attribute ordering.
  assert.match(html, new RegExp(`<a\\b(?=[^>]*\\bhref=["']/${locale}/education["'])(?=[^>]*\\baria-current=["']page["'])[^>]*>`, "i"), `${locale}: Education header link is not the active page`);
  assert.match(html, new RegExp(`<a\\b(?=[^>]*\\bhref=["']/${otherLocale}/education["'])[^>]*>`, "i"), `${locale}: locale switch does not preserve Education`);
}

function assertEducationStructure(html, locale) {
  assert.ok(educationLanding(html), `${locale}: data-education-landing marker is missing`);
  assert.equal((html.match(/<h1\b/gi) ?? []).length, 1, `${locale}: Education needs one h1`);
  assert.equal(testIdCount(html, "education-service"), 6, `${locale}: Education needs six service cards`);
  for (const id of ["school-resource-ugc", "school-resource-other", "school-resource-schools", "school-resource-international"]) assert.equal(testIdCount(html, id), 1, `${locale}: ${id} must appear once`);
  assert.match(html, /href="https:\/\/internationalschools\.edb\.gov\.hk\/en\/about\/our-schools\.html"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/i, `${locale}: international-schools resource must use the official EDB source safely`);
  assert.equal(testIdCount(html, "learning-step"), 7, `${locale}: Education needs seven ordered learning steps`);
  assert.equal(testIdCount(html, "education-consultation"), 1, `${locale}: Education consultation panel must be unique`);
  assert.match(html, new RegExp(`href=["']/${locale}/consultation/education["']`), `${locale}: the existing Education adviser enquiry route must remain reachable`);
  assert.equal(testIdCount(html, "education-preparation-status"), 1, `${locale}: Education preparation status must be unique`);
  for (const id of ["hong-kong-schools", "education-services", "education-compass", "academy", "academy-booking", "askwise", "consultation"]) {
    assert.equal((html.match(new RegExp(`\\bid=["']${escapeRegExp(id)}["']`, "gi")) ?? []).length, 1, `${locale}: #${id} must be unique`);
  }
  const schoolsAt = html.indexOf('id="hong-kong-schools"');
  const servicesAt = html.indexOf('id="education-services"');
  const compassAt = html.indexOf('id="education-compass"');
  const academyAt = html.indexOf('id="academy"');
  const consultationAt = html.indexOf('id="consultation"');
  assert.ok(schoolsAt >= 0 && schoolsAt < servicesAt && servicesAt < compassAt && compassAt < academyAt && academyAt < consultationAt, `${locale}: V7 Education section order changed`);
  assert.match(html, /立足香港，放眼全球|Rooted in Hong Kong\. Open to the world/);
  assert.doesNotMatch(html, /(?:RMB|¥)\s?[0-9]/i, `${locale}: the service landing must not show package prices`);
  assert.equal(testIdCount(html, "nova-hall-product"), 1);
  assert.equal(testIdCount(html, "askwise-product"), 1);
  assert.match(html, unavailableCopy, `${locale}: unconnected product entries must not be presented as open`);
  assert.match(html.slice(compassAt, academyAt), /education-compass-controlled/i, `${locale}: controlled Education Compass marker is missing`);
  assert.match(html.slice(compassAt, academyAt), unavailableCopy, `${locale}: Compass state must be truthful and unavailable`);
  assert.match(html, hasAttribute("select", "id", "education-direction"), `${locale}: consultation direction select is missing`);
  for (const value of ["planning", "hong-kong", "global", "academic", "academy"]) {
    assert.match(html, new RegExp(`<option\\b(?=[^>]*\\bvalue=["']${escapeRegExp(value)}["'])[^>]*>`, "i"), `${locale}: consultation option ${value} is missing`);
  }
  const compass = html.slice(compassAt, academyAt);
  const hall = html.slice(academyAt, consultationAt);
  const hallName = locale === "zh" ? "启明堂" : "Nova Hall";
  assert.match(hall, new RegExp(`<h3 id="academy-title">${hallName}</h3>`));
  assert.match(hall, /data-product-entry="nova-hall"/);
  assert.match(hall, /data-testid="askwise-entry-disabled"/);
  assert.match(hall, locale === "zh" ? /问思洲上的学堂/ : /THE LEARNING HALL/);
  assert.doesNotMatch(hall, /(?:Nova|Phoenix) Academy/i);
  assert.match(compass, /<button\b(?=[^>]*\bdisabled(?:=|\s|>))[^>]*>[\s\S]{0,500}(?:教育评估|Education assessment)/i, `${locale}: controlled Compass action must be disabled and explain its state in SSR`);
  assert.match(html, /<div\b(?=[^>]*\brole=["']status["'])(?=[^>]*data-testid=["']education-preparation-status["'])[^>]*>/i, `${locale}: preparation status needs an accessible live region`);
  assert.match(html, /(?:尚未发送咨询|No enquiry has been sent)/i, `${locale}: initial preparation status is missing`);
  assert.doesNotMatch(html, noSensitiveField, `${locale}: Education page must not expose a questionnaire or sensitive field`);
  assert.doesNotMatch(html, noQuestionnaireRoute, `${locale}: Education page must not invent a questionnaire/result route`);
  assert.doesNotMatch(html, /href=["'][^"']*\?(?!stage=|curriculum=)[^"']*["']/i, `${locale}: links must not carry user-provided query data`);
}

function assertEducationFooter(html, locale) {
  const footerStart = html.indexOf('<footer class="site-footer');
  assert.ok(footerStart >= 0, `${locale}: shared V3 footer is missing`);
  const footer = html.slice(footerStart, html.indexOf("</footer>", footerStart) + "</footer>".length);
  assert.equal((footer.match(/<details\b/gi) ?? []).length, 5, `${locale}: Footer must retain five groups`);
  for (const label of locale === "zh"
    ? ["启明堂", "ASKWISE", "启明堂约课", "学员入口", "导师入口", "教育与学习平台"]
    : ["Nova Hall", "ASKWISE", "Nova Hall booking", "Student entry", "Tutor entry", "Education & learning"]) {
    assert.ok(footer.includes(label.replaceAll("&", "&amp;")), `${locale}: Footer label ${label} is missing`);
  }
  assert.match(footer, new RegExp(`href=["']/${locale}/education#academy["']`, "i"), `${locale}: Academy footer link must target Education`);
  assert.match(footer, new RegExp(`href=["']/${locale}/education#askwise["']`, "i"), `${locale}: ASKWISE footer link must target Education`);
  assert.match(footer, new RegExp(`href=["']/${locale}/education#academy-booking["']`, "i"), `${locale}: booking capability link must target Education`);
  assert.match(footer, new RegExp(`href=["']/${locale}/education#consultation["']`, "i"), `${locale}: contact link must keep Education consultation context`);
  assert.doesNotMatch(footer, /凤启学苑|凤启学院|Qiming Learning|(?:Nova|Phoenix) Academy/i, `${locale}: a retired education brand remains in Footer`);
  assert.doesNotMatch(footer, /href=["'][^"']*(?:admin|dashboard|student|tutor)[^"']*["']/i, `${locale}: Footer must not expose admin/student/tutor routes`);
}

function assertNoTransportSource() {
  const componentsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../components");
  const files = readdirSync(componentsDir)
    .filter(name => /^education.*\.(?:tsx|ts)$/.test(name))
    .map(name => resolve(componentsDir, name));
  assert.ok(files.length > 0, "Education source component is missing");
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /fetch\s*\(|window\.fetch|sendBeacon|XMLHttpRequest|navigator\.sendBeacon|localStorage|sessionStorage|document\.cookie|indexedDB/i, `${file} must remain local-only`);
    assert.doesNotMatch(source, /<form\b|type=["'](?:file|email|tel|password)["']/i, `${file} must not collect sensitive fields`);
  }
}

test("Education bilingual landing has independent routes, SEO and complete structure", async t => {
  const worker = createV5Worker();
  t.after(() => worker.dispose());
  assertBrandSource();
  for (const locale of ["zh", "en"]) {
    const response = await request(worker, `/${locale}/education`);
    assert.equal(response.status, 200, `/${locale}/education must be a real route`);
    const html = await response.text();
    assertEducationStructure(html, locale);
    assertSeoMarkup(html, locale);
    assertLocaleNavigation(html, locale);
    assertBrandMarkup(html, `/${locale}/education`);
    assertEducationFooter(html, locale);
    const introduction = await request(worker, `/${locale}/education/academy`);
    assert.equal(introduction.status, 200);
    const detail = await introduction.text();
    const title = locale === "zh" ? "启明堂" : "Nova Hall";
    assert.match(detail, new RegExp(`<h1[^>]*>${title}</h1>`));
    assert.match(detail, new RegExp(`<title>[^<]*${title}[^<]*</title>`));
    assert.match(detail, /data-nova-hall-entry/);
    assert.match(detail, /<button\b(?=[^>]*\bdata-testid=["']nova-hall-login["'])(?=[^>]*\bdisabled(?:=|\s|>))[^>]*>/i);
    assert.match(detail, /data-testid="nova-hall-student-access"/);
    assert.match(detail, /data-testid="nova-hall-teacher-access"/);
  }
});

test("Nova Hall keeps the existing account boundary and gates official Aoyu art", async t => {
  const worker = createV5Worker();
  t.after(() => worker.dispose());
  for (const locale of ["zh", "en"]) {
    const response = await request(worker, `/${locale}/education/academy`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /data-art-enabled="false"/);
    assert.doesNotMatch(html, /src="\/images\/four-realms-v21\/askwise-world\.webp"/);
    assert.doesNotMatch(html, noSensitiveField, `${locale}: entry must not add another login form or collect student details`);
    assertBrandMarkup(html, `/${locale}/education/academy`);
    assertEducationFooter(html, locale);
  }

  const approvedWorker = createV5Worker({ FOUR_REALMS_V21_ENABLED: "1", FOUR_REALMS_V21_APPROVED_ART: "1" });
  t.after(() => approvedWorker.dispose());
  const approvedResponse = await request(approvedWorker, "/zh/education/academy");
  assert.equal(approvedResponse.status, 200);
  const approvedHtml = await approvedResponse.text();
  assert.match(approvedHtml, /data-art-enabled="false"/, "flags alone cannot prove the approved artwork is present");
  assert.doesNotMatch(approvedHtml, /src="\/images\/four-realms-v21\/askwise-world\.webp"/);
});

test("education, ASKWISE and Nova Hall link to the same configured Core login", async t => {
  const official = "https://phoenixnova.com.cn";
  const uat = "https://uat.phoenixnova.com.cn";
  const publicWorker = createV5Worker({ NOVA_HALL_LOGIN_ORIGIN: official });
  const privateWorker = createV5Worker({ NOVA_HALL_LOGIN_ORIGIN: uat });
  t.after(() => Promise.all([publicWorker.dispose(), privateWorker.dispose()]));

  for (const [worker, origin] of [[publicWorker, official], [privateWorker, uat]]) {
    for (const locale of ["zh", "en"]) {
      const target = `${origin}/__pilot/${locale}/login`;
      const [landing, hall] = await Promise.all([`${origin}/${locale}/education`, `${origin}/${locale}/education/academy`]
        .map(url => worker.dispatchFetch(url, { headers: { accept: "text/html" } })));
      assert.equal(landing.status, 200);
      assert.equal(hall.status, 200);
      const landingHtml = await landing.text();
      const hallHtml = await hall.text();
      assert.equal(landingHtml.split(`href="${target}"`).length - 1, 1);
      assert.match(landingHtml, /data-product-entry="nova-hall"/);
      assert.match(landingHtml, /data-testid="askwise-entry-disabled"/);
      assert.match(landingHtml, /ASKWISE.{0,200}(?:not connected|入口尚未接通)/is);
      assert.match(hallHtml, hasAttribute("a", "href", target));
      assert.doesNotMatch(hallHtml, noSensitiveField, "the website must not host its own login form");
    }
  }

  const publicHall = await privateWorker.dispatchFetch(official + "/zh/education/academy", {
    headers: { accept: "text/html", "x-phoenix-request-origin": uat },
  });
  const html = await publicHall.text();
  assert.doesNotMatch(html, /href="[^"]*\/__pilot\/zh\/login"/);
  assert.match(html, /data-state="coming-soon"/);
});

test("Education Compass stays controlled under both Health flag states and consultation remains local", async t => {
  assertNoTransportSource();
  for (const healthFlag of ["0", "1"]) {
    const worker = createV5Worker({ HEALTH_COMPASS_PREVIEW: healthFlag });
    t.after(() => worker.dispose());
    for (const locale of ["zh", "en"]) {
      const response = await request(worker, `/${locale}/education`);
      assert.equal(response.status, 200, `${locale}: Education route failed with HEALTH_COMPASS_PREVIEW=${healthFlag}`);
      const html = await response.text();
      const compassStart = html.indexOf('id="education-compass"');
      const academyStart = html.indexOf('id="academy"');
      const compass = html.slice(compassStart, academyStart);
      assert.match(compass, /education-compass-controlled/i, `${locale}: controlled marker disappeared under Health flag ${healthFlag}`);
      assert.match(compass, unavailableCopy, `${locale}: unavailable Compass copy changed under Health flag ${healthFlag}`);
      assert.doesNotMatch(html, noQuestionnaireRoute, `${locale}: no assessment/result route may be linked`);
      assert.doesNotMatch(html, noSensitiveField, `${locale}: no PII collection may appear`);
      assert.doesNotMatch(html, /(?:fetch\s*\(|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|document\.cookie)/i, `${locale}: SSR must not advertise data transport`);
      assert.match(html, /(?:尚未发送咨询|No enquiry has been sent)/i, `${locale}: local status must remain truthful`);
    }
  }
});

test("Education addition preserves Health probe and legacy Compass routes", async t => {
  const worker = createV5Worker();
  t.after(() => worker.dispose());
  for (const locale of ["zh", "en"]) {
    for (const path of [`/${locale}/health`, `/${locale}/compass`, `/${locale}/identity`]) {
      const response = await request(worker, path);
      assert.equal(response.status, 200, `${path} compatibility probe failed`);
      const html = await response.text();
      assert.match(html, /<h1\b[^>]*>[\s\S]*?[^\s<][\s\S]*?<\/h1>/i, `${path} lost its readable heading`);
    }
  }
  for (const path of ["/education", "/fr/education", "/zh/education/assessment", "/en/education/result"]) {
    assert.equal((await request(worker, path)).status, 404, `${path} must not become an unreviewed public route`);
  }
});

test("Education fees stay off the landing and existing confirmed packages live on bilingual detail routes", async t => {
  const worker = createV5Worker();
  t.after(() => worker.dispose());
  const details = [
    ["postgraduate", ["¥19,800", "¥39,800", "¥80,000", "¥100,000"]],
    ["undergraduate", ["¥19,800", "¥39,800", "¥49,800", "¥69,800", "¥100,000"]],
    ["kindergarten", ["¥19,800"]],
    ["primary-schools", ["¥19,800"]],
    ["secondary-schools", ["¥19,800"]],
    ["academic", ["¥138,000", "¥258,000", "¥398,000"]],
    ["application-fees", ["¥39.9", "¥980"]],
    ["signature", ["¥100,000"]],
  ];
  for (const locale of ["zh", "en"]) {
    const landing = await request(worker, `/${locale}/education`);
    const landingHtml = await landing.text();
    assert.doesNotMatch(landingHtml, /(?:RMB|¥)\s?[0-9]/i);
    for (const [section, prices] of details) {
      const response = await request(worker, `/${locale}/education/${section}`);
      assert.equal(response.status, 200, `${locale}/${section} must be a real detail route`);
      const html = await response.text();
      assert.match(html, /<h1\b/);
      assert.match(html, /noindex/i, `${locale}/${section} must remain a candidate noindex route`);
      for (const price of prices) assert.ok(html.includes(price), `${locale}/${section} lost approved package ${price}`);
      assert.match(html, /data-testid=["']education-pricing-/i);
    }
    const doctorate = await request(worker, `/${locale}/education/doctoral`);
    assert.equal(doctorate.status, 200);
    assert.match(await doctorate.text(), /评估后书面报价|Written quote after assessment/);
  }
  assert.equal((await request(worker, "/zh/education/programmes")).status, 404, "unfinished programme catalogue stays hidden");
  const sitemap = await request(worker, "/sitemap-programmes.xml");
  assert.equal(sitemap.status, 200);
  assert.doesNotMatch(await sitemap.text(), /\/education\/programmes(?:<|[?#])/i, "unfinished programme catalogue must stay out of sitemap");
});
