import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

if (!process.env.PLAYWRIGHT_MODULE || !process.env.FAMILY_V3_EVIDENCE_DIR) {
  throw new Error("PLAYWRIGHT_MODULE and FAMILY_V3_EVIDENCE_DIR are required");
}
const { chromium } = await import(pathToFileURL(join(process.env.PLAYWRIGHT_MODULE, "index.mjs")).href);
const evidence = process.env.FAMILY_V3_EVIDENCE_DIR;
const port = 4493;
const origin = `http://127.0.0.1:${port}`;
const fixture = fileURLToPath(new URL("../scripts/health-preview-server.mjs", import.meta.url));
const server = spawn(process.execPath, [fixture], {
  env: { ...process.env, HEALTH_TEST_PORT: String(port) }, stdio: ["ignore", "inherit", "inherit"],
});
let browser;
try {
  await mkdir(evidence, { recursive: true });
  let ready = false;
  for (let retry = 0; retry < 90 && !ready && server.exitCode === null; retry++) {
    try {
      const response = await fetch(origin + "/zh/family-center", { signal: AbortSignal.timeout(2000) });
      ready = response.ok && (await response.text()).includes("data-family-os-v3");
    } catch {}
    if (!ready) await delay(250);
  }
  assert.equal(ready, true, "V3 review shell must boot in the built Worker without private bindings");
  browser = await chromium.launch();
  const matrix = [];
  for (const locale of ["zh", "en"]) {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 920 }, deviceScaleFactor: 1 });
      const pageErrors = [], privateRequests = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      page.on("request", request => {
        if (new URL(request.url()).pathname.startsWith("/api/")) privateRequests.push(request.url());
      });
      await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const result = await page.goto(origin + "/" + locale + "/family-center", { waitUntil: "networkidle" });
      assert.equal(result.status(), 200);
      const shell = page.locator("[data-family-os-v3]");
      await shell.waitFor();
      await page.waitForFunction(() => document.querySelector("[data-testid=brand-mark] img")?.naturalWidth > 0);
      assert.equal(await shell.locator(".fc-product strong").evaluate(text => {
        const product = text.getBoundingClientRect();
        const controls = document.querySelector(".family-os-v3-top-actions").getBoundingClientRect();
        const asset = document.querySelector(".brand-mark__asset-wrap");
        return text.scrollWidth <= text.clientWidth && product.right <= controls.left &&
          getComputedStyle(asset).backgroundColor === "rgba(0, 0, 0, 0)";
      }), true, `${locale}, ${width}: product label, brand and controls fit the header`);
      const navigation = shell.locator(width <= 760 ? ".family-os-v3-bottom" : ".family-os-v3-nav");
      const pages = locale === "zh"
        ? [["overview","总览"],["identity",width <= 760 ? "身份" : "我的身份"],["learning",width <= 760 ? "学习" : "我的学习"],
           ["services",width <= 760 ? "服务" : "我的服务"],["updates",width <= 760 ? "待办" : "通知与待办"]]
        : [["overview","Overview"],["identity",width <= 760 ? "Identity" : "My Identity"],["learning",width <= 760 ? "Learning" : "My Learning"],
           ["services",width <= 760 ? "Services" : "My Services"],["updates",width <= 760 ? "To-dos" : "Notifications & To-dos"]];
      for (const [key, label] of pages) {
        const destination = navigation.getByRole("button", { name: label, exact: true });
        await destination.click();
        await page.waitForFunction(() => document.activeElement?.id === "fc-main");
        assert.equal(await destination.getAttribute("aria-current"), "page");
        if (key === "identity") {
          const tabs = shell.locator(".family-os-v3-tabs button");
          assert.equal(await tabs.count(), 6);
          await tabs.nth(2).click();
          assert.equal(await tabs.nth(2).getAttribute("aria-pressed"), "true");
          await shell.getByRole("status").first().waitFor();
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${locale}, ${width}, ${key}`);
        if ([390,1440].includes(width)) await page.screenshot({ path: join(evidence, `${locale}-${width}-${key}.png`), fullPage: true });
      }
      await shell.getByRole("button", { name: locale === "zh" ? "账户与授权" : "Account & consent", exact: true }).first().click();
      await shell.getByRole("button", { name: locale === "zh" ? "查看家庭成员" : "View household members", exact: true }).click();
      await shell.getByRole("heading", { level: 1, name: locale === "zh" ? "我的家人" : "My Family" }).waitFor();
      assert.deepEqual(privateRequests, [], "review-only pages must not call private APIs");
      assert.deepEqual(pageErrors, []);
      matrix.push({ locale, width, pages: pages.length + 2 });
      await page.close();
    }
  }
  const serverEntry = await readFile(new URL("../dist/server/index.js", import.meta.url));
  const workerEntrySha256 = createHash("sha256").update(serverEntry).digest("hex");
  await writeFile(join(evidence, "report.json"), JSON.stringify({
    scope: "review-only built Worker", sha: process.env.FAMILY_V3_SOURCE_SHA, workerEntrySha256, matrix,
  }, null, 2));
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
