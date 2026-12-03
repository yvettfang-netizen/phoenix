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
  origin, familyCookie, otherCookie, student, projectEvidence, send, sessions, docx, certificateSpki, approveSnapshot, fflate,
}) {
  assert.ok(origin && origin.startsWith('https://'), 'built Family browser test requires HTTPS')
  assert.ok(projectEvidence?.student && projectEvidence?.project, 'project evidence must identify a student and project')
  assert.equal(typeof send, 'function', 'built Family browser test requires the HTTPS send helper')
  assert.equal(typeof approveSnapshot, 'function', 'built Family browser test requires synthetic adviser approval callback')
  assert.equal(typeof fflate?.unzipSync, 'function', 'built report test requires XLSX content verification')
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
      profileOnlySnapshotShared: false,
      approvedReportRead: false,
      reportExportsDownloaded: false,
      snapshotRevoked: false,
      revokedReportDenied: false,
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

    // The browser creates a fresh profile-only share.  Adviser drafting and
    // independent approval deliberately remain in the supplied synthetic
    // callback; the page then reads the approved report through real HTTPS.
    const share = reloadedHub.getByRole('button', { name: '共享当前版本' }).first()
    assert.equal(await share.count(), 1, 'profile-only share control must be present')
    const shareResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && new URL(response.url()).pathname === `${API_ROOT}/students/${projectEvidence.student}/projects/${projectEvidence.project}/snapshots`, { timeout: 60000 })
    await share.click()
    const createdResponse = await shareResponse
    assert.equal(createdResponse.status(), 201, 'profile-only share must return HTTP 201')
    const createdSnapshot = await createdResponse.json()
    assert.ok(createdSnapshot?.id, 'profile-only share must identify a snapshot')
    assert.equal(Array.isArray(createdSnapshot.materials) ? createdSnapshot.materials.length : 0, 0,
      'profile-only browser share must not pin a material')
    evidence.operations.profileOnlySnapshotShared = true
    evidence.snapshot = { id: createdSnapshot.id, projectId: projectEvidence.project, studentId: projectEvidence.student }

    const approvedReview = await approveSnapshot(createdSnapshot.id)
    assert.ok(approvedReview?.id && approvedReview.status === 'APPROVED',
      'synthetic adviser callback must return an approved review')
    assert.ok(approvedReview.content?.summary && Array.isArray(approvedReview.content?.items),
      'approved review must include a synthetic summary and source items')
    evidence.approvedReview = {
      id: approvedReview.id,
      status: approvedReview.status,
      summary: approvedReview.content.summary,
      itemCount: approvedReview.content.items.length,
    }

    const snapshotList = reloadedHub.getByTestId('snapshot-list')
    const latestSnapshot = snapshotList.locator('article').first()
    await latestSnapshot.waitFor({ state: 'visible', timeout: 30000 })
    const readReview = page.waitForResponse(response => response.request().method() === 'GET'
      && new URL(response.url()).pathname === `${API_ROOT}/students/${projectEvidence.student}/projects/${projectEvidence.project}/snapshots/${createdSnapshot.id}/review`, { timeout: 60000 })
    await latestSnapshot.getByRole('button', { name: '查看' }).click()
    const reviewResponse = await readReview
    assert.equal(reviewResponse.status(), 200, 'approved review must be readable from the Family page')
    const current = reloadedHub.getByTestId('current-snapshot')
    await current.waitFor({ state: 'visible', timeout: 30000 })
    await current.getByText(approvedReview.content.summary, { exact: true }).waitFor({ state: 'visible', timeout: 30000 })
    const sourceItem = approvedReview.content.items.find(item => typeof item?.sourceUrl === 'string' && item.sourceUrl.startsWith('https://'))
    assert.ok(sourceItem, 'approved synthetic review must include a HTTPS source URL')
    const sourceLink = current.getByRole('link', { name: '来源' }).first()
    await sourceLink.waitFor({ state: 'visible', timeout: 30000 })
    assert.equal(await sourceLink.getAttribute('href'), sourceItem.sourceUrl, 'Family UI must show the approved source URL')
    evidence.operations.approvedReportRead = true

    const exportLinks = [
      ['pdf', current.getByRole('link', { name: '导出 PDF' }).first()],
      ['xlsx', current.getByRole('link', { name: '导出 Excel' }).first()],
    ]
    const exportEvidence = {}
    const exportResources = {}
    for (const [kind, linkLocator] of exportLinks) {
      await linkLocator.waitFor({ state: 'visible', timeout: 30000 })
      const href = await linkLocator.getAttribute('href')
      assert.ok(href, `${kind} export link must have a real URL`)
      const resource = new URL(href, origin).pathname
      exportResources[kind] = resource
      const exported = await send(resource, { headers })
      assert.equal(exported.status, 200, `${kind} export must be readable by the authorized Family session`)
      const exportedBytes = Buffer.from(await exported.arrayBuffer())
      if (kind === 'pdf') {
        assert.equal(exportedBytes.subarray(0, 4).toString('ascii'), '%PDF', 'PDF export must be a PDF')
      } else {
        assert.equal(exportedBytes.subarray(0, 2).toString('ascii'), 'PK', 'Excel export must be an XLSX ZIP')
        {
          const archive = fflate.unzipSync(new Uint8Array(exportedBytes))
          const worksheet = Buffer.from(archive['xl/worksheets/sheet1.xml'] || []).toString('utf8')
          assert.ok(worksheet.includes(approvedReview.id), 'XLSX must contain the approved review id')
          assert.ok(worksheet.includes(approvedReview.content.summary), 'XLSX must contain the approved summary')
          assert.ok(worksheet.includes(sourceItem.sourceUrl), 'XLSX must contain the approved source URL')
        }
      }
      exportEvidence[kind] = { bytes: exportedBytes.length, header: exportedBytes.subarray(0, 4).toString('ascii') }
    }
    evidence.exports = exportEvidence
    evidence.operations.reportExportsDownloaded = true

    // Revoke through the rendered share record, then fence the approved
    // report and its exports at the real gateway.
    const revoke = latestSnapshot.getByRole('button', { name: '撤回共享' })
    const revokeResponse = page.waitForResponse(response => response.request().method() === 'DELETE'
      && new URL(response.url()).pathname === `${API_ROOT}/students/${projectEvidence.student}/projects/${projectEvidence.project}/snapshots/${createdSnapshot.id}`, { timeout: 60000 })
    await revoke.click()
    const revoked = await revokeResponse
    assert.equal(revoked.status(), 200, 'Family UI snapshot withdrawal must return HTTP 200')
    await current.waitFor({ state: 'detached', timeout: 30000 })
    assert.equal(await reloadedHub.getByText(approvedReview.content.summary, { exact: true }).count(), 0,
      'revoked approved report must be removed from the Family page')
    for (const resource of Object.values(exportResources)) {
      const revokedExport = await send(resource, { headers })
      assert.equal(revokedExport.status, 403, 'revoked approved export must be denied')
      await revokedExport.arrayBuffer()
    }
    const revokedReview = await send(`${API_ROOT}/students/${projectEvidence.student}/projects/${projectEvidence.project}/snapshots/${createdSnapshot.id}/review`, { headers })
    assert.equal(revokedReview.status, 403, 'revoked approved report must be denied')
    evidence.operations.snapshotRevoked = true
    evidence.operations.revokedReportDenied = true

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
