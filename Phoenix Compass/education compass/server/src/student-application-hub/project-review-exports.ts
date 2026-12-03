import { zipSync, strToU8 } from 'fflate'
import { invariant } from '../domain/errors'
import { renderCjkTextPdf } from '../pdf/simple-pdf'

export interface StudentHubApprovedReview {
  id: string
  snapshotId: string
  projectId: string
  profileRevision: number
  revision: number
  approvedAt: string
  contentSha256: string
  content: {
    summary: string
    items: Array<{ title: string; sourceUrl: string; assessment: string }>
  }
}

type ExportRow = { text: string; heading?: boolean }

function text(value: unknown, field: string, maxLength: number): string {
  invariant(typeof value === 'string' && value.length > 0 && Array.from(value).length <= maxLength,
    422, 'STUDENT_HUB_EXPORT_INVALID', '导出字段 ' + field + ' 无效')
  invariant(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF\uFFFE\uFFFF]/u.test(value),
    422, 'STUDENT_HUB_EXPORT_INVALID', '导出字段 ' + field + ' 含不支持的字符')
  return value
}

function validate(input: StudentHubApprovedReview): StudentHubApprovedReview {
  invariant(input && typeof input === 'object', 422, 'STUDENT_HUB_EXPORT_INVALID', '导出资料无效')
  const source = input as Partial<StudentHubApprovedReview>
  const id = text(source.id, 'id', 160)
  const snapshotId = text(source.snapshotId, 'snapshotId', 160)
  const projectId = text(source.projectId, 'projectId', 160)
  const approvedAt = text(source.approvedAt, 'approvedAt', 80)
  const contentSha256 = text(source.contentSha256, 'contentSha256', 64)
  invariant(/^[a-f0-9]{64}$/u.test(contentSha256), 422, 'STUDENT_HUB_EXPORT_INVALID', '内容摘要无效')
  invariant(Number.isInteger(source.profileRevision) && (source.profileRevision as number) > 0,
    422, 'STUDENT_HUB_EXPORT_INVALID', '资料版本无效')
  invariant(Number.isInteger(source.revision) && (source.revision as number) > 0,
    422, 'STUDENT_HUB_EXPORT_INVALID', '方案版本无效')
  const content = source.content
  invariant(content && typeof content === 'object' && !Array.isArray(content), 422, 'STUDENT_HUB_EXPORT_INVALID', '批准内容无效')
  const summary = text(content.summary, 'content.summary', 4000)
  invariant(Array.isArray(content.items) && content.items.length > 0 && content.items.length <= 20,
    422, 'STUDENT_HUB_EXPORT_INVALID', '批准条目无效')
  const items = content.items.map((item, index) => {
    invariant(item && typeof item === 'object' && !Array.isArray(item), 422, 'STUDENT_HUB_EXPORT_INVALID', '批准条目 ' + (index + 1) + ' 无效')
    return {
      title: text(item.title, 'content.items[' + index + '].title', 240),
      sourceUrl: text(item.sourceUrl, 'content.items[' + index + '].sourceUrl', 2048),
      assessment: text(item.assessment, 'content.items[' + index + '].assessment', 1600)
    }
  })
  return {
    id, snapshotId, projectId, approvedAt, contentSha256,
    profileRevision: source.profileRevision as number,
    revision: source.revision as number,
    content: { summary, items }
  }
}

function reportRows(report: StudentHubApprovedReview): ExportRow[] {
  const rows: ExportRow[] = [
    { text: '学生申请资料中心｜已批准方案', heading: true },
    { text: '方案 ID：' + report.id },
    { text: '项目快照：' + report.snapshotId },
    { text: '服务项目：' + report.projectId },
    { text: '资料版本：' + report.profileRevision },
    { text: '方案版本：' + report.revision },
    { text: '批准时间：' + report.approvedAt },
    { text: '内容校验 SHA-256：' + report.contentSha256 },
    { text: '方案摘要', heading: true },
    { text: report.content.summary },
    { text: '已批准条目', heading: true }
  ]
  report.content.items.forEach((item, index) => {
    rows.push({ text: (index + 1) + '. ' + item.title, heading: true })
    rows.push({ text: '来源：' + item.sourceUrl })
    rows.push({ text: '顾问评估：' + item.assessment })
  })
  return rows
}

export function renderStudentHubProjectReviewPdf(input: StudentHubApprovedReview): Buffer {
  return renderCjkTextPdf(reportRows(validate(input)), '凤启家序 ｜ Phoenix Family OS')
}

function xml(value: string): string {
  // Excel reserves _xHHHH_ for escaped characters even in an inline string.
  return value.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/\r/g, '&#13;')
}

function column(index: number): string {
  let result = ''
  for (let current = index + 1; current > 0; current = Math.floor((current - 1) / 26)) {
    result = String.fromCharCode(65 + (current - 1) % 26) + result
  }
  return result
}

function inlineCell(value: string, row: number, index: number): string {
  return '<c r="' + column(index) + row + '" t="inlineStr"><is><t xml:space="preserve">' +
    xml(value) + '</t></is></c>'
}

export function renderStudentHubProjectReviewXlsx(input: StudentHubApprovedReview): Buffer {
  const report = validate(input)
  const rows: string[][] = [
    ['学生申请资料中心｜已批准方案'],
    ['方案 ID', report.id, '项目快照', report.snapshotId, '服务项目', report.projectId],
    ['资料版本', String(report.profileRevision), '方案版本', String(report.revision), '批准时间', report.approvedAt],
    ['内容校验 SHA-256', report.contentSha256],
    ['方案摘要', report.content.summary],
    ['序号', '标题', '来源链接', '顾问评估'],
    ...report.content.items.map((item, index) => [String(index + 1), item.title, item.sourceUrl, item.assessment])
  ]
  const sheet = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    rows.map((row, rowIndex) => '<row r="' + (rowIndex + 1) + '">' +
      row.map((value, index) => inlineCell(value, rowIndex + 1, index)).join('') + '</row>').join('') +
    '</sheetData></worksheet>'
  const files: Record<string, string> = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="已批准方案" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet
  }
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([key, value]) => [key, strToU8(value)])), { level: 6 }))
}
