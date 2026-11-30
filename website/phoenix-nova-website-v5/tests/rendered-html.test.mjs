import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createV5Worker } from "./worker-fixture.mjs";
const worker = createV5Worker();
after(() => worker.dispose());

async function get(path) {
  return worker.dispatchFetch(`http://localhost${path}`, {
    headers: { accept: "text/html" },
    redirect: "manual",
  });
}

test("redirects the root to the Chinese master route", async () => {
  const response = await get("/");
  assert.ok([301, 302, 307, 308].includes(response.status));
  assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname, "/zh");
});

test("renders the bilingual V6 family growth home with noindex", async () => {
  const zh = await get("/zh");
  const en = await get("/en");

  assert.equal(zh.status, 200);
  assert.equal(en.status, 200);

  const zhHtml = await zh.text();
  const enHtml = await en.text();
  assert.match(zhHtml, /全球家庭成长平台/);
  assert.match(zhHtml, /data-homepage-v6/);
  assert.match(enHtml, /A Global Family Growth Platform/);
  assert.match(enHtml, /data-homepage-v6/);
  for (const html of [zhHtml, enHtml]) {
    assert.equal((html.match(/data-v6-compass=/g) ?? []).length, 4);
    assert.equal((html.match(/data-v6-journey=/g) ?? []).length, 6);
  }
  assert.match(zhHtml, /name="robots" content="noindex, nofollow, nocache"/i);
  assert.match(enHtml, /name="robots" content="noindex, nofollow, nocache"/i);
});

test("connects Digital Phoenix to the approved immortal-guardian world", async () => {
  const response = await get("/zh");
  const html = await response.text();
  assert.match(html, /数字凤启/);
  assert.match(html, /进入仙兽图/);
  assert.match(html, /https:\/\/fengqi-research-institute\.yvettfang\.chatgpt\.site/);
});

test("renders every bilingual candidate destination", async () => {
  const pages = ["compass", "lighthouse", "services", "insights", "oriental", "about", "contact", "family-center", "admissions", "application"];
  for (const locale of ["zh", "en"]) {
    for (const page of pages) {
      const response = await get(`/${locale}/${page}`);
      assert.equal(response.status, 200, `/${locale}/${page}`);
      assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
    }
  }
});

test("keeps the three admissions goals together and exposes no real intake endpoint", async () => {
  const info = await (await get("/zh/admissions")).text();
  const intake = await (await get("/zh/application")).text();
  for (const label of ["本科申请", "硕士申请", "博士申请"]) assert.ok(info.includes(label));
  assert.match(info, /\/zh\/application/);
  assert.match(intake, /准备申请什么学位/);
  assert.match(intake, /目前就读/);
  assert.match(intake, /虚构资料/);
  assert.doesNotMatch(intake, /<input[^>]+type="file"/i);
  assert.match(intake, /name="robots" content="noindex, nofollow, nocache"/i);
});

test("Family OS foregrounds document milestones and keeps the prototype honest", async () => {
  const html = await (await get("/zh/family-center")).text();
  for (const label of ["证件与节点", "学业与报告", "我的服务", "我的资料", "获准逗留期限", "回乡证"]) assert.ok(html.includes(label), label);
  assert.match(html, /未接通真实账户/);
  assert.match(html, /换领节点待核验/);
  assert.match(html, /\/zh\/application/);
  assert.match(html, /name="robots" content="noindex, nofollow, nocache"/i);
});

test("Compass presents the four approved directions without claiming live handoff", async () => {
  const html = await (await get("/zh/compass")).text();
  for (const id of ["education", "identity", "wealth", "health"]) assert.ok(html.includes(`id="${id}"`));
  assert.doesNotMatch(html, /Child Compass|Family Compass/);
  assert.match(html, /正式测评入口待接通/);
  assert.match(html, /测评结果尚未同步/);
});

test("keeps the serial novel inside Insights", async () => {
  const insights = await get("/zh/insights");
  const home = await get("/zh");
  assert.match(await insights.text(), /《维港之上》/);
  assert.match(await home.text(), /凤启洞察/);
});

test("renders complete bilingual legal pages and accessible footer links", async () => {
  for (const locale of ["zh", "en"]) {
    const other = locale === "zh" ? "en" : "zh";
    const home = await get("/" + locale);
    assert.equal(home.status, 200);
    const homeHtml = await home.text();
    for (const slug of ["privacy", "terms"]) {
      const response = await get("/" + locale + "/" + slug);
      assert.equal(response.status, 200, "/" + locale + "/" + slug);
      const html = await response.text();
      assert.match(html, /name="robots" content="[^"]*noindex/i);
      assert.ok(html.includes('href="/' + other + "/" + slug + '"'), "Language switch should preserve legal route");
      assert.ok(html.includes('href="/' + locale + '/privacy"'), "Privacy link missing");
      assert.ok(html.includes('href="/' + locale + '/terms"'), "Terms link missing");
      assert.ok(html.includes("nova@phoenixnova.com.cn"), "Privacy contact missing");
      assert.ok(html.includes('aria-label="' + (locale === "zh" ? "本页目录" : "On this page") + '"'), "Legal contents navigation missing");
      assert.equal((html.match(/<h1\b/g) ?? []).length, 1, "Legal page must have exactly one h1");
      assert.ok(homeHtml.includes('href="/' + locale + "/" + slug + '"'), "Footer legal link missing: " + slug);
      if (slug === "privacy") {
        assert.ok(html.includes(locale === "zh" ? "隐私政策" : "Privacy Policy"));
        assert.ok(html.includes(locale === "zh" ? "180天" : "180 days"));
      } else {
        assert.ok(html.includes(locale === "zh" ? "网站服务条款" : "Website Terms of Service"));
        assert.ok(html.includes(locale === "zh" ? "退款" : "refunds"));
      }
    }
  }
  for (const path of ["/fr/privacy", "/fr/terms"]) {
    assert.equal((await get(path)).status, 404, "Unsupported locale must not render a legal page");
  }
});

test("separates About and Contact with bilingual routes and verified contact details", async () => {
  for (const locale of ["zh", "en"]) {
    const aboutResponse = await get(`/${locale}/about`);
    const contactResponse = await get(`/${locale}/contact`);
    assert.equal(aboutResponse.status, 200);
    assert.equal(contactResponse.status, 200);
    const about = await aboutResponse.text();
    const contact = await contactResponse.text();
    assert.match(about, new RegExp(`/${locale}/contact`));
    assert.match(contact, /nova@phoenixnova\.com\.cn/);
    assert.match(contact, /mailto:nova@phoenixnova\.com\.cn/);
    assert.match(contact, /2201/);
    assert.match(contact, /智富家办/);
    assert.doesNotMatch(about, /深圳办公地址/);
    assert.doesNotMatch(contact, /<form\b/i);
    if (locale === "zh") {
      for (const label of ["香港总部", "深圳运营", "北京代表处", "潮州代表处"]) assert.match(contact, new RegExp(label));
      assert.match(contact, /联系我们/);
    } else {
      for (const label of ["Hong Kong Headquarters", "Shenzhen Operations", "Beijing Representative Office", "Chaozhou Representative Office"]) assert.ok(contact.includes(label), label);
      assert.match(contact, /Contact Us/);
    }
  }
});

