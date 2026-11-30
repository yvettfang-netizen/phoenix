/** Synthetic browser QA for the Health family planning page.
 * Set PLAYWRIGHT_MODULE to an installed playwright module directory when it is not local.
 * Start scripts/health-preview-server.mjs separately. HEALTH_COMPASS_PREVIEW remains off by default.
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE, "index.mjs")).href
  : "playwright");
const origin = process.env.HEALTH_ORIGIN || "http://127.0.0.1:4387";
const out = resolve(process.env.HEALTH_EVIDENCE_DIR || "outputs/health-family");
const expectedEnabled = process.env.HEALTH_EXPECT_ENABLED === "1";

const source = readFileSync(new URL("../lib/health-compass.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { dimensions } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.env.HEALTH_BROWSER_PATH ? { executablePath: process.env.HEALTH_BROWSER_PATH } : {}),
});
const results = [];
const passed = name => results.push({ name, status: "PASS" });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));

const pathFor = (locale, suffix = "") => `${origin}/${locale}/health/family${suffix}`;
const routeFor = locale => `/${locale}/compass/health`;

try {
  for (const locale of ["zh", "en"]) {
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(pathFor(locale), { waitUntil: "networkidle" });
      assert.equal(await page.locator("[data-health-family]").count(), 1);
      assert.equal(await page.locator("h1").count(), 1);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
        `${locale}/${width} horizontal overflow`,
      );

      const brand = await page.locator("header .brand-mark").boundingBox();
      const actions = await page.locator("header .header-actions").boundingBox();
      assert.ok(brand && actions, `${locale}/${width} shared header controls missing`);
      assert.ok(brand.x + brand.width <= actions.x + 1, `${locale}/${width} header overlap`);

      const bodyText = await page.locator("body").innerText();
      const origin = page.getByTestId("family-brand-origin");
      assert.equal(await origin.count(), 1, `${locale}/${width}: APEC origin context missing`);
      const originText = await origin.innerText();
      assert.match(originText, /APEC|深圳2026/);
      assert.match(originText, /2026/);
      assert.match(originText, locale === "zh" ? /无关|不.*官方/ : /not affiliated|independent/i);
      assert.ok(await origin.locator('a[href="https://www.szns.gov.cn/english/apec2026shenzhen/"]').count());
      assert.equal(await origin.locator("img,form,input").count(), 0, `${locale}/${width}: APEC origin must not collect data`);
      for (const dimension of dimensions) {
        const title = dimension.title[locale === "zh" ? 0 : 1];
        assert.ok(bodyText.includes(title), `${locale}/${width}: missing ${title}`);
      }

      const assessmentLinks = page.locator('a[href$="/compass/health"]');
      if (expectedEnabled) {
        assert.equal(await page.getByTestId("family-hero-assessment").count(), 1);
        assert.equal(await page.getByTestId("family-assessment").count(), 1);
        assert.equal(await page.getByTestId("family-hero-assessment-closed").count(), 0);
        assert.equal(await page.getByTestId("family-assessment-closed").count(), 0);
        assert.equal(await assessmentLinks.count(), 2);
        assert.deepEqual(
          await assessmentLinks.evaluateAll(links => links.map(link => new URL(link.href).pathname)),
          [routeFor(locale), routeFor(locale)],
        );
      } else {
        assert.equal(await page.getByTestId("family-hero-assessment-closed").count(), 1);
        assert.equal(await page.getByTestId("family-assessment-closed").count(), 1);
        assert.equal(await assessmentLinks.count(), 0);
      }

      const medicalLinks = page.locator(`a[href^="/${locale}/health#"]`);
      const medicalHrefs = await medicalLinks.evaluateAll(links => links.map(link => link.getAttribute("href")));
      assert.ok(medicalHrefs.includes(`/${locale}/health#services`), `${locale}: services bridge missing`);
      assert.ok(medicalHrefs.includes(`/${locale}/health#consultation`), `${locale}: consultation bridge missing`);
      assert.ok(medicalHrefs.every(href => href && !href.includes("?")), `${locale}: medical link carries query`);

      if ([390, 768, 1440].includes(width)) {
        await page.locator("footer").scrollIntoViewIfNeeded();
        await page.locator("footer img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: resolve(out, `health-family-${locale}-${width}.png`), fullPage: true });
      }
      passed(`${locale} family page ${width}px: six directions, gate state and responsive header`);
    }

    await page.goto(pathFor(locale), { waitUntil: "networkidle" });
    assert.equal(await page.locator("#family-consultation").count(), 1);
    await page.locator("#family-consultation").scrollIntoViewIfNeeded();
    await page.locator("footer").scrollIntoViewIfNeeded();
    await page.locator("footer img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => scrollTo(0, 0));
    const requests = [];
    const localOrigin = new URL(page.url()).origin;
    page.on("request", request => {
      const url = new URL(request.url());
      // Same-origin Next.js RSC navigation prefetches are not consultation submissions.
      const legalPrefetch = url.origin === localOrigin && request.method() === "GET" &&
        ["/zh/privacy", "/zh/terms", "/en/privacy", "/en/terms", "/zh/contact", "/en/contact"].includes(url.pathname) && url.searchParams.has("_rsc");
      if (!legalPrefetch) requests.push({ url: request.url(), method: request.method() });
    });
    await page.locator("#health-service").selectOption({ index: 1 });
    await page.locator('#family-consultation button[type="submit"]').click();
    const status = await page.getByTestId("health-consultation-status").innerText();
    assert.match(status, locale === "zh" ? /尚未发送咨询/ : /No enquiry has been sent/);
    assert.equal(requests.length, 0, `${locale} family consultation must not send requests: ${JSON.stringify(requests)}`);
    assert.deepEqual(
      await page.evaluate(() => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        cookies: document.cookie,
      })),
      { local: [], session: [], cookies: "" },
      `${locale} family consultation must not write browser storage`,
    );
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.locator("#health-service").inputValue(), "");
    assert.equal((await page.getByTestId("health-consultation-status").innerText()).trim(), "");
    passed(`${locale} family consultation is a local demo and refresh resets it`);

    const otherLocale = locale === "zh" ? "en" : "zh";
    assert.equal(await page.locator("a.locale-switch").getAttribute("href"), `/${otherLocale}/health/family`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(pathFor(locale), { waitUntil: "networkidle" });
    await page.locator(".mobile-menu summary").click();
    await page.locator(".mobile-menu .mobile-locale").click();
    await page.waitForURL(`**/${otherLocale}/health/family`);
    passed(`${locale} locale switch preserves the Health family route`);
  }

  for (const locale of ["zh", "en"]) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${origin}/${locale}/health`, { waitUntil: "networkidle" });
    // Founder V3.0 exposes six independent homepage journeys. Family
    // questionnaire tests above stay unchanged; partners remain a separate
    // controlled section and do not receive a fake login route.
    const goals = page.locator('section[aria-labelledby="health-entry-title"]');
    assert.equal(await goals.count(), 1);
    assert.equal(await goals.locator("article").count(), 6, "Exactly six starting cards");
    const expectedEntryHrefs = locale === "zh"
      ? ["/zh/health/family", "/zh/health/foreign-patients-china", "/zh/health/overseas-chinese-returning", "/zh/health/shenzhen-international-medical", "/zh/health/hong-kong-greater-bay-area", "/zh/health/international-insurance-claims"]
      : ["/en/health/family", "/en/health/international-patients-china", "/en/health/overseas-chinese-returning", "/en/health/shenzhen-international-medical", "/en/health/hong-kong-greater-bay-area", "/en/health/international-insurance-claims"];
    assert.deepEqual(await goals.locator("article a").evaluateAll(links => links.map(link => link.getAttribute("href"))), expectedEntryHrefs, `${locale}: six starting cards must retain their independent routes`);
    assert.equal(await goals.locator('a[href="#partners"]').count(), 0, "Partner introduction must stay separate from starting cards");
    const goalText = await goals.innerText();
    if (locale === "zh") {
      assert.match(goalText, /家庭健康规划/);
      for (const label of ["外国人来中国就医", "海外华人回国就医", "深圳国际化私立医疗", "香港与大湾区跨境医疗", "国际医疗保险与理赔协助"]) assert.match(goalText, new RegExp(label));
    } else {
      assert.match(goalText, /Family health planning/i);
      for (const label of ["International patients in China", "Overseas Chinese returning for care", "International private care in Shenzhen", "Hong Kong and Greater Bay Area care", "International medical insurance and claims"]) assert.match(goalText, new RegExp(label, "i"));
    }
    passed(`${locale} Health homepage exposes six independent journeys and a separate controlled partner introduction`);
  }

  assert.deepEqual(errors, [], "No browser runtime errors");
  passed("No browser runtime errors");
} catch (error) {
  results.push({ name: String(error), status: "FAIL" });
  await page.screenshot({ path: resolve(out, "failure.png"), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(out, "browser-results.json"), JSON.stringify({
    scope: "health-family-browser",
    origin,
    expectedEnabled,
    results,
  }, null, 2));
  await browser.close();
  console.log(JSON.stringify(results));
}
