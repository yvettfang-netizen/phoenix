import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const API_ROOT = '/api/student-application-hub'

function cookieParts(raw) {
  assert.equal(typeof raw, 'string', 'a browser session cookie is required')
  const separator = raw.indexOf('=')
  assert.ok(separator > 0, 'browser session cookie must be a name=value pair')
  return { name: raw.slice(0, separator), value: raw.slice(separator + 1) }
}

async function playwrightModule() {
  const configured = process.env.PLAYWRIGHT_MODULE
  if (configured) return import(pathToFileURL(resolve(configured, 'index.mjs')).href)
  return import('playwright')
}

async function openHub(page, origin) {
  const response = await page.goto(origin + '/zh/family-center/student-application', {
    waitUntil: 'domcontentloaded', timeout: 60000,
  })
  assert.ok(response && response.status() < 400, 'built Family page must load over private HTTPS')
  const hub = page.getByTestId('student-application-hub')
  await hub.waitFor({ state: 'visible', timeout: 60000 })
  const selector = hub.getByTestId('student-selector')
  await selector.waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('#student-selector')?.disabled === false, null, { timeout: 30000 })
  return hub
}

async function chooseStudent(page, hub, publicId) {
  const selector = hub.getByTestId('student-selector')
  const values = await selector.locator('option').evaluateAll(options => options.map(option => option.value))
  assert.ok(values.includes(publicId), `authorized student selector must include ${publicId}`)
  await selector.selectOption(publicId)
  await page.waitForFunction((expected) => {
    const element = document.querySelector('#student-selector')
    return element?.value === expected && element.disabled === false
  }, publicId, { timeout: 30000 })
  await hub.getByTestId('profile-metadata').waitFor({ state: 'visible', timeout: 30000 })
}

async function jsonFrom(response, label) {
  const body = await response.json().catch(() => null)
  assert.equal(response.status, 200, `${label} must return HTTP 200`)
  return body
}

/**
 * Exercise the built Family page through the actual private HTTPS Worker.
 * The caller owns the server, Miniflare Worker and synthetic session lifetime.
 */
export async function exerciseBuiltFamilyWeb({
  origin, familyCookie, otherCookie, student, projectEvidence, send, sessions, docx, certificateSpki,
}) {
  assert.ok(origin && origin.startsWith('https://'), 'built Family browser test requires HTTPS')
  assert.ok(projectEvidence?.student && projectEvidence?.project, 'project evidence must identify a student and project')
  assert.equal(typeof send, 'function', 'built Family browser test requires the HTTPS send helper')
  assert.ok(certificateSpki, 'Chromium must receive the temporary certificate SPKI pin')
  assert.ok(sessions && typeof sessions.has === 'function', 'the synthetic session map must be supplied')

  const bytes = Buffer.isBuffer(docx) ? docx : Buffer.from(docx || [])
  assert.ok(bytes.length > 512 * 1024, 'the browser upload fixture must exceed 512 KiB')
  const digest = createHash('sha256').update(bytes).digest('hex')
  const evidenceDir = resolve(process.env.STUDENT_HUB_EVIDENCE_DIR || 'outputs/student-application-hub-browser')
  await mkdir(evidenceDir, { recursive: true })

  let browser
  let page
  let otherContext
  const evidence = {
    scope: 'built Family Worker over private HTTPS and real PostgreSQL-backed HTTP',
    sourceSha: process.env.STUDENT_HUB_SOURCE_SHA || 'UNSET',
    origin,
    syntheticCore: true,
    realPostgres: true,
    builtWorker: true,
    privateHttps: true,
    production: false,
    liveAuthorization: false,
    studentId: student,
    projectStudentId: projectEvidence.student,
    operations: {
      pageLoaded: false,
      profileSaved: false,
      profileReloaded: false,
      supplementalUploaded: false,
      supplementalListed: false,
      supplementalDownloaded: false,
      foreignProfileDenied: false,
      sessionRevocationDeferredToCaller: true,
    },
  }

  try {
    const { chromium } = await playwrightModule()
    const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH || process.env.STUDENT_HUB_BROWSER
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [`--ignore-certificate-errors-spki-list=${certificateSpki}`],
    })
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 1000 } })
    await context.addCookies([{ ...cookieParts(familyCookie), url: origin + '/', secure: true, httpOnly: true }])
    page = await context.newPage()
    page.on('requestfailed', request => console.log('built_web_request_failed', new URL(request.url()).pathname, request.failure()?.errorText))
    page.on('pageerror', error => console.log('built_web_page_error', error.message))
    page.on('response', response => { if (response.status() >= 400) console.log('built_web_http_error', response.status(), new URL(response.url()).pathname) })
    const hub = await openHub(page, origin)
    evidence.operations.pageLoaded = true

    await chooseStudent(page, hub, student)
    await hub.getByTestId('guided-entry').click()
    const guided = hub.getByTestId('guided-editor')
    await guided.waitFor({ state: 'visible', timeout: 30000 })
    const school = guided.getByTestId('guided-row-education-0').getByLabel('学校', { exact: true })
    const distinctiveSchool = 'Synthetic Browser Worker School 2026'
    await school.fill(distinctiveSchool)
    const save = hub.getByRole('button', { name: /保存档案版本|Save profile revision/ }).first()
    const profilePut = page.waitForResponse(response => response.request().method() === 'PUT'
      && new URL(response.url()).pathname === `${API_ROOT}/students/${student}/profile`, { timeout: 30000 })
    await save.click()
    const savedResponse = await profilePut
    assert.equal(savedResponse.status(), 200, 'built Worker profile save must return HTTP 200')
    await hub.getByRole('status').filter({ hasText: /档案已保存|Profile saved/ }).waitFor({ state: 'visible', timeout: 30000 })
    evidence.operations.profileSaved = true

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
    const reloadedHub = await openHub(page, origin)
    await chooseStudent(page, reloadedHub, student)
    await reloadedHub.getByTestId('guided-entry').click()
    const persistedSchool = reloadedHub.getByTestId('guided-row-education-0').getByLabel('学校', { exact: true })
    assert.equal(await persistedSchool.inputValue(), distinctiveSchool, 'profile save must survive a real page reload')
    evidence.operations.profileReloaded = true

    const card = reloadedHub.getByTestId('material-card-supplemental')
    await card.waitFor({ state: 'visible', timeout: 30000 })
    const uploadResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && new URL(response.url()).pathname === `${API_ROOT}/students/${student}/materials`, { timeout: 60000 })
    await card.locator('input[type="file"]').first().setInputFiles({
      name: 'synthetic-family-browser.docx', mimeType: DOCX_MIME, buffer: bytes,
    })
    const uploadedResponse = await uploadResponse
    assert.equal(uploadedResponse.status(), 201, 'built Worker upload must return HTTP 201')
    const uploaded = await uploadedResponse.json()
    assert.equal(uploaded.category, 'SUPPLEMENTAL')
    assert.ok(uploaded.documentId && uploaded.versionId, 'upload response must identify the original and version')
    const uploadedLink = reloadedHub.locator('a[href$="/versions/' + uploaded.versionId + '/download"]')
    await uploadedLink.waitFor({ state: 'visible', timeout: 30000 })
    const link = await uploadedLink.getAttribute('href')
    assert.ok(link?.includes(uploaded.versionId), 'the rendered upload card must point to the uploaded version')
    evidence.operations.supplementalUploaded = true

    const headers = { Cookie: familyCookie, Origin: origin }
    const materialsResponse = await send(`${API_ROOT}/students/${student}/materials`, { headers })
    const materialsBody = await jsonFrom(materialsResponse, 'material list')
    const materialItems = Array.isArray(materialsBody)
      ? materialsBody
      : Array.isArray(materialsBody?.items)
        ? materialsBody.items
        : Array.isArray(materialsBody?.data) ? materialsBody.data : []
    const listed = materialItems.find(item => item.documentId === uploaded.documentId && item.versionId === uploaded.versionId)
    assert.ok(listed, 'the real API material list must contain the browser-uploaded version')
    assert.equal(listed.category, 'SUPPLEMENTAL')
    assert.equal(listed.sha256, digest, 'the material list digest must match the uploaded bytes')
    evidence.operations.supplementalListed = true

    const downloadResponse = await send(`${API_ROOT}/students/${student}/materials/${uploaded.documentId}/versions/${uploaded.versionId}/download`, { headers })
    assert.equal(downloadResponse.status, 200, 'the uploaded original must be downloadable by the same family')
    const downloaded = Buffer.from(await downloadResponse.arrayBuffer())
    assert.deepEqual(downloaded, bytes, 'downloaded original must byte-match the browser upload')
    evidence.operations.supplementalDownloaded = true
    evidence.material = {
      category: 'SUPPLEMENTAL', sizeBytes: bytes.length, sha256: digest,
      documentId: uploaded.documentId, versionId: uploaded.versionId,
    }

    await chooseStudent(page, reloadedHub, projectEvidence.student)
    await reloadedHub.getByTestId('materials-unavailable').waitFor()
    assert.equal(await reloadedHub.locator('input[type="file"]').count(), 0,
      'withdrawn document authority closes upload controls while the profile remains available')
    evidence.operations.profileWithoutDocumentGrant = true
    const projectSelector = reloadedHub.getByTestId('project-selector')
    await projectSelector.waitFor({ state: 'visible', timeout: 30000 })
    await reloadedHub.getByTestId('load-more-projects').click()
    await projectSelector.locator('option[value="' + projectEvidence.project + '"]').waitFor({ state: 'attached' })
    const projectValues = await projectSelector.locator('option').evaluateAll(options => options.map(option => option.value))
    assert.ok(projectValues.includes(projectEvidence.project), 'built page must expose the authorized Education project')
    await projectSelector.selectOption(projectEvidence.project)
    await page.waitForFunction((expected) => document.querySelector('[data-testid="project-selector"]')?.value === expected,
      projectEvidence.project, { timeout: 30000 })
    evidence.operations.projectSelected = true

    otherContext = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 } })
    await otherContext.addCookies([{ ...cookieParts(otherCookie), url: origin + '/', secure: true, httpOnly: true }])
    const otherPage = await otherContext.newPage()
    await openHub(otherPage, origin)
    const denied = await otherPage.evaluate(async (target) => {
      const response = await fetch(`/api/student-application-hub/students/${target}/profile`, { credentials: 'same-origin', cache: 'no-store' })
      const body = await response.json().catch(() => null)
      return { status: response.status, body }
    }, student)
    assert.equal(denied.status, 403, 'a foreign Family browser session must be denied by the real API')
    assert.equal(JSON.stringify(denied.body || {}).includes('Synthetic Browser Worker School 2026'), false)
    evidence.operations.foreignProfileDenied = true

    await page.screenshot({ path: resolve(evidenceDir, 'student-application-hub-built-worker.png'), fullPage: true })
    evidence.timestamp = new Date().toISOString()
    await writeFile(resolve(evidenceDir, 'student-application-hub-built-worker.json'), JSON.stringify(evidence, null, 2))
    return evidence
  } catch (error) {
    evidence.error = error instanceof Error ? error.message : String(error)
    evidence.timestamp = new Date().toISOString()
    await page?.screenshot({ path: resolve(evidenceDir, 'student-application-hub-built-worker.failure.png'), fullPage: true }).catch(() => undefined)
    await writeFile(resolve(evidenceDir, 'student-application-hub-built-worker.failure.json'), JSON.stringify(evidence, null, 2)).catch(() => undefined)
    throw error
  } finally {
    await otherContext?.close().catch(() => undefined)
    await browser?.close().catch(() => undefined)
  }
}
