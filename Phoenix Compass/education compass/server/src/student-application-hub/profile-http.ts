import type { IncomingMessage, ServerResponse } from 'node:http'
import { AppError, errorEnvelope, invariant } from '../domain/errors'

type ProfileCommand =
  | { kind: 'list' }
  | { kind: 'read'; studentId: string }
  | { kind: 'history'; studentId: string; before: number | null }
  | { kind: 'applications'; studentId: string; before: string | null }
  | { kind: 'save'; studentId: string; expectedRevision: number; entryMode: string; sections: object }
export type StudentHubExecutor = (
  authorization: string | undefined, command: ProfileCommand
) => Promise<{ status: string; data?: unknown }>
const studentIdPattern = /^stu_[a-f0-9]{32}$/
const historyRoute = /^\/v1\/student-application-hub\/students\/(stu_[a-f0-9]{32})\/profile\/revisions(?:\/([1-9][0-9]{0,9}))?$/
const applicationsRoute = /^\/v1\/student-application-hub\/students\/(stu_[a-f0-9]{32})\/applications(?:\/([a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}))?$/

const deny = () => new AppError(403, 'STUDENT_HUB_ACCESS_DENIED', '无法访问该学生资料')

/** Mount behind the existing Family OS gateway. The executor must resolve the
 * live Core session and run the candidate SQL in its bound Canonical context. */
export function createStudentHubProfileHandler(execute: StudentHubExecutor) {
  return {
    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      const reply = (status: number, body: unknown) => {
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
        response.end(JSON.stringify(body))
      }
      try {
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '') ||
          ['x-family-id', 'x-principal-id', 'x-student-id', 'x-role', 'x-channel', 'x-source-system'].some(h => request.headers[h] !== undefined)) throw deny()
        const url = new URL(request.url ?? '/', 'http://127.0.0.1')
        invariant(!url.search, 400, 'QUERY_NOT_ALLOWED', '该接口不接受查询参数')
        const [, , , , studentId, resource, extra] = url.pathname.split('/')
        let command: ProfileCommand
        const history = historyRoute.exec(url.pathname)
        const applications = applicationsRoute.exec(url.pathname)
        if (url.pathname === '/v1/student-application-hub/students' && request.method === 'GET') command = { kind: 'list' }
        else if (history) {
          invariant(request.method === 'GET', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          const before = history[2] === undefined ? null : Number(history[2])
          invariant(before === null || before <= 2147483647, 422, 'INVALID_PROFILE', '档案版本无效')
          command = { kind: 'history', studentId: history[1], before }
        }
        else if (applications) {
          invariant(request.method === 'GET', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
          command = { kind: 'applications', studentId: applications[1], before: applications[2] ?? null }
        }
        else {
          invariant(url.pathname.startsWith('/v1/student-application-hub/students/') &&
            studentIdPattern.test(studentId ?? '') && resource === 'profile' && extra === undefined,
            404, 'ROUTE_NOT_FOUND', '接口不存在')
          if (request.method === 'GET') command = { kind: 'read', studentId }
          else {
            invariant(request.method === 'PUT', 405, 'METHOD_NOT_ALLOWED', '请求方式无效')
            invariant(/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? ''),
              415, 'JSON_REQUIRED', '请提交 JSON 格式的资料')
            const body = await readHubJson(request)
            invariant(body && typeof body === 'object' && !Array.isArray(body) &&
              Object.keys(body).sort().join(',') === 'entryMode,expectedRevision,sections', 422, 'INVALID_PROFILE', '学生资料格式无效')
            const { expectedRevision, entryMode, sections } = body as Record<string, unknown>
            invariant(typeof expectedRevision === 'number' && Number.isSafeInteger(expectedRevision) && expectedRevision >= 0 &&
              expectedRevision < 2147483647 && (entryMode === 'RESUME_FIRST' || entryMode === 'GUIDED') &&
              sections && typeof sections === 'object' && !Array.isArray(sections), 422, 'INVALID_PROFILE', '学生资料格式无效')
            command = { kind: 'save', studentId, expectedRevision, entryMode, sections }
          }
        }
        const result = await execute(request.headers.authorization, command)
        if (result.status === 'DENY') throw deny()
        if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_REVISION_CONFLICT', '资料已有更新，请重新读取后再保存')
        if (result.status === 'INVALID') throw new AppError(422, 'INVALID_PROFILE', '学生资料格式无效')
        invariant(result.status === 'ALLOW' && result.data !== undefined, 503, 'STUDENT_HUB_UNAVAILABLE', '学生资料暂不可用')
        reply(200, result.data)
      } catch (error) {
        const result = errorEnvelope(error)
        if (!response.destroyed) reply(result.status, result.body)
      }
    }
  }
}

export async function readHubJson(request: IncomingMessage, maxBytes = 72 * 1024): Promise<unknown> {
  invariant(Number(request.headers['content-length'] ?? 0) <= maxBytes, 413, 'BODY_TOO_LARGE', '学生资料超过限制')
  const start = Date.now()
  const chunks: Buffer[] = []
  let size = 0
  const timer = setTimeout(() => request.destroy(), 5000)
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      const bytes = Buffer.from(chunk)
      size += bytes.length
      if (size > maxBytes) {
        request.resume()
        throw new AppError(413, 'BODY_TOO_LARGE', '学生资料超过限制')
      }
      chunks.push(bytes)
    }
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
    } catch {
      throw new AppError(400, 'INVALID_JSON', '请求内容格式无效')
    }
  } catch (error) {
    if (Date.now() >= start + 5000) throw new AppError(408, 'BODY_TIMEOUT', '读取学生资料超时')
    throw error
  } finally {
    clearTimeout(timer)
  }
}
