'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import './student-application-hub.css';
import { StudentHubApplications } from './student-application-hub-applications';
import { StudentHubMaterialDecisions } from './student-application-hub-material-decisions';
import { StudentHubProfileDecisions } from './student-application-hub-profile-decisions';

type Locale = 'zh' | 'en';
type EntryMode = 'RESUME_FIRST' | 'GUIDED';
type SchoolStatus = 'ENROLLED' | 'GRADUATED' | 'UNDETERMINED';
type JsonObject = Record<string, unknown>;

type Student = { id: string; name: string; revision: number };
type Profile = {
  studentId: string;
  revision: number;
  entryMode: EntryMode | null;
  sections: JsonObject;
  source?: string;
  review?: string;
  updatedAt?: string;
};
type ProfileRevisionMeta = {
  revision: number;
  entryMode: EntryMode | null;
  source?: string;
  review?: string;
  updatedAt?: string;
};
type ProfileHistory = { items: ProfileRevisionMeta[]; nextBefore: number | null };
type Material = {
  documentId: string;
  versionId: string;
  revision: number;
  category: string;
  sizeBytes?: number;
  sha256?: string;
  mimeType?: string;
  parserStatus?: string;
  createdAt?: string;
};
type Project = { id: string; title: string; status: string; stage?: string };
type ProjectsPage = { items: Project[]; nextBefore: string | null };
type Snapshot = {
  id: string;
  projectId: string;
  studentId: string;
  profileRevision: number;
  materials: Array<{ versionId: string; category: string; sha256: string }>;
  sharedAt?: string;
};
type Candidate = {
  field: string;
  value: string;
  evidenceIndex: number;
  target: { section: string; property: string; subject?: string } | null;
  conflictingEvidence: boolean;
};
type FieldReview = {
  profileRevision: number;
  review: { id: string } | null;
  candidates: Candidate[];
};
type ChecklistItem = {
  category: string;
  required: boolean;
  when?: string;
  status: string;
};
type ProjectChecklist = {
  configured: boolean;
  schoolStatus: string;
  items: ChecklistItem[];
};

type Props = { locale: Locale; project?: string };
type ProfileEditorSection = { key: string; zh: string; en: string; fields: readonly (readonly [string, string, string])[] };
type DraftRow = Record<string, unknown>;
type DraftSections = Record<string, DraftRow[]>;

const hubBase = '/api/student-application-hub';
const studentIdPattern = /^stu_[a-f0-9]{32}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fileAccept = '.pdf,.docx,.jpg,.jpeg,.png';

const categories = [
  { key: 'RESUME', slug: 'resume', zh: '简历', en: 'Resume' },
  { key: 'TRANSCRIPT', slug: 'transcript', zh: '成绩单', en: 'Transcript' },
  { key: 'LANGUAGE', slug: 'language', zh: '语言成绩', en: 'Language score' },
  { key: 'ENROLLMENT', slug: 'enrollment', zh: '在读证明', en: 'Enrollment proof', when: 'ENROLLED' as const },
  { key: 'GRADUATION', slug: 'graduation', zh: '毕业证', en: 'Graduation certificate', when: 'GRADUATED' as const },
  { key: 'DEGREE', slug: 'degree', zh: '学位证', en: 'Degree certificate', when: 'GRADUATED' as const },
  { key: 'SUPPLEMENTAL', slug: 'supplemental', zh: '补充材料', en: 'Supplemental material' },
  { key: 'RECOMMENDATION', slug: 'recommendation', zh: '推荐信', en: 'Recommendation letter', projectOnly: true },
  { key: 'PERSONAL_STATEMENT', slug: 'personal-statement', zh: '个人陈述', en: 'Personal statement', projectOnly: true },
  { key: 'CERTIFICATE', slug: 'certificate', zh: '证书材料', en: 'Certificate', projectOnly: true },
  { key: 'PORTFOLIO', slug: 'portfolio', zh: '作品集', en: 'Portfolio', projectOnly: true },
] as const;

const guidedSections = [
  { key: 'education', zh: '教育经历', en: 'Education', fields: [['school', '学校', 'School'], ['level', '阶段', 'Level'], ['program', '专业／项目', 'Programme'], ['qualification', '学历／资格', 'Qualification'], ['start', '开始时间', 'Start'], ['end', '结束时间', 'End']] },
  { key: 'scores', zh: '成绩', en: 'Scores', fields: [['subject', '科目', 'Subject'], ['score', '分数', 'Score'], ['scale', '评分标准', 'Scale'], ['date', '日期', 'Date']] },
  { key: 'languages', zh: '语言成绩', en: 'Languages', fields: [['exam', '考试', 'Exam'], ['score', '分数', 'Score'], ['scale', '评分标准', 'Scale'], ['date', '日期', 'Date']] },
  { key: 'experiences', zh: '经历', en: 'Experiences', fields: [['title', '经历名称', 'Title'], ['organization', '机构／组织', 'Organisation'], ['start', '开始时间', 'Start'], ['end', '结束时间', 'End'], ['description', '说明', 'Description']] },
  { key: 'certificates', zh: '证书', en: 'Certificates', fields: [['title', '证书名称', 'Title'], ['issuer', '颁发机构', 'Issuer'], ['date', '日期', 'Date'], ['description', '说明', 'Description']] },
  { key: 'essays', zh: '文书', en: 'Essays', fields: [['title', '文书名称', 'Title'], ['body', '内容', 'Content']] },
] as const;

const translate = (locale: Locale, zh: string, en: string) => locale === 'zh' ? zh : en;
const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isStudentId = (value: unknown): value is string => typeof value === 'string' && studentIdPattern.test(value);
const isUuid = (value: unknown): value is string => typeof value === 'string' && uuidPattern.test(value);
const asText = (value: unknown) => typeof value === 'string' ? value : '';
const asNumber = (value: unknown, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const asRows = (value: unknown) => Array.isArray(value) ? value.filter(isObject) : [];
const unwrap = (value: unknown) => isObject(value) && Object.hasOwn(value, 'data') ? value.data : value;

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store' });
  let body: unknown = null;
  try { body = await response.json(); } catch { body = null; }
  if (!response.ok) {
    const error = new Error('request failed') as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return body as T;
}

function key(prefix: string) {
  const uuid = globalThis.crypto?.randomUUID?.();
  const suffix = uuid ? uuid.replace(/-/g, '') : String(Date.now()) + Math.random().toString(16).slice(2);
  return (prefix + '-' + suffix).slice(0, 96);
}

function requestError(locale: Locale, cause: unknown) {
  const status = isObject(cause) && typeof cause.status === 'number' ? cause.status : 0;
  if (status === 401 || status === 403) return translate(locale, '当前账户没有查看这份资料的权限。', 'This account is not authorized to view these records.');
  if (status === 409) return translate(locale, '资料已有新版本，请重新读取后再保存。原内容已保留。', 'A newer revision exists. Reload before saving; the existing content was kept.');
  if (status === 404) return translate(locale, '这项资料暂不可用。', 'This record is not available.');
  if (status === 413) return translate(locale, '文件超过 10 MB 限制。', 'The file exceeds the 10 MB limit.');
  if (status === 422) return translate(locale, '资料格式或材料内容未通过校验。', 'The record or material did not pass validation.');
  return translate(locale, '读取或保存未完成，请稍后重试。', 'The request could not be completed. Please retry.');
}

function studentsFrom(value: unknown): Student[] {
  const body = unwrap(value);
  const rows = isObject(body) && Array.isArray(body.items) ? body.items : body;
  return asRows(rows).flatMap((row) => {
    const id = [row.studentId, row.publicId, row.id].find(isStudentId);
    return id ? [{ id, name: asText(row.name) || asText(row.displayName) || id, revision: Math.max(0, asNumber(row.revision)) }] : [];
  });
}

function profileFrom(value: unknown, studentId: string): Profile {
  const body = unwrap(value);
  const row = isObject(body) ? body : {};
  return {
    studentId,
    revision: Math.max(0, asNumber(row.revision)),
    entryMode: row.entryMode === 'GUIDED' || row.entryMode === 'RESUME_FIRST' ? row.entryMode : null,
    sections: isObject(row.sections) ? row.sections : {},
    source: asText(row.source) || undefined,
    review: asText(row.review) || undefined,
    updatedAt: asText(row.updatedAt) || undefined,
  };
}

function profileHistoryFrom(value: unknown): ProfileHistory {
  const body = unwrap(value);
  const row = isObject(body) ? body : {};
  const rows = Array.isArray(row.items) ? row.items : [];
  return {
    items: rows.flatMap((item) => {
      if (!isObject(item) || typeof item.revision !== 'number' || !Number.isFinite(item.revision)) return [];
      return [{
        revision: Math.max(0, item.revision),
        entryMode: item.entryMode === 'GUIDED' || item.entryMode === 'RESUME_FIRST' ? item.entryMode : null,
        source: asText(item.source) || undefined,
        review: asText(item.review) || undefined,
        updatedAt: asText(item.updatedAt) || undefined,
      }];
    }),
    nextBefore: typeof row.nextBefore === 'number' && Number.isFinite(row.nextBefore) && row.nextBefore > 0 ? row.nextBefore : null,
  };
}

function materialsFrom(value: unknown): Material[] {
  return asRows(unwrap(value)).flatMap((row) => {
    if (!isUuid(row.documentId) || !isUuid(row.versionId) || typeof row.category !== 'string') return [];
    return [{
      documentId: row.documentId,
      versionId: row.versionId,
      revision: Math.max(1, asNumber(row.revision, 1)),
      category: row.category,
      sizeBytes: asNumber(row.sizeBytes) || undefined,
      sha256: asText(row.sha256) || undefined,
      mimeType: asText(row.mimeType) || undefined,
      parserStatus: asText(row.parserStatus) || undefined,
      createdAt: asText(row.createdAt) || undefined,
    }];
  });
}

function projectsPageFrom(value: unknown): ProjectsPage {
  const body = unwrap(value);
  if (!isObject(body) || !Array.isArray(body.items)) return { items: [], nextBefore: null };
  const nextBefore = body.nextBefore === null || isUuid(body.nextBefore) ? body.nextBefore : null;
  return {
    items: asRows(body.items).flatMap((row) =>
      isUuid(row.id) && row.domain === 'EDUCATION' && row.status === 'ACTIVE'
        ? [{ id: row.id, title: asText(row.title) || 'Education project', status: 'ACTIVE', stage: asText(row.stage) || undefined }]
        : []),
    nextBefore,
  };
}

function snapshotFrom(value: unknown): Snapshot | null {
  const body = unwrap(value);
  if (!isObject(body) || !isUuid(body.id) || !isUuid(body.projectId) || !isStudentId(body.studentId)) return null;
  return {
    id: body.id,
    projectId: body.projectId,
    studentId: body.studentId,
    profileRevision: Math.max(0, asNumber(body.profileRevision)),
    materials: asRows(body.materials).flatMap((row) =>
      isUuid(row.versionId) && typeof row.category === 'string' && typeof row.sha256 === 'string'
        ? [{ versionId: row.versionId, category: row.category, sha256: row.sha256 }] : []),
    sharedAt: asText(body.sharedAt) || undefined,
  };
}

function checklistFrom(value: unknown): ProjectChecklist | null {
  const body = unwrap(value);
  if (!isObject(body) || typeof body.configured !== 'boolean' || typeof body.schoolStatus !== 'string') return null;
  return {
    configured: body.configured,
    schoolStatus: body.schoolStatus,
    items: asRows(body.items).flatMap((row) =>
      typeof row.category === 'string' && typeof row.status === 'string'
        ? [{ category: row.category, required: row.required === true, when: asText(row.when) || undefined, status: row.status }]
        : []),
  };
}

function checklistStatus(locale: Locale, value: string) {
  if (value === 'APPROVED') return translate(locale, '已核验', 'Approved');
  if (value === 'AWAITING_REVIEW') return translate(locale, '待核验', 'Awaiting review');
  if (value === 'AWAITING_SCHOOL_STATUS') return translate(locale, '待确认在读／毕业状态', 'Awaiting study status');
  if (value === 'CHANGES_REQUESTED') return translate(locale, '需补充或替换', 'Changes requested');
  return translate(locale, '缺少材料', 'Missing');
}

function schoolStatus(sections: JsonObject): SchoolStatus {
  const direct = [sections.schoolStatus, sections.educationStatus, sections.status]
    .find((value) => value === 'ENROLLED' || value === 'GRADUATED' || value === 'UNDETERMINED');
  if (direct === 'ENROLLED' || direct === 'GRADUATED' || direct === 'UNDETERMINED') return direct;
  const rows = Array.isArray(sections.education) ? sections.education : [];
  const first = isObject(rows[0]) ? rows[0] : {};
  const nested = [first.schoolStatus, first.status]
    .find((value) => value === 'ENROLLED' || value === 'GRADUATED' || value === 'UNDETERMINED');
  return nested === 'ENROLLED' || nested === 'GRADUATED' || nested === 'UNDETERMINED' ? nested : 'UNDETERMINED';
}

function statusLabel(locale: Locale, status: SchoolStatus) {
  return status === 'ENROLLED'
    ? translate(locale, '在读', 'Currently enrolled')
    : status === 'GRADUATED'
      ? translate(locale, '已毕业', 'Graduated')
      : translate(locale, '尚未确定', 'Not yet determined');
}

function profileSourceLabel(locale: Locale, source?: string) {
  if (source === 'MATERIAL_CONFIRMED' || source === 'FIELD_REVIEW') return translate(locale, '材料核验', 'Material review');
  if (source === 'RESUME_PARSER' || source === 'RESUME') return translate(locale, '简历提取', 'Resume extraction');
  if (source === 'USER_ENTERED' || source === 'FAMILY' || source === 'SELF_REPORTED') return translate(locale, '学生／家庭填写', 'Student or family entry');
  if (source === 'CONSULTANT') return translate(locale, '顾问整理', 'Adviser entry');
  if (source) return translate(locale, '系统记录', 'System record');
  return translate(locale, '尚未记录', 'Not recorded');
}

function profileReviewLabel(locale: Locale, review?: string) {
  if (review === 'APPROVED' || review === 'VERIFIED' || review === 'CONFIRMED') return translate(locale, '已核验', 'Verified');
  if (review === 'NEEDS_HUMAN_REVIEW' || review === 'MANUAL_REVIEW') return translate(locale, '待人工核验', 'Human review');
  if (review === 'PENDING' || review === 'AWAITING_REVIEW') return translate(locale, '待核验', 'Awaiting review');
  if (review === 'UNVERIFIED') return translate(locale, '尚未核验', 'Unverified');
  if (review) return translate(locale, '待核对', 'Needs review');
  return translate(locale, '尚未记录', 'Not recorded');
}

function profileEntryModeLabel(locale: Locale, mode: EntryMode | null) {
  return mode === 'GUIDED'
    ? translate(locale, '分步填写', 'Guided entry')
    : mode === 'RESUME_FIRST'
      ? translate(locale, '简历优先', 'Resume first')
      : translate(locale, '尚未选择', 'Not selected');
}

function profileDateLabel(locale: Locale, value?: string) {
  if (!value) return translate(locale, '尚未记录', 'Not recorded');
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return translate(locale, '尚未记录', 'Not recorded');
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-HK' : 'en-HK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestamp));
}

function draftText(value: unknown) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function draftFrom(sections: JsonObject): DraftSections {
  const result: DraftSections = {};
  for (const section of guidedSections) {
    const value = sections[section.key];
    const rows: unknown[] = Array.isArray(value) ? value : [];
    result[section.key] = rows.filter(isObject).map((row) => {
      const copy: DraftRow = { ...row };
      for (const field of section.fields) {
        if (Object.hasOwn(row, field[0])) copy[field[0]] = draftText(row[field[0]]);
      }
      return copy;
    });
  }
  return result;
}

function findMaterial(materials: Material[], category: string) {
  return materials.find((material) => material.category === category);
}

function categoryDefinition(category: string) {
  return categories.find((item) => item.key === category);
}

function isProjectOnlyCategory(category: string) {
  const definition = categoryDefinition(category);
  return Boolean(definition && 'projectOnly' in definition && definition.projectOnly);
}

function materialOrdinal(materials: Material[], material: Material) {
  return materials.filter((item) => item.category === material.category)
    .findIndex((item) => item.documentId === material.documentId) + 1;
}

function materialLabel(locale: Locale, materials: Material[], material: Material) {
  const definition = categoryDefinition(material.category);
  if (!definition) return translate(locale, '材料', 'Material');
  const count = materials.filter((item) => item.category === material.category).length;
  const base = translate(locale, definition.zh, definition.en);
  return count > 1 ? base + ' ' + materialOrdinal(materials, material) : base;
}

function sizeLabel(bytes?: number) {
  if (!bytes) return '';
  return bytes < 1024 * 1024 ? Math.round(bytes / 1024) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

function materialState(locale: Locale, material?: Material) {
  if (!material) return translate(locale, '待提交', 'Missing');
  if (material.parserStatus === 'NEEDS_CONFIRMATION') return translate(locale, '待核对', 'Needs review');
  if (material.parserStatus === 'MANUAL_REVIEW') return translate(locale, '需人工核验', 'Human review');
  if (material.parserStatus === 'FAILED') return translate(locale, '解析未完成', 'Parsing incomplete');
  return translate(locale, '已提交', 'Submitted');
}

function projectStatusLabel(locale: Locale, value: string) {
  if (value === 'ACTIVE') return translate(locale, '进行中', 'Active');
  if (value === 'PAUSED' || value === 'ON_HOLD') return translate(locale, '暂缓', 'On hold');
  if (value === 'COMPLETED') return translate(locale, '已完成', 'Completed');
  return '';
}

const projectStageLabels = new Map([
  ['DISCOVERY', ['需求沟通', 'Discovery']],
  ['SCHOOL_SELECTION', ['选校准备', 'School selection']],
  ['MATERIALS', ['材料准备', 'Preparing materials']],
  ['SUBMISSION', ['申请递交', 'Application submission']],
  ['INTERVIEW', ['面试', 'Interview']],
  ['DECISION', ['录取结果', 'Admissions decision']],
  ['DEPOSIT', ['留位确认', 'Deposit confirmation']],
  ['CLOSED', ['项目已结束', 'Project closed']],
]);

export function StudentApplicationHub({ locale, project }: Props) {
  const [students, setStudents] = useState<Student[]>([]);
  const [studentId, setStudentId] = useState('');
  const [checklistStudyStatus, setChecklistStudyStatus] = useState<SchoolStatus | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialsUnavailable, setMaterialsUnavailable] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsNextBefore, setProjectsNextBefore] = useState<string | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [selectedProject, setSelectedProject] = useState('');
  const [checklist, setChecklist] = useState<ProjectChecklist | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [currentSnapshot, setCurrentSnapshot] = useState<Snapshot | null>(null);
  const [snapshotReview, setSnapshotReview] = useState<JsonObject | null>(null);
  const [mode, setMode] = useState<EntryMode>('RESUME_FIRST');
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  const [draft, setDraft] = useState<DraftSections>({});
  const [profileHistory, setProfileHistory] = useState<ProfileRevisionMeta[]>([]);
  const [profileHistoryNextBefore, setProfileHistoryNextBefore] = useState<number | null>(null);
  const [profileHistoryOpen, setProfileHistoryOpen] = useState(false);
  const [profileHistoryLoaded, setProfileHistoryLoaded] = useState(false);
  const [profileHistoryLoading, setProfileHistoryLoading] = useState(false);
  const [reviewMaterial, setReviewMaterial] = useState<Material | null>(null);
  const [fieldReview, setFieldReview] = useState<FieldReview | null>(null);
  const [decisions, setDecisions] = useState<Record<number, 'USE_EVIDENCE' | 'NEEDS_HUMAN_REVIEW'>>({});
  const [loading, setLoading] = useState(true);
  const [loadingStudent, setLoadingStudent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyCategory, setBusyCategory] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareVersions, setShareVersions] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const selectedProjectRef = useRef('');
  const studentSelection = useRef('');
  const studentGeneration = useRef(0);
  const projectsLoadingRef = useRef(false);
  const projectSelectionManual = useRef(false);
  const projectGeneration = useRef(0);
  const reviewRead = useRef(0);
  const snapshotRead = useRef(0);
  const [projectRefresh, refreshProject] = useState(0);
  const stillInScope = (withProject = false) => {
    const student = studentGeneration.current;
    const project = projectGeneration.current;
    return () => student === studentGeneration.current && (!withProject || project === projectGeneration.current);
  };
  const resetProjectScope = useCallback((id: string) => {
    if (selectedProjectRef.current === id) return;
    selectedProjectRef.current = id;
    projectGeneration.current++;
    setSelectedProject(id); setChecklist(null); setSnapshots([]);
    setCurrentSnapshot(null); setSnapshotReview(null); setShareVersions([]); setSharing(false);
  }, []);
  const chooseProject = (id: string) => {
    if (id === selectedProject || !projects.some((item) => item.id === id)) return;
    projectSelectionManual.current = true;
    resetProjectScope(id);
  };
  const selectStudent = useCallback((id: string) => {
    if (studentSelection.current === id) return;
    studentSelection.current = id;
    studentGeneration.current++;
    projectGeneration.current++;
    projectSelectionManual.current = false;
    setStudentId(id);
    setLoadingStudent(Boolean(id));
    setProjects([]); setProjectsNextBefore(null); setProjectsLoading(Boolean(id)); projectsLoadingRef.current = false;
    selectedProjectRef.current = '';
    setSelectedProject('');
    setChecklistStudyStatus(null);
    setProfile(null); setMaterials([]); setMaterialsUnavailable(false); setDraft({}); setBusyCategory(''); setSaving(false); setSharing(false);
    setProfileHistory([]); setProfileHistoryNextBefore(null); setProfileHistoryOpen(false); setProfileHistoryLoaded(false); setProfileHistoryLoading(false);
    setChecklist(null); setSnapshots([]); setCurrentSnapshot(null); setSnapshotReview(null);
    setShareVersions([]); setFieldReview(null); setReviewMaterial(null); setDecisions({});
    setMissingOpen(false); setError(''); setStatus('');
  }, []);
  const requestedProjectId = isUuid(project) ? project : '';
  const loadProjects = useCallback(async (before?: string) => {
    const targetStudentId = studentId;
    const targetGeneration = studentGeneration.current;
    if (!targetStudentId || projectsLoadingRef.current) return;
    const isCurrent = () => targetGeneration === studentGeneration.current && studentSelection.current === targetStudentId;
    projectsLoadingRef.current = true;
    setProjectsLoading(true);
    try {
      const suffix = before && isUuid(before) ? '/before/' + before : '';
      const next = projectsPageFrom(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/projects' + suffix));
      if (!isCurrent()) return;
      setProjects((old) => {
        if (!before) return next.items;
        const known = new Set(old.map((item) => item.id));
        return [...old, ...next.items.filter((item) => !known.has(item.id))];
      });
      const nextBefore = before && next.nextBefore && next.nextBefore.toLowerCase() >= before.toLowerCase() ? null : next.nextBefore;
      setProjectsNextBefore(nextBefore);
      const current = selectedProjectRef.current;
      let nextSelection = current;
      if (!before) {
        if (current && !projectSelectionManual.current && requestedProjectId && next.items.some((item) => item.id === requestedProjectId)) nextSelection = requestedProjectId;
        else if (!current || !next.items.some((item) => item.id === current)) {
          projectSelectionManual.current = false;
          const linked = requestedProjectId && next.items.some((item) => item.id === requestedProjectId) ? requestedProjectId : '';
          nextSelection = linked || next.items[0]?.id || '';
        }
      } else if (current && !projectSelectionManual.current && requestedProjectId && next.items.some((item) => item.id === requestedProjectId)) {
        nextSelection = requestedProjectId;
      } else if (!current) {
        const linked = requestedProjectId && next.items.some((item) => item.id === requestedProjectId) ? requestedProjectId : '';
        nextSelection = linked || next.items[0]?.id || '';
      }
      if (nextSelection !== current) resetProjectScope(nextSelection);
    } catch (cause: unknown) {
      if (isCurrent()) {
        if (!before) { setProjects([]); setProjectsNextBefore(null); projectSelectionManual.current = false; resetProjectScope(''); }
        setError(requestError(locale, cause));
      }
    } finally {
      if (isCurrent()) {
        projectsLoadingRef.current = false;
        setProjectsLoading(false);
      }
    }
  }, [locale, requestedProjectId, resetProjectScope, studentId]);
  const currentStatus = checklistStudyStatus ?? schoolStatus(profile?.sections || {});
  const visibleCategories = useMemo(() => categories.filter((item) => {
    if ('when' in item && currentStatus !== 'UNDETERMINED' && item.when !== currentStatus) return false;
    if ('projectOnly' in item && item.projectOnly) {
      return Boolean(checklist?.items.some((entry) => entry.category === item.key)
        || materials.some((material) => material.category === item.key));
    }
    return true;
  }), [checklist, currentStatus, materials]);
  const submittedCount = visibleCategories.filter((item) => findMaterial(materials, item.key)).length;
  const missingSections = guidedSections.flatMap((section) => {
    const current = asRows(profile?.sections[section.key])[0];
    const fields = section.fields.filter(([field]) => {
      if (current) return !draftText(current[field]).trim();
      return section.key === 'education' && (field === 'school' || field === 'level');
    });
    return fields.length ? [{ ...section, fields }] : [];
  });

  useEffect(() => {
    let active = true;
    void getJson<unknown>(hubBase + '/students').then((studentPayload) => {
      if (!active) return;
      const nextStudents = studentsFrom(studentPayload);
      setStudents(nextStudents);
      selectStudent(nextStudents[0]?.id || '');
    }).catch((cause: unknown) => { if (active) setError(requestError(locale, cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [locale, project, selectStudent]);

  useEffect(() => {
    if (!studentId) {
      projectsLoadingRef.current = false;
      return;
    }
    const reload = globalThis.setTimeout(() => { void loadProjects(); }, 0);
    return () => globalThis.clearTimeout(reload);
  }, [loadProjects, studentId]);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    void Promise.allSettled([
      getJson<unknown>(hubBase + '/students/' + studentId + '/profile'),
      getJson<unknown>(hubBase + '/students/' + studentId + '/materials'),
    ]).then(([profileResult, materialResult]) => {
      if (!active) return;
      if (profileResult.status === 'rejected') throw profileResult.reason;
      if (materialResult.status === 'rejected' && isObject(materialResult.reason) && materialResult.reason.status === 401)
        throw materialResult.reason;
      const next = profileFrom(profileResult.value, studentId);
      setProfile(next);
      setMaterialsUnavailable(materialResult.status === 'rejected');
      setMaterials(materialResult.status === 'fulfilled' ? materialsFrom(materialResult.value) : []);
      const nextMode = next.entryMode || 'RESUME_FIRST';
      setMode(nextMode); setGuidedOpen(nextMode === 'GUIDED'); setDraft(draftFrom(next.sections));
    }).catch((cause: unknown) => { if (active) { setProfile(null); setMaterials([]); setError(requestError(locale, cause)); } })
      .finally(() => { if (active) setLoadingStudent(false); });
    return () => { active = false; };
  }, [locale, studentId]);

  const loadProfileHistory = async (before?: number) => {
    const targetStudentId = studentId;
    if (!targetStudentId || profileHistoryLoading) return;
    const current = stillInScope();
    setProfileHistoryLoading(true);
    try {
      const suffix = typeof before === 'number' && before > 0 ? '/' + before : '';
      const next = profileHistoryFrom(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/profile/revisions' + suffix));
      if (!current()) return;
      setProfileHistory((old) => before ? [...old, ...next.items] : next.items);
      setProfileHistoryNextBefore(next.nextBefore);
      setProfileHistoryLoaded(true);
    } catch (cause: unknown) {
      if (current()) setError(requestError(locale, cause));
    } finally {
      if (current()) setProfileHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (!studentId || !selectedProject) return;
    let active = true;
    const checklistStatusKey = currentStatus.toLowerCase();
    void Promise.all([
      getJson<unknown>(hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/checklist/' + checklistStatusKey).catch(() => null),
      getJson<unknown>(hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/snapshots'),
    ]).then(([checklistPayload, snapshotPayload]) => {
        if (!active) return;
        setChecklist(checklistPayload ? checklistFrom(checklistPayload) : null);
        const body = unwrap(snapshotPayload);
        const rows = isObject(body) && Array.isArray(body.items) ? body.items : [];
        setSnapshots(rows.flatMap((row) => { const item = snapshotFrom(row); return item ? [item] : []; }));
      }).catch(() => { if (active) setSnapshots([]); });
    return () => { active = false; };
  }, [currentStatus, projectRefresh, selectedProject, studentId]);

  const setGuidedField = (section: string, rowIndex: number, field: string, value: string) => {
    setDraft((current) => {
      const rows = [...(current[section] || [])];
      while (rows.length <= rowIndex) rows.push({});
      rows[rowIndex] = { ...(rows[rowIndex] || {}), [field]: value };
      return { ...current, [section]: rows };
    });
  };
  const addGuidedRow = (section: string) => {
    setDraft((current) => ({ ...current, [section]: [...(current[section] || []), {}] }));
  };
  const removeGuidedRow = (section: string, rowIndex: number) => {
    setDraft((current) => ({
      ...current,
      [section]: (current[section] || []).filter((_, index) => index !== rowIndex),
    }));
  };
  const renderRow = (section: ProfileEditorSection, rowIndex: number, fields: ProfileEditorSection['fields'], showActions: boolean) => {
    const row = draft[section.key]?.[rowIndex] || {};
    return <div className="student-hub-guided-row" data-testid={'guided-row-' + section.key + '-' + rowIndex} key={section.key + '-row-' + rowIndex}>
      <div className="student-hub-row-heading">
        <span className="student-hub-row-index">{translate(locale, '第 ' + (rowIndex + 1) + ' 项', 'Item ' + (rowIndex + 1))}</span>
        {showActions && <button type="button" className="student-hub-row-remove" data-testid={'guided-remove-' + section.key + '-' + rowIndex} onClick={() => removeGuidedRow(section.key, rowIndex)}>{translate(locale, '移除这一项', 'Remove this item')}</button>}
      </div>
      <div className="student-hub-field-grid">
        {fields.map(([field, zh, en]) => {
          const multiline = field === 'description' || field === 'body';
          const value = draftText(row[field]);
          const update = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setGuidedField(section.key, rowIndex, field, event.target.value);
          return <label key={field} className={'student-hub-label' + (multiline ? ' is-wide' : '')}>{locale === 'en' ? en : zh}
            {multiline ? <textarea value={value} maxLength={field === 'body' ? 12000 : 2000} onChange={update} />
              : <input value={value} maxLength={300} onChange={update} />}
          </label>;
        })}
      </div>
    </div>;
  };
  const renderSection = (section: ProfileEditorSection, rowIndex = 0, fields: ProfileEditorSection['fields'] = section.fields) => (
    <fieldset className="student-hub-guided-section" key={section.key}>
      <legend>{locale === 'en' ? section.en : section.zh}</legend>
      {renderRow(section, rowIndex, fields, false)}
    </fieldset>
  );

  const saveProfile = async () => {
    if (!profile) return;
    const targetStudentId = studentId;
    const current = stillInScope();
    setSaving(true); setError(''); setStatus('');
    const sections: JsonObject = { ...profile.sections };
    for (const section of guidedSections) {
      const rows = (draft[section.key] || []).map((row) => {
        const clean: DraftRow = { ...row };
        for (const [field] of section.fields) {
          const value = clean[field];
          if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
            const normalized = draftText(value);
            if (normalized.trim()) clean[field] = normalized;
            else delete clean[field];
          } else if (value !== undefined) {
            delete clean[field];
          }
        }
        return clean;
      }).filter((row) => Object.values(row).some((value) => {
        if (typeof value === 'string') return value.trim() !== '';
        return value !== undefined && value !== null;
      }));
      if (rows.length) sections[section.key] = rows;
      else delete sections[section.key];
    }
    try {
      const next = profileFrom(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryMode: mode, expectedRevision: profile.revision, sections }),
      }), targetStudentId);
      if (!current()) return;
      setProfile(next); setMode(next.entryMode || mode); setDraft(draftFrom(next.sections));
      setProfileHistory([]); setProfileHistoryNextBefore(null); setProfileHistoryLoaded(false);
      setStatus(translate(locale, '档案已保存，并保留版本号。', 'Profile saved with its revision.'));
    } catch (cause: unknown) { if (current()) setError(requestError(locale, cause)); }
    finally { if (current()) setSaving(false); }
  };

  const upload = async (category: string, file: File, replacement?: Material) => {
    if (!profile) return;
    const targetStudentId = studentId;
    const active = stillInScope();
    const current = replacement || (isProjectOnlyCategory(category) ? undefined : findMaterial(materials, category));
    const busyKey = current ? category + ':' + current.documentId : category;
    setBusyCategory(busyKey); setError(''); setStatus('');
    const form = new FormData();
    form.set('category', category);
    form.set('file', file, file.name);
    if (current) form.set('revision', String(current.revision));
    try {
      if (profile.revision === 0) {
        const initial = profileFrom(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/profile', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entryMode: mode, expectedRevision: 0, sections: {} }),
        }), targetStudentId);
        if (!active()) return;
        setProfile(initial);
      }
      const payload = await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/materials' + (current ? '/' + current.documentId : ''), {
        method: current ? 'PUT' : 'POST',
        headers: { 'Idempotency-Key': key('material') }, body: form,
      });
      const saved = materialsFrom([unwrap(payload)])[0];
      if (!saved) throw new Error('invalid material response');
      if (!active()) return;
      setMaterials((old) => current
        ? old.map((item) => item.documentId === current.documentId ? saved : item)
        : [saved, ...old]);
      if (current) {
        setShareVersions((old) => old.filter((id) => id !== current.versionId));
        setCurrentSnapshot(null); setSnapshotReview(null);
        refreshProject((value) => value + 1);
      }
      const label = categoryDefinition(category);
      setStatus(translate(locale, (label?.zh || '材料') + '已上传。', (label?.en || 'Material') + ' uploaded.'));
    } catch (cause: unknown) { if (active()) setError(requestError(locale, cause)); }
    finally { if (active()) setBusyCategory(''); }
  };

  const withdraw = async (material: Material) => {
    const targetStudentId = studentId;
    const active = stillInScope();
    setBusyCategory(material.category + ':' + material.documentId); setError(''); setStatus('');
    try {
      await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/materials/' + material.documentId + '/versions/' + material.versionId, { method: 'DELETE' });
      if (!active()) return;
      setMaterials((old) => old.filter((item) => item.documentId !== material.documentId));
      setShareVersions((old) => old.filter((id) => id !== material.versionId));
      setCurrentSnapshot(null); setSnapshotReview(null);
      refreshProject((value) => value + 1);
      if (reviewMaterial?.versionId === material.versionId) { setReviewMaterial(null); setFieldReview(null); }
      setStatus(translate(locale, '材料已撤回。', 'Material withdrawn.'));
    } catch (cause: unknown) { if (active()) setError(requestError(locale, cause)); }
    finally { if (active()) setBusyCategory(''); }
  };

  const readFieldReview = async (material: Material) => {
    const targetStudentId = studentId;
    const active = stillInScope();
    const request = ++reviewRead.current;
    setReviewMaterial(material); setFieldReview(null); setDecisions({}); setError('');
    try {
      const body = unwrap(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/materials/' + material.documentId + '/versions/' + material.versionId + '/field-review'));
      if (!active() || request !== reviewRead.current) return;
      if (!isObject(body)) throw new Error('invalid review response');
      const candidates = asRows(body.candidates).flatMap((row) => {
        if (typeof row.field !== 'string' || typeof row.value !== 'string' || typeof row.evidenceIndex !== 'number') return [];
        const target = isObject(row.target) && typeof row.target.section === 'string' && typeof row.target.property === 'string'
          ? { section: row.target.section, property: row.target.property, subject: asText(row.target.subject) || undefined } : null;
        return [{ field: row.field, value: row.value, evidenceIndex: row.evidenceIndex, target, conflictingEvidence: row.conflictingEvidence === true }];
      });
      setFieldReview({
        profileRevision: Math.max(0, asNumber(body.profileRevision)),
        review: isObject(body.review) && isUuid(body.review.id) ? { id: body.review.id } : null,
        candidates,
      });
    } catch (cause: unknown) { if (active() && request === reviewRead.current) setError(requestError(locale, cause)); }
  };

  const submitFieldReview = async () => {
    if (!fieldReview || !reviewMaterial) return;
    const targetStudentId = studentId;
    const active = stillInScope();
    setSaving(true); setError(''); setStatus('');
    const chosen = new Map<string, FieldReview['candidates'][number]>();
    for (const candidate of fieldReview.candidates) {
      if (!chosen.has(candidate.field) || decisions[candidate.evidenceIndex] === 'USE_EVIDENCE') chosen.set(candidate.field, candidate);
    }
    const reviewDecisions = [...chosen.values()].map((candidate) => {
      const action = decisions[candidate.evidenceIndex] || 'NEEDS_HUMAN_REVIEW';
      return action === 'USE_EVIDENCE'
        ? { evidenceIndex: candidate.evidenceIndex, action, targetIndex: 0, acknowledgeConflict: true }
        : { evidenceIndex: candidate.evidenceIndex, action };
    });
    try {
      const next = unwrap(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/materials/' + reviewMaterial.documentId + '/versions/' + reviewMaterial.versionId + '/field-review', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedProfileRevision: fieldReview.profileRevision, expectedReviewId: fieldReview.review?.id || null, decisions: reviewDecisions }),
      }));
      if (!active()) return;
      if (!isObject(next) || typeof next.profileRevision !== 'number' || !isObject(next.sections)) throw new Error('invalid review result');
      const revision = next.profileRevision;
      const sections = next.sections;
      setProfile((old) => old ? { ...old, revision, sections } : old);
      setDraft(draftFrom(sections)); setReviewMaterial(null); setFieldReview(null);
      const updated = await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/profile').catch(() => null);
      if (!active()) return;
      if (updated) setProfile(profileFrom(updated, targetStudentId));
      setStatus(translate(locale, '字段核对已记录；待人工核验字段保持不变。', 'Field decisions recorded; fields marked for human review remain unchanged.'));
    } catch (cause: unknown) { if (active()) setError(requestError(locale, cause)); }
    finally { if (active()) setSaving(false); }
  };

  const readSnapshot = async (snapshot: Snapshot) => {
    const targetStudentId = studentId;
    const targetProjectId = selectedProject;
    const active = stillInScope(true);
    const request = ++snapshotRead.current;
    setCurrentSnapshot(null); setSnapshotReview(null);
    try {
      const next = snapshotFrom(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/projects/' + targetProjectId + '/snapshots/' + snapshot.id));
      if (!active() || request !== snapshotRead.current) return;
      if (next) setCurrentSnapshot(next);
      const review = await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/projects/' + targetProjectId + '/snapshots/' + snapshot.id + '/review').catch(() => null);
      if (!active() || request !== snapshotRead.current) return;
      const reviewBody = unwrap(review);
      setSnapshotReview(isObject(reviewBody) ? reviewBody : null);
    } catch (cause: unknown) { if (active() && request === snapshotRead.current) setError(requestError(locale, cause)); }
  };

  const share = async () => {
    if (!profile || !selectedProject) return;
    const targetStudentId = studentId;
    const targetProjectId = selectedProject;
    const active = stillInScope(true);
    setSharing(true); setError(''); setStatus('');
    try {
      const next = snapshotFrom(await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/projects/' + targetProjectId + '/snapshots', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key('snapshot') },
        body: JSON.stringify({ profileRevision: profile.revision,
          versionIds: shareVersions.filter((id) => materials.some((item) => item.versionId === id)) }),
      }));
      if (!next) throw new Error('invalid snapshot response');
      if (!active()) return;
      setCurrentSnapshot(next); setSnapshots((old) => [next, ...old.filter((item) => item.id !== next.id)]);
      setStatus(translate(locale, '已建立当前档案快照，可继续查看、导出或撤回。', 'The current profile snapshot is shared. You can read, export, or revoke it.'));
      refreshProject((value) => value + 1);
      await readSnapshot(next);
    } catch (cause: unknown) { if (active()) setError(requestError(locale, cause)); }
    finally { if (active()) setSharing(false); }
  };

  const revokeSnapshot = async (snapshot: Snapshot) => {
    const targetStudentId = studentId;
    const targetProjectId = selectedProject;
    const active = stillInScope(true);
    setSharing(true); setError('');
    try {
      await getJson<unknown>(hubBase + '/students/' + targetStudentId + '/projects/' + targetProjectId + '/snapshots/' + snapshot.id, { method: 'DELETE' });
      if (!active()) return;
      setSnapshots((old) => old.filter((item) => item.id !== snapshot.id));
      if (currentSnapshot?.id === snapshot.id) { setCurrentSnapshot(null); setSnapshotReview(null); }
      refreshProject((value) => value + 1);
      setStatus(translate(locale, '共享快照已撤回。', 'The shared snapshot was revoked.'));
    } catch (cause: unknown) { if (active()) setError(requestError(locale, cause)); }
    finally { if (active()) setSharing(false); }
  };

  const fileChange = (category: string, replacement?: Material) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (file) void upload(category, file, replacement);
  };

  const renderMaterialCard = (definition: typeof categories[number], material: Material | undefined, inputKey: string, testId: string) => {
    if (materialsUnavailable) return null;
    const operationKey = material ? definition.key + ':' + material.documentId : inputKey;
    const busy = busyCategory === operationKey;
    const label = material ? materialLabel(locale, materials, material) : translate(locale, definition.zh, definition.en);
    return <article className="student-hub-material-card" key={inputKey} data-testid={testId}>
      <input ref={(node) => { fileInputs.current[inputKey] = node; }} className="student-hub-file-input" type="file" accept={fileAccept} aria-label={translate(locale, '上传' + label, 'Upload ' + label)} onChange={fileChange(definition.key, material)} />
      <button type="button" className="student-hub-upload-button" disabled={busy} onClick={() => fileInputs.current[inputKey]?.click()}><span className="student-hub-material-icon" aria-hidden="true">↑</span><strong>{label}</strong><span>{material ? translate(locale, '替换当前版本', 'Replace current version') : translate(locale, '点击上传', 'Click to upload')}</span></button>
      <div className="student-hub-material-meta"><span className={'student-hub-material-status ' + (material ? 'has-material' : 'missing')}>{busy ? translate(locale, '上传中……', 'Uploading…') : materialState(locale, material)}</span>
        {material && <><small>v{material.revision}{material.sizeBytes ? ' · ' + sizeLabel(material.sizeBytes) : ''}</small><div className="student-hub-material-actions">
          <a href={hubBase + '/students/' + studentId + '/materials/' + material.documentId + '/versions/' + material.versionId + '/download'} download>{translate(locale, '下载', 'Download')}</a>
          <button type="button" disabled={busy} onClick={() => void readFieldReview(material)}>{translate(locale, '核对字段', 'Review fields')}</button>
          <button type="button" disabled={busy} onClick={() => void withdraw(material)}>{translate(locale, '撤回', 'Withdraw')}</button>
        </div></>}
      </div>
    </article>;
  };

  return (
    <section className="student-hub-shell" data-testid="student-application-hub">
      <header className="student-hub-header">
        <div>
          <p className="student-hub-kicker">{translate(locale, '凤启家序 · 教育资料中心', 'Family OS · Education records')}</p>
          <h1>{translate(locale, '学生申请资料中心', 'Student Application Hub')}</h1>
          <p className="student-hub-lede">{translate(locale, '在授权范围内整理学生档案、材料与顾问核验记录。', 'Organize authorized student records, materials, and adviser review.')}</p>
        </div>
        <div className="student-hub-boundary">
          <span>{translate(locale, '仅显示已授权学生', 'Authorized students only')}</span>
          <small>{translate(locale, '页面不会保存原件或私密资料。', 'The page does not persist originals or private data.')}</small>
        </div>
      </header>

      {loading && <p className="student-hub-state" role="status">{translate(locale, '正在读取授权资料……', 'Loading authorized records…')}</p>}
      {!loading && !students.length && <p className="student-hub-state" role="status">{translate(locale, '当前账户没有可查看的学生档案。', 'No authorized student records are available.')}</p>}
      {error && <p className="student-hub-alert" role="alert">{error}</p>}
      {status && <p className="student-hub-success" role="status">{status}</p>}

      {students.length > 0 && (
        <>
          <section className="student-hub-panel student-hub-selector-panel" aria-labelledby="student-hub-selector-title">
            <div className="student-hub-panel-heading">
              <div><p className="student-hub-section-kicker">{translate(locale, '第一步', 'Step one')}</p><h2 id="student-hub-selector-title">{translate(locale, '选择学生档案', 'Choose a student record')}</h2></div>
              <span className="student-hub-readonly">{translate(locale, '授权范围内', 'Authorized scope')}</span>
            </div>
            <label className="student-hub-label" htmlFor="student-selector">
              {translate(locale, '学生', 'Student')}
              <select id="student-selector" data-testid="student-selector" value={studentId} disabled={loadingStudent} onChange={(event) => {
                if (studentId !== event.target.value && students.some((item) => item.id === event.target.value)) selectStudent(event.target.value);
              }}>{students.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            </label>
            {loadingStudent && <span className="student-hub-inline-state">{translate(locale, '正在读取档案与材料……', 'Loading profile and materials…')}</span>}
          </section>

          {profile && (
            <>
              <section className="student-hub-panel" aria-labelledby="student-hub-profile-title">
                <div className="student-hub-panel-heading">
                  <div><p className="student-hub-section-kicker">{translate(locale, '第二步', 'Step two')}</p><h2 id="student-hub-profile-title">{translate(locale, '先从最方便的方式开始', 'Start with the easiest route')}</h2></div>
                  <span className="student-hub-revision">{translate(locale, '档案版本', 'Profile revision')} {profile.revision}</span>
                </div>
                <div className="student-hub-profile-meta" data-testid="profile-metadata">
                  <span><strong>{translate(locale, '版本', 'Version')}</strong>{profile.revision}</span>
                  <span><strong>{translate(locale, '来源', 'Source')}</strong>{profileSourceLabel(locale, profile.source)}</span>
                  <span><strong>{translate(locale, '最后更新', 'Updated')}</strong>{profileDateLabel(locale, profile.updatedAt)}</span>
                  <span><strong>{translate(locale, '核验', 'Verification')}</strong>{profileReviewLabel(locale, profile.review)}</span>
                </div>
                <div className="student-hub-profile-history" data-testid="profile-history">
                  <button type="button" className="student-hub-history-toggle" data-testid="profile-history-toggle" aria-expanded={profileHistoryOpen} aria-controls="student-hub-profile-history-list" onClick={() => {
                    const open = !profileHistoryOpen;
                    setProfileHistoryOpen(open);
                    if (open && !profileHistoryLoaded) void loadProfileHistory();
                  }}>
                    {translate(locale, '查看近期档案版本', 'View recent profile versions')}
                    <span aria-hidden="true">{profileHistoryOpen ? '−' : '+'}</span>
                  </button>
                  {profileHistoryOpen && <div id="student-hub-profile-history-list" className="student-hub-history-list">
                    {profileHistoryLoading && <p className="student-hub-inline-state">{translate(locale, '正在读取版本记录……', 'Loading version history…')}</p>}
                    {!profileHistoryLoading && !profileHistory.length && <p className="student-hub-inline-state">{translate(locale, '暂无可显示的版本记录。', 'No version history is available.')}</p>}
                    {profileHistory.map((item) => <article className="student-hub-history-item" key={item.revision}>
                      <strong>{translate(locale, '版本', 'Version')} {item.revision}</strong>
                      <span>{profileEntryModeLabel(locale, item.entryMode)}</span>
                      <span>{translate(locale, '来源', 'Source')}：{profileSourceLabel(locale, item.source)}</span>
                      <span>{translate(locale, '核验', 'Verification')}：{profileReviewLabel(locale, item.review)}</span>
                      <time dateTime={item.updatedAt || undefined}>{profileDateLabel(locale, item.updatedAt)}</time>
                    </article>)}
                    {profileHistoryNextBefore && <button type="button" className="student-hub-secondary student-hub-history-more" disabled={profileHistoryLoading} onClick={() => void loadProfileHistory(profileHistoryNextBefore)}>{translate(locale, '加载更早版本', 'Load older versions')}</button>}
                  </div>}
                </div>
                <div className="student-hub-mode-grid">
                  <button type="button" data-testid="resume-first" className={'student-hub-mode-card' + (mode === 'RESUME_FIRST' ? ' is-selected' : '')} aria-pressed={mode === 'RESUME_FIRST'} onClick={() => { setMode('RESUME_FIRST'); setGuidedOpen(false); }}>
                    <strong>{translate(locale, '简历优先', 'Resume first')}</strong><span>{translate(locale, '上传后只补缺项，不默认展开长表单。', 'Upload and fill only missing items; no long form by default.')}</span>
                  </button>
                  <button type="button" data-testid="guided-entry" className={'student-hub-mode-card' + (mode === 'GUIDED' ? ' is-selected' : '')} aria-pressed={mode === 'GUIDED'} onClick={() => { setMode('GUIDED'); setGuidedOpen(true); }}>
                    <strong>{translate(locale, '分步填写', 'Guided entry')}</strong><span>{translate(locale, '按教育、成绩、语言、经历、证书和文书逐项整理。', 'Complete structured education, scores, language, experience, certificate, and essay sections.')}</span>
                  </button>
                </div>
                {mode === 'RESUME_FIRST' && !guidedOpen && <div className="student-hub-resume-note">
                  <strong>{translate(locale, '简历优先', 'Resume first')}</strong>
                  <span>{translate(locale, '上传简历后，核对提取内容并补齐缺项。', 'After uploading a resume, review the extracted details and fill in any gaps.')}</span>
                  <button type="button" className="student-hub-secondary student-hub-missing-button" aria-expanded={missingOpen} onClick={() => setMissingOpen((open) => !open)}>{translate(locale, '补缺项', 'Show missing items')}</button>
                  {missingOpen && <>
                    {findMaterial(materials, 'RESUME') && missingSections.length > 0 && <div data-testid="missing-profile-fields">{missingSections.map((section) => renderSection(section, 0, section.fields))}</div>}
                    <ul className="student-hub-missing-list">{visibleCategories.filter((item) => !findMaterial(materials, item.key)).map((item) => <li key={item.key}>{locale === 'en' ? item.en : item.zh}</li>)}{visibleCategories.every((item) => findMaterial(materials, item.key)) && <li>{translate(locale, '当前材料入口均已有提交记录。', 'Each visible material entry has a submission.')}</li>}</ul>
                  </>}
                </div>}
                {mode === 'GUIDED' && guidedOpen && <div className="student-hub-guided-editor" data-testid="guided-editor">
                  {guidedSections.map((section) => {
                    const rows = draft[section.key] || [];
                    const visibleRows = rows.length ? rows : [{}];
                    return <fieldset className="student-hub-guided-section" data-testid={'guided-section-' + section.key} key={section.key}>
                      <legend>{locale === 'en' ? section.en : section.zh}</legend>
                      <div className="student-hub-guided-rows">
                        {visibleRows.map((_, rowIndex) => renderRow(section, rowIndex, section.fields, true))}
                      </div>
                      <button type="button" className="student-hub-secondary student-hub-add-row" data-testid={'guided-add-' + section.key} disabled={rows.length >= 30} onClick={() => addGuidedRow(section.key)}>{rows.length >= 30 ? translate(locale, '已达到 30 项上限', '30-item limit reached') : translate(locale, '新增一项', 'Add another item')}</button>
                    </fieldset>;
                  })}
                </div>}
                <div className="student-hub-actions"><button type="button" className="student-hub-primary" disabled={saving} onClick={() => void saveProfile()}>{saving ? translate(locale, '保存中……', 'Saving…') : translate(locale, '保存档案版本', 'Save profile revision')}</button><span className="student-hub-cas-note">{translate(locale, '保存会校验当前版本；冲突时保留原内容。', 'Saves use compare-and-swap; stale content is kept on conflict.')}</span></div>
              </section>

              <StudentHubApplications key={studentId} locale={locale} studentId={studentId} />

              <section className="student-hub-panel" aria-labelledby="student-hub-material-title">
                <div className="student-hub-panel-heading">
                  <div><p className="student-hub-section-kicker">{translate(locale, '第三步', 'Step three')}</p><h2 id="student-hub-material-title">{translate(locale, '材料与核验', 'Materials and review')}</h2></div>
                  {!materialsUnavailable && <span className="student-hub-completeness" data-testid="material-completeness">{submittedCount}/{visibleCategories.length} {translate(locale, '已提交', 'submitted')}</span>}
                </div>
                {materialsUnavailable && <p role="status" data-testid="materials-unavailable">{translate(locale, '材料暂不可读取，请核对文件访问授权后重试。', 'Materials are unavailable. Verify document access before retrying.')}</p>}
                <div className="student-hub-status-row">
                  <label htmlFor="student-hub-study-status">{translate(locale, '材料清单学籍状态', 'Study status for this checklist')}</label>
                  <select id="student-hub-study-status" data-testid="school-status" value={currentStatus} onChange={(event) => {
                    const value = event.target.value;
                    if (value === 'ENROLLED' || value === 'GRADUATED' || value === 'UNDETERMINED') setChecklistStudyStatus(value);
                  }}>
                    {(['ENROLLED', 'GRADUATED', 'UNDETERMINED'] as const).map((value) =>
                      <option key={value} value={value}>{statusLabel(locale, value)}</option>)}
                  </select>
                </div>
                {checklist?.configured && <div className="student-hub-checklist" data-testid="project-checklist">
                  <div className="student-hub-checklist-heading"><strong>{translate(locale, '项目材料清单', 'Project material checklist')}</strong><span>{translate(locale, '来自当前已授权项目配置', 'From the current authorized project configuration')}</span></div>
                  <div className="student-hub-checklist-grid">{checklist.items.map((item) => <div key={item.category} className="student-hub-checklist-item"><span>{categories.find((definition) => definition.key === item.category)?.[locale === 'en' ? 'en' : 'zh'] || item.category}</span><strong>{checklistStatus(locale, item.status)}</strong></div>)}</div>
                </div>}
                {!checklist?.configured && <p className="student-hub-provisional" data-testid="checklist-provisional">{translate(locale, '项目未返回材料配置；下方为按在读／毕业状态生成的临时提示，不代表项目已完成。', 'The project returned no configured checklist; the cards below are a provisional status-based view and do not indicate project completion.')}</p>}
                <div className="student-hub-material-grid">
                  {visibleCategories.map((definition) => {
                    const categoryMaterials = materials.filter((item) => item.category === definition.key);
                    if ('projectOnly' in definition && definition.projectOnly) {
                      return <div className="student-hub-material-group" key={definition.key} data-testid={'material-group-' + definition.slug}>
                        {renderMaterialCard(definition, undefined, definition.key, 'material-card-' + definition.slug)}
                        {categoryMaterials.map((material) => renderMaterialCard(definition, material, definition.key + ':' + material.documentId, 'material-card-' + definition.slug + '-' + materialOrdinal(materials, material)))}
                      </div>;
                    }
                    return renderMaterialCard(definition, categoryMaterials[0], definition.key, 'material-card-' + definition.slug);
                  })}
                </div>
                <p className="student-hub-help">{translate(locale, '支持 PDF、DOCX、JPG、PNG，单个文件不超过 10 MB。材料不齐也可以先提交咨询。', 'PDF, DOCX, JPG, and PNG up to 10 MB each. You can request a consultation before every material is ready.')}</p>
              </section>

              {reviewMaterial && fieldReview && <section className="student-hub-panel student-hub-review-panel" data-testid="field-review-panel" aria-labelledby="student-hub-review-title">
                <div className="student-hub-panel-heading"><div><p className="student-hub-section-kicker">{translate(locale, '材料字段核对', 'Material field review')}</p><h2 id="student-hub-review-title">{translate(locale, '请明确确认每个字段', 'Confirm each extracted field')}</h2></div><button type="button" className="student-hub-secondary" onClick={() => { setReviewMaterial(null); setFieldReview(null); }}>{translate(locale, '关闭', 'Close')}</button></div>
                <p className="student-hub-help">{translate(locale, '材料解析只是建议，不会自动覆盖档案。选择“采用此字段”才会写入档案；其余字段保留待人工核验。', 'Parsing is only a suggestion and never overwrites the profile automatically. Choose “Use this field” to write it; other fields remain for human review.')}</p>
                <div className="student-hub-candidate-list">
                  {!fieldReview.candidates.length && <p className="student-hub-state">{translate(locale, '没有可供确认的字段，请转人工核验。', 'No fields are available to confirm; send this to human review.')}</p>}
                  {fieldReview.candidates.map((candidate) => {
                    const choice = decisions[candidate.evidenceIndex] || 'NEEDS_HUMAN_REVIEW';
                    return <div className="student-hub-candidate" key={candidate.field + '-' + candidate.evidenceIndex}><div><strong>{candidate.field}</strong><span>{candidate.value}</span>{candidate.conflictingEvidence && <small>{translate(locale, '存在冲突候选值', 'Conflicting evidence')}</small>}</div><div className="student-hub-candidate-actions">
                      <button type="button" className={choice === 'USE_EVIDENCE' ? 'is-selected' : ''} disabled={!candidate.target || saving} onClick={() => setDecisions((old) => ({ ...old, [candidate.evidenceIndex]: 'USE_EVIDENCE' }))}>{translate(locale, '采用此字段', 'Use this field')}</button>
                      <button type="button" className={choice === 'NEEDS_HUMAN_REVIEW' ? 'is-selected' : ''} disabled={saving} onClick={() => setDecisions((old) => ({ ...old, [candidate.evidenceIndex]: 'NEEDS_HUMAN_REVIEW' }))}>{translate(locale, '留待人工核验', 'Human review')}</button>
                    </div></div>;
                  })}
                </div>
                <div className="student-hub-actions"><button type="button" className="student-hub-primary" disabled={saving} onClick={() => void submitFieldReview()}>{saving ? translate(locale, '提交中……', 'Submitting…') : translate(locale, '提交字段核对', 'Submit field decisions')}</button></div>
              </section>}

              <section className="student-hub-panel" aria-labelledby="student-hub-share-title">
                <div className="student-hub-panel-heading"><div><p className="student-hub-section-kicker">{translate(locale, '可选步骤', 'Optional step')}</p><h2 id="student-hub-share-title">{translate(locale, '共享给已授权教育项目', 'Share with an authorized education project')}</h2></div><span className="student-hub-readonly">{translate(locale, '仅使用已授权项目', 'Authorized projects only')}</span></div>
                {projectsLoading && <p className="student-hub-state" data-testid="project-loading">{translate(locale, '正在读取当前学生的授权项目……', 'Loading authorized projects for this student…')}</p>}
                {projects.length ? <><label className="student-hub-label" htmlFor="student-hub-project-selector">{translate(locale, '教育项目', 'Education project')}<select id="student-hub-project-selector" data-testid="project-selector" value={selectedProject} onChange={(event) => chooseProject(event.target.value)}>{projects.map((item) => <option key={item.id} value={item.id}>{[item.title, projectStatusLabel(locale, item.status), item.stage ? projectStageLabels.get(item.stage)?.[locale === 'en' ? 1 : 0] : undefined].filter(Boolean).join(' · ')}</option>)}</select></label>
                  {projectsNextBefore && <div className="student-hub-actions"><button type="button" className="student-hub-secondary" data-testid="load-more-projects" disabled={projectsLoading} onClick={() => void loadProjects(projectsNextBefore)}>{projectsLoading ? translate(locale, '读取中……', 'Loading…') : translate(locale, '加载更多项目', 'Load more projects')}</button></div>}
                  {materials.length > 0 && <fieldset className="student-hub-share-materials">
                    <legend>{translate(locale, '勾选要一同共享的材料', 'Select any materials to share with the profile')}</legend>
                    {materials.map((item) => {
                      const label = categoryDefinition(item.category);
                      if (!label) return null;
                      const checked = shareVersions.includes(item.versionId);
                      return <label key={item.versionId}>
                        <input type="checkbox" checked={checked} disabled={sharing || (!checked && shareVersions.length >= 20)}
                          onChange={(event) => {
                            const include = event.target.checked;
                            setShareVersions((old) => include ? [...old, item.versionId] : old.filter((id) => id !== item.versionId));
                          }}/>
                        {materialLabel(locale, materials, item)}
                      </label>;
                    })}
                  </fieldset>}
                  <div className="student-hub-actions"><button type="button" className="student-hub-primary" disabled={sharing || !profile} onClick={() => void share()}>{sharing ? translate(locale, '处理中……', 'Working…') : translate(locale, '共享当前版本', 'Share current revision')}</button><span className="student-hub-cas-note">{translate(locale, '共享只固定当前档案版本和材料版本，不开放其他学生资料。', 'Sharing pins this profile and material versions only; it does not expose other student records.')}</span></div>
                  {snapshots.length > 0 && <div className="student-hub-snapshot-list" data-testid="snapshot-list"><h3>{translate(locale, '已共享记录', 'Shared records')}</h3>{snapshots.map((snapshot) => <article key={snapshot.id} className={'student-hub-snapshot' + (currentSnapshot?.id === snapshot.id ? ' is-current' : '')}><div><strong>{translate(locale, '档案版本', 'Profile revision')} {snapshot.profileRevision}</strong><span>{snapshot.materials.length} {translate(locale, '份材料', 'materials')}</span></div><div className="student-hub-material-actions"><button type="button" disabled={sharing} onClick={() => void readSnapshot(snapshot)}>{translate(locale, '查看', 'Read')}</button><button type="button" disabled={sharing} onClick={() => void revokeSnapshot(snapshot)}>{translate(locale, '撤回共享', 'Revoke')}</button></div></article>)}</div>}
                  {currentSnapshot && (
                    <div className="student-hub-current-snapshot" data-testid="current-snapshot">
                      <p>{translate(locale, '当前查看的共享快照', 'Current shared snapshot')}</p>
                      <strong>{translate(locale, '档案版本', 'Profile revision')} {currentSnapshot.profileRevision}</strong>
                      <span>{currentSnapshot.materials.length} {translate(locale, '份材料已固定', 'materials pinned')}</span>
                      <StudentHubMaterialDecisions
                        key={studentId + '-' + selectedProject + '-' + currentSnapshot.id}
                        locale={locale}
                        snapshotPath={hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/snapshots/' + currentSnapshot.id}
                        materials={currentSnapshot.materials.map((material) => {
                          const label = categoryDefinition(material.category);
                          const categoryItems = currentSnapshot.materials.filter((item) => item.category === material.category);
                          const ordinal = categoryItems.findIndex((item) => item.versionId === material.versionId) + 1;
                          return {
                            versionId: material.versionId,
                            label: label
                              ? translate(locale, label.zh, label.en) + (categoryItems.length > 1 ? ' ' + ordinal : '')
                              : translate(locale, '材料', 'Material'),
                          };
                        })}
                        onScopeLost={() => { setCurrentSnapshot(null); setSnapshotReview(null); }}
                      />
                      <StudentHubProfileDecisions
                        key={studentId + '-' + selectedProject + '-' + currentSnapshot.id + '-' + currentSnapshot.profileRevision}
                        locale={locale}
                        snapshotPath={hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/snapshots/' + currentSnapshot.id}
                        materials={currentSnapshot.materials.map((material) => ({ versionId: material.versionId, category: material.category }))}
                        snapshotProfileRevision={currentSnapshot.profileRevision}
                        reviewPath={hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/snapshots/' + currentSnapshot.id + '/profile-review'}
                        onScopeLost={() => { setCurrentSnapshot(null); setSnapshotReview(null); }}
                      />
                      {snapshotReview && isUuid(snapshotReview.id) ? (
                        <>
                          <div className="student-hub-review-summary">
                            {isObject(snapshotReview.content) && asText(snapshotReview.content.summary) ? <p>{asText(snapshotReview.content.summary)}</p> : null}
                            {isObject(snapshotReview.content) && Array.isArray(snapshotReview.content.items) && (
                              <ul>
                                {asRows(snapshotReview.content.items).map((item, index) => (
                                  <li key={index}>
                                    <strong>{asText(item.title)}</strong>
                                    <span>{asText(item.assessment)}</span>
                                    {asText(item.sourceUrl).startsWith('https://') && <a href={asText(item.sourceUrl)} target="_blank" rel="noreferrer">{translate(locale, '来源', 'Source')}</a>}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                          <div className="student-hub-export-links">
                            <a href={hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/snapshots/' + currentSnapshot.id + '/review/exports/' + snapshotReview.id + '.pdf'} download>{translate(locale, '导出 PDF', 'Export PDF')}</a>
                            <a href={hubBase + '/students/' + studentId + '/projects/' + selectedProject + '/snapshots/' + currentSnapshot.id + '/review/exports/' + snapshotReview.id + '.xlsx'} download>{translate(locale, '导出 Excel', 'Export Excel')}</a>
                          </div>
                        </>
                      ) : (
                        <small>{translate(locale, '顾问方案批准后才会提供导出。', 'Exports become available after adviser approval.')}</small>
                      )}
                    </div>
                  )}
                </> : !projectsLoading && <p className="student-hub-state">{translate(locale, '当前没有可选的已授权教育项目。', 'No authorized education project is available.')}</p>}
              </section>
            </>
          )}
        </>
      )}
    </section>
  );
}
