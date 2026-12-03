import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname } from 'node:path'
import { AppError, errorEnvelope, invariant } from '../domain/errors'
import { readApplicationMaterial, validateApplicationFilename } from './documents'
import { readMaterialCategory } from './material-requirements'
import type { createStudentHubMaterialService } from './material-store'
import { parseFieldReviewRequest } from './field-review'
import { readHubJson } from './profile-http'

type MaterialService = ReturnType<typeof createStudentHubMaterialService>
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const base = '/v1/student-application-hub/students/'
const route = new RegExp(`^${base}(stu_[a-f0-9]{32})/materials(?:/(${uuid})(?:/versions/(${uuid})(?:/(download|field-review))?)?)?$`)
const fileExtensions = new Set(['pdf', 'docx', 'jpg', 'png'])
const comparableExtension = (extension: string) => extension === 'jpeg' ? 'jpg' : extension

export function createStudentHubMaterialHandler(service: MaterialService) {
  let activeUploads = 0
  return {
    async handle(request: IncomingMessage, response: ServerResponse) {
      response.setHeader('Cache-Control', 'private, no-store')
      response.setHeader('X-Content-Type-Options', 'nosniff')
      response.setHeader('Referrer-Policy', 'no-referrer')
      const json = (status: number, data: unknown) => {
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
        response.end(JSON.stringify(data))
      }
      try {
        invariant(['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '') &&
          !['x-family-id', 'x-principal-id', 'x-student-id', 'x-role', 'x-channel', 'x-source-system']
            .some(name => request.headers[name] !== undefined), 403, 'STUDENT_HUB_DOCUMENT_DENIED', '无法访问该学生材料')
        const url = new URL(request.url ?? '/', 'http://127.0.0.1')
        invariant(!url.search, 400, 'QUERY_NOT_ALLOWED', '该接口不接受查询参数')
        const match = route.exec(url.pathname)
        invariant(match, 404, 'ROUTE_NOT_FOUND', '接口不存在')
        const [, student, documentId, versionId, subresource] = match
        const auth = request.headers.authorization
        if (request.method === 'GET' && !documentId) return json(200, await service.list(auth, student))
        // WeChat uploadFile uses multipart POST for both creation and replacement.
        if (!versionId && (request.method === 'POST' || (request.method === 'PUT' && documentId))) {
          const requestKey = request.headers['idempotency-key']
          invariant(typeof requestKey === 'string' && /^[a-zA-Z0-9_-]{16,96}$/.test(requestKey),
            400, 'IDEMPOTENCY_KEY_REQUIRED', '请刷新后重新上传材料')
          invariant(activeUploads < 2, 429, 'UPLOAD_BUSY', '当前正在处理其他材料，请稍后重试')
          activeUploads++
          try {
            await service.authorize(auth, student)
            const file = await readApplicationMaterial(request)
            const fields = Object.keys(file.fields).filter(field => field !== 'fileExtension').sort().join(',')
            invariant(fields === (documentId ? 'category,revision' : 'category'), 422, 'UPLOAD_FIELD_INVALID', '上传字段无效')
            if (file.fields.fileExtension !== undefined) {
              // Some WeChat pickers return an opaque temporary filename. The
              // optional hint replaces only its absent or .tmp extension, and
              // the existing MIME, magic bytes and parser checks still apply.
              validateApplicationFilename(file.originalName)
              const extension = comparableExtension(extname(file.originalName).slice(1).toLowerCase())
              const declared = comparableExtension(file.fields.fileExtension)
              invariant(request.method === 'POST' && fileExtensions.has(declared) &&
                (extension === declared || extension === '' || extension === 'tmp'),
                415, 'FILE_TYPE_UNSUPPORTED', '文件类型和扩展名不一致')
              if (extension !== declared) file.originalName = 'upload.' + declared
            }
            const category = readMaterialCategory(file.fields.category)
            invariant(category !== 'IDENTITY_PROOF', 422, 'IDENTITY_MATERIAL_REQUIRES_SEPARATE_SCOPE', '该材料需要单独的身份资料授权')
            let target: { documentId: string; expected: number } | undefined
            if (documentId) {
              invariant(/^[1-9][0-9]{0,8}$/.test(file.fields.revision), 422, 'STUDENT_HUB_DOCUMENT_INVALID', '材料版本无效')
              target = { documentId, expected: Number(file.fields.revision) }
            }
            return json(documentId ? 200 : 201, await service.upload(auth, student, file, category, requestKey, target))
          } finally { activeUploads-- }
        }
        if (documentId && versionId && subresource === 'field-review') {
          if (request.method === 'GET') return json(200, await service.fields(auth, student, documentId, versionId))
          invariant(request.method === 'POST', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          invariant(/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? ''),
            415, 'JSON_REQUIRED', '请提交 JSON 格式的资料')
          const input = parseFieldReviewRequest(await readHubJson(request, 16 * 1024))
          return json(200, await service.confirmFields(auth, student, documentId, versionId, input))
        }
        if (documentId && versionId && request.method === 'GET') {
          const data = await service.read(auth, student, documentId, versionId)
          if (!subresource) return json(200, data.metadata)
          response.writeHead(200, {
            'Content-Type': 'application/octet-stream', 'Content-Length': data.bytes.length,
            'Content-Disposition': `attachment; filename="material-${versionId}.${data.extension}"`
          })
          response.end(data.bytes)
          return
        }
        if (documentId && versionId && !subresource && request.method === 'DELETE') {
          return json(200, await service.withdraw(auth, student, documentId, versionId))
        }
        throw new AppError(405, 'METHOD_NOT_ALLOWED', '请求方式无效')
      } catch (error) {
        const result = errorEnvelope(error)
        if (!response.destroyed && !response.headersSent) json(result.status, result.body)
        else if (!response.writableEnded) response.destroy()
      }
    }
  }
}
