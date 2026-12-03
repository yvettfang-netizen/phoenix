const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const runtime = require('../config/runtime')
const api = require('../services/api')
const hub = require('../services/student-application-hub')
const { developmentRuntime, buildDevelopment } = require('../scripts/build-development')
const { DIST_ROOT } = require('../scripts/build-release')

const origin = 'https://student-hub.example.invalid'
const student = 'stu_' + '0'.repeat(31) + '1'
const documentId = '01920000-0000-7000-8000-000000000010'
const versionId = '01920000-0000-7000-8000-000000000011'
const nextVersionId = '01920000-0000-7000-8000-000000000012'
const extraDocumentId = '01920000-0000-7000-8000-000000000013'
const extraVersionId = '01920000-0000-7000-8000-000000000014'
const secondExtraDocumentId = '01920000-0000-7000-8000-000000000015'
const secondExtraVersionId = '01920000-0000-7000-8000-000000000016'
const project = '01920000-0000-7000-8000-000000000020'
const deepProject = '01920000-0000-7000-8000-000000000023'
const unavailableProject = '01920000-0000-7000-8000-000000000024'
const snapshot = '01920000-0000-7000-8000-000000000021'
const review = '01920000-0000-7000-8000-000000000022'
const pathPrefix = '/v1/student-application-hub/students'
const existingToken = 'q'.repeat(48)
const replacementToken = 'r'.repeat(48)

test('native Hub uses the existing session for scoped JSON, native upload, download and withdrawal', async () => {
  const originalRuntime = { ...runtime }
  const calls = []
  const storage = new Map()
  const chosen = { path: 'wxfile://opaque.tmp', name: 'synthetic.docx', size: 620000 }
  const receipt = {
    documentId, versionId, category: 'RESUME', revision: 1, sizeBytes: chosen.size,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }
  let currentUploadStatus = 201
  let currentUploadReceipt = receipt
  let currentDownloadStatus = 200
  let currentRequestStatus = 200
  let swapUploadSession = false
  global.wx = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: (key) => storage.delete(key),
    chooseMessageFile(options) {
      assert.equal(options.count, 1)
      options.success({ tempFiles: [chosen] })
    },
    request(options) {
      calls.push({ kind: 'request', options })
      const projects = [{ id: project, title: 'Synthetic education service', domain: 'EDUCATION', status: 'ACTIVE' },
        { id: snapshot, title: 'Synthetic separate domain', domain: 'HEALTH', status: 'ACTIVE' }]
      const payload = options.url.endsWith('/students') ? { items: [{ studentId: student }] }
        : options.url.endsWith('/profile') ? { revision: 1, sections: {} }
          : options.url.endsWith('/projects') ? { items: projects, nextBefore: null }
            : options.url.includes('/projects/before/') ? { items: [], nextBefore: null } : receipt
      options.success({ statusCode: currentRequestStatus, data: payload })
    },
    uploadFile(options) {
      calls.push({ kind: 'upload', options })
      if (swapUploadSession) api.setAccessToken(replacementToken)
      options.success({ statusCode: currentUploadStatus, data: JSON.stringify(currentUploadReceipt) })
    },
    downloadFile(options) {
      calls.push({ kind: 'download', options })
      options.success({ statusCode: currentDownloadStatus, tempFilePath: 'wxfile://synthetic-original' })
    },
    openDocument(options) { calls.push({ kind: 'preview', options }); options.success({}) }
  }
  try {
    assert.equal(hub.isAvailable(), false)
    await assert.rejects(hub.listStudents(), { code: 'STUDENT_HUB_UNAVAILABLE' })
    assert.equal(calls.length, 0)
    Object.assign(runtime, { STUDENT_APPLICATION_HUB_ENABLED: true, apiBaseUrl: () => origin,
      accountEnvironment: () => 'develop', isDemo: () => false })
    await assert.rejects(hub.listStudents(), { code: 'SIGN_IN_REQUIRED' })
    assert.equal(calls.length, 0)
    api.setAccessToken(existingToken)
    assert.deepEqual(await hub.listStudents(), { items: [{ studentId: student }] })
    assert.equal(calls.at(-1).options.url, origin + pathPrefix)
    assert.equal(calls.at(-1).options.header.Authorization, 'Bearer ' + existingToken)
    await hub.listProfileRevisions(student)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/profile/revisions')
    await hub.listProfileRevisions(student, 3)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/profile/revisions/3')
    assert.throws(() => hub.listProfileRevisions(student, '3/another'), { code: 'STUDENT_HUB_REFERENCE_INVALID' })
    await hub.listApplications(student)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/applications')
    await hub.listApplications(student, project)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/applications/' + project)
    await assert.rejects(async () => hub.getProfile('../another-student'), { code: 'STUDENT_HUB_REFERENCE_INVALID' })
    const save = { expectedRevision: 0, entryMode: 'GUIDED', sections: { education: [{ school: 'Synthetic' }] } }
    await hub.saveProfile(student, save)
    assert.equal(calls.at(-1).options.method, 'PUT')
    assert.deepEqual(calls.at(-1).options.data, save)
    const file = await hub.chooseMaterial()
    assert.equal(file.filePath, chosen.path)
    assert.equal(file.fileName, chosen.name)
    assert.deepEqual(await hub.uploadMaterial(student, 'RESUME', file), receipt)
    const upload = calls.at(-1).options
    assert.equal(upload.url, origin + pathPrefix + '/' + student + '/materials')
    assert.equal(upload.name, 'file')
    assert.equal(upload.filePath, chosen.path)
    assert.equal(upload.header.Authorization, 'Bearer ' + existingToken)
    assert.match(upload.header['Idempotency-Key'], /^[a-zA-Z0-9_-]{16,96}$/)
    assert.deepEqual(upload.formData, { category: 'RESUME', fileExtension: 'docx' })
    currentUploadStatus = 200
    currentUploadReceipt = { ...receipt, revision: 2, versionId: nextVersionId }
    const replacement = await hub.chooseMaterial()
    const target = { documentId, expectedRevision: 1 }
    assert.equal((await hub.uploadMaterial(student, 'RESUME', replacement, target)).versionId, nextVersionId)
    const replace = calls.at(-1).options
    assert.equal(replace.url, upload.url + '/' + documentId)
    assert.equal(replace.formData.revision, '1')
    assert.notEqual(replace.header['Idempotency-Key'], upload.header['Idempotency-Key'])
    await hub.uploadMaterial(student, 'RESUME', replacement, target)
    assert.equal(calls.at(-1).options.header['Idempotency-Key'], replace.header['Idempotency-Key'])
    currentUploadStatus = 201
    currentUploadReceipt = { ...receipt, documentId: extraDocumentId, versionId: extraVersionId, category: 'RECOMMENDATION', revision: 1 }
    await hub.uploadMaterial(student, 'RECOMMENDATION', replacement)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/materials')
    assert.equal(calls.at(-1).options.formData.category, 'RECOMMENDATION')
    currentUploadReceipt = { ...currentUploadReceipt, documentId: secondExtraDocumentId, versionId: secondExtraVersionId }
    await hub.uploadMaterial(student, 'RECOMMENDATION', replacement)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/materials')
    const extraReplace = { documentId: extraDocumentId, expectedRevision: 1 }
    currentUploadStatus = 200
    currentUploadReceipt = { ...currentUploadReceipt, documentId: extraDocumentId, versionId: nextVersionId, revision: 2 }
    await hub.uploadMaterial(student, 'RECOMMENDATION', replacement, extraReplace)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/materials/' + extraDocumentId)
    assert.equal(calls.at(-1).options.formData.category, 'RECOMMENDATION')
    assert.equal(calls.at(-1).options.formData.revision, '1')
    for (const category of ['PERSONAL_STATEMENT', 'CERTIFICATE', 'PORTFOLIO']) {
      currentUploadStatus = 201
      currentUploadReceipt = { ...currentUploadReceipt, documentId: extraDocumentId, versionId: extraVersionId, category, revision: 1 }
      await hub.uploadMaterial(student, category, replacement)
      assert.equal(calls.at(-1).options.formData.category, category)
    }
    assert.equal(await hub.openMaterial(student, documentId, versionId), true)
    const download = calls.find(({ kind }) => kind === 'download').options
    assert.equal(download.header.Authorization, 'Bearer ' + existingToken)
    assert.equal(download.url, replace.url + '/versions/' + versionId + '/download')
    assert.equal(calls.at(-1).options.showMenu, false)
    assert.equal(calls.at(-1).options.fileType, 'docx')
    const openCount = calls.filter(({ kind }) => kind === 'preview').length
    assert.equal(await hub.openMaterial(student, documentId, versionId, () => false), false)
    currentDownloadStatus = 403
    await assert.rejects(hub.openMaterial(student, documentId, versionId), { statusCode: 403 })
    assert.equal(calls.filter(({ kind }) => kind === 'preview').length, openCount)
    await hub.withdrawMaterial(student, documentId, versionId)
    assert.equal(calls.at(-1).options.method, 'DELETE')
    await hub.submitFieldReview(student, documentId, versionId, { expectedProfileRevision: 1, decisions: [] })
    assert.equal(calls.at(-1).options.url, replace.url + '/versions/' + versionId + '/field-review')
    assert.equal(calls.at(-1).options.method, 'POST')
    const projectPage = await hub.listProjects(student)
    assert.deepEqual(projectPage.items.map((item) => item.id), [project])
    assert.equal(projectPage.nextBefore, null)
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/projects')
    const olderProjectPage = await hub.listProjects(student, project)
    assert.deepEqual(olderProjectPage, { items: [], nextBefore: null })
    assert.equal(calls.at(-1).options.url, origin + pathPrefix + '/' + student + '/projects/before/' + project)
    const projectUrl = origin + pathPrefix + '/' + student + '/projects/' + project
    await hub.getProjectChecklist(student, project, 'ENROLLED')
    assert.equal(calls.at(-1).options.url, projectUrl + '/checklist/enrolled')
    const share = { profileRevision: 1, versionIds: [nextVersionId] }
    const shareKey = hub.createProjectShareKey()
    await hub.shareProjectSnapshot(student, project, share, shareKey)
    assert.equal(calls.at(-1).options.url, projectUrl + '/snapshots')
    assert.deepEqual(calls.at(-1).options.data, share)
    await hub.shareProjectSnapshot(student, project, share, shareKey)
    assert.equal(calls.at(-1).options.header['Idempotency-Key'], shareKey)
    await hub.getProjectReview(student, project, snapshot)
    assert.equal(calls.at(-1).options.url, projectUrl + '/snapshots/' + snapshot + '/review')
    await hub.getProjectProfileReview(student, project, snapshot)
    assert.equal(calls.at(-1).options.url, projectUrl + '/snapshots/' + snapshot + '/profile-review')
    await hub.getProjectMaterialReview(student, project, snapshot, nextVersionId)
    assert.equal(calls.at(-1).options.url, projectUrl + '/snapshots/' + snapshot + '/materials/' + nextVersionId + '/review')
    currentDownloadStatus = 200
    assert.equal(await hub.openProjectReport(student, project, snapshot, review, 'xlsx'), true)
    assert.equal(calls.at(-2).options.url, projectUrl + '/snapshots/' + snapshot + '/review/exports/' + review + '.xlsx')
    assert.equal(calls.at(-1).options.fileType, 'xlsx')
    await hub.withdrawProjectSnapshot(student, project, snapshot)
    assert.equal(calls.at(-1).options.method, 'DELETE')
    currentRequestStatus = 403
    await assert.rejects(hub.getProfile(student), { statusCode: 403 })
    assert.deepEqual(Array.from(storage.keys()), [api.ACCESS_TOKEN_KEY])
    currentUploadStatus = 201
    swapUploadSession = true
    await assert.rejects(hub.uploadMaterial(student, 'RESUME', file), { code: 'SIGN_IN_REQUIRED' })
    assert.equal(api.accessToken(), replacementToken)
    currentUploadStatus = 401
    swapUploadSession = false
    const refreshedFile = await hub.chooseMaterial()
    await assert.rejects(hub.uploadMaterial(student, 'RESUME', refreshedFile), { statusCode: 401 })
    assert.equal(api.accessToken(), '')
    assert.deepEqual(Array.from(storage.keys()), [])
  } finally {
    api.setAccessToken('')
    Object.assign(runtime, originalRuntime)
    delete global.wx
  }
})

test('only the dedicated test build enables the Hub and it requires HTTPS and an approved test AppID', () => {
  let environment = 'develop'
  const context = {
    module: { exports: {} },
    wx: { getAccountInfoSync: () => ({ miniProgram: { envVersion: environment } }) }
  }
  vm.runInNewContext(developmentRuntime(origin, true), context)
  const enabled = context.module.exports
  assert.equal(enabled.STUDENT_APPLICATION_HUB_ENABLED, true)
  assert.equal(enabled.apiBaseUrl(), origin)
  assert.equal(enabled.allowsDevelopmentLoopbackHttp('http://127.0.0.1:3000'), false)
  environment = 'trial'
  assert.equal(enabled.apiBaseUrl(), origin)
  environment = 'release'
  assert.throws(() => enabled.apiBaseUrl(), { code: 'DEVELOPMENT_BUILD_ENVIRONMENT_REQUIRED' })
  assert.throws(() => buildDevelopment({ studentHubTest: true, apiBaseUrl: 'http://127.0.0.1:3000' }), /HTTPS/)
  assert.throws(() => buildDevelopment({ studentHubTest: true, apiBaseUrl: 'https://127.0.0.1' }), /registered HTTPS hostname/)
  assert.throws(() => buildDevelopment({ studentHubTest: true, apiBaseUrl: origin, testAppId: 'touristappid' }), /authorized test AppID/)
  const app = require('../app.json')
  const studentHub = app.subPackages.find(({ root }) => root === 'pages/student-application-hub')
  assert.deepEqual(studentHub.pages, ['index', 'project'])
  for (const page of studentHub.pages) {
    for (const extension of ['js', 'json', 'wxml', 'wxss']) {
      assert.ok(fs.statSync(path.join(__dirname, `../pages/student-application-hub/${page}.${extension}`)).isFile())
    }
  }
  fs.mkdirSync(DIST_ROOT, { recursive: true })
  const artifactRoot = fs.realpathSync(DIST_ROOT)
  const output = fs.mkdtempSync(path.join(artifactRoot, '.student-hub-contract-test-'))
  try {
    const testAppId = 'wx0000000000000000'
    buildDevelopment({ studentHubTest: true, testAppId, apiBaseUrl: origin, outputDirectory: output })
    const config = JSON.parse(fs.readFileSync(path.join(output, 'project.config.json'), 'utf8'))
    const proof = JSON.parse(fs.readFileSync(path.join(output, 'DEVELOPMENT_BUILD.json'), 'utf8'))
    assert.equal(config.setting.urlCheck, true)
    assert.equal(config.appid, testAppId)
    assert.equal(proof.artifactClass, 'STUDENT_HUB_AUTHORIZED_TEST_ONLY')
    assert.equal(proof.uploadAuthorized, false)
    assert.equal(proof.apiOrigin, origin)
    assert.equal(fs.existsSync(path.join(output, 'RELEASE_BUILD.json')), false)
    assert.equal(fs.existsSync(path.join(output, 'server')), false)
  } finally {
    const target = fs.realpathSync(output)
    assert.equal(path.dirname(target), artifactRoot)
    assert.match(path.basename(target), /^\.student-hub-contract-test-/)
    fs.rmSync(target, { recursive: true, force: true })
  }
})

test('native transport retry replays the same file, idempotency key and revision after a lost response', async () => {
  const originalRuntime = { ...runtime }
  const previousWx = global.wx
  const calls = []
  const chosen = { path: 'wxfile://lost-response.tmp', name: 'synthetic.pdf', size: 240000 }
  const receipt = { documentId, versionId: nextVersionId, category: 'RESUME', revision: 2, sizeBytes: chosen.size,
    mimeType: 'application/pdf' }
  const target = { documentId, expectedRevision: 1 }
  let attempts = 0
  let switchSessionOnFailure = false
  global.wx = {
    chooseMessageFile(options) { options.success({ tempFiles: [chosen] }) },
    uploadFile(options) {
      calls.push(options)
      if (switchSessionOnFailure) {
        switchSessionOnFailure = false
        api.setAccessToken(replacementToken)
        options.fail({ errMsg: 'request:fail timeout' })
      } else if (attempts++ === 0) options.fail({ errMsg: 'request:fail timeout' })
      else options.success({ statusCode: 200, data: JSON.stringify(receipt) })
    }
  }
  try {
    Object.assign(runtime, { STUDENT_APPLICATION_HUB_ENABLED: true, apiBaseUrl: () => origin,
      accountEnvironment: () => 'develop', isDemo: () => false })
    api.setAccessToken(existingToken)
    const file = await hub.chooseMaterial()
    await assert.rejects(hub.uploadMaterial(student, 'RESUME', file, target), { code: 'STUDENT_HUB_UPLOAD_FAILED' })
    const saved = await hub.uploadMaterial(student, 'RESUME', file, target)
    assert.deepEqual(saved, receipt)
    assert.equal(calls.length, 2)
    assert.equal(calls[0].filePath, calls[1].filePath)
    assert.equal(calls[0].header.Authorization, calls[1].header.Authorization)
    assert.equal(calls[0].header['Idempotency-Key'], calls[1].header['Idempotency-Key'])
    assert.deepEqual(calls[0].formData, calls[1].formData)
    assert.equal(calls[1].formData.revision, '1', 'a replay retains the pre-upload revision')
    assert.equal(calls[1].url, origin + pathPrefix + '/' + student + '/materials/' + documentId)
    const beforeSwitch = await hub.chooseMaterial()
    api.setAccessToken(replacementToken)
    const callsBeforeSwitch = calls.length
    await assert.rejects(hub.uploadMaterial(student, 'RESUME', beforeSwitch, target), { code: 'SIGN_IN_REQUIRED' })
    assert.equal(calls.length, callsBeforeSwitch, 'session change after picking prevents the first network upload')
    assert.equal(api.accessToken(), replacementToken)
    api.setAccessToken(existingToken)
    const switchedFile = await hub.chooseMaterial()
    switchSessionOnFailure = true
    await assert.rejects(hub.uploadMaterial(student, 'RESUME', switchedFile, target), { code: 'SIGN_IN_REQUIRED' })
    assert.equal(api.accessToken(), replacementToken, 'a newly signed-in session is never cleared by the old request')
    const callsAfterFailure = calls.length
    await assert.rejects(hub.uploadMaterial(student, 'RESUME', switchedFile, target), { code: 'SIGN_IN_REQUIRED' })
    assert.equal(calls.length, callsAfterFailure, 'a failed old-session upload cannot retry under the new account')
  } finally {
    api.setAccessToken('')
    Object.assign(runtime, originalRuntime)
    if (previousWx) global.wx = previousWx
    else delete global.wx
  }
})

test('native page discards an older evidence request and refreshes the authoritative revision after confirmation', async () => {
  const originalHub = { ...hub }
  const previousPage = global.Page
  let definition
  const modulePath = require.resolve('../pages/student-application-hub/index.js')
  global.Page = (input) => { definition = input }
  function pending() {
    let resolve
    return { promise: new Promise((callback) => { resolve = callback }), resolve: value => resolve(value) }
  }
  const a = pending()
  const b = pending()
  const event = (value) => ({ currentTarget: { dataset: { versionId: value, index: 0 } } })
  try {
    require(modulePath)
    const page = { ...definition, generation: 5, data: structuredClone(definition.data), setData(changes) {
      for (const [key, value] of Object.entries(changes)) {
        const [root, field] = key.split('.')
        if (field) this.data[root] = { ...this.data[root], [field]: value }
        else this.data[root] = value
      }
    } }
    page.setData({ studentId: student, profile: { studentId: student, revision: 1, sections: {} },
      materials: [{ documentId, versionId }, { documentId, versionId: nextVersionId }] })
    hub.getFieldReview = (_student, _document, version) => version === versionId ? a.promise : b.promise
    const older = page.openReview(event(versionId))
    const newer = page.openReview(event(nextVersionId))
    b.resolve({ profileRevision: 1, candidates: [{ field: 'institution', value: 'Synthetic second version',
      evidenceIndex: 0, target: { section: 'education', property: 'school' }, conflictingEvidence: true }] })
    await newer
    a.resolve({ profileRevision: 1, candidates: [{ field: 'institution', value: 'Synthetic first version',
      evidenceIndex: 0, target: null }] })
    await older
    assert.equal(page.data.reviewMaterial.versionId, nextVersionId)
    assert.equal(page.data.fieldReview.candidates[0].value, 'Synthetic second version')
    const choose = event(nextVersionId)
    page.chooseDecision({ ...choose, detail: { value: '1' } })
    let writes = 0
    hub.submitFieldReview = async (_student, _document, version, body) => {
      writes++
      assert.equal(version, nextVersionId)
      assert.deepEqual(body, { expectedProfileRevision: 1, expectedReviewId: null,
        decisions: [{ evidenceIndex: 0, action: 'USE_EVIDENCE', targetIndex: 0, acknowledgeConflict: true }] })
      return { profileRevision: 2, sections: { education: [{ school: 'Synthetic second version' }] } }
    }
    hub.getProfile = async () => ({ revision: 2, entryMode: 'RESUME_FIRST', source: 'MATERIAL_CONFIRMED',
      sections: { education: [{ school: 'Synthetic second version' }] } })
    await page.submitReview()
    assert.equal(writes, 0, 'conflicting values require an explicit acknowledgement')
    page.toggleConflict({ ...choose, detail: { value: true } })
    await page.submitReview()
    assert.equal(writes, 1)
    assert.equal(page.data.profile.revision, 2)
    assert.equal(page.data.profile.source, 'MATERIAL_CONFIRMED')
    page.onHide()
    assert.deepEqual(page.data.draft, {})
    assert.deepEqual(page.data.materials, [])
    assert.equal(page.data.studentId, '')

    const storedSections = {
      education: [{ school: 'Synthetic A', level: 'PRIMARY' }, { school: 'Synthetic B', program: 'Old programme' }],
      scores: [{ subject: 'Synthetic score', score: '0' }],
      certificates: [{ title: 'Synthetic certificate' }]
    }
    page.setData({ students: [{ studentId: student, displayName: 'Synthetic student' }] })
    hub.getProfile = async () => ({ revision: 5, entryMode: 'GUIDED', sections: storedSections })
    hub.listMaterials = async () => []
    await page.selectStudent({ currentTarget: { dataset: { studentId: student } } })
    page.removeHistoryRow({ currentTarget: { dataset: { section: 'education', rowIndex: 1 } } })
    page.addHistoryRow({ currentTarget: { dataset: { section: 'education' } } })
    page.inputHistoryField({ currentTarget: { dataset: { section: 'education', rowIndex: 1, field: 'school' } },
      detail: { value: 'Synthetic C' } })
    page.removeHistoryRow({ currentTarget: { dataset: { section: 'certificates', rowIndex: 0 } } })
    hub.saveProfile = async (_student, body) => {
      assert.equal(body.expectedRevision, 5)
      assert.deepEqual(body.sections, {
        education: [{ school: 'Synthetic A', level: 'PRIMARY' }, { school: 'Synthetic C' }],
        scores: [{ subject: 'Synthetic score', score: '0' }]
      })
      return { revision: 6, entryMode: 'GUIDED', sections: body.sections }
    }
    await page.saveProfile()
    assert.equal(page.data.profile.revision, 6)
    assert.equal(storedSections.education[1].program, 'Old programme', 'original data is never mutated in-place')
    hub.listApplications = async () => ({ items: [{ id: project, institution: 'Synthetic school', program: 'Synthetic application',
      cycle: '2030 intake', status: 'SUBMITTED', updatedAt: '2026-12-03T01:00:00Z',
      events: [{ status: 'READY', changedAt: '2026-12-03T00:00:00Z' }] }], nextBefore: null })
    await page.loadApplicationHistory()
    assert.equal(page.data.applicationHistory.items[0].label, '已递交')
    assert.equal(page.data.applicationHistory.items[0].events[0].label, '待递交')
    page.onHide()
    assert.deepEqual(page.data.applicationHistory.items, [])
  } finally {
    Object.assign(hub, originalHub)
    delete require.cache[modulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
  }
})

test('native Hub exposes only project-configured extra categories and preserves multiple originals', async () => {
  const originalHub = { ...hub }
  const previousPage = global.Page
  let definition
  const modulePath = require.resolve('../pages/student-application-hub/index.js')
  global.Page = (input) => { definition = input }
  const extraOne = { documentId: extraDocumentId, versionId: extraVersionId, category: 'RECOMMENDATION', revision: 1, sizeBytes: 100 }
  const extraTwo = { documentId: secondExtraDocumentId, versionId: secondExtraVersionId, category: 'RECOMMENDATION', revision: 1, sizeBytes: 110 }
  const chosen = { filePath: 'wxfile://extra', fileName: 'synthetic.pdf', size: 100 }
  const uploads = []
  const otherStudent = 'stu_' + '0'.repeat(31) + '2'
  let stored = [extraOne, extraTwo]
  try {
    require(modulePath)
    const page = {
      ...definition,
      generation: 1,
      routeStudentId: student,
      routeProjectId: project,
      routeSchoolStatus: 'ENROLLED',
      data: structuredClone(definition.data),
      setData(changes) {
        for (const [key, value] of Object.entries(changes)) {
          const [root, field] = key.split('.')
          if (field) this.data[root] = { ...this.data[root], [field]: value }
          else this.data[root] = value
        }
      }
    }
    page.data.students = [{ studentId: student, displayName: 'Synthetic student' },
      { studentId: otherStudent, displayName: 'Another synthetic student' }]
    hub.getProfile = async () => ({ revision: 1, entryMode: 'RESUME_FIRST', sections: {} })
    hub.listMaterials = async (studentId) => ({ items: studentId === student ? stored : [] })
    hub.listProjects = async (studentId) => {
      assert.equal(studentId, student)
      return { items: [{ id: project, domain: 'EDUCATION', status: 'ACTIVE', title: 'Synthetic education service' }], nextBefore: null }
    }
    hub.getProjectChecklist = async () => ({ items: [
      { category: 'RECOMMENDATION', required: true, status: 'MISSING' },
      { category: 'CERTIFICATE', required: false, status: 'MISSING' }
    ] })
    hub.chooseMaterial = async () => chosen
    hub.uploadMaterial = async (studentId, category, _file, options) => {
      assert.equal(studentId, student)
      uploads.push({ category, options })
      const receipt = options.documentId
        ? { documentId: options.documentId, versionId: nextVersionId, category, revision: 2, sizeBytes: 120 }
        : { documentId, versionId, category, revision: 1, sizeBytes: 100 }
      stored = stored.filter((item) => item.documentId !== receipt.documentId).concat(receipt)
      return receipt
    }
    await page.selectStudent({ currentTarget: { dataset: { studentId: student } } })
    assert.deepEqual(page.data.configuredExtraCategories, ['RECOMMENDATION', 'CERTIFICATE'])
    assert.deepEqual(page.data.visibleCategories.filter((item) => item.extra).map((item) => item.key),
      ['RECOMMENDATION', 'CERTIFICATE'])
    assert.equal(page.data.materials.filter((item) => item.category === 'RECOMMENDATION').length, 2)
    hub.getProjectChecklist = async () => { throw { statusCode: 403 } }
    await page.chooseSchoolStatus({ detail: { value: 1 } })
    assert.ok(page.data.visibleCategories.some((item) => item.key === 'RESUME'),
      'a project-scope denial keeps ordinary material cards available')
    await page.uploadMaterial({ currentTarget: { dataset: { category: 'RECOMMENDATION' } } })
    assert.deepEqual(uploads[0], { category: 'RECOMMENDATION', options: {} })
    await page.replaceMaterial({ currentTarget: {
      dataset: { category: 'RECOMMENDATION', documentId: secondExtraDocumentId, revision: '1' }
    } })
    assert.deepEqual(uploads[1], {
      category: 'RECOMMENDATION', options: { documentId: secondExtraDocumentId, expectedRevision: 1 }
    })
    assert.equal(page.data.visibleCategories.find((item) => item.key === 'RECOMMENDATION').materialCount, 3)
    assert.equal(page.data.materials.find((item) => item.documentId === secondExtraDocumentId).versionId, nextVersionId)

    let finishPicker
    hub.chooseMaterial = () => new Promise((resolve) => { finishPicker = resolve })
    const pending = page.uploadMaterial({ currentTarget: { dataset: { category: 'RECOMMENDATION' } } })
    await page.selectStudent({ currentTarget: { dataset: { studentId: otherStudent } } })
    finishPicker(chosen)
    await pending
    assert.equal(uploads.length, 2, 'a picker opened for a different student cannot upload to the new current selection')
    assert.equal(page.data.studentId, otherStudent)
  } finally {
    Object.assign(hub, originalHub)
    delete require.cache[modulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
  }
})

test('native Hub keeps the authorised profile and project usable when materials are unavailable', async () => {
  const originalHub = { ...hub }
  const previousPage = global.Page
  const previousWx = global.wx
  let indexDefinition
  let projectDefinition
  const indexModulePath = require.resolve('../pages/student-application-hub/index.js')
  const projectModulePath = require.resolve('../pages/student-application-hub/project.js')
  let chooseCalls = 0
  let uploadCalls = 0
  let shareCalls = 0
  global.Page = (input) => { indexDefinition = input }
  try {
    require(indexModulePath)
    const indexPage = {
      ...indexDefinition,
      generation: 0,
      routeStudentId: student,
      routeProjectId: '',
      data: structuredClone(indexDefinition.data),
      setData(changes) { this.data = { ...this.data, ...changes } }
    }
    indexPage.data.students = [{ studentId: student, displayName: 'Synthetic student' }]
    hub.getProfile = async () => ({ revision: 4, entryMode: 'RESUME_FIRST', sections: { education: [{ school: 'Synthetic' }] } })
    hub.listMaterials = async () => { throw { statusCode: 403 } }
    hub.chooseMaterial = async () => { chooseCalls++; return { filePath: 'wxfile://unreachable', fileName: 'never.pdf' } }
    hub.uploadMaterial = async () => { uploadCalls++; return {} }
    await indexPage.selectStudent({ currentTarget: { dataset: { studentId: student } } })
    assert.equal(indexPage.data.profile.revision, 4, 'profile remains available after a material-scope denial')
    assert.deepEqual(indexPage.data.materials, [])
    assert.equal(indexPage.data.materialsUnavailable, true)
    assert.equal(indexPage.data.submittedCount, null, 'unavailable materials never fabricate a completion count')
    await indexPage.uploadMaterial({ currentTarget: { dataset: { category: 'RESUME' } } })
    assert.equal(chooseCalls, 0, 'file picker is not opened while material access is unavailable')
    assert.equal(uploadCalls, 0, 'upload handler is not invoked while material access is unavailable')
    assert.match(indexPage.data.error, /材料暂不可读取/)

    const relaunches = []
    global.wx = { reLaunch: (options) => relaunches.push(options) }
    hub.listMaterials = async () => { throw { statusCode: 401 } }
    const authPage = {
      ...indexDefinition,
      generation: 0,
      routeStudentId: student,
      routeProjectId: '',
      data: structuredClone(indexDefinition.data),
      setData(changes) { this.data = { ...this.data, ...changes } }
    }
    authPage.data.students = [{ studentId: student, displayName: 'Synthetic student' }]
    await authPage.selectStudent({ currentTarget: { dataset: { studentId: student } } })
    assert.equal(authPage.data.profile, null, 'a session denial clears the profile instead of becoming a material-only state')
    assert.deepEqual(relaunches, [{ url: '/pages/welcome/index' }])

    global.Page = (input) => { projectDefinition = input }
    require(projectModulePath)
    const projectPage = {
      ...projectDefinition,
      generation: 0,
      routeStudentId: student,
      routeProjectId: project,
      routeSchoolStatus: 'ENROLLED',
      data: structuredClone(projectDefinition.data),
      setData(changes) { this.data = { ...this.data, ...changes } }
    }
    hub.listMaterials = async () => { throw { statusCode: 403 } }
    hub.listProjects = async () => ({ items: [{ id: project, title: 'Synthetic education service', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: null })
    hub.getProjectChecklist = async () => ({ items: [] })
    hub.listProjectSnapshots = async () => ({ items: [], nextBefore: null })
    hub.shareProjectSnapshot = async (_studentId, _projectId, body) => {
      shareCalls++
      assert.deepEqual(body.versionIds, [], 'profile-only sharing never invents unavailable material versions')
      return { id: snapshot, profileRevision: body.profileRevision, materials: [] }
    }
    await projectPage.loadInitial()
    assert.equal(projectPage.data.profileRevision, 4, 'project page keeps the authorised profile revision')
    assert.equal(projectPage.data.projectId, project, 'authorised project remains selectable')
    assert.equal(projectPage.data.materialsUnavailable, true)
    assert.deepEqual(projectPage.data.shareMaterials, [])
    assert.match(projectPage.data.selectedMaterialCountLabel, /材料暂不可读取/)
    projectPage.toggleProfileShare({ detail: { value: true } })
    await projectPage.shareProject()
    assert.equal(shareCalls, 1, 'profile-only project sharing remains available')
    assert.match(projectPage.data.status, /未共享材料原件/)
  } finally {
    Object.assign(hub, originalHub)
    delete require.cache[indexModulePath]
    delete require.cache[projectModulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
    if (previousWx) global.wx = previousWx
    else delete global.wx
  }
})

test('native project discovery is student-scoped, follows a deep-link cursor, and never opens a fallback project', async () => {
  const originalHub = { ...hub }
  const previousPage = global.Page
  let definition
  const modulePath = require.resolve('../pages/student-application-hub/project.js')
  global.Page = (input) => { definition = input }
  const makePage = (routeProjectId) => ({
    ...definition,
    routeStudentId: student,
    routeProjectId,
    routeSchoolStatus: 'ENROLLED',
    generation: 0,
    data: structuredClone(definition.data),
    setData(changes) { this.data = { ...this.data, ...changes } }
  })
  try {
    require(modulePath)
    const calls = []
    hub.getProfile = async (studentId) => {
      assert.equal(studentId, student)
      return { revision: 1, displayName: 'Synthetic student', schoolStatus: 'ENROLLED', sections: {} }
    }
    hub.listMaterials = async (studentId) => {
      assert.equal(studentId, student)
      return { items: [] }
    }
    hub.listProjects = async (studentId, before) => {
      assert.equal(studentId, student, 'discovery never falls back to a family-wide list')
      calls.push(before)
      return before
        ? { items: [{ id: deepProject, title: 'Deep linked education project', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: null }
        : { items: [{ id: project, title: 'First education project', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: deepProject }
    }
    hub.getProjectChecklist = async (studentId, projectId, schoolStatus) => {
      assert.deepEqual([studentId, projectId, schoolStatus], [student, deepProject, 'ENROLLED'])
      return { items: [] }
    }
    hub.listProjectSnapshots = async (studentId, projectId) => {
      assert.deepEqual([studentId, projectId], [student, deepProject])
      return { items: [] }
    }
    const page = makePage(deepProject)
    await page.loadInitial()
    assert.deepEqual(calls, [undefined, deepProject])
    assert.deepEqual(page.data.projects.map((item) => item.id), [project, deepProject])
    assert.equal(page.data.projectId, deepProject)
    assert.equal(page.data.projectTitle, 'Deep linked education project')
    assert.equal(page.data.projectsNextBefore, null)
    assert.equal('stageLabel' in page.data.projects[0], false, 'Canonical discovery does not invent a project stage')

    hub.listProjects = async (studentId, before) => {
      assert.equal(studentId, student)
      assert.equal(before, undefined)
      return { items: [{ id: project, title: 'First education project', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: null }
    }
    const missingPage = makePage(unavailableProject)
    await missingPage.loadInitial()
    assert.equal(missingPage.data.projectId, '', 'a missing deep link cannot silently open another project')
    assert.match(missingPage.data.error, /没有链接中的教育项目授权/)

    let attempts = 0
    hub.getProjectChecklist = async () => ({ items: [] })
    hub.listProjectSnapshots = async () => ({ items: [] })
    hub.listProjects = async (_studentId, before) => {
      if (!before) return { items: [{ id: project, title: 'First education project', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: project }
      if (++attempts === 1) throw new Error('Synthetic transient request failure')
      return { items: [{ id: deepProject, title: 'Deep linked education project', domain: 'EDUCATION', status: 'ACTIVE' }], nextBefore: null }
    }
    const paged = makePage('')
    await paged.loadInitial()
    assert.equal(attempts, 0, 'ordinary project selection initially uses one page')
    await paged.loadMoreProjects()
    assert.equal(paged.data.projectsNextBefore, project, 'failed reads retain the cursor for retry')
    await paged.loadMoreProjects()
    assert.deepEqual(paged.data.projects.map((item) => item.id), [project, deepProject])
    assert.equal(paged.data.projectId, project)
  } finally {
    Object.assign(hub, originalHub)
    delete require.cache[modulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
  }
})

test('native project sharing labels duplicate material originals by ordinal', () => {
  const previousPage = global.Page
  let definition
  const modulePath = require.resolve('../pages/student-application-hub/project.js')
  global.Page = (input) => { definition = input }
  try {
    require(modulePath)
    const rows = definition.buildShareMaterials([
      { versionId: extraVersionId, category: 'RECOMMENDATION', categoryLabel: '推荐信', revision: 1, createdAtLabel: 'A' },
      { versionId: secondExtraVersionId, category: 'RECOMMENDATION', categoryLabel: '推荐信', revision: 1, createdAtLabel: 'B' },
      { versionId: nextVersionId, category: 'CERTIFICATE', categoryLabel: '证书', revision: 2, createdAtLabel: 'C' }
    ], [secondExtraVersionId])
    assert.deepEqual(rows.map((row) => row.label), ['推荐信 · 第1份 · v1', '推荐信 · 第2份 · v1', '证书 · v2'])
    assert.equal(rows[1].checked, true)
  } finally {
    delete require.cache[modulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
  }
})

test('native project shows only exact-snapshot profile field decisions and clears stale results', async () => {
  const originalHub = { ...hub }
  const previousPage = global.Page
  let definition
  const modulePath = require.resolve('../pages/student-application-hub/project.js')
  global.Page = (input) => { definition = input }
  const profileRevision = 4
  const profileDecision = {
    profileRevision,
    canReview: false,
    decisions: [
      { section: 'education', rowIndex: 1, field: 'school', status: 'VERIFIED', note: '已与共享材料一致',
        evidenceVersionId: versionId, reviewedAt: '2026-12-03T01:02:03Z' },
      { section: 'languages', rowIndex: 0, field: 'score', status: 'CHANGES_REQUESTED', note: '请补充成绩单页码',
        evidenceVersionId: null, reviewedAt: '2026-12-03T01:03:03Z' }
    ]
  }
  try {
    require(modulePath)
    const page = {
      ...definition,
      generation: 1,
      routeStudentId: student,
      data: structuredClone(definition.data),
      setData(changes) { this.data = { ...this.data, ...changes } }
    }
    page.data.projectId = project
    page.data.snapshots = [{ id: snapshot, profileRevision }]
    hub.getProjectSnapshot = async () => ({ id: snapshot, profileRevision, sharedAt: '2026-12-03T00:00:00Z',
      materials: [{ versionId, category: 'CERTIFICATE' }] })
    hub.getProjectReview = async () => ({ status: 'PENDING' })
    hub.getProjectProfileReview = async (studentId, projectId, snapshotId) => {
      assert.deepEqual([studentId, projectId, snapshotId], [student, project, snapshot])
      return profileDecision
    }
    await page.loadSnapshot(snapshot, 1, true)
    assert.equal(page.data.currentSnapshot.profileRevision, profileRevision)
    assert.equal(page.data.profileReview.profileRevision, profileRevision)
    assert.equal(page.data.profileReview.canReview, false)
    assert.equal(page.data.profileReview.hasChanges, true)
    assert.equal(page.data.profileReview.decisions[0].evidenceLabel, '证书')
    assert.deepEqual(page.data.profileReview.decisions.map((item) => ({
      section: item.sectionLabel, row: item.rowLabel, field: item.fieldLabel, status: item.statusLabel, note: item.note
    })), [
      { section: '教育经历', row: '第2条', field: '学校', status: '顾问已核验', note: '已与共享材料一致' },
      { section: '语言成绩', row: '第1条', field: '分数', status: '顾问要求补充', note: '请补充成绩单页码' }
    ])

    hub.getProjectProfileReview = async () => { throw { statusCode: 503 } }
    await page.loadSnapshot(snapshot, 1, true)
    assert.equal(page.data.currentSnapshot.profileRevision, profileRevision)
    assert.equal(page.data.profileReview.unavailable, true, 'other authorised snapshot views survive a review outage')
    assert.deepEqual(page.data.profileReview.decisions, [])

    hub.getProjectProfileReview = async () => ({ ...profileDecision, profileRevision: profileRevision - 1 })
    await page.loadSnapshot(snapshot, 1, true)
    assert.equal(page.data.currentSnapshot, null, 'a mismatched revision cannot keep the snapshot open')
    assert.equal(page.data.profileReview, null, 'a mismatched revision cannot retain old decisions')
    assert.match(page.data.error, /固定版本的档案核验与当前档案版本不一致/)
    page.setData({ profileReview: profileDecision })
    page.onHide()
    assert.equal(page.data.profileReview, null, 'hiding the page clears scoped profile outcomes')
  } finally {
    Object.assign(hub, originalHub)
    delete require.cache[modulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
  }
})

test('native upload retry reuses the same private file and version fence, then clears on hide or session change', async () => {
  const originalHub = { ...hub }
  const previousPage = global.Page
  const previousWx = global.wx
  let definition
  const modulePath = require.resolve('../pages/student-application-hub/index.js')
  const chosen = { filePath: 'wxfile://retry-original', fileName: 'synthetic.pdf', size: 220000,
    idempotencyKey: 'retry_key_1234567890' }
  const existing = { documentId, versionId, category: 'RECOMMENDATION', revision: 4, sizeBytes: chosen.size }
  const replacement = { documentId, versionId: nextVersionId, category: 'RECOMMENDATION', revision: 5, sizeBytes: chosen.size }
  const makePage = () => ({
    ...definition,
    generation: 1,
    data: structuredClone(definition.data),
    setData(changes) { this.data = { ...this.data, ...changes } }
  })
  const relaunches = []
  global.Page = (input) => { definition = input }
  global.wx = { reLaunch: (options) => relaunches.push(options) }
  try {
    require(modulePath)
    const page = makePage()
    page.data.students = [{ studentId: student, displayName: 'Synthetic student' }]
    page.data.studentId = student
    page.data.profile = { studentId: student, revision: 2, entryMode: 'RESUME_FIRST', sections: {} }
    page.data.materials = [existing]
    page.data.configuredExtraCategories = ['RECOMMENDATION']
    let pickerCalls = 0
    let uploadCalls = 0
    const uploads = []
    hub.chooseMaterial = async () => { pickerCalls++; return chosen }
    hub.assertUploadSession = () => true
    hub.listMaterials = async () => ({ items: [replacement] })
    hub.uploadMaterial = async (studentId, category, file, options) => {
      uploads.push({ studentId, category, file, options })
      uploadCalls++
      if (uploadCalls === 1) throw Object.assign(new Error('network interrupted'), {
        code: 'STUDENT_HUB_UPLOAD_FAILED'
      })
      return { documentId, versionId: nextVersionId, category, revision: 5, sizeBytes: chosen.size }
    }
    const replacementEvent = { currentTarget: { dataset: {
      category: 'RECOMMENDATION', documentId, revision: '4'
    } } }
    await page.uploadMaterial(replacementEvent)
    assert.equal(pickerCalls, 1, 'initial failure opens the picker only once')
    assert.equal(uploads[0].file, chosen)
    assert.deepEqual(uploads[0].options, { documentId, expectedRevision: 4 })
    assert.equal(page.data.pendingUpload.category, 'RECOMMENDATION')
    assert.equal('filePath' in page.data.pendingUpload, false, 'retry card never exposes the local path')
    assert.equal('idempotencyKey' in page.data.pendingUpload, false, 'retry card never exposes the idempotency key')

    await page.retryUpload({ currentTarget: { dataset: { category: 'RECOMMENDATION' } } })
    assert.equal(uploadCalls, 2)
    assert.equal(uploads[1].file, chosen, 'retry reuses the same in-memory picker payload')
    assert.deepEqual(uploads[1].options, uploads[0].options, 'replacement revision fence is unchanged')
    assert.equal(page.data.pendingUpload, null)
    assert.equal(page.data.materials[0].versionId, nextVersionId)

    uploadCalls = 0
    hub.uploadMaterial = async () => {
      uploadCalls++
      throw Object.assign(new Error('network interrupted'), { code: 'STUDENT_HUB_UPLOAD_FAILED' })
    }
    await page.uploadMaterial({ currentTarget: { dataset: { category: 'RECOMMENDATION' } } })
    assert.ok(page.data.pendingUpload)
    page.onHide()
    assert.equal(page.pendingUploadContext, null, 'leaving the page clears the private retry payload')
    assert.equal(page.data.pendingUpload, null)
    assert.equal(page.data.studentId, '')

    const expiredPage = makePage()
    expiredPage.data.students = [{ studentId: student, displayName: 'Synthetic student' }]
    expiredPage.data.studentId = student
    expiredPage.data.profile = { studentId: student, revision: 2, entryMode: 'RESUME_FIRST', sections: {} }
    expiredPage.data.materials = [existing]
    hub.uploadMaterial = async () => { throw Object.assign(new Error('upload failed'), {
      code: 'STUDENT_HUB_UPLOAD_FAILED', nativeMessage: 'upload file not found'
    }) }
    hub.assertUploadSession = () => true
    await expiredPage.uploadMaterial(replacementEvent)
    assert.equal(expiredPage.data.pendingUpload, null, 'an expired temporary file is not offered for retry')
    assert.match(expiredPage.data.error, /临时文件已失效.*重新选择/)

    const authPage = makePage()
    authPage.data.students = [{ studentId: student, displayName: 'Synthetic student' }]
    authPage.data.studentId = student
    authPage.data.profile = { studentId: student, revision: 2, entryMode: 'RESUME_FIRST', sections: {} }
    authPage.data.materials = [existing]
    hub.uploadMaterial = async () => { throw Object.assign(new Error('network interrupted'), {
      code: 'STUDENT_HUB_UPLOAD_FAILED'
    }) }
    hub.assertUploadSession = () => true
    await authPage.uploadMaterial(replacementEvent)
    assert.ok(authPage.data.pendingUpload)
    hub.assertUploadSession = () => { throw Object.assign(new Error('session changed'), {
      code: 'SIGN_IN_REQUIRED', statusCode: 401
    }) }
    await authPage.retryUpload({ currentTarget: { dataset: { category: 'RECOMMENDATION' } } })
    assert.equal(authPage.pendingUploadContext, null, 'a changed session cannot retry with a new credential')
    assert.equal(authPage.data.pendingUpload, null)
    assert.deepEqual(relaunches, [{ url: '/pages/welcome/index' }])

    const readyPage = () => {
      const candidate = makePage()
      candidate.data.students = [{ studentId: student, displayName: 'Synthetic student' }]
      candidate.data.studentId = student
      candidate.data.profile = { studentId: student, revision: 2, entryMode: 'RESUME_FIRST', sections: {} }
      candidate.data.materials = [existing]
      return candidate
    }
    hub.assertUploadSession = () => true
    for (const statusCode of [403, 409, 415, 503]) {
      const candidate = readyPage()
      hub.uploadMaterial = async () => { throw Object.assign(new Error('upload rejected'), {
        code: statusCode === 503 ? 'STUDENT_HUB_OBJECT_UNAVAILABLE' : 'STUDENT_HUB_DOCUMENT_INVALID', statusCode
      }) }
      await candidate.uploadMaterial(replacementEvent)
      assert.equal(!!candidate.data.pendingUpload, statusCode === 503, `retry state for HTTP ${statusCode}`)
      assert.equal(!!candidate.pendingUploadContext, statusCode === 503)
      if (statusCode === 403) assert.equal(candidate.data.studentId, '', 'permission refusal clears the student view')
    }
    hub.uploadMaterial = async () => { throw Object.assign(new Error('connection interrupted'), {
      code: 'STUDENT_HUB_UPLOAD_FAILED'
    }) }
    for (const clear of ['markMaterialsUnavailable', 'onUnload']) {
      const candidate = readyPage()
      await candidate.uploadMaterial(replacementEvent)
      assert.ok(candidate.data.pendingUpload)
      candidate[clear]()
      assert.equal(candidate.data.pendingUpload, null, `${clear} clears the rendered retry card`)
      assert.equal(candidate.pendingUploadContext, null, `${clear} clears the private file context`)
    }
    const switchingPage = readyPage()
    await switchingPage.uploadMaterial(replacementEvent)
    const otherStudent = 'stu_' + '2'.repeat(32)
    switchingPage.data.students.push({ studentId: otherStudent, displayName: 'Other synthetic student' })
    hub.getProfile = async () => ({ studentId: otherStudent, revision: 1, entryMode: 'RESUME_FIRST', sections: {} })
    hub.listMaterials = async () => ({ items: [] })
    await switchingPage.selectStudent({ currentTarget: { dataset: { studentId: otherStudent } } })
    assert.equal(switchingPage.data.studentId, otherStudent)
    assert.equal(switchingPage.data.pendingUpload, null)
    assert.equal(switchingPage.pendingUploadContext, null)
  } finally {
    Object.assign(hub, originalHub)
    delete require.cache[modulePath]
    if (previousPage) global.Page = previousPage
    else delete global.Page
    if (previousWx) global.wx = previousWx
    else delete global.wx
  }
})
