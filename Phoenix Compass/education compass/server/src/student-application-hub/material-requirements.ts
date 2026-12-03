import { invariant } from '../domain/errors'
import type { ExtractionEvidence } from './documents'

export const materialCategories = [
  'RESUME', 'TRANSCRIPT', 'LANGUAGE', 'ENROLLMENT', 'GRADUATION', 'DEGREE', 'SUPPLEMENTAL',
  'IDENTITY_PROOF', 'RECOMMENDATION', 'PERSONAL_STATEMENT', 'CERTIFICATE', 'PORTFOLIO'
] as const
export type MaterialCategory = typeof materialCategories[number]
export type SchoolStatus = 'ENROLLED' | 'GRADUATED' | 'UNDETERMINED'
export interface MaterialRequirement {
  category: MaterialCategory
  required: boolean
  when?: Exclude<SchoolStatus, 'UNDETERMINED'>
}
export interface CurrentMaterial {
  category: MaterialCategory
  review: 'SUBMITTED' | 'APPROVED' | 'CHANGES_REQUESTED'
}

/**
 * Compute from an already authorized project configuration and current snapshot versions.
 * Callers must exclude revoked/withdrawn versions and versions outside that project's grant.
 */
export function applicationMaterialChecklist(
  requirements: readonly MaterialRequirement[],
  schoolStatus: SchoolStatus,
  materials: readonly CurrentMaterial[]
) {
  return requirements.flatMap(rule => {
    if (rule.when && schoolStatus !== 'UNDETERMINED' && rule.when !== schoolStatus) return []
    const versions = materials.filter(material => material.category === rule.category)
    const status = rule.when && schoolStatus === 'UNDETERMINED' ? 'AWAITING_SCHOOL_STATUS'
      : versions.some(v => v.review === 'APPROVED') ? 'APPROVED'
        : versions.some(v => v.review === 'SUBMITTED') ? 'AWAITING_REVIEW'
          : versions.length ? 'CHANGES_REQUESTED' : 'MISSING'
    return [{ ...rule, status } as const]
  })
}

export interface VersionedExtraction extends ExtractionEvidence {
  documentVersionId: string
}

/** Explicit suggestions only. Identity and current profile fields never change here. */
export function applicationExtractionReview(
  current: Readonly<Record<string, string>>,
  fields: readonly VersionedExtraction[]
) {
  const byField = new Map<string, VersionedExtraction[]>()
  for (const field of fields) {
    const existing = byField.get(field.field) ?? []
    existing.push(field)
    byField.set(field.field, existing)
  }
  return [...byField].map(([field, evidence]) => {
    const profileValue = Object.hasOwn(current, field) ? current[field]?.trim() || null : null
    const options = [...new Set(evidence.map(item => item.value.trim()))]
    const status = options.length !== 1 || (profileValue && profileValue !== options[0])
      ? 'CONFLICT' : profileValue ? 'MATCHES_PROFILE' : 'NEEDS_CONFIRMATION'
    return { field, profileValue, options, evidence, status } as const
  })
}

export function readMaterialCategory(value: unknown): MaterialCategory {
  const category = materialCategories.find(category => category === value)
  invariant(category, 422, 'INVALID_MATERIAL_CATEGORY', '请选择有效的申请材料分类')
  return category
}
