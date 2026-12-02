import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'
import { AppError } from '../src/domain/errors'
import { MAX_DOCUMENT_BYTES, prepareApplicationMaterial, readApplicationMaterial } from '../src/student-application-hub/documents'
import { applicationExtractionReview, applicationMaterialChecklist, readMaterialCategory } from '../src/student-application-hub/material-requirements'

const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
function docx(extra: Record<string, Uint8Array> = {}) {
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    'word/document.xml': strToU8('<w:document><w:body><w:p><w:r><w:t>学校：虚构学校</w:t></w:r></w:p><w:p><w:r><w:t>GPA: 3.5/4</w:t></w:r></w:p></w:body></w:document>'),
    ...extra
  }, { level: 0 }))
}

function pdf(text: string) {
  const stream = `BT /F1 14 Tf 20 40 Td (${text}) Tj ET`
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  let file = '%PDF-1.5\n'
  const offsets = parts.map((part, i) => {
    const offset = file.length
    file += `${i + 1} 0 obj\n${part}\nendobj\n`
    return offset
  })
  return Buffer.from(`${file}xref\n0 6\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`)
}

test('real multipart bytes over 512 KiB keep their digest and field provenance', async () => {
  const bytes = docx({ 'word/media/synthetic-fixture.bin': new Uint8Array(600 * 1024) })
  const server = createServer(async (request, response) => {
    try {
      const file = await readApplicationMaterial(request)
      const prepared = await prepareApplicationMaterial(file)
      response.end(JSON.stringify({ name: file.originalName, category: readMaterialCategory(file.fields.category),
        size: prepared.sizeBytes, sha256: prepared.sha256, result: prepared.inspection }))
    } catch (error) {
      response.statusCode = error instanceof AppError ? error.status : 500
      response.end()
    }
  }).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const form = new FormData()
    form.set('category', 'RESUME')
    form.set('file', new Blob([new Uint8Array(bytes)], { type: docxMime }), '虚构简历.docx')
    const response = await fetch(`http://127.0.0.1:${address.port}`, { method: 'POST', body: form })
    assert.equal(response.status, 200)
    const actual = await response.json()
    assert.equal(actual.name, '虚构简历.docx')
    assert.equal(actual.category, 'RESUME')
    assert.equal(actual.size, bytes.length)
    assert.equal(actual.sha256, createHash('sha256').update(bytes).digest('hex'))
    assert.equal(actual.result.status, 'NEEDS_CONFIRMATION')
    assert.deepEqual(actual.result.fields.map(({ field, value, location }: { field: string; value: string; location: string }) => [field, value, location]), [
      ['institution', '虚构学校', 'paragraph:1'], ['gpa', '3.5', 'paragraph:2'], ['gpaScale', '4', 'paragraph:2']
    ])
    form.append('category', 'TRANSCRIPT')
    assert.equal((await fetch(`http://127.0.0.1:${address.port}`, { method: 'POST', body: form })).status, 400)
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test('PDF text yields page evidence and images yield manual review without OCR', async () => {
  const inspected = await prepareApplicationMaterial({ originalName: 'text.pdf', mimeType: 'application/pdf', bytes: pdf('School: Example School'), fields: {} })
  assert.equal(inspected.inspection.status, 'NEEDS_CONFIRMATION')
  assert.equal(inspected.inspection.fields[0]?.location, 'page:1')
  assert.equal(inspected.inspection.fields[0]?.value, 'Example School')
  const data = Buffer.from([100, 120, 140, 255])
  const png = new PNG({ width: 1, height: 1 })
  data.copy(png.data)
  for (const [originalName, mimeType, bytes] of [
    ['scan.png', 'image/png', PNG.sync.write(png)],
    ['scan.jpg', 'image/jpeg', jpeg.encode({ width: 1, height: 1, data }, 80).data]
  ] as const) {
    const material = await prepareApplicationMaterial({ originalName, mimeType, bytes, fields: {} })
    assert.equal(material.inspection.status, 'MANUAL_REVIEW')
    assert.deepEqual(material.inspection.fields, [])
  }
})

test('rejects active DOCX, extension spoof, path filenames and oversized input', async () => {
  const valid = { originalName: 'resume.docx', mimeType: docxMime, bytes: docx(), fields: {} }
  for (const [change, code] of [
    [{ bytes: docx({ 'word/vbaProject.bin': new Uint8Array([1]) }) }, 'FILE_CONTENT_INVALID'],
    [{ bytes: Buffer.from('%PDF-') }, 'FILE_CONTENT_MISMATCH'],
    [{ originalName: '../resume.docx' }, 'FILENAME_INVALID'],
    [{ bytes: Buffer.alloc(MAX_DOCUMENT_BYTES + 1) }, 'FILE_SIZE_INVALID']
  ] as const) await assert.rejects(prepareApplicationMaterial({ ...valid, ...change }), { code })
})

test('project checklist follows school status and extraction preserves competing sources', () => {
  const requirements = [
    { category: 'TRANSCRIPT', required: true },
    { category: 'GRADUATION', required: true, when: 'GRADUATED' },
    { category: 'ENROLLMENT', required: true, when: 'ENROLLED' }
  ] as const
  assert.deepEqual(applicationMaterialChecklist(requirements, 'ENROLLED', [{ category: 'TRANSCRIPT', review: 'SUBMITTED' }])
    .map(({ category, status }) => [category, status]), [['TRANSCRIPT', 'AWAITING_REVIEW'], ['ENROLLMENT', 'MISSING']])
  assert.equal(applicationMaterialChecklist(requirements, 'UNDETERMINED', [])[1]?.status, 'AWAITING_SCHOOL_STATUS')
  const field = { field: 'institution', value: 'Example School', location: 'page:1', snippet: 'School: Example School', confidence: 'NEEDS_CONFIRMATION' } as const
  const profile = { institution: 'Existing School' }
  const [review] = applicationExtractionReview(profile, [
    { ...field, documentVersionId: 'synthetic-v1' },
    { ...field, documentVersionId: 'synthetic-v2', value: 'Second School' }
  ])
  assert.equal(review?.status, 'CONFLICT')
  assert.deepEqual(review?.evidence.map(item => item.documentVersionId), ['synthetic-v1', 'synthetic-v2'])
  assert.equal(profile.institution, 'Existing School')
})
