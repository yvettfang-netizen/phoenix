const api = require('./api')
const runtime = require('../config/runtime')
const { createIdempotencyKey } = require('./education-compass')

const prefix = '/v1/student-application-hub'
const studentPattern = /^stu_[a-f0-9]{32}$/
const versionPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const allowedCategories = new Set([
  'RESUME', 'TRANSCRIPT', 'LANGUAGE', 'ENROLLMENT', 'GRADUATION', 'DEGREE', 'SUPPLEMENTAL',
  'RECOMMENDATION', 'PERSONAL_STATEMENT', 'CERTIFICATE', 'PORTFOLIO'
])
const maxFileSize = 10 * 1024 * 1024
const extensions = ['pdf', 'docx', 'jpg', 'jpeg', 'png']
const uploadSessions = new WeakMap()
const schoolStatuses = new Set(['ENROLLED', 'GRADUATED', 'UNDETERMINED'])
const documentTypes = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/jpeg': 'jpg',
  'image/png': 'png'
}

function failure(message, code, statusCode) {
  return new api.ApiError(message, { code, statusCode })
}

function isAvailable() {
  if (runtime.STUDENT_APPLICATION_HUB_ENABLED !== true || runtime.isDemo() ||
      !['develop', 'trial'].includes(runtime.accountEnvironment())) return false
  try { return /^https:\/\//i.test(runtime.apiBaseUrl()) } catch (_) { return false }
}

function requireEnabled() {
  if (!isAvailable()) throw failure('学生申请资料中心暂未开放', 'STUDENT_HUB_UNAVAILABLE', 503)
}

function safeId(value, pattern) {
  if (typeof value !== 'string' || !pattern.test(value)) throw failure('请刷新后重新选择资料', 'STUDENT_HUB_REFERENCE_INVALID', 422)
  return value
}

function studentPath(studentId) { return prefix + '/students/' + safeId(studentId, studentPattern) }
function materialPath(studentId, id) { return studentPath(studentId) + '/materials' + (id ? '/' + safeId(id, versionPattern) : '') }
function versionPath(studentId, id, versionId) {
  return materialPath(studentId, id) + '/versions/' + safeId(versionId, versionPattern)
}
function projectPath(studentId, projectId) {
  return studentPath(studentId) + '/projects/' + safeId(projectId, versionPattern)
}
function projectListPath(studentId, before) {
  const path = studentPath(studentId) + '/projects'
  return before === undefined || before === null ? path : path + '/before/' + safeId(before, versionPattern)
}
function snapshotPath(studentId, projectId, snapshotId) {
  return projectPath(studentId, projectId) + '/snapshots' + (snapshotId ? '/' + safeId(snapshotId, versionPattern) : '')
}

function retainSession(token) {
  if (api.accessToken() !== token) throw failure('登录已更新，请重新打开资料', 'SIGN_IN_REQUIRED', 401)
}

function assertUploadSession(chosen) {
  const token = chosen && typeof chosen === 'object' ? (uploadSessions.get(chosen) || '') : ''
  if (token) retainSession(token)
  return true
}

async function request(path, options) {
  requireEnabled()
  const { token } = api.authenticatedTarget(path)
  const value = await api.request(path, options)
  retainSession(token)
  return value
}

function pickWith(method, options) {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx[method] !== 'function') {
      reject(failure('当前微信版本不支持该选择方式', 'STUDENT_HUB_PICKER_UNAVAILABLE'))
      return
    }
    wx[method]({
      ...options,
      success: resolve,
      fail(error) {
        if (/\bcancel\b/i.test(error && error.errMsg || '')) resolve(null)
        else reject(failure('未能读取所选文件，请重试', 'STUDENT_HUB_PICK_FAILED'))
      }
    })
  })
}

function fileInfo(chosen) {
  const filePath = chosen && chosen.filePath
  const fileName = chosen && chosen.fileName
  const extension = typeof fileName === 'string' ? fileName.split('.').pop().toLowerCase() : ''
  if (typeof filePath !== 'string' || !filePath || /[\u0000-\u001f]/.test(filePath) ||
      typeof fileName !== 'string' || !fileName.includes('.') || !extensions.includes(extension)) {
    throw failure('仅支持 PDF、DOCX、JPG/JPEG 和 PNG', 'FILE_TYPE_UNSUPPORTED', 415)
  }
  if (!Number.isInteger(chosen.size) || chosen.size < 1 || chosen.size > maxFileSize) {
    throw failure('文件为空或超过 10 MB', 'FILE_SIZE_INVALID', 413)
  }
  return { filePath, fileName, size: chosen.size, extension }
}

async function chooseMaterial() {
  requireEnabled()
  const { token } = api.authenticatedTarget(prefix + '/students')
  const photo = typeof wx.showActionSheet === 'function' && typeof wx.chooseMedia === 'function'
  const source = photo ? await pickWith('showActionSheet', { itemList: ['从微信会话选择文件', '从相册选择照片'] }) : { tapIndex: 0 }
  if (!source) return null
  retainSession(token)
  const picked = source.tapIndex === 1
    ? await pickWith('chooseMedia', { count: 1, mediaType: ['image'], sourceType: ['album'], sizeType: ['original'] })
    : await pickWith('chooseMessageFile', { count: 1, type: 'all' })
  if (!picked) return null
  retainSession(token)
  const file = picked.tempFiles && picked.tempFiles[0]
  const filePath = file && (file.path || file.tempFilePath)
  const fileName = file && (file.name || (typeof filePath === 'string' ? filePath.split('/').pop() : ''))
  const chosen = { ...fileInfo({ filePath, fileName, size: file && file.size }), idempotencyKey: createIdempotencyKey('hub_upload') }
  // Bind the picker result to the session that authorized the picker before
  // returning it to the page. A session change between picker completion and
  // the first upload is therefore rejected just like a retry.
  uploadSessions.set(chosen, token)
  return chosen
}

function uploadResponse(response, token, documentId, category) {
  const status = response && response.statusCode
  let body
  try { body = JSON.parse(response && response.data) } catch (_) { body = null }
  if (status === 401) api.clearAccessTokenIfCurrent(token)
  else retainSession(token)
  if (status !== (documentId ? 200 : 201)) {
    const code = body && body.error && body.error.code
    throw failure('材料上传未完成', typeof code === 'string' ? code : 'STUDENT_HUB_UPLOAD_FAILED', status)
  }
  retainSession(token)
  if (!body || !versionPattern.test(body.documentId) || !versionPattern.test(body.versionId) ||
      (documentId && body.documentId !== documentId) || body.category !== category ||
      !Number.isInteger(body.revision) || body.revision < 1) {
    throw failure('未能核验上传回执，请刷新材料列表', 'INVALID_RESPONSE')
  }
  return body
}

async function uploadMaterial(studentId, category, chosen, options = {}) {
  requireEnabled()
  const { filePath, extension } = fileInfo(chosen)
  if (!allowedCategories.has(category)) throw failure('材料分类无效', 'STUDENT_HUB_DOCUMENT_INVALID', 422)
  const { documentId, expectedRevision } = options
  if (documentId && (!Number.isInteger(expectedRevision) || expectedRevision < 1 || expectedRevision > 999999999)) {
    throw failure('材料版本已更新，请刷新列表', 'STUDENT_HUB_DOCUMENT_INVALID', 422)
  }
  const { token, url } = api.authenticatedTarget(materialPath(studentId, documentId))
  // A failed upload can be retried with the same temporary file and idempotency
  // key, but never with a newly acquired session. Keep this binding private in
  // a WeakMap keyed by the in-memory picker payload; it never enters page data
  // or persistent storage, and it also supports frozen picker payloads.
  const boundToken = chosen && typeof chosen === 'object' ? (uploadSessions.get(chosen) || '') : ''
  if (boundToken && boundToken !== token) {
    throw failure('登录已更新，请重新打开资料', 'SIGN_IN_REQUIRED', 401)
  }
  if (chosen && typeof chosen === 'object' && !boundToken) uploadSessions.set(chosen, token)
  const idempotencyKey = typeof chosen.idempotencyKey === 'string' && /^[a-zA-Z0-9_-]{16,96}$/.test(chosen.idempotencyKey)
    ? chosen.idempotencyKey : createIdempotencyKey('hub_upload')
  const response = await new Promise((resolve, reject) => wx.uploadFile({
    url, filePath, name: 'file', timeout: 45000,
    header: { Authorization: 'Bearer ' + token, 'Idempotency-Key': idempotencyKey },
    formData: { category, fileExtension: extension, ...(documentId ? { revision: String(expectedRevision) } : {}) },
    success: resolve,
    fail: (error) => {
      try {
        // A network callback can arrive after the user has signed in as a
        // different account. Do not retain the old file/key as retryable data
        // in that case.
        retainSession(token)
      } catch (sessionError) {
        reject(sessionError)
        return
      }
      const failureValue = failure('上传连接中断，请重试；若文件已失效请重新选择。', 'STUDENT_HUB_UPLOAD_FAILED')
      if (error && typeof error.errMsg === 'string') failureValue.nativeMessage = error.errMsg
      reject(failureValue)
    }
  }))
  return uploadResponse(response, token, documentId, category)
}

async function openPrivateFile(path, type, stillCurrent) {
  requireEnabled()
  if (!stillCurrent()) return false
  const { token, url } = api.authenticatedTarget(path)
  const response = await new Promise((resolve, reject) => wx.downloadFile({
    url, timeout: 30000, header: { Authorization: 'Bearer ' + token },
    success: resolve,
    fail: () => reject(failure('材料下载未完成', 'STUDENT_HUB_DOWNLOAD_FAILED'))
  }))
  if (response && response.statusCode === 401) api.clearAccessTokenIfCurrent(token)
  if (!response || response.statusCode !== 200 || typeof response.tempFilePath !== 'string' || !response.tempFilePath) {
    throw failure('当前版本无法下载', 'STUDENT_HUB_DOWNLOAD_FAILED', response && response.statusCode)
  }
  retainSession(token)
  if (!stillCurrent()) return false
  const filePath = response.tempFilePath
  await new Promise((resolve, reject) => {
    const fail = () => reject(failure('微信未能打开该文件', 'STUDENT_HUB_PREVIEW_FAILED'))
    if (type === 'jpg' || type === 'png') wx.previewImage({ current: filePath, urls: [filePath], success: resolve, fail })
    else wx.openDocument({ filePath, fileType: type, showMenu: false, success: resolve, fail })
  })
  return true
}

async function openMaterial(studentId, documentId, versionId, stillCurrent = () => true) {
  const version = versionPath(studentId, documentId, versionId)
  const material = await request(version)
  const type = material && documentTypes[material.mimeType]
  if (!type || material.versionId !== versionId || material.documentId !== documentId ||
      (!Number.isInteger(material.size) && !Number.isInteger(material.sizeBytes))) {
    throw failure('未能核验材料版本', 'INVALID_RESPONSE')
  }
  return openPrivateFile(version + '/download', type, stillCurrent)
}

async function listProjects(studentId, before) {
  const result = await request(projectListPath(studentId, before))
  if (!result || !Array.isArray(result.items) ||
      !Object.prototype.hasOwnProperty.call(result, 'nextBefore') ||
      (result.nextBefore !== null && (!versionPattern.test(result.nextBefore)))) {
    throw failure('未能读取已授权项目', 'INVALID_RESPONSE')
  }
  return {
    items: result.items.filter((item) => item && item.domain === 'EDUCATION' && item.status === 'ACTIVE' &&
      versionPattern.test(item.id) && typeof item.title === 'string' && item.title.trim()).map((item) => ({
      id: item.id,
      title: item.title.trim(),
      domain: 'EDUCATION',
      status: 'ACTIVE'
    })),
    nextBefore: result.nextBefore
  }
}

function getProjectChecklist(studentId, projectId, schoolStatus) {
  if (!schoolStatuses.has(schoolStatus)) throw failure('请选择学籍状态', 'STUDENT_HUB_REFERENCE_INVALID', 422)
  return request(projectPath(studentId, projectId) + '/checklist/' + schoolStatus.toLowerCase())
}

function listProfileRevisions(studentId, before) {
  if (before !== undefined && (!Number.isInteger(before) || before < 1 || before > 2147483647)) {
    throw failure('档案版本无效', 'STUDENT_HUB_REFERENCE_INVALID', 422)
  }
  return request(studentPath(studentId) + '/profile/revisions' + (before === undefined ? '' : '/' + before))
}

function createProjectShareKey() { return createIdempotencyKey('hub_share') }

function shareProjectSnapshot(studentId, projectId, data, idempotencyKey = createProjectShareKey()) {
  if (typeof idempotencyKey !== 'string' || !/^[a-zA-Z0-9_-]{16,96}$/.test(idempotencyKey)) {
    throw failure('请刷新后重新共享', 'IDEMPOTENCY_KEY_REQUIRED', 422)
  }
  return request(snapshotPath(studentId, projectId), { method: 'POST', data,
    headers: { 'Idempotency-Key': idempotencyKey } })
}

function openProjectReport(studentId, projectId, snapshotId, reviewId, format, stillCurrent = () => true) {
  if (format !== 'pdf' && format !== 'xlsx') throw failure('报告格式无效', 'STUDENT_HUB_REFERENCE_INVALID', 422)
  const path = snapshotPath(studentId, projectId, safeId(snapshotId, versionPattern))
  return openPrivateFile(path + '/review/exports/' + safeId(reviewId, versionPattern) + '.' + format, format, stillCurrent)
}

module.exports = {
  isAvailable,
  listStudents: () => request(prefix + '/students'),
  getProfile: studentId => request(studentPath(studentId) + '/profile'),
  listProfileRevisions,
  listApplications: (studentId, before) => request(studentPath(studentId) + '/applications' +
    (before === undefined ? '' : '/' + safeId(before, versionPattern))),
  saveProfile: (studentId, data) => request(studentPath(studentId) + '/profile', { method: 'PUT', data }),
  listMaterials: studentId => request(materialPath(studentId)),
  chooseMaterial,
  assertUploadSession,
  uploadMaterial,
  withdrawMaterial: (studentId, documentId, versionId) =>
    request(versionPath(studentId, documentId, versionId), { method: 'DELETE' }),
  openMaterial,
  getFieldReview: (studentId, documentId, versionId) =>
    request(versionPath(studentId, documentId, versionId) + '/field-review'),
  submitFieldReview: (studentId, documentId, versionId, data) =>
    request(versionPath(studentId, documentId, versionId) + '/field-review', { method: 'POST', data }),
  listProjects,
  getProjectChecklist,
  createProjectShareKey,
  shareProjectSnapshot,
  listProjectSnapshots: (studentId, projectId) => request(snapshotPath(studentId, projectId)),
  getProjectSnapshot: (studentId, projectId, snapshotId) =>
    request(snapshotPath(studentId, projectId, safeId(snapshotId, versionPattern))),
  withdrawProjectSnapshot: (studentId, projectId, snapshotId) =>
    request(snapshotPath(studentId, projectId, safeId(snapshotId, versionPattern)), { method: 'DELETE' }),
  getProjectReview: (studentId, projectId, snapshotId) =>
    request(snapshotPath(studentId, projectId, safeId(snapshotId, versionPattern)) + '/review'),
  getProjectProfileReview: (studentId, projectId, snapshotId) =>
    request(snapshotPath(studentId, projectId, safeId(snapshotId, versionPattern)) + '/profile-review'),
  getProjectMaterialReview: (studentId, projectId, snapshotId, versionId) =>
    request(snapshotPath(studentId, projectId, safeId(snapshotId, versionPattern)) +
      '/materials/' + safeId(versionId, versionPattern) + '/review'),
  openProjectReport
}
