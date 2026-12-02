import type { IncomingMessage, ServerResponse } from 'node:http'
import { AppError, errorEnvelope, invariant } from '../domain/errors'
import { workbenchUuid } from '../services/service-workbench'
import { readHubJson } from './profile-http'
import { createStudentHubContextExecutor, type StudentHubProfileDependencies } from './profile-store'

const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}'
const versionId = new RegExp(`^${uuid}$`)
const route = new RegExp(`^/v1/student-application-hub/students/(stu_[a-f0-9]{32})/projects/(${uuid})/snapshots(?:/(${uuid}))?$`)
const deny = () => new AppError(403, 'STUDENT_HUB_PROJECT_DENIED', '无法访问该项目的学生资料')
const invalid = () => new AppError(422, 'STUDENT_HUB_PROJECT_INPUT_INVALID', '请核对档案和材料版本')

export function createStudentHubProjectHandler(deps: StudentHubProfileDependencies) {
  const execute = createStudentHubContextExecutor(deps, 'project')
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
        const match = route.exec(url.pathname)
        invariant(match, 404, 'ROUTE_NOT_FOUND', '接口不存在')
        const [, student, project, snapshot] = match
        let operation: 'CREATE' | 'GET' | 'REVOKE'
        let expected: number | null = null
        let versions: string[] | null = null
        let requestKey: string | null = null
        if (!snapshot && request.method === 'POST') {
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
              [student, project, snapshot ?? workbenchUuid(), operation, expected, versions, org ?? null, requestKey]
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
