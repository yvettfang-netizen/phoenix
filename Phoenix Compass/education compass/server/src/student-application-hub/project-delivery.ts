import { AppError } from '../domain/errors'
import { createStudentHubOriginalReader } from './material-store'
import { type createStudentHubContextExecutor } from './profile-store'
import {
  renderStudentHubProjectReviewPdf, renderStudentHubProjectReviewXlsx, type StudentHubApprovedReview
} from './project-review-exports'

type Kind = 'PDF' | 'XLSX' | 'MATERIAL'
type Scope = { student: string; project: string; snapshot: string }
type DeliveryResult = { status: string; data?: Record<string, unknown>; sealed?: Buffer }

const unavailable = () => new AppError(503, 'STUDENT_HUB_PROJECT_DELIVERY_UNAVAILABLE', '暂时无法安全提供该文件')
const sha256 = /^[a-f0-9]{64}$/

export function createStudentHubProjectDelivery(execute: ReturnType<typeof createStudentHubContextExecutor>,
  keyring: ReadonlyMap<string, Buffer>) {
  const openOriginal = createStudentHubOriginalReader(keyring)

  async function getDelivery(authorization: string | undefined, scope: Scope, item: string, kind: Kind, recheck: boolean) {
    const result = await execute<DeliveryResult>(authorization, { status: 'DENY' }, async (client, org) => {
      const { rows: [row] } = await client.query(
        'SELECT result,object_bytes FROM education.student_hub_project_delivery($1,$2,$3,$4,$5,$6,$7)',
        [scope.student, scope.project, scope.snapshot, item, kind, recheck, org ?? null]
      )
      return { ...row.result, sealed: row.object_bytes ?? undefined }
    })
    if (result.status === 'DENY') throw new AppError(403, 'STUDENT_HUB_PROJECT_DENIED', '无法访问该项目的学生资料')
    if (result.status === 'NOT_FOUND') {
      throw new AppError(404, 'STUDENT_HUB_PROJECT_APPROVED_VERSION_NOT_FOUND', '当前没有该版本的已批准方案')
    }
    if (result.status !== 'ALLOW' || !result.data) throw unavailable()
    return { data: result.data, sealed: result.sealed }
  }

  return async (authorization: string | undefined, scope: Scope, item: string, kind: Kind) => {
    const { data, sealed } = await getDelivery(authorization, scope, item, kind, false)
    if (kind === 'MATERIAL') {
      const original = openOriginal(item, data, sealed)
      const current = await getDelivery(authorization, scope, item, kind, true)
      if (data.sha256 !== current.data.sha256) throw unavailable()
      return { bytes: original.bytes, mimeType: original.metadata.inspection.mimeType,
        filename: 'application-material-' + item + '.' + original.extension }
    }
    const digest = data.contentSha256
    if (typeof digest !== 'string' || !sha256.test(digest) || data.id !== item ||
      data.projectId !== scope.project || data.snapshotId !== scope.snapshot) throw unavailable()
    const report = data as unknown as StudentHubApprovedReview
    let bytes: Buffer
    try {
      bytes = kind === 'PDF' ? renderStudentHubProjectReviewPdf(report) : renderStudentHubProjectReviewXlsx(report)
    } catch { throw unavailable() }
    const current = await getDelivery(authorization, scope, item, kind, true)
    if (digest !== current.data.contentSha256) throw unavailable()
    return { bytes, filename: 'application-review-' + item + '.' + kind.toLowerCase(),
      mimeType: kind === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  }
}
