import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createWebsiteConsultationStaffHandler } from "./staff-http.mjs";
import { createStaffSessionAuthenticator } from "./staff-session.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = "https://staff.example.invalid";
const workbench = origin + "/internal/website-consultations/workbench";
const issuer = "https://core.example.invalid";
const id = n => "01920000-0000-7000-8000-" + String(n).padStart(12, "0");
const project = id(10), snapshot = id(11), reviewId = id(12);
const materialVersion = id(13);
const portfolioVersions = [id(14), id(15)];
const approvedMaterialVersion = id(16);
const student = "stu_" + "1".repeat(32);
const title = "虚构项目顾问复核";
const evidence = "https://school.example.invalid/programme";
const tokenFor = role => (role === "reviewer" ? "r" : "a").repeat(48);
const upstream = "http://127.0.0.1:8797";
const reviewPath = "/v1/student-application-hub/students/" + student + "/projects/" + project + "/snapshots/" + snapshot;
const staffProfileReviewPath = "/internal/website-consultations/service-projects/" + project + "/student-application/students/" + student + "/projects/" + project + "/snapshots/" + snapshot + "/profile-review";
let current;
let materialDecision;
let profileDecisions = [];
let profileReviewAvailable = true;
let staffEnabled = true;

const authenticateStaff = createStaffSessionAuthenticator({
  async readStaffSession(request) {
    const role = /(?:^|;\s*)test_session=(reviewer|approver)(?:;|$)/.exec(request.headers.get("cookie") || "")?.[1];
    if (!role || !staffEnabled) return null;
    return { issuer, subject: role, profile: "STAFF", brokerAssertion: role,
      expiresAt: Date.now() + 60000, assertCurrent: async () => staffEnabled };
  },
  brokerVerifier: { async verify(subject) {
    return { aud: "phoenix-canonical-postgresql", iss: issuer, sub: subject, exp: Math.floor(Date.now() / 1000) + 60 };
  } }
});
const share = { id: snapshot, projectId: project, studentId: student, studentName: "虚构学生", profileRevision: 2 };
const handler = createWebsiteConsultationStaffHandler({
  origin, authenticateStaff, gatewayPool: { connect() { throw new Error("Lead database must stay outside the project view"); } },
  contactKey: Buffer.alloc(32, 7), studentHub: {
    upstreamOrigin: upstream,
    async resolveProjectSession(identity, projectId) {
      if (!staffEnabled || identity.issuer !== issuer || projectId !== project) return null;
      return { token: tokenFor(identity.subject), assertCurrent: async () => staffEnabled };
    },
    async fetchUpstream(url, options) {
      const parsed = new URL(url);
      assert.equal(parsed.origin, upstream);
      assert.equal(options.headers.has("cookie"), false);
      const token = options.headers.get("authorization") || "";
      const approver = token === "Bearer " + tokenFor("approver");
      assert.ok(approver || token === "Bearer " + tokenFor("reviewer"));
      if (parsed.pathname === "/v1/student-application-hub/projects/" + project + "/snapshots") {
        return Response.json({ items: [share] });
      }
      if (parsed.pathname === reviewPath) return Response.json({ ...share,
        sections: { education: [{ school: "虚构大学", program: "虚构项目" }] },
        materials: [{ versionId: materialVersion, category: "RESUME" },
          { versionId: approvedMaterialVersion, category: "TRANSCRIPT" },
          ...portfolioVersions.map(versionId => ({ versionId, category: "PORTFOLIO" }))] });
      if (parsed.pathname === reviewPath + "/profile-review") {
        if (!profileReviewAvailable) return Response.json({ error: { code: "UNAVAILABLE" } }, { status: 503 });
        if (options.method === "GET") return Response.json({ profileRevision: 2, canReview: !approver, decisions: profileDecisions });
        if (approver) return Response.json({ error: { code: "DENIED" } }, { status: 403 });
        const input = JSON.parse(Buffer.from(options.body).toString());
        assert.ok(Array.isArray(input.decisions) && input.decisions.length > 0 && input.decisions.length <= 20);
        for (const decision of input.decisions) {
          const duplicate = profileDecisions.some(existing => existing.section === decision.section &&
            existing.rowIndex === decision.rowIndex && existing.field === decision.field);
          if (duplicate) return Response.json({ error: { code: "IMMUTABLE_FIELD_DECISION" } }, { status: 409 });
          assert.equal(decision.section, "education");
          assert.equal(decision.rowIndex, 0);
          assert.ok(["school", "program"].includes(decision.field));
          if (decision.status === "VERIFIED") assert.equal(decision.evidenceVersionId, approvedMaterialVersion);
          if (decision.status === "CHANGES_REQUESTED") {
            assert.equal(decision.evidenceVersionId, null);
            assert.ok(typeof decision.note === "string" && decision.note.length > 0);
          }
          assert.ok(["VERIFIED", "CHANGES_REQUESTED"].includes(decision.status));
          profileDecisions.push({ ...decision, reviewedAt: "2026-12-03T05:00:00Z" });
        }
        return Response.json({ profileRevision: 2, canReview: true, decisions: profileDecisions }, { status: 201 });
      }
      if (parsed.pathname === reviewPath + "/materials/" + materialVersion + "/review") {
        if (options.method === "GET") return Response.json(materialDecision || {
          versionId: materialVersion, status: "SUBMITTED", note: "", reviewedAt: null, canReview: !approver
        });
        assert.ok(!approver && !materialDecision);
        const input = JSON.parse(Buffer.from(options.body).toString());
        assert.deepEqual(input, { decision: "CHANGES_REQUESTED", note: "请补充虚构实习日期" });
        materialDecision = { versionId: materialVersion, status: input.decision, note: input.note,
          reviewedAt: "2026-12-03T05:00:00Z", canReview: false };
        return Response.json(materialDecision);
      }
      if (parsed.pathname === reviewPath + "/review" && options.method === "GET") {
        return current ? Response.json(current) : Response.json({ error: { code: "NO_REVIEW" } }, { status: 404 });
      }
      if (parsed.pathname === reviewPath + "/review" && options.method === "POST") {
        const { expectedRevision, content } = JSON.parse(Buffer.from(options.body).toString());
        assert.equal(expectedRevision, 0);
        assert.deepEqual(content, { summary: "人工核验摘要", items: [{ title, sourceUrl: evidence, assessment: "已复核的方向" }] });
        current = { id: reviewId, snapshotId: snapshot, projectId: project, profileRevision: 2, revision: 1, content, status: "REVIEWED" };
        return Response.json(current, { status: 201 });
      }
      if (parsed.pathname === reviewPath + "/review/approve") {
        if (!approver) return Response.json({ error: { code: "DENIED" } }, { status: 403 });
        assert.deepEqual(JSON.parse(Buffer.from(options.body).toString()), { expectedRevision: 1, reviewId });
        current = { ...current, status: "APPROVED" };
        return Response.json(current);
      }
      if (parsed.pathname === reviewPath + "/review/exports/" + reviewId + ".pdf") {
        assert.equal(current.status, "APPROVED");
        return new Response("%PDF-1.7 synthetic private preview", { headers: { "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="application-review-' + reviewId + '.pdf"' } });
      }
      throw new Error("Unexpected synthetic path");
    }
  }
});

const settings = process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {};
const browser = await chromium.launch({ headless: true, ...settings });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.route("**/*", async route => {
    const incoming = route.request();
    if (new URL(incoming.url()).origin !== origin) return route.abort();
    const request = new Request(incoming.url(), { method: incoming.method(), headers: await incoming.allHeaders(),
      ...(incoming.postDataBuffer() ? { body: incoming.postDataBuffer() } : {}) });
    const response = await handler(request);
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()) });
  });
  const page = await context.newPage();
  const link = workbench + "?serviceProject=" + project;
  assert.equal((await page.goto(link)).status(), 401);
  async function open(role) {
    await context.addCookies([{ name: "test_session", value: role, url: origin, secure: true, httpOnly: true }]);
    assert.equal((await page.goto(link)).status(), 200);
    await page.locator("#student-hub-shares option").filter({ hasText: "虚构学生" }).waitFor({ state: "attached" });
    await page.getByLabel("已共享版本").selectOption(snapshot);
  }
  await open("reviewer");
  await page.getByRole("heading", { name: "顾问方案草稿" }).waitFor();
  await page.getByRole("heading", { name: "档案字段核验 · 共享档案版本 2" }).waitFor();
  const schoolField = page.locator('[data-profile-field-review="education-0-school"]');
  await schoolField.getByLabel("字段核验结论").selectOption("VERIFIED");
  await schoolField.getByLabel("固定材料依据（仅当前共享版本）").selectOption(approvedMaterialVersion);
  await schoolField.getByLabel("核验说明（要求补充时必填，单行不超过512字节）").fill("学校名称已由成绩单核验");
  await schoolField.getByRole("button", { name: "提交字段核验" }).click();
  await schoolField.getByText("审核状态：已核验", { exact: true }).waitFor();
  assert.ok((await schoolField.getByRole("link", { name: /查看固定材料证据/ }).getAttribute("href"))
    .endsWith("/materials/" + approvedMaterialVersion + "/download"));
  const programField = page.locator('[data-profile-field-review="education-0-program"]');
  await programField.getByLabel("字段核验结论").selectOption("CHANGES_REQUESTED");
  await programField.getByLabel("核验说明（要求补充时必填，单行不超过512字节）").fill("请补充完整项目名称");
  await programField.getByRole("button", { name: "提交字段核验" }).click();
  await programField.getByText("审核状态：需补充", { exact: true }).waitFor();
  const staleStatus = await page.evaluate(async ({ path, decision }) => {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decisions: [decision] }) });
    return response.status;
  }, { path: staffProfileReviewPath, decision: { section: "education", rowIndex: 0, field: "school", status: "VERIFIED",
    note: "学校名称已由成绩单核验", evidenceVersionId: approvedMaterialVersion } });
  assert.equal(staleStatus, 409);
  for (const [index, versionId] of portfolioVersions.entries()) {
    const file = page.getByRole("link", { name: "下载固定版本 · 作品集 " + (index + 1), exact: true });
    assert.ok((await file.getAttribute("href")).endsWith("/materials/" + versionId + "/download"));
  }
  const resume = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "下载固定版本 · 简历", exact: true }) });
  await resume.getByRole("button", { name: "读取材料审核" }).click();
  await page.getByLabel("材料审核结论").selectOption("CHANGES_REQUESTED");
  await page.getByLabel("审核说明，要求补件时必填").fill("请补充虚构实习日期");
  await page.getByRole("button", { name: "提交材料审核" }).click();
  await page.getByText("请补充虚构实习日期", { exact: true }).waitFor();
  await page.getByText("已要求补件", { exact: true }).waitFor();
  await page.getByLabel("方案摘要").fill("人工核验摘要");
  await page.getByLabel("项目名称").fill(title);
  await page.getByLabel("来源链接（HTTPS）").fill(evidence);
  await page.getByLabel("顾问核验与说明").fill("已复核的方向");
  await page.getByRole("button", { name: "提交顾问核验版本" }).click();
  await page.getByRole("heading", { name: "顾问已核验，待独立批准" }).waitFor();
  await page.getByRole("button", { name: "独立批准此版本" }).click();
  await page.getByRole("status").filter({ hasText: "当前账号或项目授权不足" }).waitFor();
  await open("approver");
  await page.getByText("当前账号仅可查看字段核验结果。", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "提交字段核验" }).count(), 0);
  await page.getByRole("button", { name: "独立批准此版本" }).click();
  await page.getByRole("heading", { name: "顾问核验并批准的完整方案" }).waitFor();
  const downloadReady = page.waitForEvent("download");
  await page.getByRole("link", { name: "导出 PDF" }).click();
  assert.equal((await downloadReady).suggestedFilename(), "application-review-" + reviewId + ".pdf");
  assert.match(await page.getByRole("link", { name: "导出 XLSX" }).getAttribute("href"), new RegExp(reviewId + "\\.xlsx$"));
  profileReviewAvailable = false;
  await open("approver");
  await page.getByText("暂时无法读取档案字段核验。", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "顾问核验并批准的完整方案" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "提交字段核验" }).count(), 0);
  staffEnabled = false;
  await page.getByRole("button", { name: "重新核对授权" }).click();
  await page.getByRole("status").filter({ hasText: "员工会话已失效" }).waitFor();
  assert.equal(await page.getByLabel("方案摘要").count(), 0);
  console.log("PASS synthetic CRM Chromium: scoped field decisions, material supplement request, adviser edit, separate approval, export and session removal");
} finally {
  await browser.close();
}
