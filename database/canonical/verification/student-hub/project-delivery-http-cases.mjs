import assert from 'node:assert/strict'

const text = bytes => Buffer.from(bytes).toString('utf8')
const magic = (bytes, prefix) => Buffer.from(bytes).subarray(0, prefix.length).equals(Buffer.from(prefix))
const normalizePdf = value => value.replace(/\s+/g, '')
const utf16be = bytes => {
  const value = Buffer.from(bytes)
  let result = ''
  for (let i = 0; i + 1 < value.length; i += 2) result += String.fromCharCode((value[i] << 8) | value[i + 1])
  return result
}
const pdfText = bytes => {
  const source = text(bytes)
  return [...source.matchAll(/<([0-9a-f]+)>\s*Tj/gi)]
    .map(match => utf16be(Buffer.from(match[1], 'hex')).replace(/^\uFEFF/, '')).join('\n')
}

/**
 * Verify the approved project delivery boundary using real HTTP responses.
 * The fixture supplies the current pinned material bytes; this module never
 * reads an object from the FileStore or fabricates a successful download.
 */
export async function exerciseProjectDeliveries(deps) {
  const {
    version, uri, studentId, parent, external, project, snapshot, student,
    staffToken, otherStaffToken, managerToken, approvedReview,
    currentVersionId, currentBytes, oldVersionId, fflate, seed,
    verifyRecovery, oldSnapshotId, revokedSnapshotId, staleReviewId
  } = deps
  assert.equal(typeof project, 'string', 'project id is required')
  assert.equal(typeof snapshot, 'string', 'snapshot id is required')
  assert.equal(typeof approvedReview?.id, 'string', 'approved review id is required')
  assert.equal(typeof currentVersionId, 'string', 'current material version is required')
  assert.ok(Buffer.isBuffer(currentBytes), 'current material bytes are required')
  assert.equal(typeof oldVersionId, 'string', 'old material version is required')
  assert.equal(typeof staleReviewId, 'string', 'stale approved review id is required')
  assert.equal(typeof fflate?.unzipSync, 'function', 'fflate unzip is required')

  const publicStudent = typeof student === 'string' ? student : studentId(student)
  const snapshotPath = () => uri() + '/' + publicStudent + '/projects/' + project + '/snapshots/' + snapshot
  const reviewExportPath = (reviewId, extension) =>
    snapshotPath() + '/review/exports/' + reviewId + extension
  const materialPath = versionId => snapshotPath() + '/materials/' + versionId + '/download'

  const binary = async (token, path, expected, contentType, fileExtension, item) => {
    const response = await fetch(path, { headers: { Authorization: 'Bearer ' + token } })
    assert.equal(response.status, expected, 'unexpected delivery HTTP status: ' + response.status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    if (expected !== 200) {
      await response.arrayBuffer()
      return null
    }
    assert.equal(response.headers.get('content-type'), contentType)
    assert.match(response.headers.get('content-disposition') ?? '',
      new RegExp('^attachment;.*' + item + '\\.' + fileExtension + '(?:"|;|$)', 'i'))
    return Buffer.from(await response.arrayBuffer())
  }
  const denied = async (token, path, expected = 403) => {
    const response = await fetch(path, { headers: { Authorization: 'Bearer ' + token } })
    assert.equal(response.status, expected, 'unexpected denied delivery status: ' + response.status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    await response.arrayBuffer()
  }

  const pdf = await binary(parent, reviewExportPath(approvedReview.id, '.pdf'), 200, 'application/pdf', 'pdf', approvedReview.id)
  assert.ok(magic(pdf, '%PDF-'), 'PDF magic must be present')
  const pdfContent = normalizePdf(pdfText(pdf))
  const approvedItem = approvedReview.content.items[0]
  assert.ok(pdfContent.includes(normalizePdf(approvedReview.content.summary)))
  assert.ok(pdfContent.includes(normalizePdf(approvedItem.title)))
  assert.ok(pdfContent.includes(normalizePdf(approvedItem.sourceUrl)))
  assert.ok(pdfContent.includes(normalizePdf(approvedItem.assessment)))
  assert.doesNotMatch(pdfContent, /manager-own|advisorreview(one|two)/i)
  assert.doesNotMatch(pdfContent, /family_id|student_person_id|documentGrant|requestKey/i)

  const xlsx = await binary(parent, reviewExportPath(approvedReview.id, '.xlsx'), 200,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx', approvedReview.id)
  assert.ok(magic(xlsx, 'PK'), 'XLSX ZIP magic must be present')
  const archive = fflate.unzipSync(xlsx)
  assert.ok(archive['xl/worksheets/sheet1.xml'], 'XLSX worksheet must be present')
  const worksheet = Object.entries(archive)
    .map(([name, bytes]) => name + '\n' + text(bytes)).join('\n')
  assert.ok(worksheet.includes(approvedReview.content.summary))
  assert.ok(worksheet.includes(approvedItem.title))
  assert.ok(worksheet.includes(approvedItem.sourceUrl))
  assert.ok(worksheet.includes(approvedItem.assessment))
  const [{ digest }] = (await seed.query(
    "SELECT encode(sha256(convert_to(content::text,'UTF8')),'hex') AS digest FROM service.student_hub_project_reviews WHERE review_id=$1",
    [approvedReview.id])).rows
  assert.match(worksheet, new RegExp(digest))
  assert.match(worksheet, new RegExp(approvedReview.id))
  assert.match(worksheet, new RegExp(snapshot))
  assert.match(worksheet, new RegExp(project))
  for (const value of [digest, approvedReview.id, snapshot, project]) assert.ok(pdfContent.includes(value))
  assert.doesNotMatch(worksheet, /<f(?:>|\s)|TargetMode="External"/i)
  assert.doesNotMatch(worksheet, /manager-own|advisor review (one|two)/)
  assert.doesNotMatch(worksheet, /family_id|student_person_id|documentGrant|requestKey/i)

  // The exact approved revision is readable by the family and same-org staff;
  // a prior approved ID is stale once a newer review is approved.
  await binary(staffToken, reviewExportPath(approvedReview.id, '.pdf'), 200, 'application/pdf', 'pdf', approvedReview.id)
  await binary(managerToken, reviewExportPath(approvedReview.id, '.xlsx'), 200,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx', approvedReview.id)
  await denied(otherStaffToken, reviewExportPath(approvedReview.id, '.pdf'))
  if (external) await denied(external, reviewExportPath(approvedReview.id, '.pdf'))
  await denied(parent, reviewExportPath(staleReviewId, '.pdf'), 404)
  await denied(parent, reviewExportPath('01920000-0000-7000-8000-000000006249', '.pdf'), 404)

  const downloaded = await binary(parent, materialPath(currentVersionId), 200,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx', currentVersionId)
  assert.deepEqual(downloaded, currentBytes, 'pinned current material bytes must be exact')
  const staffDownloaded = await binary(staffToken, materialPath(currentVersionId), 200,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx', currentVersionId)
  assert.deepEqual(staffDownloaded, currentBytes, 'staff material bytes must be exact')
  await denied(otherStaffToken, materialPath(currentVersionId))
  if (external) await denied(external, materialPath(currentVersionId))

  // The old version is a real uploaded object but is no longer the current
  // version of the pinned document.  It must not become downloadable merely
  // because its digest is present in the database.
  await denied(parent, materialPath(oldVersionId))
  await denied(staffToken, materialPath(oldVersionId))
  await denied(parent, materialPath('01920000-0000-7000-8000-000000006248'))

  assert.equal(typeof verifyRecovery, 'function', 'isolated recovery verifier is required')
  await verifyRecovery({
    project, snapshot, student: publicStudent, approvedReview, currentVersionId, currentBytes,
    staffToken, otherStaffToken, oldSnapshotId, revokedSnapshotId
  })

  // Explicit share revocation fences both export and source material access.
  const revokeResponse = await fetch(snapshotPath(), {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + parent }
  })
  assert.equal(revokeResponse.status, 200)
  assert.equal(revokeResponse.headers.get('cache-control'), 'private, no-store')
  await revokeResponse.arrayBuffer()
  await denied(parent, reviewExportPath(approvedReview.id, '.pdf'))
  await denied(staffToken, reviewExportPath(approvedReview.id, '.xlsx'))
  await denied(parent, materialPath(currentVersionId))
  await denied(staffToken, materialPath(currentVersionId))
  console.log(`PASS PG${version} approved PDF/XLSX delivery, exact pinned material bytes, archive/content privacy, scope, stale-version and revocation fences`)
}
