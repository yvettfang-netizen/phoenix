const hub = require('../../services/student-application-hub')

const STUDENT_ID = /^stu_[a-f0-9]{32}$/
const PROJECT_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const STATUS_VALUES = ['ENROLLED', 'GRADUATED', 'UNDETERMINED']
const STATUS_LABELS = {
  ENROLLED: '在读',
  GRADUATED: '已毕业',
  UNDETERMINED: '尚未确定'
}
const CATEGORY_LABELS = {
  RESUME: '简历',
  TRANSCRIPT: '成绩单',
  LANGUAGE: '语言成绩',
  ENROLLMENT: '在读证明',
  GRADUATION: '毕业证',
  DEGREE: '学位证',
  SUPPLEMENTAL: '补充材料',
  IDENTITY_PROOF: '身份证明',
  RECOMMENDATION: '推荐信',
  PERSONAL_STATEMENT: '个人陈述',
  CERTIFICATE: '证书',
  PORTFOLIO: '作品集'
}
const CHECKLIST_STATUS_LABELS = {
  MISSING: '待补齐',
  AWAITING_REVIEW: '待顾问核验',
  AWAITING_SCHOOL_STATUS: '待确定学籍状态',
  APPROVED: '已核验',
  CHANGES_REQUESTED: '需补件'
}
const MATERIAL_DECISIONS = { SUBMITTED: '待顾问核验', APPROVED: '已核验', CHANGES_REQUESTED: '需补件' }
const EXTRA_CATEGORY_KEYS = new Set(['RECOMMENDATION', 'PERSONAL_STATEMENT', 'CERTIFICATE', 'PORTFOLIO'])
const MAX_PROJECT_DISCOVERY_PAGES = 20
const MATERIALS_UNAVAILABLE_MESSAGE = '材料暂不可读取，请核对文件访问授权后重试。'
const PROFILE_REVIEW_SECTION_LABELS = {
  education: '教育经历',
  scores: '成绩',
  languages: '语言成绩',
  experiences: '经历',
  certificates: '证书',
  essays: '文书'
}
const PROFILE_REVIEW_FIELD_LABELS = {
  school: '学校', level: '阶段', program: '专业／项目', qualification: '学历／资格',
  start: '开始时间', end: '结束时间', subject: '科目', score: '分数', scale: '评分标准', date: '日期',
  exam: '考试', title: '名称', organization: '机构／组织', description: '说明', issuer: '颁发机构', body: '内容',
  institution: '学校', major: '专业／项目', degree: '学位／资格', graduationDate: '毕业日期',
  averageScore: '平均成绩', gpa: 'GPA', gpaScale: 'GPA评分标准', languageExam: '语言考试', languageScore: '语言成绩',
  company: '公司／组织', role: '职务'
}
const PROFILE_REVIEW_STATUS_LABELS = { VERIFIED: '顾问已核验', CHANGES_REQUESTED: '顾问要求补充' }

function unwrap(value) {
  return value && value.data !== undefined ? value.data : value
}

function isAuthError(error) {
  return !!error && (error.statusCode === 401 || error.code === 'SIGN_IN_REQUIRED' || error.code === 'CANONICAL_SIGN_IN_REQUIRED')
}

function messageFor(error, fallback) {
  if (isAuthError(error)) return '登录已失效，请重新登录后继续。'
  if (error && error.statusCode === 403) return '当前账户没有查看该项目的权限。'
  if (error && error.statusCode === 404) return '这份项目资料已不可用，请刷新后重试。'
  if (error && error.statusCode === 409) return '档案或共享版本已有更新，请刷新后重试。'
  if (error && error.statusCode === 429) return '当前文件正在准备中，请稍后重试。'
  return (error && error.message) || fallback
}

function categoryLabel(category) {
  return CATEGORY_LABELS[category] || '补充材料'
}

function statusLabel(status) {
  return CHECKLIST_STATUS_LABELS[status] || '待顾问核验'
}

function formatDate(value) {
  if (!value) return '时间待记录'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '时间待记录'
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function normalizeProfile(value, studentId) {
  const row = unwrap(value) || {}
  const sections = row.sections && typeof row.sections === 'object' && !Array.isArray(row.sections) ? row.sections : {}
  return {
    studentId,
    revision: Number(row.revision) || 0,
    displayName: typeof row.displayName === 'string' ? row.displayName : (typeof row.name === 'string' ? row.name : ''),
    schoolStatus: STATUS_VALUES.includes(row.schoolStatus) ? row.schoolStatus : 'UNDETERMINED',
    sections
  }
}

function normalizeMaterials(value) {
  const body = unwrap(value)
  const rows = body && Array.isArray(body.items) ? body.items : (Array.isArray(body) ? body : [])
  return rows.filter(Boolean).map((row) => ({
    versionId: row.versionId || '',
    documentId: row.documentId || '',
    category: row.category || 'SUPPLEMENTAL',
    categoryLabel: categoryLabel(row.category),
    revision: Number(row.revision) || 0,
    createdAt: row.createdAt || '',
    createdAtLabel: formatDate(row.createdAt),
    review: row.review || row.reviewStatus || row.parserStatus || ''
  })).filter((row) => PROJECT_ID.test(row.versionId) && row.documentId)
}

function normalizeProjects(value) {
  const body = unwrap(value)
  const rows = body && Array.isArray(body.items) ? body.items : []
  return rows.filter((row) => row && row.domain === 'EDUCATION' && row.status === 'ACTIVE' && PROJECT_ID.test(row.id)).map((row) => ({
    id: row.id,
    title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : '教育咨询项目'
  }))
}

function normalizeProjectPage(value) {
  const body = unwrap(value)
  if (!body || !Array.isArray(body.items) || !Object.prototype.hasOwnProperty.call(body, 'nextBefore') ||
      (body.nextBefore !== null && (typeof body.nextBefore !== 'string' || !PROJECT_ID.test(body.nextBefore)))) {
    throw new Error('未能读取已授权项目。')
  }
  return body
}

function normalizeChecklist(value) {
  const body = unwrap(value) || {}
  const items = Array.isArray(body.items) ? body.items : []
  return items.map((item) => ({
    category: item.category || '',
    categoryLabel: categoryLabel(item.category),
    extra: EXTRA_CATEGORY_KEYS.has(item.category),
    requiredLabel: item.required === true ? '必需' : '可选',
    timingLabel: item.when === 'ENROLLED' ? '在读时提供' : item.when === 'GRADUATED' ? '毕业后提供' : '',
    statusLabel: statusLabel(item.status),
    complete: item.status === 'APPROVED',
    required: item.required === true
  }))
}

function normalizeSnapshot(value, currentId) {
  const row = unwrap(value) || {}
  const source = Array.isArray(row.materials) ? row.materials : []
  const categoryCounts = source.reduce((counts, material) => {
    const key = typeof material.category === 'string' ? material.category : ''
    counts[key] = (counts[key] || 0) + 1
    return counts
  }, {})
  const categorySeen = {}
  const materials = source.map((material) => {
    const key = typeof material.category === 'string' ? material.category : ''
    categorySeen[key] = (categorySeen[key] || 0) + 1
    return {
      categoryLabel: categoryLabel(material.category) +
        (categoryCounts[key] > 1 ? ' · 第' + categorySeen[key] + '份' : ''),
      versionId: material.versionId || ''
    }
  }).filter((material) => material.versionId)
  return {
    id: row.id || '',
    profileRevision: Number(row.profileRevision) || 0,
    sharedAtLabel: formatDate(row.sharedAt),
    materials,
    materialCountLabel: materials.length ? `${materials.length} 份材料版本` : '未共享材料原件',
    currentLabel: row.id && row.id === currentId ? '当前固定版本' : '',
    sections: row.sections || {}
  }
}

function normalizeSnapshotList(value) {
  const body = unwrap(value)
  const rows = body && Array.isArray(body.items) ? body.items : (Array.isArray(body) ? body : [])
  return rows.filter((row) => row && PROJECT_ID.test(row.id)).map((row) => normalizeSnapshot(row, rows[0] && rows[0].id))
}

function normalizeProfileReview(value, snapshot) {
  const row = unwrap(value) || {}
  const profileRevision = row.profileRevision
  if (!Number.isInteger(profileRevision) || profileRevision < 1 || profileRevision !== snapshot.profileRevision) {
    throw new Error('固定版本的档案核验与当前档案版本不一致，请刷新后重试。')
  }
  const decisions = Array.isArray(row.decisions) ? row.decisions.flatMap((decision) => {
    if (!decision || typeof decision !== 'object' || Array.isArray(decision) ||
      !Object.prototype.hasOwnProperty.call(PROFILE_REVIEW_SECTION_LABELS, decision.section) ||
      !Number.isInteger(decision.rowIndex) || decision.rowIndex < 0 || decision.rowIndex > 29 ||
      typeof decision.field !== 'string' || !Object.prototype.hasOwnProperty.call(PROFILE_REVIEW_FIELD_LABELS, decision.field) ||
      !Object.prototype.hasOwnProperty.call(PROFILE_REVIEW_STATUS_LABELS, decision.status)) return []
    const note = typeof decision.note === 'string' ? decision.note : ''
    if (/[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(note)) return []
    if (decision.status === 'CHANGES_REQUESTED' && !note) return []
    const evidence = snapshot.materials.find((item) => item.versionId === decision.evidenceVersionId)
    if (decision.status === 'VERIFIED' ? !evidence : decision.evidenceVersionId !== null) return []
    return [{
      key: `${decision.section}-${decision.rowIndex}-${decision.field}`,
      section: decision.section,
      sectionLabel: PROFILE_REVIEW_SECTION_LABELS[decision.section],
      rowIndex: decision.rowIndex,
      rowLabel: `第${decision.rowIndex + 1}条`,
      field: decision.field,
      fieldLabel: PROFILE_REVIEW_FIELD_LABELS[decision.field],
      status: decision.status,
      statusLabel: PROFILE_REVIEW_STATUS_LABELS[decision.status],
      note,
      evidenceVersionId: evidence?.versionId || null,
      evidenceLabel: evidence?.categoryLabel || '',
      reviewedAtLabel: decision.reviewedAt ? formatDate(decision.reviewedAt) : ''
    }]
  }) : []
  return { profileRevision, canReview: row.canReview === true, decisions,
    hasChanges: decisions.some((item) => item.status === 'CHANGES_REQUESTED') }
}

function parseReviewContent(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value !== 'string') return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch (_) {
    return {}
  }
}

function normalizeReview(value) {
  const row = unwrap(value) || {}
  const content = parseReviewContent(row.content)
  const approved = row.status === 'APPROVED' && typeof row.approvedAt === 'string' && row.approvedAt.length > 0
  const items = approved && Array.isArray(content.items) ? content.items.map((item) => ({
    title: typeof item.title === 'string' ? item.title : '顾问建议',
    assessment: typeof item.assessment === 'string' ? item.assessment : '',
    sourceUrl: typeof item.sourceUrl === 'string' ? item.sourceUrl : ''
  })).filter((item) => item.assessment && item.sourceUrl) : []
  return {
    id: row.id || row.reviewId || '',
    revision: Number(row.revision) || 0,
    approved,
    statusLabel: approved ? '审核通过' : '顾问已记录，等待独立批准',
    summary: approved && typeof content.summary === 'string' ? content.summary : '',
    items,
    approvedAtLabel: approved ? formatDate(row.approvedAt) : ''
  }
}

function makeShareKey() {
  if (typeof hub.createProjectShareKey === 'function') return hub.createProjectShareKey()
  return `hub_share_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`
}

Page({
  data: {
    available: true,
    loading: true,
    loadingProject: false,
    busy: false,
    studentId: '',
    studentName: '已授权学生',
    profileRevision: 0,
    projects: [],
    projectTitles: [],
    projectIndex: 0,
    projectsNextBefore: null,
    projectsLoadingMore: false,
    projectId: '',
    projectTitle: '',
    schoolStatus: 'UNDETERMINED',
    schoolStatusIndex: 2,
    schoolStatusLabels: ['在读', '已毕业', '尚未确定'],
    checklist: [],
    shareMaterials: [],
    materialsUnavailable: false,
    selectedMaterialCountLabel: '未选择材料原件',
    shareProfileChecked: false,
    snapshots: [],
    currentSnapshot: null,
    currentReview: null,
    materialDecision: null,
    profileReview: null,
    reviewStateLabel: '尚无可查看的批准方案',
    status: '',
    error: ''
  },

  onLoad(options = {}) {
    const incoming = typeof options.studentId === 'string' ? options.studentId : ''
    if (!STUDENT_ID.test(incoming)) {
      this.setData({ loading: false, error: '学生档案入口无效，请从授权资料中心重新进入。' })
      return
    }
    this.routeStudentId = incoming
    this.routeProjectId = PROJECT_ID.test(options.projectId || '') ? options.projectId : ''
    this.routeSchoolStatus = STATUS_VALUES.includes(options.schoolStatus) ? options.schoolStatus : ''
    this.generation = 0
    if (!hub.isAvailable()) {
      this.setData({ available: false, loading: false, error: '当前小程序环境尚未接入学生项目服务。' })
      return
    }
    this.loadInitial()
  },

  onShow() {
    this.visible = true
    if (this.data.available && this.routeStudentId && !this.loadingTask && !this.hasLoaded && !this.destroyed) this.loadInitial()
  },

  onHide() {
    this.visible = false
    this.loadingTask = null
    this.invalidateAndClear()
  },

  onUnload() {
    this.destroyed = true
    this.visible = false
    this.loadingTask = null
    this.invalidateAndClear()
  },

  invalidateAndClear() {
    this.generation = (this.generation || 0) + 1
    this.hasLoaded = false
    this.projectCursorHistory = new Set()
    this.resetShareKey()
    this.setData({
      loading: false,
      loadingProject: false,
      busy: false,
      studentName: '已授权学生',
      profileRevision: 0,
      projects: [],
      projectTitles: [],
      projectIndex: 0,
      projectsNextBefore: null,
      projectsLoadingMore: false,
      projectId: '',
      projectTitle: '',
      schoolStatus: 'UNDETERMINED',
      schoolStatusIndex: 2,
      checklist: [],
      shareMaterials: [],
      materialsUnavailable: false,
      selectedMaterialCountLabel: '未选择材料原件',
      shareProfileChecked: false,
      snapshots: [],
      currentSnapshot: null,
      currentReview: null,
      materialDecision: null,
      profileReview: null,
      reviewStateLabel: '尚无可查看的批准方案',
      status: '',
      error: ''
    })
  },

  resetShareKey() {
    this.shareKey = ''
    this.shareSignature = ''
  },

  handleError(error, fallback) {
    if (isAuthError(error)) {
      this.invalidateAndClear()
      wx.reLaunch({ url: '/pages/welcome/index' })
      return
    }
    this.setData({ busy: false, loading: false, loadingProject: false, error: messageFor(error, fallback) })
  },

  async loadInitial() {
    if (this.loadingTask || !this.routeStudentId || !this.data.available) return
    const generation = (this.generation || 0) + 1
    this.generation = generation
    const task = {}
    this.loadingTask = task
    this.projectCursorHistory = new Set()
    this.setData({ loading: true, error: '', status: '' })
    try {
      const [profileResult, materialResult, projectResult] = await Promise.allSettled([
        hub.getProfile(this.routeStudentId),
        hub.listMaterials(this.routeStudentId),
        hub.listProjects(this.routeStudentId)
      ])
      if (profileResult.status === 'rejected') throw profileResult.reason
      if (projectResult.status === 'rejected') throw projectResult.reason
      if (materialResult.status === 'rejected' && isAuthError(materialResult.reason)) throw materialResult.reason
      if (generation !== this.generation || this.destroyed) return
      const profile = normalizeProfile(profileResult.value, this.routeStudentId)
      const materialsUnavailable = materialResult.status === 'rejected'
      const materials = materialsUnavailable ? [] : normalizeMaterials(materialResult.value)
      const discovery = await this.discoverProjects(projectResult.value, generation)
      if (!discovery || generation !== this.generation || this.destroyed) return
      const { projects } = discovery
      this.projectCursorHistory = new Set(discovery.cursors || [])
      const selectedProjectId = this.routeProjectId
        ? (projects.some((project) => project.id === this.routeProjectId) ? this.routeProjectId : '')
        : (projects[0] && projects[0].id) || ''
      const projectIndex = selectedProjectId ? Math.max(0, projects.findIndex((project) => project.id === selectedProjectId)) : 0
      const schoolStatus = this.routeSchoolStatus ||
        (STATUS_VALUES.includes(profile.schoolStatus) ? profile.schoolStatus : 'UNDETERMINED')
      const projectLinkUnavailable = !!this.routeProjectId && !selectedProjectId
      this.setData({
        loading: false,
        studentName: profile.displayName || '已授权学生',
        profileRevision: profile.revision,
        projects,
        projectTitles: projects.map((project) => project.title),
        projectIndex,
        projectsNextBefore: discovery.nextBefore,
        projectsLoadingMore: false,
        projectId: selectedProjectId,
        projectTitle: selectedProjectId && projects[projectIndex] ? projects[projectIndex].title : '',
        schoolStatus,
        schoolStatusIndex: STATUS_VALUES.indexOf(schoolStatus),
        shareMaterials: this.buildShareMaterials(materials, []),
        materialsUnavailable,
        selectedMaterialCountLabel: materialsUnavailable ? MATERIALS_UNAVAILABLE_MESSAGE : '未选择材料原件',
        error: projectLinkUnavailable && !discovery.complete
          ? '暂未在首轮安全范围内核对到链接中的教育项目，请点击“加载更多项目”继续核对。'
          : projectLinkUnavailable
            ? '当前选定学生没有链接中的教育项目授权，已停止打开其他项目。请返回后重新选择。'
            : projects.length ? '' : '当前账户没有可查看的教育项目。'
      })
      this.hasLoaded = true
      if (selectedProjectId) await this.loadProject(selectedProjectId, generation)
    } catch (error) {
      if (generation === this.generation && !this.destroyed) this.handleError(error, '学生档案或教育项目读取未完成，请稍后重试。')
    } finally {
      if (this.loadingTask === task) this.loadingTask = null
    }
  },

  async discoverProjects(firstPage, generation) {
    const projects = []
    const seenProjects = new Set()
    const seenCursors = new Set()
    let pageValue = firstPage
    let previousCursor = null
    let nextBefore = null
    for (let page = 0; page < MAX_PROJECT_DISCOVERY_PAGES; page += 1) {
      if (generation !== this.generation || this.destroyed) return null
      const projectPage = normalizeProjectPage(pageValue)
      for (const project of normalizeProjects(projectPage)) {
        if (!seenProjects.has(project.id)) {
          seenProjects.add(project.id)
          projects.push(project)
        }
      }
      nextBefore = projectPage.nextBefore
      if (!this.routeProjectId || projects.some((project) => project.id === this.routeProjectId)) {
        return { projects, nextBefore, complete: true, cursors: [...seenCursors] }
      }
      if (!nextBefore || nextBefore === previousCursor || seenCursors.has(nextBefore)) {
        return { projects, nextBefore: null, complete: true, cursors: [...seenCursors] }
      }
      if (page + 1 === MAX_PROJECT_DISCOVERY_PAGES) break
      seenCursors.add(nextBefore)
      previousCursor = nextBefore
      pageValue = await hub.listProjects(this.routeStudentId, nextBefore)
    }
    return { projects, nextBefore, complete: false, cursors: [...seenCursors] }
  },

  async loadMoreProjects() {
    if (this.data.projectsLoadingMore || !this.data.projectsNextBefore || !this.routeStudentId) return
    const generation = this.generation
    const before = this.data.projectsNextBefore
    if (!this.projectCursorHistory) this.projectCursorHistory = new Set()
    if (this.projectCursorHistory.has(before)) {
      this.setData({ projectsNextBefore: null, error: '项目列表游标已重复，已停止继续读取。' })
      return
    }
    this.setData({ projectsLoadingMore: true, error: '' })
    try {
      const projectPage = normalizeProjectPage(await hub.listProjects(this.routeStudentId, before))
      if (generation !== this.generation || this.destroyed) return
      this.projectCursorHistory.add(before)
      const existing = new Set(this.data.projects.map((project) => project.id))
      const projects = this.data.projects.slice()
      const previousProjectId = this.data.projectId
      for (const project of normalizeProjects(projectPage)) {
        if (!existing.has(project.id)) {
          existing.add(project.id)
          projects.push(project)
        }
      }
      const selectedProjectId = this.routeProjectId && !this.data.projectId
        ? (projects.some((project) => project.id === this.routeProjectId) ? this.routeProjectId : '')
        : this.data.projectId
      const projectIndex = selectedProjectId ? Math.max(0, projects.findIndex((project) => project.id === selectedProjectId)) : 0
      const nextBefore = projectPage.nextBefore === before || this.projectCursorHistory.has(projectPage.nextBefore)
        ? null : projectPage.nextBefore
      const linkFound = !this.routeProjectId || !!selectedProjectId
      this.setData({
        projects,
        projectTitles: projects.map((project) => project.title),
        projectIndex,
        projectsNextBefore: nextBefore,
        projectsLoadingMore: false,
        projectId: selectedProjectId,
        projectTitle: selectedProjectId && projects[projectIndex] ? projects[projectIndex].title : '',
        error: linkFound ? '' : (nextBefore
          ? '暂未核对到链接中的教育项目，请继续加载更多项目。'
          : '当前选定学生没有链接中的教育项目授权，已停止打开其他项目。请返回后重新选择。')
      })
      if (selectedProjectId && selectedProjectId !== previousProjectId) {
        await this.loadProject(selectedProjectId, generation)
      }
    } catch (error) {
      if (generation === this.generation && !this.destroyed) {
        this.setData({ projectsLoadingMore: false })
        this.handleError(error, '更多教育项目读取未完成，请稍后重试。')
      }
    }
  },

  buildShareMaterials(materials, selectedIds) {
    const selected = new Set(selectedIds || [])
    const categoryCounts = materials.reduce((counts, material) => {
      counts[material.category] = (counts[material.category] || 0) + 1
      return counts
    }, {})
    const categorySeen = {}
    const rows = materials.map((material) => {
      categorySeen[material.category] = (categorySeen[material.category] || 0) + 1
      return {
        versionId: material.versionId,
        label: material.categoryLabel + (categoryCounts[material.category] > 1
          ? ' · 第' + categorySeen[material.category] + '份' : '') + ' · v' + material.revision,
        detail: material.createdAtLabel,
        checked: selected.has(material.versionId)
      }
    })
    return rows
  },

  async loadProject(projectId, generation = this.generation) {
    if (!projectId || !PROJECT_ID.test(projectId) || generation !== this.generation) return
    const project = this.data.projects.find((item) => item.id === projectId)
    if (!project) return
    this.resetShareKey()
    this.setData({
      loadingProject: true,
      projectId,
      projectTitle: project.title,
      checklist: [],
      snapshots: [],
      currentSnapshot: null,
      currentReview: null,
      materialDecision: null,
      profileReview: null,
      reviewStateLabel: '正在读取方案状态……',
      shareProfileChecked: false,
      error: '',
      status: ''
    })
    try {
      const [checklistValue, snapshotValue] = await Promise.all([
        hub.getProjectChecklist(this.routeStudentId, projectId, this.data.schoolStatus),
        hub.listProjectSnapshots(this.routeStudentId, projectId)
      ])
      if (generation !== this.generation || this.destroyed || this.data.projectId !== projectId) return
      const snapshots = normalizeSnapshotList(snapshotValue)
      this.setData({
        loadingProject: false,
        checklist: normalizeChecklist(checklistValue),
        snapshots,
        currentSnapshot: null,
        currentReview: null,
        profileReview: null,
        reviewStateLabel: snapshots.length ? '正在读取固定版本方案……' : '尚无已固定的共享版本'
      })
      if (snapshots[0] && snapshots[0].id) await this.loadSnapshot(snapshots[0].id, generation, false)
    } catch (error) {
      if (generation === this.generation && this.data.projectId === projectId) this.handleError(error, '项目清单或共享版本读取未完成，请重试。')
    }
  },

  chooseProject(event) {
    const index = Number(event.detail && event.detail.value)
    if (!Number.isInteger(index) || !this.data.projects[index]) return
    const project = this.data.projects[index]
    this.generation = (this.generation || 0) + 1
    this.setData({ projectIndex: index })
    this.loadProject(project.id, this.generation)
  },

  goUploadMaterials(event) {
    const category = event.currentTarget.dataset.category
    if (!EXTRA_CATEGORY_KEYS.has(category) || !this.routeStudentId || !this.data.projectId ||
      !this.data.projects.some((project) => project.id === this.data.projectId)) return
    wx.navigateTo({
      url: '/pages/student-application-hub/index?studentId=' + encodeURIComponent(this.routeStudentId) +
        '&projectId=' + encodeURIComponent(this.data.projectId) +
        '&schoolStatus=' + encodeURIComponent(this.data.schoolStatus)
    })
  },

  async chooseSchoolStatus(event) {
    const index = Number(event.detail && event.detail.value)
    const schoolStatus = STATUS_VALUES[index]
    if (!schoolStatus || schoolStatus === this.data.schoolStatus) return
    this.resetShareKey()
    const generation = (this.generation || 0) + 1
    this.generation = generation
    this.setData({ schoolStatus, schoolStatusIndex: index, checklist: [], loadingProject: true, error: '', status: '' })
    try {
      const checklist = await hub.getProjectChecklist(this.routeStudentId, this.data.projectId, schoolStatus)
      if (generation !== this.generation) return
      this.setData({ checklist: normalizeChecklist(checklist), loadingProject: false })
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '材料清单读取未完成，请重试。')
    }
  },

  toggleProfileShare(event) {
    if (this.data.busy) return
    this.resetShareKey()
    this.setData({ shareProfileChecked: !!(event.detail && event.detail.value) })
  },

  chooseMaterials(event) {
    if (this.data.busy) return
    if (this.data.materialsUnavailable) {
      this.setData({ selectedMaterialCountLabel: MATERIALS_UNAVAILABLE_MESSAGE, error: MATERIALS_UNAVAILABLE_MESSAGE })
      return
    }
    const values = event.detail && Array.isArray(event.detail.value) ? event.detail.value : []
    const allowed = new Set(this.data.shareMaterials.map((material) => material.versionId))
    const selected = values.filter((value) => allowed.has(value))
    this.resetShareKey()
    this.setData({
      shareMaterials: this.data.shareMaterials.map((material) => ({ ...material, checked: selected.includes(material.versionId) })),
      selectedMaterialCountLabel: selected.length ? `已选择 ${selected.length} 份材料版本` : '未选择材料原件'
    })
  },

  getShareSignature() {
    const selected = this.data.shareMaterials.filter((material) => material.checked).map((material) => material.versionId).sort()
    return [this.routeStudentId, this.data.projectId, this.data.profileRevision, selected.join(',')].join('|')
  },

  async shareProject() {
    if (this.data.busy || !this.data.projectId || !this.data.profileRevision || !this.data.shareProfileChecked) {
      if (!this.data.shareProfileChecked) this.setData({ error: '请先明确同意共享当前档案版本。' })
      return
    }
    const generation = this.generation
    const projectId = this.data.projectId
    const selected = this.data.shareMaterials.filter((material) => material.checked).map((material) => material.versionId)
    const data = { profileRevision: this.data.profileRevision, versionIds: selected }
    const signature = this.getShareSignature()
    if (this.shareSignature !== signature) {
      this.shareKey = makeShareKey()
      this.shareSignature = signature
    }
    this.setData({ busy: true, error: '', status: '' })
    try {
      await hub.shareProjectSnapshot(this.routeStudentId, projectId, data, this.shareKey)
      if (generation !== this.generation || projectId !== this.data.projectId) return
      this.resetShareKey()
      this.setData({ busy: false, shareProfileChecked: false, status: selected.length ? '当前档案版本和所选材料版本已共享。' : '当前档案版本已共享，未共享材料原件。' })
      await this.reloadSnapshots(generation)
    } catch (error) {
      if (generation === this.generation) {
        this.setData({ busy: false })
        this.handleError(error, '项目共享未完成；可以在确认版本不变后重试。')
      }
    }
  },

  async reloadSnapshots(generation = this.generation) {
    if (!this.data.projectId) return
    const projectId = this.data.projectId
    try {
      const value = await hub.listProjectSnapshots(this.routeStudentId, projectId)
      if (generation !== this.generation || projectId !== this.data.projectId) return
      const snapshots = normalizeSnapshotList(value)
      this.setData({ snapshots, currentSnapshot: null, currentReview: null, materialDecision: null, profileReview: null,
        reviewStateLabel: snapshots.length ? '正在读取固定版本方案……' : '尚无已固定的共享版本' })
      if (snapshots[0] && snapshots[0].id) await this.loadSnapshot(snapshots[0].id, generation, false)
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '共享版本列表读取未完成，请重试。')
    }
  },

  async loadSnapshot(snapshotId, generation = this.generation, showLoading = true) {
    if (!snapshotId || !PROJECT_ID.test(snapshotId) || generation !== this.generation || !this.data.projectId) return
    const projectId = this.data.projectId
    if (showLoading) this.setData({ loadingProject: true, currentSnapshot: null, currentReview: null, materialDecision: null, profileReview: null,
      reviewStateLabel: '正在读取固定版本方案……', error: '' })
    else this.setData({ profileReview: null })
    try {
      const snapshotValue = await hub.getProjectSnapshot(this.routeStudentId, projectId, snapshotId)
      if (generation !== this.generation || projectId !== this.data.projectId) return
      const snapshot = normalizeSnapshot(snapshotValue, snapshotId)
      let review = null
      let reviewMissing = false
      try {
        review = normalizeReview(await hub.getProjectReview(this.routeStudentId, projectId, snapshotId))
      } catch (error) {
        if (error && error.statusCode === 404) reviewMissing = true
        else throw error
      }
      if (generation !== this.generation || projectId !== this.data.projectId) return
      let profileReview
      try {
        profileReview = normalizeProfileReview(
          await hub.getProjectProfileReview(this.routeStudentId, projectId, snapshotId), snapshot)
      } catch (error) {
        if (error && (error.statusCode === 404 || error.statusCode === 503)) {
          profileReview = { profileRevision: snapshot.profileRevision, decisions: [], hasChanges: false, unavailable: true }
        }
        else throw error
      }
      if (generation !== this.generation || projectId !== this.data.projectId) return
      const snapshots = this.data.snapshots.map((item) => ({ ...item, currentLabel: item.id === snapshotId ? '当前固定版本' : '' }))
      this.setData({
        loadingProject: false,
        snapshots,
        currentSnapshot: snapshot,
        currentReview: reviewMissing ? null : review,
        profileReview,
        reviewStateLabel: reviewMissing ? '尚无可查看的批准方案' : (review && review.approved ? '已批准，可查看顾问方案' : (review ? review.statusLabel : '尚无可查看的批准方案')),
        error: ''
      })
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '固定版本方案读取未完成，请重试。')
    }
  },

  viewSnapshot(event) {
    const snapshotId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.snapshotId
    if (!snapshotId) return
    this.generation = (this.generation || 0) + 1
    this.loadSnapshot(snapshotId, this.generation, true)
  },

  async viewMaterialDecision(event) {
    const versionId = event.currentTarget.dataset.versionId
    const snapshot = this.data.currentSnapshot
    const material = snapshot?.materials.find((item) => item.versionId === versionId)
    if (!material || !this.data.projectId) return
    const generation = this.generation
    const selection = (this.materialDecisionRequest || 0) + 1
    this.materialDecisionRequest = selection
    const projectId = this.data.projectId
    const isCurrent = () => generation === this.generation && selection === this.materialDecisionRequest &&
      this.data.currentSnapshot?.id === snapshot.id && this.data.projectId === projectId
    this.setData({ materialDecision: { categoryLabel: material.categoryLabel, loading: true }, error: '' })
    try {
      const decision = unwrap(await hub.getProjectMaterialReview(this.routeStudentId, projectId, snapshot.id, versionId))
      if (!isCurrent()) return
      if (!decision || decision.versionId !== versionId || !Object.prototype.hasOwnProperty.call(MATERIAL_DECISIONS, decision.status)) {
        throw new Error('无法核对当前版本的审核结果。')
      }
      this.setData({ materialDecision: { categoryLabel: material.categoryLabel,
        statusLabel: MATERIAL_DECISIONS[decision.status], note: typeof decision.note === 'string' ? decision.note : '',
        needsChanges: decision.status === 'CHANGES_REQUESTED', reviewedAt: decision.reviewedAt ? formatDate(decision.reviewedAt) : '' } })
    } catch (error) {
      if (!isCurrent()) return
      this.setData({ materialDecision: null })
      this.handleError(error, '材料审核读取未完成，请重试。')
    }
  },

  withdrawSnapshot(event) {
    const snapshotId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.snapshotId
    if (!snapshotId || this.data.busy) return
    wx.showModal({
      title: '撤回项目共享',
      content: '撤回后顾问将不能继续使用这个固定版本，是否继续？',
      confirmText: '撤回',
      success: async (result) => {
        if (!result.confirm) return
        const generation = (this.generation || 0) + 1
        this.generation = generation
        const projectId = this.data.projectId
        this.setData({ busy: true, error: '', status: '' })
        try {
          await hub.withdrawProjectSnapshot(this.routeStudentId, projectId, snapshotId)
          if (generation !== this.generation) return
          this.resetShareKey()
          this.setData({ busy: false, status: '项目共享已撤回。' })
          await this.reloadSnapshots(generation)
        } catch (error) {
          if (generation === this.generation) {
            this.setData({ busy: false })
            this.handleError(error, '项目共享撤回未完成，请刷新后重试。')
          }
        }
      }
    })
  },

  async openReport(event) {
    const format = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.format
    const snapshot = this.data.currentSnapshot
    const review = this.data.currentReview
    if (!snapshot || !review || !review.approved || !review.id || (format !== 'pdf' && format !== 'xlsx')) return
    const generation = this.generation
    const studentId = this.routeStudentId
    const projectId = this.data.projectId
    const snapshotId = snapshot.id
    try {
      const opened = await hub.openProjectReport(studentId, projectId, snapshotId, review.id, format,
        () => generation === this.generation && this.data.projectId === projectId &&
          this.data.currentSnapshot && this.data.currentSnapshot.id === snapshotId &&
          this.data.currentReview && this.data.currentReview.id === review.id)
      if (opened && generation === this.generation) this.setData({ status: format === 'pdf' ? 'PDF 方案已打开。' : 'Excel 方案已打开。', error: '' })
    } catch (error) {
      if (generation === this.generation) this.handleError(error, '方案文件打开未完成，请重试。')
    }
  }
})
