import type { IncomingMessage, ServerResponse } from 'node:http'
import { AppError, errorEnvelope, invariant } from '../domain/errors'
import { workbenchUuid } from '../services/service-workbench'
import { readHubJson } from './profile-http'
import { createStudentHubContextExecutor, type StudentHubProfileDependencies } from './profile-store'
import { createStudentHubProjectDelivery } from './project-delivery'
import { applicationMaterialChecklist, type CurrentMaterial, type MaterialRequirement, type SchoolStatus } from './material-requirements'

const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}'
const versionId = new RegExp(`^${uuid}$`)
const familyProjects = '/v1/student-application-hub/students/(stu_[a-f0-9]{32})/projects'
const projectListRoute = new RegExp(`^${familyProjects}(?:/before/(${uuid}))?$`)
const projectPrefix = `${familyProjects}/(${uuid})`
const staffSharesRoute = new RegExp(`^/v1/student-application-hub/projects/(${uuid})/snapshots$`)
const prefix = projectPrefix + '/snapshots'
const route = new RegExp(`^${prefix}(?:/(${uuid})(?:/(review)(/approve)?)?)?$`)
const deliveryRoute = new RegExp(`^${prefix}/(${uuid})/(?:review/exports/(${uuid})\\.(pdf|xlsx)|materials/(${uuid})/download)$`)
const materialReviewRoute = new RegExp(`^${prefix}/(${uuid})/materials/(${uuid})/review$`)
const profileReviewRoute = new RegExp(`^${prefix}/(${uuid})/profile-review$`)
const checklistRoute = new RegExp(`^${projectPrefix}/checklist/(enrolled|graduated|undetermined)$`)
const deny = () => new AppError(403, 'STUDENT_HUB_PROJECT_DENIED', '无法访问该项目的学生资料')
const invalid = () => new AppError(422, 'STUDENT_HUB_PROJECT_INPUT_INVALID', '请核对档案和材料版本')
const invalidReview = () => new AppError(422, 'STUDENT_HUB_PROJECT_REVIEW_INVALID', '请核对方案版本、内容和来源链接')
const invalidMaterialReview = () => new AppError(422, 'STUDENT_HUB_PROJECT_MATERIAL_REVIEW_INVALID', '请核对材料审核决定和备注')
const invalidProfileReview = () => new AppError(422, 'STUDENT_HUB_PROJECT_PROFILE_REVIEW_INVALID', '请核对字段、审核说明和已核验的证据版本')
const reviewSections = new Set(['education', 'scores', 'languages', 'experiences', 'certificates', 'essays'])
const profileDecisionKeys = new Set(['section', 'rowIndex', 'field', 'status', 'note', 'evidenceVersionId'])

function isReviewText(value: unknown): value is string {
  // The Unicode regex only matches unpaired surrogates, which PostgreSQL rejects.
  return typeof value === 'string' && value.trim() !== '' && !/[\u0000\uD800-\uDFFF]/u.test(value)
}

function isReviewItem(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    Object.keys(value).sort().join(',') !== 'assessment,sourceUrl,title') return false
  const { assessment, sourceUrl, title } = value as Record<string, unknown>
  return isReviewText(assessment) && isReviewText(title) && isReviewText(sourceUrl) &&
    sourceUrl.startsWith('https://') && URL.canParse(sourceUrl)
}

async function readReviewChange(request: IncomingMessage, approval: boolean) {
  invariant(/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? ''),
    415, 'JSON_REQUIRED', '请提交 JSON 格式的资料')
  const body = await readHubJson(request, approval ? 1024 : 256 * 1024)
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).sort().join(',') !== (approval ? 'expectedRevision,reviewId' : 'content,expectedRevision')) {
    throw invalidReview()
  }
  const { expectedRevision, reviewId, content } = body as Record<string, unknown>
  if (typeof expectedRevision !== 'number' || !Number.isInteger(expectedRevision) ||
    expectedRevision < (approval ? 1 : 0) || expectedRevision >= 2147483647) throw invalidReview()
  if (approval) {
    if (typeof reviewId !== 'string' || !versionId.test(reviewId)) throw invalidReview()
    return { expectedRevision, reviewId, content: null }
  }
  if (!content || typeof content !== 'object' || Array.isArray(content) ||
    Object.keys(content).sort().join(',') !== 'items,summary') throw invalidReview()
  const { summary, items } = content as Record<string, unknown>
  if (!isReviewText(summary) || !Array.isArray(items) || items.length < 1 || items.length > 20 ||
    !items.every(isReviewItem)) throw invalidReview()
  return { expectedRevision, reviewId: workbenchUuid(), content: JSON.stringify({ summary, items }) }
}

async function readMaterialReviewChange(request: IncomingMessage) {
  invariant(/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? ''),
    415, 'JSON_REQUIRED', '请提交 JSON 格式的资料')
  const body = await readHubJson(request, 8 * 1024)
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).sort().join(',') !== 'decision,note') throw invalidMaterialReview()
  const { decision, note } = body as Record<string, unknown>
  if ((decision !== 'APPROVED' && decision !== 'CHANGES_REQUESTED') ||
    typeof note !== 'string' || note.length > 2000 || /[\u0000\uD800-\uDFFF]/u.test(note)) {
    throw invalidMaterialReview()
  }
  return { decision, note }
}

async function readProfileReviewChange(request: IncomingMessage) {
  invariant(/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? ''),
    415, 'JSON_REQUIRED', '请提交 JSON 格式的资料')
  const body = await readHubJson(request, 32 * 1024)
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).join(',') !== 'decisions') {
    throw invalidProfileReview()
  }
  const { decisions } = body as Record<string, unknown>
  if (!Array.isArray(decisions) || decisions.length < 1 || decisions.length > 20) throw invalidProfileReview()
  return decisions.map(value => {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !profileDecisionKeys.has(key))) throw invalidProfileReview()
    const { section, rowIndex, field, status, note = '', evidenceVersionId = null } = value as Record<string, unknown>
    if (typeof section !== 'string' || !reviewSections.has(section) ||
      typeof rowIndex !== 'number' || !Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex > 29 ||
      typeof field !== 'string' || !/^[a-z][a-zA-Z]{0,31}$/.test(field) ||
      typeof note !== 'string' || Buffer.byteLength(note, 'utf8') > 512 || /[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(note)) {
      throw invalidProfileReview()
    }
    if (status === 'VERIFIED') {
      if (typeof evidenceVersionId !== 'string' || !versionId.test(evidenceVersionId)) throw invalidProfileReview()
    } else if (status !== 'CHANGES_REQUESTED' || evidenceVersionId !== null || note.trim() === '') {
      throw invalidProfileReview()
    }
    return { section, rowIndex, field, status, note: note.trim(), evidenceVersionId }
  })
}

export function createStudentHubProjectHandler(deps: StudentHubProfileDependencies, keyring: ReadonlyMap<string, Buffer>) {
  const execute = createStudentHubContextExecutor(deps, 'project')
  const executeFamily = createStudentHubContextExecutor(deps)
  const deliver = createStudentHubProjectDelivery(execute, keyring)
  let activeDeliveries = 0
  return {
    async handle(request: IncomingMessage, response: ServerResponse) {
      response.setHeader('Cache-Control', 'private, no-store')
      response.setHeader('Referrer-Policy', 'no-referrer')
      response.setHeader('X-Content-Type-Options', 'nosniff')
      const reply = (status: number, data: unknown) => {
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
        response.end(JSON.stringify(data))
      }
      try {
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '') ||
          ['x-family-id', 'x-principal-id', 'x-student-id', 'x-role', 'x-channel', 'x-source-system', 'x-organization-id', 'x-org-id']
            .some(name => request.headers[name] !== undefined)) throw deny()
        const url = new URL(request.url ?? '/', 'http://127.0.0.1')
        invariant(!url.search, 400, 'QUERY_NOT_ALLOWED', '该接口不接受查询参数')
        const familyList = projectListRoute.exec(url.pathname)
        if (familyList) {
          invariant(request.method === 'GET', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const result = await executeFamily<{status: string; data?: unknown}>(
            request.headers.authorization, { status: 'DENY' }, async client => {
              const { rows: [{ result }] } = await client.query(
                'SELECT education.student_hub_family_projects($1,$2) AS result', [familyList[1], familyList[2] ?? null])
              return result
            })
          if (result.status === 'DENY') throw deny()
          invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取教育项目')
          return reply(200, result.data)
        }
        const staffShares = staffSharesRoute.exec(url.pathname)
        if (staffShares) {
          invariant(request.method === 'GET', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const result = await execute<{status: string; data?: unknown}>(request.headers.authorization, { status: 'DENY' }, async (client, org) => {
            const { rows: [{ result }] } = await client.query('SELECT education.student_hub_staff_project_shares($1,$2) AS result',
              [staffShares[1], org ?? null])
            return result
          })
          if (result.status === 'DENY') throw deny()
          invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取该项目的学生资料')
          return reply(200, result.data)
        }
        const checklist = checklistRoute.exec(url.pathname)
        if (checklist) {
          invariant(request.method === 'GET', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const [, student, project, declaredStatus] = checklist
          const result = await execute<{status: string; data?: {requirements: MaterialRequirement[]; sharedMaterials: CurrentMaterial[]}}>(
            request.headers.authorization, { status: 'DENY' }, async client => {
              const { rows: [{ result }] } = await client.query(
                'SELECT education.student_hub_project_checklist($1,$2) AS result', [student, project])
              return result
            })
          if (result.status === 'DENY') throw deny()
          invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取项目材料清单')
          const schoolStatus = declaredStatus.toUpperCase() as SchoolStatus
          const { requirements, sharedMaterials } = result.data
          return reply(200, { configured: requirements.length > 0, schoolStatus,
            items: applicationMaterialChecklist(requirements, schoolStatus, sharedMaterials) })
        }
        const profileReview = profileReviewRoute.exec(url.pathname)
        if (profileReview) {
          const method = request.method
          invariant(method === 'GET' || method === 'POST', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const [, student, project, snapshot] = profileReview
          const decisions = method === 'POST' ? await readProfileReviewChange(request) : null
          const result = await execute<{status: string; data?: unknown}>(request.headers.authorization, { status: 'DENY' },
            async (client, org) => {
              const { rows: [{ result }] } = await client.query(
                'SELECT education.student_hub_project_profile_review($1,$2,$3,$4,$5::jsonb,$6) AS result',
                [student, project, snapshot, method === 'POST' ? 'DECIDE' : 'GET',
                  decisions === null ? null : JSON.stringify(decisions), org ?? null]
              )
              return result
            })
          if (result.status === 'DENY') throw deny()
          if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_PROJECT_PROFILE_REVIEW_TERMINAL', '该字段已有核验决定，请刷新后查看')
          if (result.status === 'INVALID') throw invalidProfileReview()
          invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取该项目的学生资料')
          reply(method === 'POST' ? 201 : 200, result.data)
          return
        }
        const materialReview = materialReviewRoute.exec(url.pathname)
        if (materialReview) {
          const method = request.method
          invariant(method === 'GET' || method === 'POST', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const [, student, project, snapshot, version] = materialReview
          const change = method === 'POST' ? await readMaterialReviewChange(request) : null
          const result = await execute<{status: string; data?: unknown}>(request.headers.authorization, { status: 'DENY' },
            async (client, org) => {
              const { rows: [{ result }] } = await client.query(
                'SELECT education.student_hub_project_material_review($1,$2,$3,$4,$5,$6,$7,$8) AS result',
                [student, project, snapshot, version, method === 'GET' ? 'GET' : 'DECIDE',
                  change?.decision ?? null, change?.note ?? null, org ?? null]
              )
              return result
            })
          if (result.status === 'DENY') throw deny()
          if (result.status === 'NOT_FOUND') throw new AppError(404, 'STUDENT_HUB_PROJECT_MATERIAL_NOT_FOUND', '暂无可查看的材料版本')
          if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_PROJECT_MATERIAL_REVIEW_TERMINAL', '该材料版本已经完成审核')
          if (result.status === 'INVALID') throw invalidMaterialReview()
          invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取该项目的学生资料')
          reply(method === 'POST' ? 201 : 200, result.data)
          return
        }
        const delivery = deliveryRoute.exec(url.pathname)
        if (delivery) {
          invariant(request.method === 'GET', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          invariant(activeDeliveries < 3, 429, 'DOWNLOAD_BUSY', '当前正在准备其他文件，请稍后重试')
          const [, student, project, snapshot, reviewId, format, materialId] = delivery
          activeDeliveries++
          try {
            const file = await deliver(request.headers.authorization, { student, project, snapshot },
              reviewId ?? materialId, materialId ? 'MATERIAL' : format === 'pdf' ? 'PDF' : 'XLSX')
            response.writeHead(200, {
              'Content-Type': file.mimeType, 'Content-Length': file.bytes.length,
              'Content-Disposition': 'attachment; filename="' + file.filename + '"'
            })
            response.end(file.bytes)
            return
          } finally { activeDeliveries-- }
        }
        const match = route.exec(url.pathname)
        invariant(match, 404, 'ROUTE_NOT_FOUND', '接口不存在')
        const [, student, project, snapshot, review, approval] = match
        if (review) {
          const method = request.method
          const operation = method === 'GET' && !approval ? 'GET' :
            method === 'POST' ? (approval ? 'APPROVE' : 'REVIEW') : null
          invariant(operation, 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const change = operation === 'GET' ? null : await readReviewChange(request, Boolean(approval))
          const result = await execute<{ status: string; data?: unknown }>(request.headers.authorization, { status: 'DENY' },
            async (client, org) => {
              const { rows: [{ result }] } = await client.query(
                'SELECT education.student_hub_project_review($1,$2,$3,$4,$5,$6,$7::jsonb,$8) AS result',
                [student, project, snapshot, operation, change?.expectedRevision ?? null,
                  change?.reviewId ?? null, change?.content ?? null, org ?? null]
              )
              return result
            })
          if (result.status === 'DENY') throw deny()
          if (result.status === 'NOT_FOUND') throw new AppError(404, 'STUDENT_HUB_PROJECT_REVIEW_NOT_FOUND', '暂无可查看的方案')
          if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_PROJECT_REVIEW_STALE', '方案版本已变更，请刷新后重试')
          if (result.status === 'INVALID') throw invalidReview()
          invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取该项目的学生资料')
          reply(operation === 'REVIEW' ? 201 : 200, result.data)
          return
        }
        let operation: 'CREATE' | 'GET' | 'REVOKE' | 'LIST'
        let expected: number | null = null
        let versions: string[] | null = null
        let requestKey: string | null = null
        if (!snapshot && request.method === 'GET') operation = 'LIST'
        else if (!snapshot && request.method === 'POST') {
          operation = 'CREATE'
          const key = request.headers['idempotency-key']
          invariant(typeof key === 'string' && /^[a-zA-Z0-9_-]{16,96}$/.test(key),
            400, 'IDEMPOTENCY_KEY_REQUIRED', '请刷新后重新共享')
          requestKey = key
          invariant(/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? ''),
            415, 'JSON_REQUIRED', '请提交 JSON 格式的资料')
          const body = await readHubJson(request, 8 * 1024)
          if (!body || typeof body !== 'object' || Array.isArray(body) ||
            Object.keys(body).sort().join(',') !== 'profileRevision,versionIds') throw invalid()
          const { profileRevision, versionIds } = body as Record<string, unknown>
          if (typeof profileRevision !== 'number' || !Number.isInteger(profileRevision) ||
            profileRevision < 1 || profileRevision > 2147483647 || !Array.isArray(versionIds) || versionIds.length > 20 ||
            !versionIds.every(id => typeof id === 'string' && versionId.test(id)) ||
            new Set(versionIds).size !== versionIds.length) throw invalid()
          expected = profileRevision
          versions = versionIds
        } else if (snapshot && request.method === 'GET') operation = 'GET'
        else if (snapshot && request.method === 'DELETE') operation = 'REVOKE'
        else throw new AppError(405, 'METHOD_NOT_ALLOWED', '请求方式无效')
        const result = await execute<{ status: string; data?: unknown }>(request.headers.authorization, { status: 'DENY' },
          async (client, org) => {
            const { rows: [{ result }] } = await client.query(
              'SELECT education.student_hub_project_snapshot($1,$2,$3,$4,$5,$6::uuid[],$7,$8) AS result',
              [student, project, operation === 'CREATE' ? workbenchUuid() : snapshot ?? null,
                operation, expected, versions, org ?? null, requestKey]
            )
            return result
          })
        if (result.status === 'DENY') throw deny()
        if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_PROJECT_CONFLICT', '档案或共享请求已变更，请刷新后重试')
        if (result.status === 'INVALID') throw invalid()
        invariant(result.status === 'ALLOW' && result.data, 503, 'STUDENT_HUB_PROJECT_UNAVAILABLE', '暂时无法读取该项目的学生资料')
        reply(operation === 'CREATE' ? 201 : 200, result.data)
      } catch (error) {
        const result = errorEnvelope(error)
        if (!response.destroyed && !response.headersSent) reply(result.status, result.body)
      }
    }
  }
}
