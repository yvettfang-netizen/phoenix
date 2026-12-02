import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const newKey = () => randomBytes(18).toString('hex')

export async function exerciseMaterials(deps) {
  const { version, uri, startHttp, seed, id, studentId, parent, external, adult, status, profile, fflate, PNG } = deps
  for (const [student, actor] of [[2, 1], [3, 1], [6, 6]]) {
    await seed.query("INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES($1,$2,$3,$3,$4,'DOCUMENT_READ','EDUCATION','ACTIVE',now()-interval '1 hour',now()+interval '1 day')",
      [id(1750 + student), id(100), id(actor), id(student)])
  }
  const docx = (school, active = false, lines = []) => Buffer.from(fflate.zipSync({
    '[Content_Types].xml': fflate.strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    'word/document.xml': fflate.strToU8('<w:document><w:body>' + ['School: ' + school, ...lines]
      .map(line => '<w:p><w:r><w:t>' + line + '</w:t></w:r></w:p>').join('') + '</w:body></w:document>'),
    'word/media/synthetic.bin': new Uint8Array(600 * 1024),
    ...(active ? { 'word/vbaProject.bin': new Uint8Array([7]) } : {})
  }, { level: 0 }))
  const initial = docx('Synthetic Alpha')
  const changed = docx('Synthetic Beta', false, ['School: Synthetic Gamma', 'Name: Synthetic Alias'])
  const materials = (token, student, suffix = '', method = 'GET', body, key, json = false) => fetch(
    uri() + '/' + studentId(student) + '/materials' + suffix,
    { method, headers: { Authorization: 'Bearer ' + token, ...(key ? { 'Idempotency-Key': key } : {}),
      ...(json ? { 'Content-Type': 'application/json' } : {}) }, body }
  )
  const upload = (token, student, bytes, key, { doc, revision, category = 'RESUME', name = 'synthetic.docx', mime = docxType, fileExtension } = {}) => {
    const form = new FormData()
    form.set('file', new Blob([new Uint8Array(bytes)], { type: mime }), name)
    form.set('category', category)
    if (revision) form.set('revision', String(revision))
    if (fileExtension) form.set('fileExtension', fileExtension)
    return materials(token, student, doc ? '/' + doc : '', doc && !fileExtension ? 'PUT' : 'POST', form, key)
  }
  const saved = material => '/' + material.documentId + '/versions/' + material.versionId
  const review = (token, student, material, body) => materials(token, student, saved(material) + '/field-review',
    body === undefined ? 'GET' : 'POST', body === undefined ? undefined : JSON.stringify(body), undefined, body !== undefined)
  const plan = (expectedProfileRevision, decisions, expectedReviewId = null) =>
    ({ expectedProfileRevision, expectedReviewId, decisions })
  const apply = (evidenceIndex, acknowledgeConflict = false, targetIndex = 0) =>
    ({ evidenceIndex, action: 'USE_EVIDENCE', acknowledgeConflict, targetIndex })
  const downloaded = async (student, token, material, bytes) => {
    const res = await materials(token, student, saved(material) + '/download')
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'application/octet-stream')
    assert.match(res.headers.get('content-disposition'), /^attachment;/)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes)
  }
  await status(materials(external, 3), 403)
  await status(materials(parent, 2), 403) // capacity changed earlier
  await status(upload(parent, 3, initial, undefined), 400)
  await status(upload(parent, 3, docx('Active', true), newKey()), 415)
  await status(upload(parent, 3, initial, newKey(), { category: 'IDENTITY_PROOF' }), 422)
  await status(upload(parent, 3, initial, newKey(), { name: 'legacy.doc', fileExtension: 'docx' }), 415)
  await status(upload(parent, 3, initial, newKey(), { name: 'opaque.tmp', mime: 'application/octet-stream', fileExtension: 'pdf' }), 415)
  const submit = newKey()
  const one = await status(upload(parent, 3, initial, submit), 201)
  assert.equal(one.revision, 1)
  assert.equal(one.sha256, digest(initial))
  assert.ok(one.sizeBytes > 524288)
  assert.deepEqual(await status(upload(parent, 3, initial, submit), 201), one)
  await status(upload(parent, 3, changed, submit), 409)
  const inspect = await status(materials(parent, 3, saved(one)), 200)
  assert.equal(inspect.inspection.fields[0]?.value, 'Synthetic Alpha')
  assert.equal(inspect.inspection.fields[0]?.location, 'paragraph:1')
  assert.equal(inspect.inspection.status, 'NEEDS_CONFIRMATION')
  const before = await status(review(parent, 3, one), 200)
  assert.equal(before.profileRevision, 1)
  assert.equal(before.sections.education[0].school, 'Synthetic School')
  assert.equal(before.review, null)
  assert.equal(before.candidates[0].location, 'paragraph:1')
  await status(review(parent, 3, one, plan(1, [apply(0)])), 409)
  await status(review(parent, 3, one, plan(1, [{ ...apply(0, true), value: 'Injected' }])), 422)
  assert.equal((await status(profile(parent, 3), 200)).revision, 1)
  const confirmation = await status(review(parent, 3, one, plan(1, [apply(0, true)])), 200)
  assert.equal(confirmation.review.status, 'FAMILY_CONFIRMED')
  assert.equal(confirmation.review.matchesCurrentProfile, true)
  assert.equal(confirmation.review.resultRevision, 2)
  assert.equal(confirmation.review.decisions[0].field, 'institution')
  assert.equal(Object.hasOwn(confirmation.review.decisions[0], 'value'), false)
  await status(review(parent, 3, one, plan(1, [apply(0, true)])), 409)
  const sourcedProfile = await status(profile(parent, 3), 200)
  assert.equal(sourcedProfile.sections.education[0].school, 'Synthetic Alpha')
  assert.equal(sourcedProfile.source, 'MATERIAL_CONFIRMED')
  assert.equal(sourcedProfile.review, 'UNVERIFIED')
  await status(review(external, 3, one), 403)
  await downloaded(3, parent, one, initial)
  await status(materials(adult, 6, saved(one) + '/download'), 403)
  const encrypted = await seed.query('SELECT sealed FROM docs.student_hub_private_objects WHERE version_id=$1', [one.versionId])
  assert.equal(encrypted.rowCount, 1)
  assert.ok(!encrypted.rows[0].sealed.includes(initial.subarray(0, 160)))
  assert.ok(!encrypted.rows[0].sealed.includes(Buffer.from('Synthetic Alpha')))
  const nativeKey = newKey()
  const nativeReplacement = { doc: one.documentId, revision: 1, name: 'opaque.tmp', mime: 'application/octet-stream', fileExtension: 'docx' }
  const two = await status(upload(parent, 3, changed, nativeKey, nativeReplacement), 200)
  assert.equal(one.documentId, two.documentId)
  assert.equal(two.revision, 2)
  assert.deepEqual(await status(upload(parent, 3, changed, nativeKey, nativeReplacement), 200), two)
  await downloaded(3, parent, two, changed)
  await status(materials(parent, 3, saved(one) + '/download'), 403)
  await status(review(parent, 3, one, plan(2, [apply(0, true)], confirmation.review.id)), 403)
  const current = await status(review(parent, 3, two), 200)
  assert.equal(current.review, null)
  const alternatives = current.candidates.filter(field => field.field === 'institution')
  assert.equal(alternatives.length, 2)
  assert.ok(alternatives.every(field => field.conflictingEvidence))
  const identity = current.candidates.find(field => field.field === 'name')
  assert.equal(identity.target, null)
  await status(review(parent, 3, two, plan(2, [apply(alternatives[0].evidenceIndex, true), apply(identity.evidenceIndex, true)])), 422)
  const familyReview = await status(review(parent, 3, two, plan(2, [
    { evidenceIndex: alternatives[0].evidenceIndex, action: 'KEEP_CURRENT' },
    { evidenceIndex: identity.evidenceIndex, action: 'NEEDS_HUMAN_REVIEW' }
  ])), 200)
  assert.equal(familyReview.review.status, 'MANUAL_REVIEW_REQUESTED')
  assert.equal(familyReview.profileRevision, 2)
  assert.equal(familyReview.sections.education[0].school, 'Synthetic Alpha')
  await status(review(parent, 3, two, plan(2, [
    { evidenceIndex: alternatives[1].evidenceIndex, action: 'KEEP_CURRENT' },
    { evidenceIndex: identity.evidenceIndex, action: 'NEEDS_HUMAN_REVIEW' }
  ])), 409)
  const image = PNG.sync.write(new PNG({ width: 1, height: 1 }))
  const scan = await status(upload(parent, 3, image, newKey(), { category: 'TRANSCRIPT', name: 'synthetic.png', mime: 'image/png' }), 201)
  const scanState = await status(review(parent, 3, scan), 200)
  assert.deepEqual(scanState.candidates, [])
  const manual = await status(review(parent, 3, scan, plan(2, [])), 200)
  assert.equal(manual.review.status, 'MANUAL_REVIEW_REQUESTED')
  assert.equal(manual.profileRevision, 2)
  await status(materials(parent, 3, saved(scan), 'DELETE'), 200)
  await status(review(parent, 3, scan), 403)
  await assert.rejects(seed.query('UPDATE education.student_hub_material_reviews SET decisions=decisions'),
    { code: 'P0001', message: 'EDUCATION_RECORD_APPEND_ONLY' })
  assert.equal((await seed.query('SELECT count(*)::int n FROM education.student_hub_material_reviews')).rows[0].n, 3)
  console.log(`PASS PG${version} field decisions, source-bound revision, conflict fencing, scan manual review and immutable decision audit`)
  await status(materials(parent, 3, saved(one), 'DELETE'), 403)
  await status(upload(parent, 3, changed, newKey(), { doc: one.documentId, revision: 1 }), 409)
  await status(upload(parent, 3, initial, submit), 409)
  const obsolete = await status(upload(parent, 3, initial, newKey(), { category: 'SUPPLEMENTAL' }), 201)
  await status(materials(parent, 3, saved(obsolete), 'DELETE'), 200)
  await status(materials(parent, 3, saved(obsolete) + '/download'), 403)
  const revoked = await status(upload(adult, 6, initial, newKey()), 201)
  const removedAfterRevocation = await status(upload(adult, 6, initial, newKey(), { category: 'SUPPLEMENTAL' }), 201)
  await seed.query("UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id=$1", [id(1756)])
  await status(materials(adult, 6, saved(revoked) + '/download'), 403)
  await status(materials(parent, 6, saved(removedAfterRevocation), 'DELETE'), 403)
  await status(materials(adult, 6, saved(removedAfterRevocation), 'DELETE'), 200)
  assert.equal((await seed.query('SELECT withdrawn_at IS NOT NULL AS withdrawn FROM docs.documents WHERE document_id=$1',
    [removedAfterRevocation.documentId])).rows[0].withdrawn, true)
  assert.equal((await status(profile(adult, 6), 200)).revision, 1)
  const listed = await status(materials(parent, 3), 200)
  assert.deepEqual(listed.map(row => row.versionId), [two.versionId])
  assert.equal((await seed.query('SELECT count(*)::int AS n FROM docs.student_hub_private_objects')).rows[0].n, 6)
  assert.equal((await seed.query('SELECT count(*)::int AS n FROM docs.documents')).rows[0].n, 5)
  console.log(`PASS PG${version} encrypted original and extraction, real multipart above 512 KiB, native POST replacement, idempotency, withdrawal and scope`)

  // A bad runtime key must fail closed; rebuilding the HTTP server with the correct
  // key still sees the persisted rows and originals.
  await startHttp(undefined, randomBytes(32))
  await status(materials(parent, 3, saved(two) + '/download'), 503)
  await startHttp()
  await downloaded(3, parent, two, changed)
  const applicationHistory = () => status(fetch(uri() + '/' + studentId(3) + '/applications', {
    headers: { Authorization: 'Bearer ' + parent }
  }), 200)
  const sourceApplications = await applicationHistory()
  assert.equal(sourceApplications.items[0].program, 'Synthetic archive programme')
  const restored = await restoreEncryptedBackup(deps)
  await startHttp(restored)
  assert.equal((await status(profile(parent, 3), 200)).revision, 2)
  assert.deepEqual(await applicationHistory(), sourceApplications)
  assert.deepEqual((await status(review(parent, 3, two), 200)).review, familyReview.review)
  await status(review(parent, 3, one), 403)
  const restoredList = await status(materials(parent, 3), 200)
  assert.deepEqual(restoredList, listed)
  await downloaded(3, parent, two, changed)
  await status(materials(parent, 3, saved(one) + '/download'), 403)
  await status(materials(parent, 3, saved(obsolete) + '/download'), 403)
  await status(materials(adult, 6, saved(revoked) + '/download'), 403)
  await status(materials(external, 3, saved(two) + '/download'), 403)
  console.log(`PASS PG${version} encrypted backup and clean database restore, profile/material digest and access state retained`)
}

export async function restoreEncryptedBackup({ db, bootstrap, work, seed, schemaFor }, includeProjects = false) {
  assert.match(db, /^phoenix_student_hub_test_[a-f0-9]{12}$/)
  const restored = db + (includeProjects ? '_project_restore' : '_restore')
  // A scoped, ordered logical backup of the Hub data and its Canonical references.
  // No session contexts, pending tickets, environment secrets or storage keys are exported separately.
  const tables = [
    'core.families', 'core.people', 'auth.principals', 'core.family_memberships', 'core.student_profiles',
    'integration.public_ids', 'core.civil_capacity_history', 'core.guardian_authorities', 'consent.grants',
    'education.institution', 'education.program', 'education.applications', 'education.application_status_events',
    'education.student_hub_profile_revisions', 'docs.documents', 'docs.document_versions', 'docs.student_hub_private_objects',
    'education.student_hub_material_reviews',
    ...(includeProjects ? [
      'core.organizations', 'crm.clients', 'service.projects', 'service.project_parties',
      'service.project_subjects', 'service.project_domains', 'service.project_assignments', 'casework.cases', 'casework.advisor_assignments',
      'service.student_hub_assignment_org', 'service.student_hub_project_snapshots',
      'service.student_hub_project_snapshot_materials', 'service.student_hub_project_snapshot_revocations',
      'service.student_hub_project_approval_assignments', 'service.student_hub_project_reviews',
      'service.student_hub_project_review_approvals', 'service.student_hub_project_material_requirements',
      'service.student_hub_project_material_reviews', 'service.student_hub_project_profile_reviews'
    ] : [])
  ]
  const connection = await seed.connect()
  const contents = []
  try {
    await connection.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    for (const table of tables) {
      const { rows } = await connection.query(`SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb)::text AS data FROM ${table} t`)
      contents.push(rows[0].data)
    }
    await connection.query('COMMIT')
  } catch (error) {
    await connection.query('ROLLBACK')
    throw error
  } finally {
    connection.release()
  }
  const dump = Buffer.from(JSON.stringify({ version: 1, tables, contents }))
  const backupKey = randomBytes(32)
  const nonce = randomBytes(12)
  const enc = createCipheriv('aes-256-gcm', backupKey, nonce)
  enc.setAAD(Buffer.from('student-hub/synthetic-recovery/v1'))
  const ciphertext = Buffer.concat([enc.update(dump), enc.final()])
  const checksum = digest(dump)
  dump.fill(0)
  const backupPath = path.join(work, includeProjects ? 'student-hub-projects.dump.aes' : 'student-hub.dump.aes')
  writeFileSync(backupPath, Buffer.concat([nonce, enc.getAuthTag(), ciphertext]), { mode: 0o600 })
  const open = archive => {
    const dec = createDecipheriv('aes-256-gcm', backupKey, archive.subarray(0, 12))
    dec.setAAD(Buffer.from('student-hub/synthetic-recovery/v1'))
    dec.setAuthTag(archive.subarray(12, 28))
    return Buffer.concat([dec.update(archive.subarray(28)), dec.final()])
  }
  const archive = readFileSync(backupPath)
  const tampered = Buffer.from(archive)
  tampered[tampered.length - 1] ^= 1
  assert.throws(() => open(tampered))
  const recovery = open(archive)
  assert.equal(digest(recovery), checksum)
  await bootstrap.query(`CREATE DATABASE "${restored}" TEMPLATE template0`)
  const target = await schemaFor(restored)
  await bootstrap.query(`REVOKE ALL ON DATABASE "${restored}" FROM PUBLIC; GRANT CONNECT ON DATABASE "${restored}" TO hub_app,hub_binder`)
  const restore = await target.connect()
  try {
    const data = JSON.parse(recovery.toString('utf8'))
    assert.equal(data.version, 1)
    assert.deepEqual(data.tables, tables)
    assert.equal(data.contents.length, tables.length)
    await restore.query('BEGIN')
    // The archive already contains the original status events. Prevent the
    // insert audit trigger from regenerating them during this isolated restore.
    await restore.query('ALTER TABLE education.applications DISABLE TRIGGER audit_application_status')
    for (const [i, table] of tables.entries()) {
      const includeEventIds = table === 'education.application_status_events' ? ' OVERRIDING SYSTEM VALUE' : ''
      const inserted = await restore.query(`INSERT INTO ${table}${includeEventIds} SELECT * FROM jsonb_populate_recordset(NULL::${table},$1::jsonb)`,
        [data.contents[i]])
      assert.equal(inserted.rowCount, JSON.parse(data.contents[i]).length)
    }
    await restore.query('ALTER TABLE education.applications ENABLE TRIGGER audit_application_status')
    await restore.query(`SELECT setval(pg_get_serial_sequence('education.application_status_events','event_id'),
      coalesce(max(event_id),1),count(*)>0) FROM education.application_status_events`)
    await restore.query('COMMIT')
  } catch (error) {
    await restore.query('ROLLBACK')
    throw error
  } finally {
    restore.release()
    recovery.fill(0)
    backupKey.fill(0)
  }
  const ephemeral = await target.query('SELECT (SELECT count(*) FROM auth.session_contexts) + (SELECT count(*) FROM auth.context_exchange_tickets) AS n')
  assert.equal(ephemeral.rows[0].n, '0')
  return restored
}
