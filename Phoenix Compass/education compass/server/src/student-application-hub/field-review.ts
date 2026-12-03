import { AppError, invariant } from '../domain/errors'
import { workbenchUuid } from '../services/service-workbench'
import type { FileInspection } from './documents'

type Section = 'education' | 'scores' | 'languages'
type Row = Record<string, string>
type Sections = Record<string, Row[]>
type Decision = {
  evidenceIndex: number
  action: 'KEEP_CURRENT' | 'NEEDS_HUMAN_REVIEW'
} | {
  evidenceIndex: number
  action: 'USE_EVIDENCE'
  targetIndex: number
  acknowledgeConflict: boolean
}
type Target = { section: Section; property: string; subject?: string }
const targets: Readonly<Partial<Record<string, Target>>> = {
  institution: { section: 'education', property: 'school' },
  major: { section: 'education', property: 'program' },
  degree: { section: 'education', property: 'qualification' },
  graduationDate: { section: 'education', property: 'end' },
  averageScore: { section: 'scores', property: 'score', subject: 'Average' },
  gpa: { section: 'scores', property: 'score', subject: 'GPA' },
  gpaScale: { section: 'scores', property: 'scale', subject: 'GPA' },
  languageExam: { section: 'languages', property: 'exam' },
  languageScore: { section: 'languages', property: 'score' }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const invalid = () => new AppError(422, 'STUDENT_HUB_REVIEW_INVALID', '请选择材料中的有效字段和档案位置')
const conflict = () => new AppError(409, 'STUDENT_HUB_REVIEW_CONFLICT', '资料已更新或内容存在冲突，请重新核对')

export interface ReviewState {
  profileRevision: number
  sections: Sections
  review: { id: string } | null
}

export function parseFieldReviewRequest(value: unknown) {
  const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  invariant(isRecord(value) && Object.keys(value).sort().join(',') === 'decisions,expectedProfileRevision,expectedReviewId',
    422, 'STUDENT_HUB_REVIEW_INVALID', '字段确认请求无效')
  const { decisions, expectedProfileRevision, expectedReviewId } = value
  if (typeof expectedProfileRevision !== 'number' || !Number.isInteger(expectedProfileRevision) ||
    expectedProfileRevision < 1 || expectedProfileRevision > 2147483647 ||
    (expectedReviewId !== null && (typeof expectedReviewId !== 'string' || !uuid.test(expectedReviewId))) ||
    !Array.isArray(decisions) || decisions.length > 20) throw invalid()
  const parsed = decisions.map((d): Decision => {
    if (!isRecord(d) || typeof d.evidenceIndex !== 'number' || !Number.isInteger(d.evidenceIndex) ||
      d.evidenceIndex < 0 || d.evidenceIndex > 149) throw invalid()
    const { evidenceIndex, action } = d
    const keys = Object.keys(d).sort().join(',')
    if ((action === 'KEEP_CURRENT' || action === 'NEEDS_HUMAN_REVIEW') && keys === 'action,evidenceIndex')
      return { evidenceIndex, action }
    if (action === 'USE_EVIDENCE' && keys === 'acknowledgeConflict,action,evidenceIndex,targetIndex' &&
      typeof d.targetIndex === 'number' && Number.isInteger(d.targetIndex) && d.targetIndex >= 0 && d.targetIndex < 30 &&
      typeof d.acknowledgeConflict === 'boolean') return {
        evidenceIndex, action, targetIndex: d.targetIndex, acknowledgeConflict: d.acknowledgeConflict
      }
    throw invalid()
  })
  return { expectedProfileRevision, expectedReviewId, decisions: parsed }
}

export function previewFieldReview(inspection: FileInspection, state: ReviewState) {
  return {
    ...state, parserStatus: inspection.status,
    candidates: inspection.fields.map((field, evidenceIndex, all) => ({
      ...field, evidenceIndex, target: targets[field.field] ?? null,
      conflictingEvidence: all.some(other => other.field === field.field && other.value.trim() !== field.value.trim())
    }))
  }
}

/** Only decrypted, version-bound evidence can supply a value. The caller chooses
 * the target row and separately acknowledges a conflict with existing data or another candidate. */
export function prepareFieldReview(input: ReturnType<typeof parseFieldReviewRequest>, inspection: FileInspection, state: ReviewState) {
  if (input.expectedProfileRevision !== state.profileRevision || input.expectedReviewId !== (state.review?.id ?? null)) throw conflict()
  const found = new Set(inspection.fields.map(field => field.field))
  const seen = new Set<string>()
  const sections = structuredClone(state.sections)
  const touched = new Map<string, { section: Section; index: number }>()
  let manual = !found.size || inspection.status !== 'NEEDS_CONFIRMATION'
  const decisions = input.decisions.map(decision => {
    const evidence = inspection.fields[decision.evidenceIndex]
    if (!evidence || seen.has(evidence.field)) throw invalid()
    seen.add(evidence.field)
    if (decision.action === 'NEEDS_HUMAN_REVIEW') manual = true
    if (decision.action === 'USE_EVIDENCE') {
      const target = targets[evidence.field]
      if (!target || !evidence.value.trim()) throw invalid()
      const rows = sections[target.section] ??= []
      const index = decision.targetIndex
      if (index > rows.length || index > (state.sections[target.section]?.length ?? 0)) throw invalid()
      const row = rows[index] ??= {}
      if (target.subject) {
        if (row.subject && row.subject.toLowerCase() !== target.subject.toLowerCase()) throw invalid()
        row.subject ??= target.subject
      }
      const current = state.sections[target.section]?.[index]?.[target.property]?.trim()
      const value = evidence.value.trim()
      const alternatives = inspection.fields.some(other => other.field === evidence.field && other.value.trim() !== value)
      if ((alternatives || (current && current !== value)) && !decision.acknowledgeConflict) throw conflict()
      row[target.property] = value
      touched.set(target.section + ':' + index, { section: target.section, index })
    }
    return { ...decision, field: evidence.field }
  })
  if (seen.size !== found.size) throw invalid()
  for (const { section, index } of touched.values()) {
    const row = sections[section][index]
    const label = section === 'education' ? row.school : section === 'languages' ? row.exam : row.subject
    if (!label?.trim()) throw invalid()
  }
  return { expectedProfileRevision: input.expectedProfileRevision, expectedReviewId: input.expectedReviewId,
    reviewId: workbenchUuid(), decisions, sections,
    status: manual ? 'MANUAL_REVIEW_REQUESTED' : 'FAMILY_CONFIRMED' }
}
