import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

/*
 * This is a frontend contract rehearsal only. The Hub APIs are intercepted on
 * the page's own origin and return a completely synthetic student. It must not
 * be reported as PostgreSQL, Family OS authorization, or production evidence.
 */
const modulePath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = modulePath
  ? await import(pathToFileURL(resolve(modulePath, "index.mjs")).href)
  : await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));
let origin = process.env.STUDENT_HUB_ORIGIN ? new URL(process.env.STUDENT_HUB_ORIGIN).origin : null;
let viteServer;
const evidenceDir = resolve(process.env.STUDENT_HUB_EVIDENCE_DIR || "outputs/student-application-hub-browser");
const studentId = "stu_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const secondaryStudentId = "stu_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const projectId = "019d6e6a-5b4c-7a00-8000-000000000010";
const secondaryProjectId = "019d6e6a-5b4c-7a00-8000-000000000013";
const projectCursor = "019d6e6a-5b4c-7a00-8000-000000000014";
const extraProjectId = "019d6e6a-5b4c-7a00-8000-000000000015";
const reviewId = "019d6e6a-5b4c-7a00-8000-000000000001";
const snapshotId = "019d6e6a-5b4c-7a00-8000-000000000011";
const applicationId = "019d6e6a-5b4c-7a00-8000-000000000012";
const categories = [
  ["RESUME", "简历", "Resume"],
  ["TRANSCRIPT", "成绩单", "Transcript"],
  ["LANGUAGE", "语言成绩", "Language results"],
  ["ENROLLMENT", "在读证明", "Enrollment proof"],
  ["GRADUATION", "毕业证", "Graduation certificate"],
  ["DEGREE", "学位证", "Degree certificate"],
  ["SUPPLEMENTAL", "补充材料", "Supplementary materials"],
];
const configuredExtraCategories = [
  ["RECOMMENDATION", "推荐信", "Recommendation letter"],
  ["PERSONAL_STATEMENT", "个人陈述", "Personal statement"],
  ["CERTIFICATE", "证书材料", "Certificate"],
  ["PORTFOLIO", "作品集", "Portfolio"],
];
const student = { studentId, name: "林晓彤（虚构）", revision: 3 };
const secondaryStudent = { studentId: secondaryStudentId, name: "周明远（虚构）", revision: 1 };
const profile = {
  studentId,
  revision: 3,
  entryMode: "RESUME_FIRST",
  source: "SELF_REPORTED",
  review: "UNVERIFIED",
  updatedAt: "2026-01-01T00:00:00.000Z",
  sections: {
    education: [{ school: "虚构大学", level: "本科", program: "计算机科学", qualification: "学士" },
      { school: "Synthetic earlier school", level: "SECONDARY", end: "2021-06" }],
    scores: [{ subject: "GPA", score: "3.72", scale: "4" }],
    languages: [{ exam: "IELTS", score: "7.0", scale: "9" }],
    experiences: [{ title: "研究助理", organization: "虚构实验室", description: "仅用于界面合同演练" }],
  },
};
const state = {
  profile: structuredClone(profile),
  materials: [],
  fieldReview: null,
  snapshots: [],
  checklistRequests: 0,
  materialWrites: 0,
};
const requests = [];
const contractErrors = [];
const unexpectedHubRequests = [];
let darkRoute;

function resetFixture() {
  state.profile = structuredClone(profile);
  state.materials = [];
  state.fieldReview = null;
  state.snapshots = [];
  state.checklistRequests = 0;
  state.materialWrites = 0;
}

const jsonResponse = (body, status = 200) => ({
  status,
  contentType: "application/json; charset=utf-8",
  headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  body: JSON.stringify(body),
});

function record(request, path, extra = {}) {
  requests.push({ method: request.method(), path, ...extra });
}

function checklist() {
  return {
    configured: true,
    schoolStatus: "ENROLLED",
    items: [...categories, ...configuredExtraCategories].map(([category]) => ({
      category,
      required: true,
      status: state.materials.some(item => item.category === category) ? "AWAITING_REVIEW" : "MISSING",
    })),
  };
}

function fieldReview() {
  return {
    profileRevision: state.profile.revision,
    sections: state.profile.sections,
    review: state.fieldReview,
    parserStatus: "NEEDS_CONFIRMATION",
    candidates: [{
      field: "institution",
      value: "虚构大学",
      location: "page:1",
      snippet: "School: 虚构大学",
      confidence: "NEEDS_CONFIRMATION",
      evidenceIndex: 0,
      target: { section: "education", property: "school" },
      conflictingEvidence: false,
    }],
  };
}

async function handleHubRoute(route) {
  const request = route.request();
  const url = new URL(request.url());
  if (!url.pathname.startsWith("/api/student-application-hub/")) return false;
  record(request, url.pathname);
  const studentMatch = /^\/api\/student-application-hub\/students\/(stu_[a-f0-9]{32})(?:\/.*)?$/i.exec(url.pathname);
  const targetStudentId = studentMatch?.[1] || "";
  const base = targetStudentId ? `/api/student-application-hub/students/${targetStudentId}` : "";
  const primaryStudent = targetStudentId === studentId;
  try {
    if (url.pathname === "/api/student-application-hub/students" && request.method() === "GET") {
      await route.fulfill(jsonResponse([student, secondaryStudent]));
      return true;
    }
    if (url.pathname === `${base}/profile` && request.method() === "GET") {
      await route.fulfill(jsonResponse(primaryStudent ? state.profile : {
        studentId: secondaryStudentId,
        revision: 1,
        entryMode: "RESUME_FIRST",
        source: "SELF_REPORTED",
        review: "UNVERIFIED",
        sections: { education: [{ school: "另一所虚构大学", level: "本科" }] },
      }));
      return true;
    }
    if (request.method() === "GET" && url.pathname === `${base}/profile/revisions`) {
      await route.fulfill(jsonResponse({ items: [{ revision: state.profile.revision, entryMode: state.profile.entryMode,
        source: state.profile.source, review: state.profile.review, updatedAt: state.profile.updatedAt }], nextBefore: 3 }));
      return true;
    }
    if (request.method() === "GET" && url.pathname === `${base}/profile/revisions/3`) {
      await route.fulfill(jsonResponse({ items: [{ revision: 2, entryMode: "GUIDED", source: "SELF_REPORTED",
        review: "UNVERIFIED", updatedAt: "2025-12-20T00:00:00.000Z" }], nextBefore: null }));
      return true;
    }
    if (request.method() === "GET" && url.pathname === `${base}/applications`) {
      await route.fulfill(jsonResponse({ items: primaryStudent ? [{ id: applicationId, institution: "Synthetic institution", program: "Synthetic application programme",
        cycle: "2030 intake", status: "SUBMITTED", updatedAt: "2026-01-01T00:00:00.000Z",
         events: [{ status: "READY", changedAt: "2025-12-30T00:00:00.000Z" }] }] : [], nextBefore: null }));
      return true;
    }
    if (url.pathname === `${base}/profile` && request.method() === "PUT") {
      const body = JSON.parse(request.postData() || "null");
      assert.deepEqual(Object.keys(body || {}).sort(), ["entryMode", "expectedRevision", "sections"]);
      assert.equal(body.expectedRevision, state.profile.revision);
      assert.ok(body.entryMode === "RESUME_FIRST" || body.entryMode === "GUIDED");
      assert.equal(typeof body.sections, "object");
      state.profile = {
        ...state.profile,
        revision: state.profile.revision + 1,
        entryMode: body.entryMode,
        sections: body.sections,
        source: "SELF_REPORTED",
      };
      await route.fulfill(jsonResponse(state.profile));
      return true;
    }
    if (url.pathname === `${base}/materials` && request.method() === "GET") {
      await route.fulfill(jsonResponse(primaryStudent ? state.materials : []));
      return true;
    }
    const creatingMaterial = url.pathname === `${base}/materials` && request.method() === "POST";
    const replacementDocument = request.method() === "PUT" && url.pathname.startsWith(`${base}/materials/`)
      ? url.pathname.slice(`${base}/materials/`.length) : null;
    if (creatingMaterial || replacementDocument) {
      assert.match(request.headers()["content-type"] || "", /^multipart\/form-data/i);
      const payload = request.postData() || "";
      const category = /name="category"\r?\n\r?\n([A-Z_]+)/.exec(payload)?.[1];
      assert.ok([...categories, ...configuredExtraCategories].some(item => item[0] === category), "multipart category must be configured in the Hub");
      assert.match(payload, /name="file"/, "multipart upload must include the original file part");
      assert.match(payload, /%PDF-1\.7 synthetic Student Application Hub fixture/, "multipart upload must carry the synthetic file bytes");
      const existing = replacementDocument && state.materials.find(item => item.documentId === replacementDocument);
      if (replacementDocument) {
        assert.equal(existing?.category, category);
        assert.equal(Number(/name="revision"\r?\n\r?\n([0-9]+)/.exec(payload)?.[1]), existing.revision);
      }
      const ordinal = ++state.materialWrites;
      const suffix = String(ordinal).padStart(3, "0");
      const material = {
        documentId: existing?.documentId || "019d6e6a-5b4c-7" + suffix + "-8000-000000000" + suffix,
        versionId: "019d6e6a-5b4c-7" + suffix + "-8000-000000001" + suffix,
        revision: (existing?.revision || 0) + 1,
        category,
        sizeBytes: 64,
        sha256: `${String(ordinal).padStart(2, "0")}${"b".repeat(62)}`,
        mimeType: "application/pdf",
        parserStatus: "NEEDS_CONFIRMATION",
        createdAt: "2026-01-01T00:00:00.000Z",
      };
      state.materials = existing
        ? state.materials.map(item => item.documentId === existing.documentId ? material : item)
        : [...state.materials, material];
      await route.fulfill(jsonResponse(material, creatingMaterial ? 201 : 200));
      return true;
    }
    const fieldPath = new RegExp(`^${base}/materials/([^/]+)/versions/([^/]+)/field-review$`);
    const fieldMatch = fieldPath.exec(url.pathname);
    if (fieldMatch && request.method() === "GET") {
      assert.ok(state.materials.some(item => item.documentId === fieldMatch[1] && item.versionId === fieldMatch[2]));
      state.fieldReview = state.fieldReview || { id: null, status: "NEEDS_CONFIRMATION" };
      await route.fulfill(jsonResponse(fieldReview()));
      return true;
    }
    if (fieldMatch && request.method() === "POST") {
      const body = JSON.parse(request.postData() || "null");
      assert.deepEqual(Object.keys(body || {}).sort(), ["decisions", "expectedProfileRevision", "expectedReviewId"]);
      assert.equal(body.expectedProfileRevision, state.profile.revision);
      assert.ok(Array.isArray(body.decisions));
      state.fieldReview = { id: reviewId, status: "FAMILY_CONFIRMED" };
      state.profile = { ...state.profile, revision: state.profile.revision + 1, source: "MATERIAL_CONFIRMED" };
      const result = fieldReview();
      assert.equal(typeof result.profileRevision, "number");
      assert.equal(typeof result.sections, "object");
      await route.fulfill(jsonResponse(result));
      return true;
    }
    const checklistPath = new RegExp(`^${base}/projects/(${projectId}|${secondaryProjectId})/checklist/(ENROLLED|GRADUATED|UNDETERMINED)$`, "i");
    const checklistMatch = checklistPath.exec(url.pathname);
    if (checklistMatch && request.method() === "GET") {
      state.checklistRequests++;
      const value = primaryStudent ? checklist() : { configured: false, schoolStatus: checklistMatch[2].toUpperCase(), items: [] };
      await route.fulfill(jsonResponse({ ...value, schoolStatus: checklistMatch[2].toUpperCase() }));
      return true;
    }
    const shares = `${base}/projects/${primaryStudent ? projectId : secondaryProjectId}/snapshots`;
    if (url.pathname === shares && request.method() === "GET") {
      await route.fulfill(jsonResponse({ items: primaryStudent ? state.snapshots : [] }));
      return true;
    }
    if (url.pathname === shares && request.method() === "POST") {
      const body = JSON.parse(request.postData() || "null");
      const resume = state.materials.find(material => material.category === "RESUME");
      const certificate = state.materials.find(material => material.category === "CERTIFICATE");
      assert.deepEqual(body, { profileRevision: state.profile.revision, versionIds: [resume.versionId, certificate.versionId] });
      const saved = { id: snapshotId, studentId, projectId, profileRevision: state.profile.revision,
        materials: [resume, certificate].map(({ versionId, category, sha256 }) => ({ versionId, category, sha256 })) };
      state.snapshots = [saved];
      await route.fulfill(jsonResponse(saved, 201));
      return true;
    }
    if (request.method() === "GET" && url.pathname === `${shares}/${snapshotId}`) {
      await route.fulfill(jsonResponse(state.snapshots[0]));
      return true;
    }
    if (request.method() === "GET" && url.pathname === `${shares}/${snapshotId}/review`) {
      await route.fulfill(jsonResponse({ error: { code: "NO_APPROVED_REVIEW" } }, 404));
      return true;
    }
    if (request.method() === "GET" && url.pathname === `${shares}/${snapshotId}/profile-review`) {
      const selected = state.snapshots[0];
      const certificate = selected?.materials.find(material => material.category === "CERTIFICATE");
      if (!certificate) {
        await route.fulfill(jsonResponse({ error: { code: "SYNTHETIC_SCOPE_LOST" } }, 403));
        return true;
      }
      const reviewedAt = "2026-01-01T00:00:00.000Z";
      await route.fulfill(jsonResponse({ profileRevision: selected.profileRevision, canReview: false, decisions: [
        { section: "education", rowIndex: 0, field: "school", status: "VERIFIED",
          note: "Synthetic school field verified against the approved certificate", evidenceVersionId: certificate.versionId, reviewedAt },
        { section: "education", rowIndex: 0, field: "level", status: "CHANGES_REQUESTED",
          note: "Synthetic request to update the programme level", evidenceVersionId: null, reviewedAt },
      ] }));
      return true;
    }
    if (request.method() === "DELETE" && url.pathname === `${shares}/${snapshotId}`) {
      state.snapshots = [];
      await route.fulfill(jsonResponse({ revoked: true }));
      return true;
    }
    const resume = state.materials.find(material => material.category === "RESUME");
    if (resume && request.method() === "GET" && url.pathname === `${shares}/${snapshotId}/materials/${resume.versionId}/review`) {
      await route.fulfill(jsonResponse({ versionId: resume.versionId, status: "CHANGES_REQUESTED", note: "Synthetic request to supplement dates",
        reviewedAt: "2026-01-01T00:00:00.000Z", canReview: false }));
      return true;
    }
    unexpectedHubRequests.push({ method: request.method(), path: url.pathname });
    await route.fulfill(jsonResponse({ error: "UNEXPECTED_SYNTHETIC_HUB_ROUTE" }, 404));
    return true;
  } catch (error) {
    contractErrors.push(`${request.method()} ${url.pathname}: ${error instanceof Error ? error.message : String(error)}`);
    await route.fulfill(jsonResponse({ error: "SYNTHETIC_CONTRACT_FAILURE" }, 500));
    return true;
  }
}

async function handleServiceProjectRoute(route) {
  const request = route.request();
  const url = new URL(request.url());
  const match = /^\/api\/student-application-hub\/students\/(stu_[a-f0-9]{32})\/projects(?:\/before\/([0-9a-f-]+))?$/i.exec(url.pathname);
  if (!match || request.method() !== "GET") return false;
  const targetStudentId = match[1];
  const before = match[2] || null;
  record(request, url.pathname, { synthetic: true, studentId: targetStudentId });
  if (targetStudentId === secondaryStudentId) {
    await route.fulfill(jsonResponse({ items: [{
      id: secondaryProjectId,
      domain: "EDUCATION",
      title: "另一项虚构教育项目",
      status: "ACTIVE",
    }], nextBefore: null }));
    return true;
  }
  if (before === projectCursor) {
    await route.fulfill(jsonResponse({ items: [{
      id: extraProjectId,
      domain: "EDUCATION",
      title: "第二项虚构教育项目",
      status: "ACTIVE",
    }], nextBefore: null }));
    return true;
  }
  await route.fulfill(jsonResponse({ items: [{
    id: projectId,
    domain: "EDUCATION",
    title: "虚构教育项目",
    status: "ACTIVE",
  }], nextBefore: projectCursor }));
  return true;
}

async function assertVisibleText(locator, text, message) {
  const candidate = locator.getByText(text, { exact: false }).first();
  await candidate.waitFor({ state: "visible" });
  assert.ok((await candidate.textContent())?.includes(text), message);
}

async function exerciseLocale(page, locale, evidenceDir) {
  resetFixture();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const target = viteServer
    ? `${origin}/__student-application-hub-browser?locale=${locale}`
    : `${origin}/${locale}/family-center/student-application`;
  await page.goto(target, { waitUntil: "domcontentloaded" });
  const hub = page.getByTestId("student-application-hub");
  await hub.waitFor({ state: "visible" });
  const studentSelector = hub.getByTestId("student-selector");
  await studentSelector.waitFor({ state: "visible" });
  await page.waitForFunction(() => Boolean(document.querySelector("#student-selector")?.value));
  await page.waitForFunction(() => document.querySelector("#student-selector")?.disabled === false);
  assert.ok(requests.some(item => item.method === "GET" && item.path === "/api/student-application-hub/students"), `${locale}: student list was read`);

  assert.equal(await studentSelector.count(), 1, `${locale}: authorized student selector exists`);
  assert.equal(await studentSelector.locator("option").count(), 2, `${locale}: selector exposes only the two synthetic authorized students`);
  assert.equal(await studentSelector.inputValue(), studentId, `${locale}: fixture student is selected`);
  assert.ok((await studentSelector.locator("option:checked").textContent())?.includes(student.name), `${locale}: student label is bound to selector`);

  const secondaryProjects = page.waitForRequest(request => request.method() === "GET"
    && new URL(request.url()).pathname === `/api/student-application-hub/students/${secondaryStudentId}/projects`);
  await studentSelector.selectOption(secondaryStudentId);
  await secondaryProjects;
  await page.waitForFunction((id) => document.querySelector('[data-testid="project-selector"]')?.value === id, secondaryProjectId);
  assert.ok((await hub.getByTestId("project-selector").locator("option:checked").textContent())?.includes("另一项虚构教育项目"),
    `${locale}: project lookup and selection are bound to the newly selected student`);
  await page.waitForFunction(() => document.querySelector("#student-selector")?.disabled === false);
  const primaryProjects = page.waitForRequest(request => request.method() === "GET"
    && new URL(request.url()).pathname === `/api/student-application-hub/students/${studentId}/projects`);
  await studentSelector.selectOption(studentId);
  await primaryProjects;
  await page.waitForFunction((id) => document.querySelector('[data-testid="project-selector"]')?.value === id, projectId);
  assert.ok((await hub.getByTestId("project-selector").locator("option:checked").textContent())?.includes("虚构教育项目"),
    `${locale}: switching back does not retain the other student's project`);

  const resumeFirst = hub.getByTestId("resume-first");
  await resumeFirst.waitFor({ state: "visible" });
  assert.equal(await resumeFirst.getAttribute("aria-pressed"), "true", `${locale}: resume-first is the compact default`);
  assert.equal(await hub.getByTestId("guided-editor").count(), 0, `${locale}: long form is collapsed by default`);
  await hub.getByTestId("guided-entry").click();
  const guidedEditor = hub.getByTestId("guided-editor");
  await guidedEditor.waitFor({ state: "visible" });
  const profileField = guidedEditor.locator("input, textarea").first();
  assert.equal(await profileField.count(), 1, `${locale}: guided mode exposes editable profile fields`);
  await profileField.fill(`${locale}-synthetic-update`);
  const school = locale === "zh" ? "学校" : "School";
  await guidedEditor.getByTestId("guided-row-education-1").getByLabel(school, { exact: true }).fill("Synthetic earlier school updated");
  await guidedEditor.getByTestId("guided-add-education").click();
  await guidedEditor.getByTestId("guided-row-education-2").getByLabel(school, { exact: true }).fill("Synthetic newer school");
  await guidedEditor.getByTestId("guided-add-education").click();
  await guidedEditor.getByTestId("guided-row-education-3").getByLabel(school, { exact: true }).fill("Synthetic item to remove");
  await guidedEditor.getByTestId("guided-remove-education-3").click();
  const save = hub.getByRole("button", { name: /保存档案版本|Save profile revision/ }).first();
  assert.equal(await save.count(), 1, `${locale}: profile save control exists`);
  const profilePut = page.waitForRequest(request => request.method() === "PUT" && new URL(request.url()).pathname === `/api/student-application-hub/students/${studentId}/profile`);
  await save.click();
  await profilePut;
  await hub.getByRole("status").filter({ hasText: /档案已保存|Profile saved/ }).waitFor({ state: "visible" });
  assert.deepEqual(state.profile.sections.education.map(item => item.school),
    [`${locale}-synthetic-update`, "Synthetic earlier school updated", "Synthetic newer school"]);
  assert.equal(state.profile.sections.education[1].end, "2021-06");
  await hub.getByTestId("profile-history-toggle").click();
  const versions = hub.getByTestId("profile-history");
  await versions.getByRole("button", { name: /加载更早版本|Load older versions/ }).click();
  await versions.getByText(locale === "zh" ? "版本 2" : "Version 2", { exact: true }).waitFor();
  const applications = hub.getByTestId("student-hub-applications");
  await applications.getByRole("button", { name: /查看申请记录|View application history/ }).click();
  await applications.getByText("Synthetic application programme", { exact: true }).waitFor();
  await applications.getByText(locale === "zh" ? /已递交/ : /Submitted/).first().waitFor();

  const schoolStatus = hub.getByTestId("school-status");
  assert.equal(await schoolStatus.count(), 1, `${locale}: study-status selector exists`);
  const statusLabels = await schoolStatus.locator("option").allTextContents();
  assert.ok(statusLabels.some((label) => label.includes(locale === "zh" ? "尚未确定" : "Not yet determined")), `${locale}: status uses student-facing language`);
  assert.equal(statusLabels.join(" ").includes("UNDETERMINED"), false, `${locale}: internal status code is not exposed`);
  await schoolStatus.selectOption("ENROLLED");
  await hub.getByTestId("material-card-enrollment").waitFor({ state: "visible" });
  await hub.getByTestId("material-card-graduation").waitFor({ state: "detached" });
  await schoolStatus.selectOption("GRADUATED");
  await hub.getByTestId("material-card-graduation").waitFor({ state: "visible" });
  await hub.getByTestId("material-card-enrollment").waitFor({ state: "detached" });
  await schoolStatus.selectOption("UNDETERMINED");
  await hub.getByTestId("material-card-enrollment").waitFor({ state: "visible" });
  await hub.getByTestId("material-card-graduation").waitFor({ state: "visible" });

  for (const [category] of categories) {
    const card = hub.getByTestId(`material-card-${category.toLowerCase()}`);
    assert.equal(await card.count(), 1, `${locale}: independent ${category} card exists`);
    const file = card.locator('input[type="file"]').first();
    assert.equal(await file.count(), 1, `${locale}: ${category} has its own file input`);
    const upload = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === `/api/student-application-hub/students/${studentId}/materials`);
    await file.setInputFiles({
      name: `synthetic-${category.toLowerCase()}.pdf`,
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7 synthetic Student Application Hub fixture\\n", "utf8"),
    });
    await upload;
  }

  const checklistPanel = hub.getByTestId("project-checklist");
  await checklistPanel.waitFor({ state: "visible" });
  const selectedProjectLabel = await hub.getByTestId("project-selector").locator("option:checked").textContent();
  assert.ok(selectedProjectLabel.includes("虚构教育项目"),
    `${locale}: the authorized project title is localized and comes from the student-bound response`);
  assert.ok(selectedProjectLabel.includes(locale === "zh" ? "进行中" : "Active"),
    `${locale}: the project status is localized`);
  assert.equal(selectedProjectLabel.includes("MATERIALS"), false,
    `${locale}: the formal project response is accepted without an internal stage field`);
  const loadMoreProjects = hub.getByTestId("load-more-projects");
  await loadMoreProjects.waitFor({ state: "visible" });
  const nextProjectRequest = page.waitForRequest(request => request.method() === "GET"
    && new URL(request.url()).pathname === `/api/student-application-hub/students/${studentId}/projects/before/${projectCursor}`);
  await loadMoreProjects.click();
  await nextProjectRequest;
  await hub.getByTestId("project-selector").locator(`option[value="${extraProjectId}"]`).waitFor({ state: "attached" });
  assert.equal(await hub.getByTestId("project-selector").inputValue(), projectId,
    `${locale}: loading a later page preserves the selected project`);
  assert.ok(await checklistPanel.locator(".student-hub-checklist-item").count() >= categories.length, `${locale}: checklist covers all seven materials`);
  assert.ok(state.checklistRequests > 0, `${locale}: project-scoped checklist was requested`);

  for (const [category, zh, en] of configuredExtraCategories) {
    const card = hub.getByTestId("material-card-" + category.toLowerCase().replaceAll("_", "-"));
    await card.waitFor({ state: "visible" });
    const upload = page.waitForRequest(request => request.method() === "POST"
      && new URL(request.url()).pathname === "/api/student-application-hub/students/" + studentId + "/materials");
    await card.locator('input[type="file"]').first().setInputFiles({
      name: "synthetic-" + category.toLowerCase() + ".pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7 synthetic Student Application Hub fixture\n", "utf8"),
    });
    await upload;
    assert.ok((await card.textContent()).includes(locale === "zh" ? zh : en),
      locale + ": configured " + category + " label is localized");
  }
  const recommendationCard = hub.getByTestId("material-card-recommendation");
  const secondRecommendationUpload = page.waitForRequest(request => request.method() === "POST"
    && new URL(request.url()).pathname === "/api/student-application-hub/students/" + studentId + "/materials");
  await recommendationCard.locator('input[type="file"]').first().setInputFiles({
    name: "synthetic-recommendation-second.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 synthetic Student Application Hub fixture\n", "utf8"),
  });
  await secondRecommendationUpload;
  await hub.getByTestId("material-card-recommendation-2").waitFor({ state: "visible" });
  assert.equal(await hub.locator('[data-testid^="material-card-recommendation-"]').count(), 2,
    locale + ": multiple recommendation originals remain independently visible");
  const recommendationDocs = state.materials.filter(item => item.category === "RECOMMENDATION");
  const targetCard = hub.getByTestId("material-card-recommendation-1");
  const firstVersionPath = await targetCard.getByRole("link", { name: locale === "zh" ? "下载" : "Download" }).getAttribute("href");
  const targetedOriginal = recommendationDocs.find(item => firstVersionPath.includes(item.versionId));
  assert.ok(targetedOriginal, locale + ": selected recommendation identifies an exact original");
  const sibling = recommendationDocs.find(item => item.documentId !== targetedOriginal.documentId);
  const replacement = page.waitForResponse(response => response.status() === 200 && response.request().method() === "PUT"
    && new URL(response.url()).pathname.endsWith("/materials/" + targetedOriginal.documentId));
  await targetCard.locator('input[type="file"]').setInputFiles({
    name: "synthetic-recommendation-replacement.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 synthetic Student Application Hub fixture replacement\n", "utf8"),
  });
  const replaced = await (await replacement).json();
  await assertVisibleText(targetCard, "v2", locale + ": only selected original shows the replacement revision");
  assert.notEqual(replaced.versionId, targetedOriginal.versionId);
  assert.deepEqual(state.materials.find(item => item.documentId === sibling.documentId), sibling);

  const resumeCard = hub.getByTestId("material-card-resume");
  const reviewOpen = resumeCard.getByRole("button", { name: /核对字段|Review fields/ }).first();
  assert.equal(await reviewOpen.count(), 1, `${locale}: resume exposes field review`);
  const reviewGet = page.waitForRequest(request => request.method() === "GET" && new URL(request.url()).pathname.endsWith("/field-review"));
  await reviewOpen.click();
  await reviewGet;
  const reviewPanel = hub.getByTestId("field-review-panel");
  await reviewPanel.waitFor({ state: "visible" });
  await assertVisibleText(reviewPanel, "虚构大学", `${locale}: extracted source value is visible for review`);
  const useEvidence = reviewPanel.getByRole("button", { name: /采用此字段|Use this field/ }).first();
  assert.equal(await useEvidence.count(), 1, `${locale}: field review offers an explicit evidence choice`);
  await useEvidence.click();
  const reviewConfirm = reviewPanel.getByRole("button", { name: /提交字段核对|Submit field decisions/ }).first();
  assert.equal(await reviewConfirm.count(), 1, `${locale}: field review confirm control exists`);
  const reviewPost = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/field-review"));
  const profileRefresh = page.waitForRequest(request => request.method() === "GET" && new URL(request.url()).pathname === `/api/student-application-hub/students/${studentId}/profile`);
  await reviewConfirm.click();
  await reviewPost;
  await profileRefresh;
  await hub.getByRole("status").filter({ hasText: /字段核对已记录|Field decisions recorded/ }).waitFor({ state: "visible" });
  await resumeFirst.click();
  await hub.getByRole("button", { name: locale === "zh" ? "补缺项" : "Show missing items", exact: true }).click();
  const missingProfile = hub.getByTestId("missing-profile-fields");
  await missingProfile.waitFor({ state: "visible" });
  assert.equal(await hub.getByTestId("guided-editor").count(), 0, `${locale}: completing gaps keeps the guided form collapsed`);
  const missingEducation = missingProfile.getByTestId("guided-row-education-0");
  assert.equal(await missingEducation.getByLabel(locale === "zh" ? "学校" : "School", { exact: true }).count(), 0, `${locale}: reviewed school stays out of the missing field list`);
  const originalSchool = state.profile.sections.education[0].school;
  await missingEducation.getByLabel(locale === "zh" ? "开始时间" : "Start", { exact: true }).fill("2023-09");
  await save.click();
  await hub.getByRole("status").filter({ hasText: /档案已保存|Profile saved/ }).waitFor({ state: "visible" });
  assert.equal(state.profile.sections.education[0].start, "2023-09", `${locale}: the compact form saved the missing field`);
  assert.equal(state.profile.sections.education[0].school, originalSchool, `${locale}: saving gaps preserved reviewed school data`);
  assert.equal(state.profile.sections.education[1].school, "Synthetic earlier school updated");
  await hub.getByRole("checkbox", { name: locale === "zh" ? "简历" : "Resume", exact: true }).check();
  await hub.getByRole("checkbox", { name: locale === "zh" ? "证书材料" : "Certificate", exact: true }).check();
  await hub.getByRole("button", { name: /共享当前版本|Share current revision/ }).click();
  const decisions = hub.getByTestId("snapshot-material-decisions");
  await decisions.getByRole("button", { name: locale === "zh" ? "简历" : "Resume", exact: true }).click();
  await decisions.getByText("Synthetic request to supplement dates", { exact: true }).waitFor();
  const profileDecisions = hub.getByTestId("snapshot-profile-decisions");
  await profileDecisions.getByText("Synthetic school field verified against the approved certificate").waitFor();
  await profileDecisions.getByText("Synthetic request to update the programme level").waitFor();
  assert.equal(await profileDecisions.getByTestId("snapshot-profile-decision").count(), 2);
  const decisionStatuses = await profileDecisions.getByTestId("snapshot-profile-decision-status").allTextContents();
  assert.equal(decisionStatuses.join(" ").includes("CHANGES_REQUESTED"), false);
  assert.ok((await profileDecisions.textContent()).includes(locale === "zh" ? "学校" : "School"));
  const certificateVersion = state.materials.find(material => material.category === "CERTIFICATE").versionId;
  assert.ok((await profileDecisions.getByRole("link", { name: /查看固定材料证据|View pinned evidence/ }).getAttribute("href"))
    .endsWith("/materials/" + certificateVersion + "/download"));
  assert.deepEqual(pageErrors, [], `${locale}: no browser runtime errors`);
  await page.screenshot({ path: resolve(evidenceDir, `student-application-hub-${locale}.png`), fullPage: true });
  await hub.getByRole("button", { name: locale === "zh" ? "撤回共享" : "Revoke", exact: true }).click();
  await profileDecisions.waitFor({ state: "detached" });
  assert.equal(await hub.getByText("Synthetic request to update the programme level").count(), 0);
  return {
    locale,
    categories: categories.map(([category]) => category),
    schoolStatuses: ["ENROLLED", "GRADUATED", "UNDETERMINED"],
    projectChecklist: true,
    profilePut: true,
    uploads: categories.length + configuredExtraCategories.length + 1,
    configuredCategories: configuredExtraCategories.map(([category]) => category),
    independentOriginalReplacement: true,
    multipartFileBytes: true,
    fieldReview: true,
    profileRefreshAfterReview: true,
    missingFieldsOnlyAfterResume: true,
    multiRowProfileAndRevisionHistory: true,
    canonicalApplicationHistoryContract: true,
    pinnedMaterialDecisionContract: true,
    pinnedProfileFieldDecisionsAndRevocation: true,
  };
}

async function checkDarkRoute() {
  if (!process.env.STUDENT_HUB_DARK_ORIGIN) return null;
  const darkOrigin = new URL(process.env.STUDENT_HUB_DARK_ORIGIN).origin;
  const checks = [];
  for (const locale of ["zh", "en"]) {
    const response = await fetch(`${darkOrigin}/${locale}/family-center/student-application`, { redirect: "manual" });
    assert.equal(response.status, 404, `${locale}: default built Worker must keep the gated Hub route dark`);
    checks.push({ locale, status: response.status });
  }
  return { origin: darkOrigin, checks, note: "separate built-Worker gate check; not component evidence" };
}

await mkdir(evidenceDir, { recursive: true });
const results = [];
let browser;
let activePage;
try {
  if (!origin) {
    /*
     * The deployed Worker intentionally keeps the gated Hub route dark. For
     * browser coverage we mount the real exported React component in a tiny
     * Vite-only page instead of weakening that production gate or requiring a
     * live Family account. API requests still use the page's same origin and
     * are intercepted below.
     */
    const { createServer } = await import("vite");
    const { default: react } = await import("@vitejs/plugin-react");
    const projectRoot = fileURLToPath(new URL("..", import.meta.url));
    const entry = "virtual:student-application-hub-browser-entry";
    const virtualId = "\0" + entry;
    const harnessHtml = '<!doctype html><html><head><meta charset="utf-8"><title>Student Application Hub browser contract</title></head><body><div id="root"></div><script type="module" src="/@id/' + entry + '"></script></body></html>';
    viteServer = await createServer({
      root: projectRoot,
      configFile: false,
      resolve: { alias: { "@": projectRoot }, dedupe: ["react", "react-dom"] },
      optimizeDeps: { include: ["react", "react-dom/client", "react/jsx-runtime"] },
      plugins: [react(), {
        name: "student-application-hub-browser-harness",
        resolveId(id) { return id === entry ? virtualId : undefined; },
        load(id) {
          if (id !== virtualId) return undefined;
          return `import * as React from "react";\nimport { createRoot } from "react-dom/client";\nimport { StudentApplicationHub } from "/components/student-application-hub.tsx";\nconst locale = new URLSearchParams(location.search).get("locale") === "en" ? "en" : "zh";\ncreateRoot(document.getElementById("root")).render(React.createElement(StudentApplicationHub, { locale }));`;
        },
        configureServer(server) {
          server.middlewares.use(async (request, response, next) => {
            if ((request.url || "").split("?")[0] !== "/__student-application-hub-browser") return next();
            try {
              const html = await server.transformIndexHtml(request.url, harnessHtml);
              response.statusCode = 200;
              response.setHeader("Content-Type", "text/html; charset=utf-8");
              response.end(html);
            } catch (error) { next(error); }
          });
        },
      }],
      server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false },
    });
    await viteServer.listen();
    origin = new URL(viteServer.resolvedUrls?.local?.[0] || "http://127.0.0.1:5173").origin;
  }
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH || process.env.STUDENT_HUB_BROWSER
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || process.env.STUDENT_HUB_BROWSER } : {}) });
  darkRoute = await checkDarkRoute();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  activePage = page;
  await page.route("**/*", async route => {
    const target = new URL(route.request().url());
    if (target.origin !== origin) { await route.abort(); return; }
    if (await handleServiceProjectRoute(route)) return;
    if (await handleHubRoute(route)) return;
    await route.continue();
  });
  for (const locale of ["zh", "en"]) results.push(await exerciseLocale(page, locale, evidenceDir));
  assert.deepEqual(unexpectedHubRequests, [], "UI called only the declared Student Application Hub contract routes");
  assert.deepEqual(contractErrors, [], "synthetic Hub contract remained valid");
  await writeFile(resolve(evidenceDir, "student-application-hub-browser.json"), JSON.stringify({
    scope: "frontend-only synthetic same-origin route interception",
    liveDatabase: false,
    liveAuthorization: false,
    production: false,
    sourceSha: process.env.STUDENT_HUB_SOURCE_SHA || "UNSET",
    origin,
    darkRoute,
    results,
    requests,
  }, null, 2));
} catch (error) {
  await activePage?.screenshot({ path: resolve(evidenceDir, "student-application-hub-browser.failure.png"), fullPage: true }).catch(() => undefined);
  await writeFile(resolve(evidenceDir, "student-application-hub-browser.failure.html"), await activePage?.content() || "").catch(() => undefined);
  await writeFile(resolve(evidenceDir, "student-application-hub-browser.failure.json"), JSON.stringify({
    scope: "frontend-only synthetic same-origin route interception",
    liveDatabase: false,
    liveAuthorization: false,
    production: false,
    sourceSha: process.env.STUDENT_HUB_SOURCE_SHA || "UNSET",
    origin,
    darkRoute,
    error: error instanceof Error ? error.stack : String(error),
    contractErrors,
    unexpectedHubRequests,
    requests,
  }, null, 2));
  throw error;
} finally {
  await browser?.close();
  await viteServer?.close();
}
