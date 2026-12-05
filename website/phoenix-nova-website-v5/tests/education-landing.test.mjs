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
  assert.match(html, /href=["\']#education-services["\']/, `${locale}: primary pricing CTA missing`);
  assert.equal((html.match(/<h1\b/gi) ?? []).length, 1, `${locale}: Education needs one h1`);
  assert.equal(testIdCount(html, "education-service"), 4, `${locale}: Education needs four services`);
  assert.equal(testIdCount(html, "education-stage-card"), 8, "Eight stage cards required");
  const stages = html.slice(html.indexOf('id="education-pathways"'), html.indexOf('id="education-services"'));
  for (const slug of ["kindergarten","primary-schools","secondary-schools","hong-kong-universities","subdegrees","postgraduate","doctoral","global"]) assert.ok(stages.includes('href="/'+locale+'/education/'+slug+'"'), "Stage must navigate to third-level route: "+slug);
  for (const id of ["gaokao-pricing","masters-pricing","shared-signature-pricing","application-fee-journey","masters-risk-sharing","education-pricing-terms"]) assert.equal(testIdCount(html,id), 0, "Detailed pricing must not be on second-level page: "+id);
  assert.doesNotMatch(stages, /19,800|39,980|100,000/, "Information navigation has no service prices");
  const serviceArea = html.slice(html.indexOf('id="education-services"'),html.indexOf('id="education-compass"'));
  for (const slug of ["hk-admissions","overseas-admissions","academic-support","research-collaboration"]) assert.ok(serviceArea.includes('href="/'+locale+'/education/'+slug+'"'), "Missing service route "+slug);
  assert.doesNotMatch(serviceArea,/19,800|138,000|258,000|398,000|100,000/, "Service overview is price-free");
  assert.equal(testIdCount(html, "education-value"), 5, `${locale}: Education needs five values`);
  assert.equal(testIdCount(html, "learning-step"), 7, `${locale}: Education needs seven ordered learning steps`);
  assert.equal(testIdCount(html, "education-consultation"), 1, `${locale}: Education consultation panel must be unique`);
  assert.equal(testIdCount(html, "education-preparation-status"), 1, `${locale}: Education preparation status must be unique`);
  for (const id of ["education-services", "education-compass", "academy", "academy-booking", "askwise", "family-growth", "consultation"]) {
    assert.equal((html.match(new RegExp(`\\bid=["']${escapeRegExp(id)}["']`, "gi")) ?? []).length, 1, `${locale}: #${id} must be unique`);
  }
  const servicesAt = html.indexOf('id="education-services"');
  const compassAt = html.indexOf('id="education-compass"');
  const academyAt = html.indexOf('id="academy"');
  assert.ok(servicesAt >= 0 && servicesAt < compassAt && compassAt < academyAt, "Education section order changed");
  assert.match(html.slice(compassAt, academyAt), /education-compass-controlled/i, `${locale}: controlled Education Compass marker is missing`);
  assert.match(html.slice(compassAt, academyAt), unavailableCopy, `${locale}: Compass state must be truthful and unavailable`);
  assert.match(html, hasAttribute("select", "id", "education-direction"), `${locale}: consultation direction select is missing`);
  for (const value of ["planning", "hong-kong", "global", "academic", "academy"]) {
    assert.match(html, new RegExp(`<option\\b(?=[^>]*\\bvalue=["']${escapeRegExp(value)}["'])[^>]*>`, "i"), `${locale}: consultation option ${value} is missing`);
  }
  const compass = html.slice(compassAt, academyAt);
  const hall = html.slice(academyAt, html.indexOf('id="askwise"'));
  const hallName = locale === "zh" ? "启明堂" : "Nova Hall";
  assert.match(hall, new RegExp(`<h2 id="academy-title">${hallName}</h2>`));
  assert.match(hall, locale === "zh" ? /NOVA HALL/ : /A New Home for Learning &amp; Discovery/);
  assert.doesNotMatch(hall, /(?:Nova|Phoenix) Academy/i);
  assert.match(compass, /<button\b(?=[^>]*\bdisabled(?:=|\s|>))[^>]*>[\s\S]{0,500}(?:开始(?:教育规划)?(?:评估|测评)|Start(?: education planning)? assessment)/i, `${locale}: controlled Compass action must be disabled and explain its state in SSR`);
  assert.match(html, /<div\b(?=[^>]*\brole=["']status["'])(?=[^>]*data-testid=["']education-preparation-status["'])[^>]*>/i, `${locale}: preparation status needs an accessible live region`);
  assert.match(html, /(?:尚未发送咨询|No enquiry has been sent)/i, `${locale}: initial preparation status is missing`);
  assert.doesNotMatch(html, noSensitiveField, `${locale}: Education page must not expose a questionnaire or sensitive field`);
  assert.doesNotMatch(html, noQuestionnaireRoute, `${locale}: Education page must not invent a questionnaire/result route`);
  assert.doesNotMatch(html, /href=["'][^"']*\?/i, `${locale}: links must not carry query-sensitive data`);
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
      assert.equal(landingHtml.split(`href="${target}"`).length - 1, 2);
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

test("Service fees stay in service routes, separate from knowledge pages", async t => {
  const worker = createV5Worker(); t.after(() => worker.dispose());
  for (const locale of ["zh","en"]) {
    const get = async slug => {const response=await request(worker,`/${locale}/education/${slug}`);assert.equal(response.status,200,slug);return response.text();};
    const hk=await get("hk-admissions"), bespoke=await get("signature"), fees=await get("application-fees"), academic=await get("academic-support"), overseas=await get("overseas-admissions"), research=await get("research-collaboration");
    for(const amount of ["19,800","39,800","49,800","69,800","80,000","100,000","8,000","11,800","3,000","36,800"]) assert.ok(hk.includes(amount),"Hong Kong fee "+amount);
    for(const id of ["school-entry-pricing","gaokao-pricing","masters-pricing","doctoral-pricing"]) assert.equal(testIdCount(hk,id),1);
    for (const id of ["a", "b", "c", "d"]) assert.equal(testIdCount(hk, `school-entry-plan-${id}`), 1);
    for (const stage of ["kindergarten", "primary", "secondary"]) assert.equal(testIdCount(hk, `school-entry-stage-${stage}`), 1);
    assert.equal((hk.match(/\bid="education-package-primary"/g) ?? []).length, 1);
    assert.ok(hk.includes(locale === "zh" ? "香港俗称 Band 1 的中学或国际名校" : "commonly referred to as Band 1, or selective international schools"));
    assert.ok(hk.includes(locale === "zh" ? "派位志愿与自主招生申请额度分别计算" : "Allocation preferences and school-based application quotas are counted separately"));
    for (const slug of ["kindergarten", "primary-schools", "secondary-schools"]) {
      const knowledge = await get(slug);
      assert.ok(knowledge.includes(`href="/${locale}/education/hk-admissions#education-package-primary"`));
      assert.equal(testIdCount(knowledge, "school-entry-pricing"), 0);
    }
    for(const id of ["a","b","c"]) assert.equal(testIdCount(hk,"masters-refund-"+id),1);
    assert.equal(testIdCount(bespoke,"masters-refund-d"),1);
    assert.ok(bespoke.includes(locale==="zh"?"本科定制退款条款另行书面约定":"Undergraduate bespoke refund terms are agreed separately"));
    assert.ok(hk.includes(locale==="zh"?"最多4所院校、8个专业申请项目":"up to 4 institutions and 8 programme applications"));
    assert.ok(hk.includes(locale==="zh"?"最多6所院校、12个专业申请项目":"Up to 6 institutions and 12 programme applications"));
    for(const amount of ["39.9","980","19,800"]) assert.ok(fees.includes(amount));
    assert.ok(fees.includes(locale==="zh"?"交付后7天":"seven days after delivery"));
    for(const [id,amount] of [["150","138,000"],["300","258,000"],["500","398,000"]]) {assert.equal(testIdCount(academic,"academic-package-"+id),1);assert.ok(academic.includes(amount));}
    assert.equal(testIdCount(academic,"academic-500-ielts"),1);
    assert.equal(testIdCount(academic,"academic-500-target"),1);
    assert.ok(academic.includes(locale==="zh"?"高考450–500分（750分制参考）学生的主推培养产品":"Recommended development plan for Gaokao students scoring 450–500"));
    assert.ok(academic.includes(locale==="zh"?"含200节雅思一对一辅导（两年学习周期内）":"Includes 200 one-to-one IELTS lessons within the two-year study period"));
    assert.ok(academic.includes(locale==="zh"?"共500节":"500 lessons in total"));
    assert.doesNotMatch(academic,/128,000/,"Superseded academic launch fee");
    assert.ok(academic.includes(locale==="zh"?"另300节个性化学术提升与课程辅导":"300 further personalised academic development and tutoring lessons"));
    assert.equal(testIdCount(academic,"academic-package-400"),0,"Superseded leadership lesson count");
    assert.equal(testIdCount(academic,"academic-package-480"),0,"Superseded leadership lesson count");
    assert.equal(testIdCount(academic,"academic-300-ielts"),1);
    assert.equal(testIdCount(academic,"academic-package-200"),0);
    assert.equal(testIdCount(academic,"degree-articulation-pathway"),1);
    assert.ok(academic.includes("345–370") && academic.includes("2+2+1"));
    for(const target of locale==="zh"?["香港都会大学","香港恒生大学","香港珠海学院","东华学院","香港高等教育科技学院","PolyU SPEED"]:["Hong Kong Metropolitan University","The Hang Seng University of Hong Kong","Hong Kong Chu Hai College","Tung Wah College","THEi","PolyU SPEED"]) assert.ok(academic.includes(target));
    assert.doesNotMatch(academic,/198,000/);
    assert.equal(testIdCount(academic,"degree-articulation-diagnostic"),1);
    assert.equal(testIdCount(academic,"academic-150-target"),1);
    assert.equal(testIdCount(academic,"academic-package-100"),0,"Superseded launch lesson count");
    assert.ok(academic.includes(locale==="zh"?"100节个性化学术辅导＋50节雅思一对一，共150节":"100 personalised academic tutoring lessons plus 50 one-to-one IELTS lessons, 150 lessons in total"));
    assert.ok(academic.includes(locale==="zh"?"一年GPA管理及合同约定范围内的本科衔接申请":"One year of GPA monitoring and degree articulation application support within the agreed contract scope"));
    assert.ok(academic.includes(locale==="zh"?"香港珠海学院或PolyU SPEED":"Hong Kong Chu Hai College or PolyU SPEED"));
    assert.ok(academic.includes(locale==="zh"?"符合本地生及项目资格":"meeting local-student and programme eligibility"));
    assert.ok(academic.includes(locale==="zh"?"持香港身份证不等于符合本地生招生资格":"A Hong Kong identity card alone does not establish local-student admissions eligibility"));
    assert.ok(academic.includes("3.0") && academic.includes("6.5"));
    assert.ok(academic.includes(locale==="zh"?"不保证成绩或录取":"grades and admissions are not guaranteed"));
    assert.ok(academic.includes(locale==="zh"?"含80节雅思一对一辅导（两年学习周期内）":"Includes 80 one-to-one IELTS lessons within the two-year study period"));
    assert.ok(academic.includes(locale==="zh"?"另220节个性化学术提升与课程辅导，共300节":"220 further personalised academic development and tutoring lessons, 300 lessons in total"));
    assert.equal(testIdCount(overseas,"canada-school-partners"),1);
    assert.equal(testIdCount(research,"research-collaboration-service"),1);
    for(const slug of ["kindergarten","primary-schools","secondary-schools","hong-kong-universities","postgraduate","doctoral","global"]) {const html=await get(slug);assert.equal(testIdCount(html,"education-stage-pricing"),0,"Knowledge must not expose service packages");}
  }
});
