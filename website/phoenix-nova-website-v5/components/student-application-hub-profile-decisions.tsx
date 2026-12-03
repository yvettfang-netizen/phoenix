'use client';

import { useEffect, useRef, useState } from 'react';

type Locale = 'zh' | 'en';
type DecisionStatus = 'VERIFIED' | 'CHANGES_REQUESTED';
type ProfileDecision = {
  section: string;
  rowIndex: number;
  field: string;
  status: DecisionStatus;
  note: string;
  evidenceVersionId: string | null;
  reviewedAt: string;
};
type ParsedReview = { profileRevision: number; decisions: ProfileDecision[] };
type SnapshotMaterial = { versionId: string; category: string };
type Props = {
  locale: Locale;
  reviewPath: string;
  snapshotPath: string;
  materials: SnapshotMaterial[];
  snapshotProfileRevision: number;
  onScopeLost: () => void;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxDecisions = 750;
const sectionLabels: Record<string, [string, string]> = {
  education: ['教育经历', 'Education'],
  scores: ['成绩', 'Scores'],
  languages: ['语言成绩', 'Language scores'],
  experiences: ['经历', 'Experience'],
  certificates: ['证书', 'Certificates'],
  essays: ['文书', 'Essays'],
};
const fieldLabels: Record<string, Record<string, [string, string]>> = {
  education: {
    school: ['学校', 'School'], level: ['阶段', 'Level'], program: ['专业／项目', 'Programme'],
    qualification: ['学历／资格', 'Qualification'], start: ['开始时间', 'Start'], end: ['结束时间', 'End'],
  },
  scores: {
    subject: ['科目', 'Subject'], score: ['分数', 'Score'], scale: ['评分标准', 'Scale'], date: ['日期', 'Date'],
  },
  languages: {
    exam: ['考试', 'Exam'], score: ['分数', 'Score'], scale: ['评分标准', 'Scale'], date: ['日期', 'Date'],
  },
  experiences: {
    title: ['经历名称', 'Title'], organization: ['机构／组织', 'Organisation'], start: ['开始时间', 'Start'],
    end: ['结束时间', 'End'], description: ['说明', 'Description'],
  },
  certificates: {
    title: ['证书名称', 'Title'], issuer: ['颁发机构', 'Issuer'], date: ['日期', 'Date'], description: ['说明', 'Description'],
  },
  essays: {
    title: ['文书名称', 'Title'], body: ['内容', 'Content'],
  },
};
const materialLabels: Record<string, [string, string]> = {
  RESUME: ['简历', 'Resume'],
  TRANSCRIPT: ['成绩单', 'Transcript'],
  LANGUAGE: ['语言成绩', 'Language score'],
  ENROLLMENT: ['在读证明', 'Enrollment proof'],
  GRADUATION: ['毕业证', 'Graduation certificate'],
  DEGREE: ['学位证', 'Degree certificate'],
  SUPPLEMENTAL: ['补充材料', 'Supplemental material'],
  RECOMMENDATION: ['推荐信', 'Recommendation letter'],
  PERSONAL_STATEMENT: ['个人陈述', 'Personal statement'],
  CERTIFICATE: ['证书材料', 'Certificate'],
  PORTFOLIO: ['作品集', 'Portfolio'],
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isUuid = (value: unknown): value is string => typeof value === 'string' && uuidPattern.test(value);
const translate = (locale: Locale, labels: [string, string]) => labels[locale === 'en' ? 1 : 0];
const hasUnsafeText = (value: string) => /[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(value);
const dateLabel = (locale: Locale, value: string) =>
  new Date(value).toLocaleString(locale === 'en' ? 'en-GB' : 'zh-CN');

function unwrap(value: unknown): unknown {
  if (isObject(value) && isObject(value.data)) return value.data;
  return value;
}

function parseReview(value: unknown, expectedRevision: number): ParsedReview {
  const body = unwrap(value);
  if (!isObject(body) || !Number.isInteger(body.profileRevision) ||
      body.profileRevision !== expectedRevision || typeof body.canReview !== 'boolean' ||
      !Array.isArray(body.decisions) || body.decisions.length > maxDecisions) {
    throw new Error('Invalid profile review response');
  }
  const seen = new Set<string>();
  const decisions: ProfileDecision[] = [];
  for (const row of body.decisions) {
    if (!isObject(row) || typeof row.section !== 'string' || !Object.hasOwn(sectionLabels, row.section) ||
        typeof row.rowIndex !== 'number' || !Number.isInteger(row.rowIndex) || row.rowIndex < 0 || row.rowIndex > 29 ||
        typeof row.field !== 'string' || !Object.hasOwn(fieldLabels[row.section], row.field) ||
        (row.status !== 'VERIFIED' && row.status !== 'CHANGES_REQUESTED') ||
        typeof row.note !== 'string' || new TextEncoder().encode(row.note).byteLength > 512 || hasUnsafeText(row.note) ||
        (row.status === 'CHANGES_REQUESTED' && row.note.trim() === '') ||
        typeof row.reviewedAt !== 'string' || !Number.isFinite(Date.parse(row.reviewedAt))) {
      throw new Error('Invalid profile review decision');
    }
    const evidence = row.evidenceVersionId as string | null;
    if (row.status === 'VERIFIED' ? !isUuid(evidence) : evidence !== null) {
      throw new Error('Invalid profile review evidence');
    }
    const key = row.section + ':' + row.rowIndex + ':' + row.field;
    if (seen.has(key)) throw new Error('Duplicate profile review decision');
    seen.add(key);
    decisions.push({
      section: row.section,
      rowIndex: row.rowIndex,
      field: row.field,
      status: row.status,
      note: row.note,
      evidenceVersionId: evidence,
      reviewedAt: row.reviewedAt,
    });
  }
  return { profileRevision: body.profileRevision, decisions };
}

export function StudentHubProfileDecisions({ locale, reviewPath, snapshotPath, materials, snapshotProfileRevision, onScopeLost }: Props) {
  const en = locale === 'en';
  const scopeLost = useRef(onScopeLost);
  const [review, setReview] = useState<ParsedReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resolvedKey, setResolvedKey] = useState('');
  const requestKey = reviewPath + '|' + snapshotProfileRevision;

  useEffect(() => { scopeLost.current = onScopeLost; }, [onScopeLost]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const response = await fetch(reviewPath, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
        if (!active || controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          scopeLost.current();
          return;
        }
        if (!response.ok) throw new Error('Profile review request failed');
        const payload = parseReview(await response.json(), snapshotProfileRevision);
        if (!active || controller.signal.aborted) return;
        setReview(payload);
        setError('');
        setResolvedKey(requestKey);
        setLoading(false);
      } catch {
        if (!active || controller.signal.aborted) return;
        setError(en ? 'The profile field review could not be read.' : '暂时无法读取档案字段核验。');
        setResolvedKey(requestKey);
        setLoading(false);
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [en, requestKey, reviewPath, snapshotProfileRevision]);

  const current = resolvedKey === requestKey;

  return (
    <section className="student-hub-profile-decisions" data-testid="snapshot-profile-decisions">
      <div className="student-hub-profile-decisions-heading">
        <div>
          <h4>{en ? 'Profile field review' : '档案字段核验'}</h4>
          <p>{en ? 'These decisions apply to this shared profile revision.' : '这些结果仅适用于本次共享的档案版本。'}</p>
        </div>
        <span>{en ? 'Profile revision ' : '档案版本 '}{snapshotProfileRevision}</span>
      </div>
      {(loading || !current) && <p className="student-hub-profile-decisions-state">{en ? 'Loading…' : '读取中…'}</p>}
      {current && error && <p className="student-hub-profile-decisions-state" role="alert">{error}</p>}
      {current && !loading && !error && review && (review.decisions.length ? (
        <ul className="student-hub-profile-decision-list">
          {review.decisions.map((decision) => (
            <li className="student-hub-profile-decision" data-testid="snapshot-profile-decision"
              key={decision.section + '-' + decision.rowIndex + '-' + decision.field}>
              <div className="student-hub-profile-decision-heading">
                <strong>{translate(locale, sectionLabels[decision.section])} · {translate(locale, ['第 ' + (decision.rowIndex + 1) + ' 项', 'Item ' + (decision.rowIndex + 1)])}</strong>
                <span className={'student-hub-profile-decision-status ' + (decision.status === 'VERIFIED' ? 'is-verified' : 'is-changes-requested')} data-testid="snapshot-profile-decision-status">
                  {decision.status === 'VERIFIED' ? (en ? 'Verified' : '已核验') : (en ? 'Needs information' : '需补充')}
                </span>
              </div>
              <span className="student-hub-profile-decision-field">{translate(locale, fieldLabels[decision.section][decision.field])}</span>
              {decision.note && <p className="student-hub-profile-decision-note">{en ? 'Note: ' : '说明：'}{decision.note}</p>}
              {decision.status === 'CHANGES_REQUESTED' && <p className="student-hub-profile-decision-action">{en
                ? 'Update this field in your profile, then share a new snapshot with this project.'
                : '请先在档案中补充此字段，再将新的档案快照共享给此项目。'}</p>}
              {decision.evidenceVersionId && (() => {
                const evidence = materials.find((material) => material.versionId === decision.evidenceVersionId);
                const label = evidence && Object.hasOwn(materialLabels, evidence.category)
                  ? translate(locale, materialLabels[evidence.category])
                  : translate(locale, ['材料证据', 'Pinned material evidence']);
                return evidence ? <a className="student-hub-profile-decision-evidence"
                  href={snapshotPath + '/materials/' + evidence.versionId + '/download'} download>
                  {label} · {en ? 'View pinned evidence' : '查看固定材料证据'}
                </a> : <small>{en ? 'Pinned material evidence attached' : '已关联固定材料证据'}</small>;
              })()}
              <time dateTime={decision.reviewedAt}>{dateLabel(locale, decision.reviewedAt)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="student-hub-profile-decisions-state">{en ? 'No adviser field decisions are recorded for this profile revision.'
          : '该档案版本尚无顾问字段核验记录。'}</p>
      ))}
    </section>
  );
}
