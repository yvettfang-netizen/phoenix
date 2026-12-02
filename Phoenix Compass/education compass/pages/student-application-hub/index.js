const hub = require('../../services/student-application-hub')

const STATUS_VALUES = ['ENROLLED', 'GRADUATED', 'UNDETERMINED']
const STATUS_LABELS = { ENROLLED: '在读', GRADUATED: '已毕业', UNDETERMINED: '尚未确定' }
const categories = [
  { key: 'RESUME', label: '简历', note: '经历、教育和成果概览' },
  { key: 'TRANSCRIPT', label: '成绩单', note: '学校成绩与课程记录' },
  { key: 'LANGUAGE', label: '语言成绩', note: '雅思、托福或其他语言成绩' },
  { key: 'ENROLLMENT', label: '在读证明', note: '在读状态下显示', when: 'ENROLLED' },
  { key: 'GRADUATION', label: '毕业证', note: '毕业状态下显示', when: 'GRADUATED' },
  { key: 'DEGREE', label: '学位证', note: '毕业状态下显示', when: 'GRADUATED' },
  { key: 'SUPPLEMENTAL', label: '补充材料', note: '其他支持申请的材料' }
]
const FIELD_LABELS = {
  institution: '学校', major: '专业／项目', degree: '学历／资格', graduationDate: '毕业日期',
  averageScore: '平均成绩', gpa: 'GPA', gpaScale: 'GPA评分标准',
  languageExam: '语言考试', languageScore: '语言成绩'
}
const guidedSections = [
  { key: 'education', label: '教育经历', fields: [
    ['school', '学校'], ['level', '阶段'], ['program', '专业／项目'],
    ['qualification', '学历／资格'], ['start', '开始时间'], ['end', '结束时间']
  ] },
  { key: 'scores', label: '成绩', fields: [['subject', '科目'], ['score', '分数'], ['scale', '评分标准'], ['date', '日期']] },
  { key: 'languages', label: '语言成绩', fields: [['exam', '考试'], ['score', '分数'], ['scale', '评分标准'], ['date', '日期']] },
  { key: 'experiences', label: '经历', fields: [['title', '经历名称'], ['organization', '机构／组织'], ['start', '开始时间'], ['end', '结束时间'], ['description', '说明']] },
  { key: 'certificates', label: '证书', fields: [['title', '证书名称'], ['issuer', '颁发机构'], ['date', '日期'], ['description', '说明']] },
  { key: 'essays', label: '文书', fields: [['title', '文书名称'], ['body', '内容']] }
]
const reviewChoices = ['留待人工核验', '采用材料字段', '保留现有值']
const reviewActions = ['NEEDS_HUMAN_REVIEW', 'USE_EVIDENCE', 'KEEP_CURRENT']

function unwrap(value) {
  return value && value.data !== undefined ? value.data : value
}

function normalizeStudents(value) {
  const body = unwrap(value)
  const rows = body && Array.isArray(body.items) ? body.items : (Array.isArray(body) ? body : [])
  return rows.filter(Boolean).map((row) => ({
    studentId: row.studentId || row.publicId || row.id,
    displayName: row.displayName || row.name || '学生档案',
    revision: Number(row.revision) || 0
  })).filter((row) => typeof row.studentId === 'string' && /^stu_[a-f0-9]{32}$/.test(row.studentId))
}

function normalizeProfile(value, studentId) {
  const row = unwrap(value) || {}
  return {
    studentId,
    revision: Number(row.revision !== undefined ? row.revision : row.profileRevision) || 0,
    entryMode: row.entryMode === 'GUIDED' ? 'GUIDED' : 'RESUME_FIRST',
    sections: row.sections && typeof row.sections === 'object' && !Array.isArray(row.sections) ? row.sections : {},
    source: row.source || '',
    review: row.review || ''
  }
}

function normalizeMaterials(value) {
  const body = unwrap(value)
  const rows = body && Array.isArray(body.items) ? body.items : (Array.isArray(body) ? body : [])
  return rows.filter(Boolean).map((row) => {
    const category = row.category || ''
    const parserStatus = row.parserStatus || row.status || row.reviewStatus || ''
    const definition = categories.find((item) => item.key === category)
    return {
      documentId: row.documentId || '',
      versionId: row.versionId || '',
      revision: Number(row.revision) || 0,
      category, categoryLabel: definition ? definition.label : '材料',
      sizeBytes: Number(row.sizeBytes || row.size) || 0,
      mimeType: row.mimeType || '',
      parserStatus, statusLabel: materialStatusLabel({ parserStatus }),
      createdAt: row.createdAt || ''
    }
  }).filter((row) => row.documentId && row.versionId && row.category)
}

function firstRow(sections, key) {
  return sections && Array.isArray(sections[key]) && sections[key][0] && typeof sections[key][0] === 'object'
    ? sections[key][0] : {}
}

function draftFrom(sections) {
  const draft = {}
  guidedSections.forEach((section) => { draft[section.key] = { ...firstRow(sections, section.key) } })
  return draft
}

function missingSections(sections) {
  return guidedSections.map((section) => {
    const current = firstRow(sections, section.key)
    const fields = section.fields.filter(([field]) => {
      if (Object.keys(current).length) return !String(current[field] || '').trim()
      return section.key === 'education' && (field === 'school' || field === 'level')
    })
    return { ...section, fields }
  }).filter((section) => section.fields.length)
}

function materialFor(materials, category) {
  return materials.find((item) => item.category === category) || null
}

function materialStatusLabel(material) {
  if (!material) return '未提交'
  if (material.parserStatus === 'NEEDS_CONFIRMATION') return '待核对字段'
  if (material.parserStatus === 'MANUAL_REVIEW') return '待人工核验'
  if (material.parserStatus === 'FAILED') return '解析失败'
  return '已提交'
}

function visibleCategories(status, materials = []) {
  return categories.filter((item) => !item.when || status === 'UNDETERMINED' || item.when === status)
    .map((item) => {
      const material = materialFor(materials, item.key)
      return { ...item, submitted: !!material, materialStatus: materialStatusLabel(material) }
    })
}

function messageFor(error, fallback) {
  if (error && error.statusCode === 401) return '登录已失效，请重新登录后继续。'
  if (error && error.statusCode === 403) return '当前账户没有查看这份资料的权限。'
  if (error && error.statusCode === 409) return '资料已有新版本，请重新读取后再保存。'
  if (error && error.statusCode === 413) return '文件超过系统限制。'
  return (error && error.message) || fallback
}

function isAuthError(error) {
  return !!error && (error.statusCode === 401 || error.code === 'CANONICAL_SIGN_IN_REQUIRED' || error.code === 'SIGN_IN_REQUIRED')
}

Page({
  data: {
    available: true, loading: true, loadingStudent: false, saving: false, busyCategory: '',
    students: [], studentId: '', studentName: '', profile: null, materials: [], draft: {}, resumeUploaded: false,
    mode: 'RESUME_FIRST', guidedOpen: false, missingOpen: false, missingSections: [],
    schoolStatus: 'UNDETERMINED', schoolStatusIndex: 2, schoolStatuses: ['在读', '已毕业', '尚未确定'],
    schoolStatusValues: STATUS_VALUES, schoolStatusLabels: STATUS_LABELS,
    visibleCategories: visibleCategories('UNDETERMINED'), submittedCount: 0,
    guidedSections, reviewChoices, fieldReview: null, reviewMaterial: null, decisions: {},
    status: '', error: ''
  },

  onLoad() {
    if (!hub.isAvailable()) {
      this.setData({ available: false, loading: false, error: '当前小程序环境尚未接入学生资料服务。' })
      return
    }
    this.loadStudents()
  },

  onShow() {
    if (this.data.available && !this.data.students.length && !this.data.loading) this.loadStudents()
  },

  onHide() {
    this.generation = (this.generation || 0) + 1
    this.clearSensitive()
  },

  onUnload() {
    this.generation = (this.generation || 0) + 1
    this.clearSensitive()
  },

  clearSensitive() {
    this.setData({
      students: [], studentId: '', studentName: '', profile: null, materials: [], draft: {}, resumeUploaded: false,
      fieldReview: null, reviewMaterial: null, decisions: {}, missingSections: [],
      schoolStatus: 'UNDETERMINED', schoolStatusIndex: 2,
      visibleCategories: visibleCategories('UNDETERMINED'), submittedCount: 0,
      loading: false, loadingStudent: false, saving: false, busyCategory: '', status: '', error: ''
    })
  },

  handleError(error, fallback) {
    if (isAuthError(error)) {
      this.generation = (this.generation || 0) + 1
      this.clearSensitive()
      wx.reLaunch({ url: '/pages/welcome/index' })
      return
    }
    if (error && error.statusCode === 403) {
      this.generation = (this.generation || 0) + 1
      this.clearSensitive()
    }
    this.setData({ error: messageFor(error, fallback), saving: false, busyCategory: '' })
  },

  async loadStudents() {
    const generation = (this.generation || 0) + 1
    this.generation = generation
    this.setData({ loading: true, error: '', status: '' })
    try {
      const students = normalizeStudents(await hub.listStudents())
      if (generation !== this.generation) return
      this.setData({ students, loading: false })
      if (students.length) await this.selectStudent({ currentTarget: { dataset: { studentId: students[0].studentId } } })
      else this.setData({ error: '当前账户没有可查看的学生档案。' })
    } catch (error) {
      if (generation !== this.generation) return
      this.setData({ loading: false })
      this.handleError(error, '学生档案读取未完成，请稍后重试。')
    }
  },

  async selectStudent(event) {
    const studentId = event.currentTarget.dataset.studentId || (event.detail && event.detail.value) || ''
    if (!studentId || studentId === this.data.studentId) return
    const student = this.data.students.find((item) => item.studentId === studentId)
    if (!student) return
    const generation = (this.generation || 0) + 1
    this.generation = generation
    this.setData({
      studentId, studentName: student.displayName, profile: null, materials: [], draft: {},
      resumeUploaded: false, saving: false, busyCategory: '',
      loadingStudent: true, mode: 'RESUME_FIRST', guidedOpen: false, missingOpen: false,
      missingSections: [], fieldReview: null, reviewMaterial: null, decisions: {},
      schoolStatus: 'UNDETERMINED', schoolStatusIndex: 2,
      visibleCategories: visibleCategories('UNDETERMINED'),
      submittedCount: 0, error: '', status: ''
    })
    try {
      const results = await Promise.all([hub.getProfile(studentId), hub.listMaterials(studentId)])
      if (generation !== this.generation) return
      const profile = normalizeProfile(results[0], studentId)
      const materials = normalizeMaterials(results[1])
      const mode = profile.entryMode || 'RESUME_FIRST'
      const status = this.data.schoolStatus
      const list = visibleCategories(status, materials)
      this.setData({
        profile, materials, mode, guidedOpen: mode === 'GUIDED',
        resumeUploaded: !!materialFor(materials, 'RESUME'),
        draft: draftFrom(profile.sections), missingSections: missingSections(profile.sections),
        visibleCategories: list,
        submittedCount: list.filter((item) => item.submitted).length,
        loadingStudent: false
      })
    } catch (error) {
      if (generation !== this.generation) return
      this.setData({ loadingStudent: false })
      this.handleError(error, '学生资料读取未完成，请稍后重试。')
    }
  },

  chooseMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (mode !== 'GUIDED' && mode !== 'RESUME_FIRST') return
    this.setData({ mode, guidedOpen: mode === 'GUIDED', missingOpen: false, error: '', status: '' })
  },

  openProjectHub() {
    if (!this.data.studentId) return
    wx.navigateTo({
      url: '/pages/student-application-hub/project?studentId=' + encodeURIComponent(this.data.studentId)
    })
  },

  toggleMissing() {
    this.setData({ missingOpen: !this.data.missingOpen })
  },

  inputField(event) {
    const section = event.currentTarget.dataset.section
    const field = event.currentTarget.dataset.field
    const value = event.detail.value
    const draft = this.data.draft || draftFrom(this.data.profile ? this.data.profile.sections : {})
    this.setData({ draft: { ...draft, [section]: { ...(draft[section] || {}), [field]: value } } })
  },

  chooseSchoolStatus(event) {
    const schoolStatusIndex = Number(event.detail.value)
    const value = STATUS_VALUES[schoolStatusIndex] || 'UNDETERMINED'
    const list = visibleCategories(value, this.data.materials)
    this.setData({
      schoolStatus: value, schoolStatusIndex, visibleCategories: list,
      submittedCount: list.filter((item) => item.submitted).length
    })
  },

  async saveProfile() {
    if (!this.data.profile || this.data.saving) return
    const generation = this.generation
    const profile = this.data.profile
    const draft = this.data.draft || draftFrom(profile.sections)
    const sections = { ...profile.sections }
    guidedSections.forEach((section) => {
      const values = draft[section.key] || {}
      const clean = {}
      Object.keys(values).forEach((field) => { if (String(values[field] || '').trim()) clean[field] = String(values[field]).trim() })
      const existing = Array.isArray(sections[section.key]) ? sections[section.key] : []
      if (Object.keys(clean).length) sections[section.key] = [{ ...(existing[0] || {}), ...clean }, ...existing.slice(1)]
    })
    this.setData({ saving: true, error: '', status: '' })
    try {
      const saved = await hub.saveProfile(this.data.studentId, {
        expectedRevision: profile.revision, entryMode: this.data.mode, sections
      })
      const savedBody = unwrap(saved)
      if (!savedBody || !Number.isInteger(Number(savedBody.revision)) ||
        Number(savedBody.revision) !== profile.revision + 1 ||
        !savedBody.sections || typeof savedBody.sections !== 'object' || Array.isArray(savedBody.sections)) {
        throw new Error('资料保存返回格式无效')
      }
      const next = normalizeProfile(savedBody, this.data.studentId)
      if (generation !== this.generation) return
      this.setData({
        profile: next, draft: draftFrom(next.sections), missingSections: missingSections(next.sections),
        saving: false, status: '学生资料已保存，并保留版本号。'
      })
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '资料保存未完成，请重试。')
    }
  },

  async uploadMaterial(event) {
    const category = event.currentTarget.dataset.category
    if (!category || !this.data.profile || this.data.busyCategory) return
    const generation = this.generation
    this.setData({
      busyCategory: category, fieldReview: null, reviewMaterial: null, decisions: {},
      error: '', status: ''
    })
    try {
      let profile = this.data.profile
      if (profile.revision === 0) {
        profile = normalizeProfile(await hub.saveProfile(this.data.studentId, {
          expectedRevision: 0, entryMode: this.data.mode, sections: {}
        }), this.data.studentId)
        if (generation !== this.generation) return
        this.setData({ profile })
      }
      const chosen = await hub.chooseMaterial()
      if (!chosen) {
        if (generation === this.generation) this.setData({ busyCategory: '' })
        return
      }
      const current = materialFor(this.data.materials, category)
      await hub.uploadMaterial(this.data.studentId, category, chosen, current ? {
        documentId: current.documentId, expectedRevision: current.revision
      } : {})
      if (generation !== this.generation) return
      const materials = normalizeMaterials(await hub.listMaterials(this.data.studentId))
      const definition = categories.find((item) => item.key === category)
      if (!materialFor(materials, category)) throw new Error('上传结果未出现在材料列表')
      const list = visibleCategories(this.data.schoolStatus, materials)
      this.setData({
        materials, resumeUploaded: !!materialFor(materials, 'RESUME'),
        visibleCategories: list, busyCategory: '', submittedCount: list.filter((item) => item.submitted).length,
        status: (definition ? definition.label : '材料') + '已上传。'
      })
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '材料上传未完成，请重试。')
    }
  },

  async openMaterial(event) {
    const material = this.data.materials.find((item) => item.versionId === event.currentTarget.dataset.versionId)
    if (!material) return
    const generation = this.generation
    const studentId = this.data.studentId
    try {
      const opened = await hub.openMaterial(studentId, material.documentId, material.versionId,
        () => generation === this.generation && this.data.studentId === studentId)
      if (!opened || generation !== this.generation) return
      this.setData({ status: '材料已打开。', error: '' })
    } catch (error) { if (generation === this.generation) this.handleError(error, '材料打开未完成，请重试。') }
  },

  withdrawMaterial(event) {
    const material = this.data.materials.find((item) => item.versionId === event.currentTarget.dataset.versionId)
    if (!material || this.data.busyCategory) return
    const generation = this.generation
    const studentId = this.data.studentId
    wx.showModal({
      title: '撤回材料', content: '撤回后当前版本将不再用于项目共享，是否继续？', confirmText: '撤回',
      success: async (result) => {
        if (!result.confirm || generation !== this.generation || this.data.studentId !== studentId) return
        this.setData({
          busyCategory: material.category, fieldReview: null, reviewMaterial: null, decisions: {},
          error: '', status: ''
        })
        try {
          await hub.withdrawMaterial(studentId, material.documentId, material.versionId)
          if (generation !== this.generation) return
          const materials = normalizeMaterials(await hub.listMaterials(studentId))
          if (generation !== this.generation) return
          const list = visibleCategories(this.data.schoolStatus, materials)
          this.setData({
            materials, resumeUploaded: !!materialFor(materials, 'RESUME'),
            visibleCategories: list, busyCategory: '', submittedCount: list.filter((item) => item.submitted).length,
            status: '材料已撤回。'
          })
        } catch (error) { if (generation === this.generation) this.handleError(error, '材料撤回未完成，请重试。') }
      }
    })
  },

  async openReview(event) {
    const material = this.data.materials.find((item) => item.versionId === event.currentTarget.dataset.versionId)
    if (!material || this.data.saving) return
    const generation = this.generation
    const reviewGeneration = (this.reviewGeneration || 0) + 1
    this.reviewGeneration = reviewGeneration
    const current = () => generation === this.generation && reviewGeneration === this.reviewGeneration &&
      this.data.reviewMaterial && this.data.reviewMaterial.versionId === material.versionId
    this.setData({ reviewMaterial: material, fieldReview: null, decisions: {}, error: '' })
    try {
      const body = unwrap(await hub.getFieldReview(this.data.studentId, material.documentId, material.versionId)) || {}
      if (!current()) return
      if (!Number.isInteger(body.profileRevision) || !Array.isArray(body.candidates)) {
        throw new Error('字段核对返回格式无效')
      }
      const candidates = (Array.isArray(body.candidates) ? body.candidates : [])
        .filter((candidate) => candidate && typeof candidate.field === 'string' &&
          typeof candidate.value === 'string' && Number.isInteger(candidate.evidenceIndex))
        .map((candidate) => ({
        ...candidate, fieldLabel: FIELD_LABELS[candidate.field] || '材料字段',
        decision: 'NEEDS_HUMAN_REVIEW', decisionLabel: reviewChoices[0], decisionIndex: 0, acknowledgeConflict: false
        }))
      this.setData({
        fieldReview: {
          profileRevision: Number(body.profileRevision) || 0, review: body.review || null, candidates
        }
      })
    } catch (error) { if (current()) this.handleError(error, '字段核对未完成，请重试。') }
  },

  chooseDecision(event) {
    const index = Number(event.currentTarget.dataset.index)
    const decisionIndex = Number(event.detail.value)
    const selected = this.data.fieldReview?.candidates.find((candidate) => candidate.evidenceIndex === index)
    if (!selected || !reviewActions[decisionIndex]) return
    if (reviewActions[decisionIndex] === 'USE_EVIDENCE' && !selected.target) {
      this.setData({ error: '此字段需要人工核验。' })
      return
    }
    const candidates = this.data.fieldReview.candidates.map((candidate) => {
      if (candidate.field !== selected.field) return candidate
      const next = candidate.evidenceIndex === index ? decisionIndex : 0
      return { ...candidate, decision: reviewActions[next], decisionLabel: reviewChoices[next], decisionIndex: next, acknowledgeConflict: false }
    })
    this.setData({ error: '', 'fieldReview.candidates': candidates })
  },

  toggleConflict(event) {
    if (!this.data.fieldReview) return
    const index = Number(event.currentTarget.dataset.index)
    const candidates = this.data.fieldReview.candidates.map((candidate) => candidate.evidenceIndex === index
      ? { ...candidate, acknowledgeConflict: !!event.detail.value } : candidate)
    this.setData({ 'fieldReview.candidates': candidates })
  },

  async submitReview() {
    const review = this.data.fieldReview
    const material = this.data.reviewMaterial
    if (!review || !material || this.data.saving) return
    if (review.candidates.some((candidate) => candidate.decision === 'USE_EVIDENCE' &&
      (!candidate.target || (candidate.conflictingEvidence && !candidate.acknowledgeConflict)))) {
      this.setData({ error: '请先确认冲突字段或选择留待人工核验。' })
      return
    }
    const selected = {}
    review.candidates.forEach((candidate) => {
      if (!selected[candidate.field] || candidate.decision !== 'NEEDS_HUMAN_REVIEW') selected[candidate.field] = candidate
    })
    const decisions = Object.keys(selected).map((field) => {
      const candidate = selected[field]
      if (candidate.decision === 'USE_EVIDENCE') return {
        evidenceIndex: candidate.evidenceIndex, action: 'USE_EVIDENCE', targetIndex: 0,
        acknowledgeConflict: !!candidate.acknowledgeConflict
      }
      return { evidenceIndex: candidate.evidenceIndex, action: candidate.decision }
    })
    const generation = this.generation
    const studentId = this.data.studentId
    this.setData({ saving: true, error: '', status: '' })
    try {
      const body = unwrap(await hub.submitFieldReview(studentId, material.documentId, material.versionId, {
        expectedProfileRevision: review.profileRevision, expectedReviewId: review.review ? review.review.id : null, decisions
      }))
      if (generation !== this.generation) return
      if (!body || !Number.isInteger(body.profileRevision) ||
        !body.sections || typeof body.sections !== 'object' || Array.isArray(body.sections)) {
        throw new Error('字段核对返回格式无效')
      }
      const profile = normalizeProfile(await hub.getProfile(studentId), studentId)
      if (generation !== this.generation) return
      if (profile.revision < body.profileRevision) throw new Error('请重新读取当前档案版本')
      this.setData({
        profile, draft: draftFrom(profile.sections), missingSections: missingSections(profile.sections),
        fieldReview: null, reviewMaterial: null, saving: false,
        status: '字段核对已记录；待人工核验字段保持不变。'
      })
    } catch (error) { if (generation === this.generation) this.handleError(error, '字段核对未完成，请重试。') }
  },

  closeReview() {
    this.reviewGeneration = (this.reviewGeneration || 0) + 1
    this.setData({ fieldReview: null, reviewMaterial: null, decisions: {} })
  }
})
