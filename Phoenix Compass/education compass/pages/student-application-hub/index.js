const hub = require('../../services/student-application-hub')

const STATUS_VALUES = ['ENROLLED', 'GRADUATED', 'UNDETERMINED']
const STATUS_LABELS = { ENROLLED: '在读', GRADUATED: '已毕业', UNDETERMINED: '尚未确定' }
const PROJECT_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const EXTRA_CATEGORY_KEYS = ['RECOMMENDATION', 'PERSONAL_STATEMENT', 'CERTIFICATE', 'PORTFOLIO']
const MAX_PROJECT_DISCOVERY_PAGES = 20
const MATERIALS_UNAVAILABLE_MESSAGE = '材料暂不可读取，请核对文件访问授权后重试。'
const categories = [
  { key: 'RESUME', label: '简历', note: '经历、教育和成果概览' },
  { key: 'TRANSCRIPT', label: '成绩单', note: '学校成绩与课程记录' },
  { key: 'LANGUAGE', label: '语言成绩', note: '雅思、托福或其他语言成绩' },
  { key: 'ENROLLMENT', label: '在读证明', note: '在读状态下显示', when: 'ENROLLED' },
  { key: 'GRADUATION', label: '毕业证', note: '毕业状态下显示', when: 'GRADUATED' },
  { key: 'DEGREE', label: '学位证', note: '毕业状态下显示', when: 'GRADUATED' },
  { key: 'SUPPLEMENTAL', label: '补充材料', note: '其他支持申请的材料' },
  { key: 'RECOMMENDATION', label: '推荐信', note: '项目要求的推荐信', extra: true },
  { key: 'PERSONAL_STATEMENT', label: '个人陈述', note: '项目要求的个人陈述', extra: true },
  { key: 'CERTIFICATE', label: '证书', note: '项目要求的证书', extra: true },
  { key: 'PORTFOLIO', label: '作品集', note: '项目要求的作品集', extra: true }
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
const APPLICATION_STATUS = { DRAFT: '准备中', READY: '待递交', SUBMITTED: '已递交', DECIDED: '已出结果', WITHDRAWN: '已撤回' }
const APPLICATION_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const emptyApplicationHistory = () => ({ open: false, loading: false, items: [], nextBefore: null, error: '' })

function applicationLabel(status) { return Object.prototype.hasOwnProperty.call(APPLICATION_STATUS, status) ? APPLICATION_STATUS[status] : '' }
function applicationDate(value) { return new Date(value).toLocaleDateString('zh-CN') }

function parseApplicationHistory(value) {
  if (!value || !Array.isArray(value.items) ||
    (value.nextBefore !== null && (typeof value.nextBefore !== 'string' || !APPLICATION_ID.test(value.nextBefore)))) {
    throw new Error('未能核对申请记录。')
  }
  const items = value.items.map((row) => {
    if (!row || typeof row.id !== 'string' || !APPLICATION_ID.test(row.id) || !applicationLabel(row.status) ||
      typeof row.institution !== 'string' || typeof row.program !== 'string' || typeof row.cycle !== 'string' ||
      typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt)) || !Array.isArray(row.events)) {
      throw new Error('未能核对申请记录。')
    }
    return { id: row.id, institution: row.institution, program: row.program, cycle: row.cycle,
      label: applicationLabel(row.status), updated: applicationDate(row.updatedAt),
      events: row.events.flatMap((event, index) => event && applicationLabel(event.status) && Number.isFinite(Date.parse(event.changedAt))
        ? [{ key: `${row.id}-${index}`, label: applicationLabel(event.status), date: applicationDate(event.changedAt) }] : []) }
  })
  return { items, nextBefore: value.nextBefore }
}
const ENTRY_MODE_LABELS = { RESUME_FIRST: '简历优先', GUIDED: '分步填写' }
const SOURCE_LABELS = { SELF_REPORTED: '本人填写', MATERIAL_CONFIRMED: '材料核验' }
const REVIEW_LABELS = { UNVERIFIED: '待人工核验' }
const MAX_PROFILE_ROWS = 30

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
  const source = row.source || row.sourceKind || ''
  const review = row.review || row.reviewStatus || ''
  const updatedAt = row.updatedAt || row.updated_at || row.createdAt || row.created_at || ''
  return {
    studentId,
    revision: Number(row.revision !== undefined ? row.revision : row.profileRevision) || 0,
    entryMode: row.entryMode === 'GUIDED' ? 'GUIDED' : 'RESUME_FIRST',
    sections: row.sections && typeof row.sections === 'object' && !Array.isArray(row.sections) ? row.sections : {},
    source,
    sourceLabel: SOURCE_LABELS[source] || '资料版本',
    review,
    reviewLabel: REVIEW_LABELS[review] || '待人工核验',
    updatedAt,
    updatedAtLabel: formatDateTime(updatedAt)
  }
}

function formatDateTime(value) {
  if (!value) return '暂无时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '暂无时间'
  const pad = number => String(number).padStart(2, '0')
  return date.getFullYear() + '年' + pad(date.getMonth() + 1) + '月' + pad(date.getDate()) + '日 ' +
    pad(date.getHours()) + ':' + pad(date.getMinutes())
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

function draftFromRows(rows) {
  const draft = {}
  guidedSections.forEach((section) => {
    draft[section.key] = { ...((rows && Array.isArray(rows[section.key]) && rows[section.key][0]) || {}) }
  })
  return draft
}

function draftRowsFrom(sections) {
  const rows = {}
  guidedSections.forEach((section) => {
    const source = sections && Array.isArray(sections[section.key]) ? sections[section.key] : []
    const valid = source.filter(row => row && typeof row === 'object' && !Array.isArray(row))
      .slice(0, MAX_PROFILE_ROWS).map((row, index) => ({ ...row, __sourceIndex: index }))
    rows[section.key] = valid.length ? valid : [{}]
  })
  return rows
}

function valueIsEmpty(value) {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim())
}

function missingSections(sections, resumeUploaded = true) {
  if (!resumeUploaded) return []
  return guidedSections.map((section) => {
    const current = firstRow(sections, section.key)
    const fields = section.fields.filter(([field]) => {
      if (Object.keys(current).length) return valueIsEmpty(current[field])
      return section.key === 'education' && (field === 'school' || field === 'level')
    })
    return { ...section, fields }
  }).filter((section) => section.fields.length)
}

function cloneDraftRows(rows, sections) {
  const hasRows = rows && typeof rows === 'object' && guidedSections.some(section => Array.isArray(rows[section.key]))
  const source = hasRows ? rows : draftRowsFrom(sections || {})
  const result = {}
  guidedSections.forEach((section) => {
    const current = Array.isArray(source[section.key]) ? source[section.key] : [{}]
    result[section.key] = current.slice(0, MAX_PROFILE_ROWS).map(row => ({ ...(row || {}) }))
    if (!result[section.key].length) result[section.key] = [{}]
  })
  return result
}

function sectionsFromDraft(sections, draftRows) {
  const next = {}
  guidedSections.forEach((section) => {
    if (sections && Object.prototype.hasOwnProperty.call(sections, section.key)) next[section.key] = sections[section.key]
  })
  guidedSections.forEach((section) => {
    const original = Array.isArray(next[section.key]) ? next[section.key] : []
    const rows = Array.isArray(draftRows && draftRows[section.key]) ? draftRows[section.key] : []
    const cleanRows = []
    rows.slice(0, MAX_PROFILE_ROWS).forEach((draftRow) => {
      if (!draftRow || typeof draftRow !== 'object' || Array.isArray(draftRow)) return
      const originalRow = Number.isInteger(draftRow.__sourceIndex) ? original[draftRow.__sourceIndex] : undefined
      const clean = { ...(originalRow && typeof originalRow === 'object' ? originalRow : {}) }
      delete clean.__sourceIndex
      section.fields.forEach(([field]) => {
        if (!Object.prototype.hasOwnProperty.call(draftRow, field)) return
        const value = draftRow[field]
        if (valueIsEmpty(value)) delete clean[field]
        else clean[field] = typeof value === 'string' ? value.trim() : String(value).trim()
      })
      const required = section.fields[0] && section.fields[0][0]
      if (!Object.keys(clean).length) return
      if (!required || valueIsEmpty(clean[required])) throw new Error('请填写每条' + section.label + '的' + section.fields[0][1] + '。')
      cleanRows.push(clean)
    })
    if (cleanRows.length) next[section.key] = cleanRows
    else delete next[section.key]
  })
  return next
}

function normalizeRevisionHistory(value) {
  const body = unwrap(value) || {}
  const items = Array.isArray(body.items) ? body.items : []
  return {
    items: items.filter(Boolean).map((item) => {
      const revision = Number(item.revision)
      const entryMode = item.entryMode === 'GUIDED' ? 'GUIDED' : 'RESUME_FIRST'
      const source = item.source || item.sourceKind || ''
      const review = item.review || item.reviewStatus || ''
      const updatedAt = item.updatedAt || item.updated_at || item.createdAt || item.created_at || ''
      return {
        revision, entryMode, entryModeLabel: ENTRY_MODE_LABELS[entryMode],
        source, sourceLabel: SOURCE_LABELS[source] || '资料版本',
        review, reviewLabel: REVIEW_LABELS[review] || '待人工核验',
        updatedAt, updatedAtLabel: formatDateTime(updatedAt)
      }
    }).filter(item => Number.isInteger(item.revision) && item.revision > 0),
    nextBefore: body.nextBefore !== null && body.nextBefore !== undefined &&
      Number.isInteger(Number(body.nextBefore)) && Number(body.nextBefore) > 0 ? Number(body.nextBefore) : null
  }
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

function visibleCategories(status, materials = [], configuredExtraCategories = []) {
  const configured = new Set(configuredExtraCategories)
  return categories.filter((item) => (!item.extra || configured.has(item.key) ||
      materials.some((material) => material.category === item.key)) &&
    (!item.when || status === 'UNDETERMINED' || item.when === status))
    .map((item) => {
      const categoryMaterials = materials.filter((material) => material.category === item.key)
      const material = categoryMaterials[0]
      return {
        ...item,
        submitted: categoryMaterials.length > 0,
        materialCount: categoryMaterials.length,
        materialStatus: materialStatusLabel(material),
        uploadLabel: item.extra && categoryMaterials.length ? '再上传一份' : '点击选择并上传'
      }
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

function isRetryableUploadError(error) {
  if (!error) return false
  if (Number.isInteger(error.statusCode)) return error.statusCode >= 500
  return error.code === 'STUDENT_HUB_UPLOAD_FAILED'
}

function isExpiredUploadError(error) {
  // The user-facing error intentionally mentions that a temporary file may
  // have expired. Only the native wx failure detail can classify that case;
  // otherwise every ordinary network interruption would lose its retry card.
  const message = error && error.nativeMessage
  if (typeof message !== 'string' || !message) return false
  return /(temp|file|path).*(expired|invalid|not found|does not exist|unavailable)/i.test(message) ||
    /(文件|临时文件).*(过期|失效|不存在|无效)/.test(message)
}

Page({
  data: {
    available: true, loading: true, loadingStudent: false, saving: false, busyCategory: '',
    students: [], studentId: '', studentName: '', profile: null, materials: [], materialsUnavailable: false,
    pendingUpload: null,
    draft: {}, draftRows: {}, resumeUploaded: false,
    mode: 'RESUME_FIRST', guidedOpen: false, missingOpen: false, missingSections: [],
    schoolStatus: 'UNDETERMINED', schoolStatusIndex: 2, schoolStatuses: ['在读', '已毕业', '尚未确定'],
    schoolStatusValues: STATUS_VALUES, schoolStatusLabels: STATUS_LABELS,
    configuredExtraCategories: [], visibleCategories: visibleCategories('UNDETERMINED'), submittedCount: 0,
    guidedSections, reviewChoices, fieldReview: null, reviewMaterial: null, decisions: {},
    revisionHistory: [], revisionHistoryOpen: false, revisionHistoryLoading: false,
    applicationHistory: emptyApplicationHistory(),
    revisionHistoryLoaded: false, revisionHistoryBefore: null, revisionHistoryHasMore: false,
    status: '', error: ''
  },

  onLoad(options = {}) {
    this.routeStudentId = typeof options.studentId === 'string' && /^stu_[a-f0-9]{32}$/.test(options.studentId)
      ? options.studentId : ''
    this.routeProjectId = typeof options.projectId === 'string' && PROJECT_ID.test(options.projectId)
      ? options.projectId : ''
    this.routeSchoolStatus = STATUS_VALUES.includes(options.schoolStatus) ? options.schoolStatus : ''
    if (!hub.isAvailable()) {
      this.setData({ available: false, loading: false, error: '当前小程序环境尚未接入学生资料服务。' })
      return
    }
    this.loadStudents()
  },

  onShow() {
    if (this.data.available && !this.data.students.length && !this.data.loading) this.loadStudents()
  },

  clearPendingUpload(render = true) {
    this.pendingUploadContext = null
    if (render) this.setData({ pendingUpload: null })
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
    this.historyGeneration = (this.historyGeneration || 0) + 1
    this.clearPendingUpload(false)
    this.setData({
      students: [], studentId: '', studentName: '', profile: null, materials: [], materialsUnavailable: false,
      pendingUpload: null,
      draft: {}, draftRows: {}, resumeUploaded: false,
      fieldReview: null, reviewMaterial: null, decisions: {}, missingSections: [],
      schoolStatus: 'UNDETERMINED', schoolStatusIndex: 2,
      configuredExtraCategories: [], visibleCategories: visibleCategories('UNDETERMINED'), submittedCount: 0,
      revisionHistory: [], revisionHistoryOpen: false, revisionHistoryLoading: false,
      applicationHistory: emptyApplicationHistory(),
      revisionHistoryLoaded: false, revisionHistoryBefore: null, revisionHistoryHasMore: false,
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

  markMaterialsUnavailable() {
    this.reviewGeneration = (this.reviewGeneration || 0) + 1
    this.clearPendingUpload(false)
    const materials = []
    const list = visibleCategories(this.data.schoolStatus, materials, this.data.configuredExtraCategories)
    this.setData({
      materials, materialsUnavailable: true, resumeUploaded: false, pendingUpload: null,
      missingSections: missingSections(this.data.profile ? this.data.profile.sections : {}, false),
      visibleCategories: list, submittedCount: null, error: MATERIALS_UNAVAILABLE_MESSAGE,
      busyCategory: '', fieldReview: null, reviewMaterial: null, decisions: {}
    })
  },

  async loadStudents() {
    const generation = (this.generation || 0) + 1
    this.generation = generation
    this.historyGeneration = (this.historyGeneration || 0) + 1
    this.setData({ loading: true, error: '', status: '' })
    try {
      const students = normalizeStudents(await hub.listStudents())
      if (generation !== this.generation) return
      this.setData({ students, loading: false })
      if (students.length) {
        const selected = this.routeStudentId && students.some((item) => item.studentId === this.routeStudentId)
          ? this.routeStudentId : students[0].studentId
        await this.selectStudent({ currentTarget: { dataset: { studentId: selected } } })
      }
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
    this.historyGeneration = (this.historyGeneration || 0) + 1
    this.clearPendingUpload(false)
    const initialStatus = studentId === this.routeStudentId && this.routeSchoolStatus
      ? this.routeSchoolStatus : 'UNDETERMINED'
    this.setData({
      studentId, studentName: student.displayName, profile: null, materials: [], materialsUnavailable: false,
      pendingUpload: null,
      draft: {}, draftRows: {},
      resumeUploaded: false, saving: false, busyCategory: '',
      loadingStudent: true, mode: 'RESUME_FIRST', guidedOpen: false, missingOpen: false,
      missingSections: [], fieldReview: null, reviewMaterial: null, decisions: {},
      schoolStatus: initialStatus, schoolStatusIndex: STATUS_VALUES.indexOf(initialStatus),
      configuredExtraCategories: [], visibleCategories: visibleCategories(initialStatus),
      submittedCount: 0, revisionHistory: [], revisionHistoryOpen: false, revisionHistoryLoading: false,
      applicationHistory: emptyApplicationHistory(),
      revisionHistoryLoaded: false, revisionHistoryBefore: null, revisionHistoryHasMore: false,
      error: '', status: ''
    })
    try {
      const results = await Promise.allSettled([
        hub.getProfile(studentId),
        hub.listMaterials(studentId),
        studentId === this.routeStudentId
          ? this.loadConfiguredExtraCategories(studentId, initialStatus)
          : Promise.resolve([])
      ])
      if (generation !== this.generation) return
      if (results[0].status === 'rejected') throw results[0].reason
      if (results[2].status === 'rejected') throw results[2].reason
      if (results[1].status === 'rejected' && isAuthError(results[1].reason)) throw results[1].reason
      const profile = normalizeProfile(results[0].value, studentId)
      const materialsUnavailable = results[1].status === 'rejected'
      const materials = materialsUnavailable ? [] : normalizeMaterials(results[1].value)
      const configuredExtraCategories = results[2].value
      const mode = profile.entryMode || 'RESUME_FIRST'
      const status = this.data.schoolStatus
      const list = visibleCategories(status, materials, configuredExtraCategories)
      this.setData({
        profile, materials, materialsUnavailable, mode, guidedOpen: mode === 'GUIDED', configuredExtraCategories,
        resumeUploaded: !materialsUnavailable && !!materialFor(materials, 'RESUME'),
        draft: draftFrom(profile.sections), draftRows: draftRowsFrom(profile.sections),
        missingSections: missingSections(profile.sections, !materialsUnavailable && !!materialFor(materials, 'RESUME')),
        visibleCategories: list,
        submittedCount: materialsUnavailable ? null : list.filter((item) => item.submitted).length,
        loadingStudent: false
      })
    } catch (error) {
      if (generation !== this.generation) return
      this.setData({ loadingStudent: false })
      this.handleError(error, '学生资料读取未完成，请稍后重试。')
    }
  },

  async loadConfiguredExtraCategories(studentId, schoolStatus) {
    if (!this.routeProjectId || !PROJECT_ID.test(this.routeProjectId)) return []
    try {
      const cursors = new Set()
      let before
      for (let page = 0; page < MAX_PROJECT_DISCOVERY_PAGES; page += 1) {
        const value = unwrap(await hub.listProjects(studentId, before))
        const projectPage = value
        if (!projectPage || !Array.isArray(projectPage.items) ||
            (projectPage.nextBefore !== null && (typeof projectPage.nextBefore !== 'string' || !PROJECT_ID.test(projectPage.nextBefore)))) {
          throw new Error('未能读取已授权项目。')
        }
        const project = projectPage.items.find((item) => item && item.domain === 'EDUCATION' &&
          item.status === 'ACTIVE' && item.id === this.routeProjectId)
        if (project) {
          const result = unwrap(await hub.getProjectChecklist(studentId, project.id, schoolStatus)) || {}
          const items = Array.isArray(result.items) ? result.items : []
          return [...new Set(items
            .filter((item) => item && EXTRA_CATEGORY_KEYS.includes(item.category))
            .map((item) => item.category))]
        }
        const nextBefore = projectPage.nextBefore
        if (!nextBefore || cursors.has(nextBefore)) return []
        cursors.add(nextBefore)
        before = nextBefore
      }
      return []
    } catch (error) {
      if (error && (error.statusCode === 403 || error.statusCode === 404)) return []
      throw error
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

  toggleRevisionHistory() {
    const open = !this.data.revisionHistoryOpen
    this.setData({ revisionHistoryOpen: open })
    if (open && !this.data.revisionHistoryLoaded) this.loadRevisionHistory(true)
  },

  async loadRevisionHistory(reset = false) {
    if (!this.data.studentId || this.data.revisionHistoryLoading) return
    const before = reset ? undefined : this.data.revisionHistoryBefore
    if (!reset && !before) return
    const generation = this.generation
    const studentId = this.data.studentId
    const historyGeneration = (this.historyGeneration || 0) + 1
    this.historyGeneration = historyGeneration
    this.setData({ revisionHistoryLoading: true, error: '' })
    try {
      const result = normalizeRevisionHistory(await hub.listProfileRevisions(studentId, before))
      if (generation !== this.generation || historyGeneration !== this.historyGeneration || this.data.studentId !== studentId) return
      const existing = reset ? [] : (this.data.revisionHistory || [])
      const seen = {}
      const items = existing.concat(result.items).filter((item) => {
        if (seen[item.revision]) return false
        seen[item.revision] = true
        return true
      }).sort((left, right) => right.revision - left.revision)
      this.setData({
        revisionHistory: items, revisionHistoryBefore: result.nextBefore,
        revisionHistoryHasMore: !!result.nextBefore, revisionHistoryLoaded: true,
        revisionHistoryLoading: false
      })
    } catch (error) {
      if (generation !== this.generation || historyGeneration !== this.historyGeneration) return
      this.setData({ revisionHistoryLoading: false })
      this.handleError(error, '版本历史读取未完成，请重试。')
    }
  },

  loadMoreRevisionHistory() {
    if (this.data.revisionHistoryHasMore) this.loadRevisionHistory(false)
  },

  toggleApplicationHistory() {
    if (this.data.applicationHistory.open) {
      this.applicationHistoryRequest = (this.applicationHistoryRequest || 0) + 1
      this.setData({ applicationHistory: emptyApplicationHistory() })
      return
    }
    this.loadApplicationHistory()
  },

  loadOlderApplications() {
    if (this.data.applicationHistory.nextBefore) this.loadApplicationHistory(this.data.applicationHistory.nextBefore)
  },

  async loadApplicationHistory(before) {
    const studentId = this.data.studentId
    const history = this.data.applicationHistory
    if (!studentId || history.loading) return
    const generation = this.generation
    const request = (this.applicationHistoryRequest || 0) + 1
    this.applicationHistoryRequest = request
    const current = () => generation === this.generation && request === this.applicationHistoryRequest && this.data.studentId === studentId
    this.setData({ applicationHistory: { ...history, open: true, loading: true, error: '' } })
    try {
      const page = parseApplicationHistory(await hub.listApplications(studentId, before))
      if (!current()) return
      const known = new Set(history.items.map((item) => item.id))
      const items = before ? [...history.items, ...page.items.filter((item) => !known.has(item.id))] : page.items
      this.setData({ applicationHistory: { open: true, loading: false, items, nextBefore: page.nextBefore, error: '' } })
    } catch (error) {
      if (!current()) return
      if (isAuthError(error) || error?.statusCode === 403) this.handleError(error, '无法读取申请记录。')
      else this.setData({ applicationHistory: { ...history, open: true, loading: false, error: '当前无法读取申请记录。' } })
    }
  },

  inputField(event) {
    const section = event.currentTarget.dataset.section
    const field = event.currentTarget.dataset.field
    const value = event.detail.value
    const definition = guidedSections.find(item => item.key === section)
    if (!definition || !definition.fields.some(item => item[0] === field)) return
    const draftRows = cloneDraftRows(this.data.draftRows, this.data.profile ? this.data.profile.sections : {})
    draftRows[section][0] = { ...(draftRows[section][0] || {}), [field]: value }
    this.setData({
      draftRows,
      draft: { ...(this.data.draft || {}), [section]: { ...(this.data.draft && this.data.draft[section] || {}), [field]: value } }
    })
  },

  inputHistoryField(event) {
    const section = event.currentTarget.dataset.section
    const rowIndex = Number(event.currentTarget.dataset.rowIndex)
    const field = event.currentTarget.dataset.field
    const definition = guidedSections.find(item => item.key === section)
    if (!definition || !definition.fields.some(item => item[0] === field) || !Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= MAX_PROFILE_ROWS) return
    const draftRows = cloneDraftRows(this.data.draftRows, this.data.profile ? this.data.profile.sections : {})
    if (!draftRows[section][rowIndex]) draftRows[section][rowIndex] = {}
    draftRows[section][rowIndex] = { ...draftRows[section][rowIndex], [field]: event.detail.value }
    const next = { draftRows }
    if (rowIndex === 0) next.draft = { ...(this.data.draft || {}), [section]: { ...draftRows[section][0] } }
    this.setData(next)
  },

  addHistoryRow(event) {
    const section = event.currentTarget.dataset.section
    if (!guidedSections.some(item => item.key === section)) return
    const draftRows = cloneDraftRows(this.data.draftRows, this.data.profile ? this.data.profile.sections : {})
    if (draftRows[section].length >= MAX_PROFILE_ROWS) {
      this.setData({ error: '每个资料栏目最多保留 30 条记录。' })
      return
    }
    draftRows[section].push({})
    this.setData({ draftRows, error: '', status: '' })
  },

  removeHistoryRow(event) {
    const section = event.currentTarget.dataset.section
    const rowIndex = Number(event.currentTarget.dataset.rowIndex)
    if (!guidedSections.some(item => item.key === section) || !Number.isInteger(rowIndex) || rowIndex < 0) return
    const draftRows = cloneDraftRows(this.data.draftRows, this.data.profile ? this.data.profile.sections : {})
    if (rowIndex >= draftRows[section].length) return
    if (draftRows[section].length === 1) draftRows[section][0] = {}
    else draftRows[section].splice(rowIndex, 1)
    this.setData({ draftRows, draft: draftFromRows(draftRows), error: '', status: '' })
  },

  async chooseSchoolStatus(event) {
    const schoolStatusIndex = Number(event.detail.value)
    const value = STATUS_VALUES[schoolStatusIndex] || 'UNDETERMINED'
    const generation = this.generation
    const request = (this.checklistGeneration || 0) + 1
    this.checklistGeneration = request
    const list = visibleCategories(value, this.data.materials)
    this.setData({
      schoolStatus: value, schoolStatusIndex, configuredExtraCategories: [], visibleCategories: list,
      submittedCount: this.data.materialsUnavailable ? null : list.filter((item) => item.submitted).length
    })
    if (!this.routeProjectId || !this.data.studentId || this.data.studentId !== this.routeStudentId) return
    try {
      const configuredExtraCategories = await this.loadConfiguredExtraCategories(this.data.studentId, value)
      if (generation !== this.generation || request !== this.checklistGeneration) return
      const refreshed = visibleCategories(value, this.data.materials, configuredExtraCategories)
      this.setData({
        configuredExtraCategories, visibleCategories: refreshed,
        submittedCount: this.data.materialsUnavailable ? null : refreshed.filter((item) => item.submitted).length
      })
    } catch (error) {
      if (generation === this.generation && request === this.checklistGeneration) {
        this.handleError(error, '项目材料配置读取未完成，请重试。')
      }
    }
  },

  async saveProfile() {
    if (!this.data.profile || this.data.saving) return
    const generation = this.generation
    const profile = this.data.profile
    const draftRows = cloneDraftRows(this.data.draftRows, profile.sections)
    this.setData({ saving: true, error: '', status: '' })
    try {
      const sections = sectionsFromDraft(profile.sections, draftRows)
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
      this.historyGeneration = (this.historyGeneration || 0) + 1
      this.setData({
        profile: next, draft: draftFrom(next.sections), draftRows: draftRowsFrom(next.sections),
        missingSections: missingSections(next.sections, this.data.resumeUploaded),
        revisionHistory: [], revisionHistoryLoaded: false, revisionHistoryBefore: null, revisionHistoryHasMore: false,
        saving: false, status: '学生资料已保存，并保留版本号。'
      })
      if (this.data.revisionHistoryOpen) this.loadRevisionHistory(true)
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '资料保存未完成，请重试。')
    }
  },

  handleUploadFailure(error, context, generation) {
    if (generation !== this.generation || context !== this.pendingUploadContext ||
        context.studentId !== this.data.studentId) return
    if (isRetryableUploadError(error) && !isExpiredUploadError(error)) {
      this.setData({
        pendingUpload: {
          category: context.category,
          categoryLabel: context.categoryLabel,
          message: '可重试上传原文件。若微信临时文件已失效，请重新选择。'
        },
        busyCategory: '', error: messageFor(error, '材料上传未完成，请重试。'), status: ''
      })
      return
    }
    if (isExpiredUploadError(error)) {
      this.clearPendingUpload(false)
      this.setData({ busyCategory: '', error: '微信临时文件已失效，请重新选择文件。', status: '' })
      return
    }
    this.clearPendingUpload(false)
    this.handleError(error, '材料上传未完成，请重新选择或刷新材料列表。')
  },

  async performMaterialUpload(context, generation) {
    if (generation !== this.generation || context !== this.pendingUploadContext ||
        context.studentId !== this.data.studentId) return
    this.setData({
      busyCategory: context.category, fieldReview: null, reviewMaterial: null, decisions: {},
      pendingUpload: null, error: '', status: ''
    })
    try {
      if (typeof hub.assertUploadSession === 'function') hub.assertUploadSession(context.chosen)
      const saved = await hub.uploadMaterial(context.studentId, context.category, context.chosen,
        context.documentId ? { documentId: context.documentId, expectedRevision: context.expectedRevision } : {})
      if (generation !== this.generation || context !== this.pendingUploadContext ||
          context.studentId !== this.data.studentId) return
      let materials
      try {
        materials = normalizeMaterials(await hub.listMaterials(context.studentId))
      } catch (error) {
        if (generation !== this.generation) return
        if (isAuthError(error)) throw error
        this.markMaterialsUnavailable()
        return
      }
      if (generation !== this.generation) return
      const definition = categories.find((item) => item.key === context.category)
      if (!materials.some((item) => item.versionId === saved.versionId && item.documentId === saved.documentId &&
        item.category === context.category)) throw new Error('上传结果未出现在材料列表')
      const list = visibleCategories(this.data.schoolStatus, materials, this.data.configuredExtraCategories)
      this.clearPendingUpload(false)
      this.setData({
        materials, resumeUploaded: !!materialFor(materials, 'RESUME'),
        missingSections: missingSections(this.data.profile ? this.data.profile.sections : {}, !!materialFor(materials, 'RESUME')),
        visibleCategories: list, pendingUpload: null, busyCategory: '', submittedCount: list.filter((item) => item.submitted).length,
        status: (definition ? definition.label : '材料') + '已上传。'
      })
    } catch (error) {
      this.handleUploadFailure(error, context, generation)
    }
  },

  async uploadMaterial(event) {
    const category = event.currentTarget.dataset.category
    if (!category || !this.data.profile || this.data.busyCategory) return
    if (this.data.materialsUnavailable) {
      this.setData({ error: MATERIALS_UNAVAILABLE_MESSAGE })
      return
    }
    const studentId = this.data.studentId
    const targetDocumentId = event.currentTarget.dataset.documentId || ''
    const targetRevision = Number(event.currentTarget.dataset.revision)
    const target = targetDocumentId && Number.isInteger(targetRevision)
      ? this.data.materials.find((item) => item.documentId === targetDocumentId &&
        item.category === category && item.revision === targetRevision) : null
    if (targetDocumentId && !target) {
      this.setData({ error: '材料版本已更新，请刷新后重试。' })
      return
    }
    this.clearPendingUpload(false)
    const generation = this.generation
    this.setData({
      pendingUpload: null, busyCategory: category, fieldReview: null, reviewMaterial: null, decisions: {},
      error: '', status: ''
    })
    try {
      let profile = this.data.profile
      if (profile.revision === 0) {
        profile = normalizeProfile(await hub.saveProfile(studentId, {
          expectedRevision: 0, entryMode: this.data.mode, sections: {}
        }), studentId)
        if (generation !== this.generation) return
        this.setData({ profile })
      }
      const chosen = await hub.chooseMaterial()
      if (generation !== this.generation || studentId !== this.data.studentId) return
      if (!chosen) {
        this.setData({ busyCategory: '' })
        return
      }
      const current = target || (!categories.find((item) => item.key === category)?.extra
        ? materialFor(this.data.materials, category) : null)
      const definition = categories.find((item) => item.key === category)
      const context = {
        studentId, category, categoryLabel: definition ? definition.label : '材料', chosen,
        documentId: current ? current.documentId : '', expectedRevision: current ? current.revision : null,
        generation
      }
      this.pendingUploadContext = context
      await this.performMaterialUpload(context, generation)
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '材料上传未完成，请重试。')
    }
  },

  async retryUpload(event) {
    const category = event.currentTarget.dataset.category
    if (this.data.busyCategory) return
    const context = this.pendingUploadContext
    if (!context || context.category !== category || context.studentId !== this.data.studentId ||
        context.generation !== this.generation || this.data.materialsUnavailable) {
      this.clearPendingUpload()
      this.setData({ error: '重试资料已失效，请重新选择文件。' })
      return
    }
    await this.performMaterialUpload(context, this.generation)
  },

  discardUpload(event) {
    const category = event.currentTarget.dataset.category
    if (!this.pendingUploadContext || this.pendingUploadContext.category !== category) return
    this.clearPendingUpload()
    this.setData({ error: '已取消本次上传，请重新选择文件。', status: '' })
  },

  replaceMaterial(event) {
    const category = event.currentTarget.dataset.category
    const documentId = event.currentTarget.dataset.documentId
    const revision = Number(event.currentTarget.dataset.revision)
    if (!category || !documentId || !Number.isInteger(revision)) return
    return this.uploadMaterial({ currentTarget: { dataset: { category, documentId, revision } } })
  },

  async openMaterial(event) {
    if (this.data.materialsUnavailable) {
      this.setData({ error: MATERIALS_UNAVAILABLE_MESSAGE })
      return
    }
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
    if (this.data.materialsUnavailable) {
      this.setData({ error: MATERIALS_UNAVAILABLE_MESSAGE })
      return
    }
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
          let materials
          try {
            materials = normalizeMaterials(await hub.listMaterials(studentId))
          } catch (error) {
            if (generation !== this.generation) return
            if (isAuthError(error)) throw error
            this.markMaterialsUnavailable()
            return
          }
          if (generation !== this.generation) return
          const list = visibleCategories(this.data.schoolStatus, materials, this.data.configuredExtraCategories)
          this.setData({
            materials, resumeUploaded: !!materialFor(materials, 'RESUME'),
            missingSections: missingSections(this.data.profile ? this.data.profile.sections : {}, !!materialFor(materials, 'RESUME')),
            visibleCategories: list, busyCategory: '', submittedCount: list.filter((item) => item.submitted).length,
            status: '材料已撤回。'
          })
        } catch (error) { if (generation === this.generation) this.handleError(error, '材料撤回未完成，请重试。') }
      }
    })
  },

  async openReview(event) {
    if (this.data.materialsUnavailable) {
      this.setData({ error: MATERIALS_UNAVAILABLE_MESSAGE })
      return
    }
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
      this.historyGeneration = (this.historyGeneration || 0) + 1
      this.setData({
        profile, draft: draftFrom(profile.sections), draftRows: draftRowsFrom(profile.sections),
        missingSections: missingSections(profile.sections, this.data.resumeUploaded),
        revisionHistory: [], revisionHistoryLoaded: false, revisionHistoryBefore: null, revisionHistoryHasMore: false,
        fieldReview: null, reviewMaterial: null, saving: false,
        status: '字段核对已记录；待人工核验字段保持不变。'
      })
      if (this.data.revisionHistoryOpen) this.loadRevisionHistory(true)
    } catch (error) { if (generation === this.generation) this.handleError(error, '字段核对未完成，请重试。') }
  },

  closeReview() {
    this.reviewGeneration = (this.reviewGeneration || 0) + 1
    this.setData({ fieldReview: null, reviewMaterial: null, decisions: {} })
  }
})
