import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { AppError, invariant } from '../domain/errors'
import { workbenchUuid } from '../services/service-workbench'
import { MAX_DOCUMENT_BYTES, prepareApplicationMaterial, type FileInspection, type UploadedFile } from './documents'
import type { MaterialCategory } from './material-requirements'
import { createStudentHubContextExecutor, type StudentHubProfileDependencies } from './profile-store'
import { previewFieldReview, prepareFieldReview, type parseFieldReviewRequest, type ReviewState } from './field-review'

export interface StudentHubMaterialDependencies {
  activeKeyId: string
  keyring: ReadonlyMap<string, Buffer>
  retentionDays: number
}

type Operation = 'PREFLIGHT' | 'LIST' | 'STORE' | 'READ' | 'CHECK' | 'WITHDRAW'
type Data = Record<string, unknown> | Array<Record<string, unknown>>
type Result = { status: string; data?: Data; sealed?: Buffer }
type Metadata = { originalName: string; inspection: FileInspection }
const mimeExtensions: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/jpeg': 'jpg',
  'image/png': 'png'
}
const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
const unavailable = () => new AppError(503, 'STUDENT_HUB_OBJECT_UNAVAILABLE', '暂时无法安全读取材料')
const aad = (version: string, sha256: string, key: string) => Buffer.from(`phoenix/student-hub/v1/${version}/${sha256}/${key}`, 'utf8')
const metadataLimit = 250 * 1024

function copyKeyring(keyring: ReadonlyMap<string, Buffer>) {
  const keys = new Map([...keyring].map(([id, value]) => [id, Buffer.from(value)]))
  if ([...keys].some(([id, bytes]) => !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || bytes.length !== 32)) throw unavailable()
  return keys
}

function openOriginal(keys: ReadonlyMap<string, Buffer>, versionId: string,
  data: Record<string, unknown> | undefined, sealed: Buffer | undefined) {
  if (!data || !sealed) throw unavailable()
  const { keyId, sha256, mimeType, sizeBytes, parserStatus } = data
  try {
    invariant(typeof keyId === 'string' && typeof sha256 === 'string' && typeof mimeType === 'string' &&
      Object.hasOwn(mimeExtensions, mimeType) && typeof sizeBytes === 'number' && Number.isSafeInteger(sizeBytes) &&
      sizeBytes > 0 && sizeBytes <= MAX_DOCUMENT_BYTES && sealed.length >= sizeBytes + 32, 503, 'STUDENT_HUB_OBJECT_UNAVAILABLE', '')
    const key = keys.get(keyId)
    if (!key) throw unavailable()
    const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12))
    decipher.setAAD(aad(versionId, sha256, keyId))
    decipher.setAuthTag(sealed.subarray(12, 28))
    const plain = Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()])
    const length = plain.readUInt32BE(0)
    if (!length || length > metadataLimit || plain.length !== length + sizeBytes + 4) throw unavailable()
    const metadata: Metadata = JSON.parse(plain.subarray(4, 4 + length).toString('utf8'))
    const bytes = plain.subarray(4 + length)
    if (hash(bytes) !== sha256 || metadata.inspection?.mimeType !== mimeType ||
      metadata.inspection.status !== parserStatus || typeof metadata.originalName !== 'string') throw unavailable()
    return { metadata, bytes, extension: mimeExtensions[mimeType] }
  } catch { throw unavailable() }
}

export function createStudentHubOriginalReader(keyring: ReadonlyMap<string, Buffer>) {
  const keys = copyKeyring(keyring)
  return (versionId: string, data: Record<string, unknown> | undefined, sealed: Buffer | undefined) =>
    openOriginal(keys, versionId, data, sealed)
}

/** Encryption keys come only from trusted server composition. Canonical commits
 * the sealed original and its version together, including on idempotent retries. */
export function createStudentHubMaterialService(deps: StudentHubMaterialDependencies,
  execute: ReturnType<typeof createStudentHubContextExecutor>) {
  const keys = copyKeyring(deps.keyring)
  const { activeKeyId, retentionDays } = deps
  const activeKey = keys.get(activeKeyId)
  if (!activeKey || !Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365) throw unavailable()

  const command = async (authorization: string | undefined, student: string, op: Operation,
    document?: string, version?: string, input?: object, sealed?: Buffer) => {
    const result = await execute<Result>(authorization, { status: 'DENY' }, async client => {
      const { rows: [row] } = await client.query(
        'SELECT result,object_bytes FROM education.student_hub_material($1,$2,$3,$4,$5::jsonb,$6)',
        [student, op, document ?? null, version ?? null, input ? JSON.stringify(input) : null, sealed ?? null]
      )
      return { ...row.result, sealed: row.object_bytes ?? undefined }
    })
    if (result.status === 'DENY') throw new AppError(403, 'STUDENT_HUB_DOCUMENT_DENIED', '无法访问该学生材料')
    if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_DOCUMENT_CONFLICT', '材料版本或上传操作已变更，请刷新后重试')
    if (result.status === 'INVALID') throw new AppError(422, 'STUDENT_HUB_DOCUMENT_INVALID', '材料内容或版本无效')
    if (result.status !== 'ALLOW') throw unavailable()
    return result
  }

  const reviewState = async (authorization: string | undefined, student: string, document: string, version: string,
    input?: ReturnType<typeof prepareFieldReview>) => {
    const result = await execute<{ status: string; data?: ReviewState }>(authorization, { status: 'DENY' }, async client => {
      const { rows: [{ result }] } = await client.query(
        'SELECT education.student_hub_material_review($1,$2,$3,$4::jsonb) AS result',
        [student, document, version, input ? JSON.stringify(input) : null]
      )
      return result
    })
    if (result.status === 'DENY') throw new AppError(403, 'STUDENT_HUB_DOCUMENT_DENIED', '无法访问该学生材料')
    if (result.status === 'CONFLICT') throw new AppError(409, 'STUDENT_HUB_REVIEW_CONFLICT', '资料已更新，请重新核对')
    if (result.status === 'INVALID') throw new AppError(422, 'STUDENT_HUB_REVIEW_INVALID', '字段确认请求无效')
    if (result.status !== 'ALLOW' || !result.data) throw unavailable()
    return result.data
  }
  const service = {
    async authorize(authorization: string | undefined, student: string) {
      await command(authorization, student, 'PREFLIGHT')
    },
    async list(authorization: string | undefined, student: string) {
      const result = await command(authorization, student, 'LIST')
      return result.data
    },
    async upload(authorization: string | undefined, student: string, file: UploadedFile, category: MaterialCategory,
      requestKey: string, target?: { documentId: string; expected: number }) {
      const prepared = await prepareApplicationMaterial(file)
      const mimeType = prepared.inspection.mimeType
      const documentId = target?.documentId ?? workbenchUuid()
      const versionId = workbenchUuid()
      const metadata = Buffer.from(JSON.stringify({ originalName: file.originalName, inspection: prepared.inspection } satisfies Metadata))
      if (metadata.length > metadataLimit) throw unavailable()
      const sizeHeader = Buffer.alloc(4)
      sizeHeader.writeUInt32BE(metadata.length)
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', activeKey, nonce)
      cipher.setAAD(aad(versionId, prepared.sha256, activeKeyId))
      const ciphertext = Buffer.concat([cipher.update(sizeHeader), cipher.update(metadata), cipher.update(prepared.bytes), cipher.final()])
      const sealed = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext])
      const requestSha256 = hash(JSON.stringify({
        category, target: target ?? null, sha256: prepared.sha256, mimeType, originalName: file.originalName
      }))
      return (await command(authorization, student, 'STORE', documentId, versionId, {
        category, expected: target?.expected ?? 0, requestKey, requestSha256, sha256: prepared.sha256,
        sizeBytes: prepared.sizeBytes, mimeType, parserStatus: prepared.inspection.status, keyId: activeKeyId, retentionDays
      }, sealed)).data
    },
    async read(authorization: string | undefined, student: string, documentId: string, versionId: string) {
      const result = await command(authorization, student, 'READ', documentId, versionId)
      const original = openOriginal(keys, versionId, Array.isArray(result.data) ? undefined : result.data, result.sealed)
      await command(authorization, student, 'CHECK', documentId, versionId)
      return original
    },
    async withdraw(authorization: string | undefined, student: string, documentId: string, versionId: string) {
      return (await command(authorization, student, 'WITHDRAW', documentId, versionId)).data
    }
  }
  return {
    ...service,
    async fields(authorization: string | undefined, student: string, document: string, version: string) {
      const { metadata } = await service.read(authorization, student, document, version)
      return previewFieldReview(metadata.inspection, await reviewState(authorization, student, document, version))
    },
    async confirmFields(authorization: string | undefined, student: string, document: string, version: string,
      input: ReturnType<typeof parseFieldReviewRequest>) {
      const { metadata } = await service.read(authorization, student, document, version)
      const before = await reviewState(authorization, student, document, version)
      const prepared = prepareFieldReview(input, metadata.inspection, before)
      const confirmed = await reviewState(authorization, student, document, version, prepared)
      return previewFieldReview(metadata.inspection, confirmed)
    }
  }
}

export function createStudentHubMaterialServiceFromCore(deps: StudentHubProfileDependencies & StudentHubMaterialDependencies,
  execute = createStudentHubContextExecutor(deps)) {
  return createStudentHubMaterialService(deps, execute)
}
