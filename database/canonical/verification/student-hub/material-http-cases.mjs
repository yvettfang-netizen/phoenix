import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const newKey = () => randomBytes(18).toString('hex')

export async function exerciseMaterials(deps) {
  const { version, uri, startHttp, seed, id, studentId, parent, external, adult, status, profile, fflate } = deps
  for (const [student, actor] of [[2, 1], [3, 1], [6, 6]]) {
    await seed.query("INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES($1,$2,$3,$3,$4,'DOCUMENT_READ','EDUCATION','ACTIVE',now()-interval '1 hour',now()+interval '1 day')",
      [id(1750 + student), id(100), id(actor), id(student)])
  }
  const docx = (school, active = false) => Buffer.from(fflate.zipSync({
    '[Content_Types].xml': fflate.strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    'word/document.xml': fflate.strToU8(`<w:document><w:body><w:p><w:r><w:t>School: ${school}</w:t></w:r></w:p></w:body></w:document>`),
    'word/media/synthetic.bin': new Uint8Array(600 * 1024),
    ...(active ? { 'word/vbaProject.bin': new Uint8Array([7]) } : {})
  }, { level: 0 }))
  const initial = docx('Synthetic Alpha')
  const changed = docx('Synthetic Beta')
  const materials = (token, student, suffix = '', method = 'GET', body, key) => fetch(
    uri() + '/' + studentId(student) + '/materials' + suffix,
    { method, headers: { Authorization: 'Bearer ' + token, ...(key ? { 'Idempotency-Key': key } : {}) }, body }
  )
  const upload = (token, student, bytes, key, { doc, revision, category = 'RESUME', name = 'synthetic.docx' } = {}) => {
    const form = new FormData()
    form.set('file', new Blob([new Uint8Array(bytes)], { type: docxType }), name)
    form.set('category', category)
    if (revision) form.set('revision', String(revision))
    return materials(token, student, doc ? '/' + doc : '', doc ? 'PUT' : 'POST', form, key)
  }
  const saved = material => '/' + material.documentId + '/versions/' + material.versionId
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
  await downloaded(3, parent, one, initial)
  await status(materials(adult, 6, saved(one) + '/download'), 403)
  const encrypted = await seed.query('SELECT sealed FROM docs.student_hub_private_objects WHERE version_id=$1', [one.versionId])
  assert.equal(encrypted.rowCount, 1)
  assert.ok(!encrypted.rows[0].sealed.includes(initial.subarray(0, 160)))
  assert.ok(!encrypted.rows[0].sealed.includes(Buffer.from('Synthetic Alpha')))
  const two = await status(upload(parent, 3, changed, newKey(), { doc: one.documentId, revision: 1 }), 200)
  assert.equal(one.documentId, two.documentId)
  assert.equal(two.revision, 2)
  await status(materials(parent, 3, saved(one) + '/download'), 403)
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
  assert.equal((await seed.query('SELECT count(*)::int AS n FROM docs.student_hub_private_objects')).rows[0].n, 5)
  assert.equal((await seed.query('SELECT count(*)::int AS n FROM docs.documents')).rows[0].n, 4)
  console.log(`PASS PG${version} encrypted original and extraction, real multipart above 512 KiB, idempotency, replacement, withdrawal and scope`)

  // A bad runtime key must fail closed; rebuilding the HTTP server with the correct
  // key still sees the persisted rows and originals.
  await startHttp(undefined, randomBytes(32))
  await status(materials(parent, 3, saved(two) + '/download'), 503)
  await startHttp()
  await downloaded(3, parent, two, changed)
  const restored = await restoreEncryptedBackup(deps)
  await startHttp(restored)
  assert.equal((await status(profile(parent, 3), 200)).revision, 1)
  const restoredList = await status(materials(parent, 3), 200)
  assert.deepEqual(restoredList, listed)
  await downloaded(3, parent, two, changed)
  await status(materials(parent, 3, saved(one) + '/download'), 403)
  await status(materials(parent, 3, saved(obsolete) + '/download'), 403)
  await status(materials(adult, 6, saved(revoked) + '/download'), 403)
  await status(materials(external, 3, saved(two) + '/download'), 403)
  console.log(`PASS PG${version} encrypted backup and clean database restore, profile/material digest and access state retained`)
}

async function restoreEncryptedBackup({ db, bootstrap, work, seed, schemaFor }) {
  assert.match(db, /^phoenix_student_hub_test_[a-f0-9]{12}$/)
  const restored = db + '_restore'
  // A scoped, ordered logical backup of the Hub data and its Canonical references.
  // No session contexts, pending tickets, environment secrets or storage keys are exported separately.
  const tables = [
    'core.families', 'core.people', 'auth.principals', 'core.family_memberships', 'core.student_profiles',
    'integration.public_ids', 'core.civil_capacity_history', 'core.guardian_authorities', 'consent.grants',
    'education.student_hub_profile_revisions', 'docs.documents', 'docs.document_versions', 'docs.student_hub_private_objects'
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
  const backupPath = path.join(work, 'student-hub.dump.aes')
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
    for (const [i, table] of tables.entries()) {
      const inserted = await restore.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table},$1::jsonb)`,
        [data.contents[i]])
      assert.equal(inserted.rowCount, JSON.parse(data.contents[i]).length)
    }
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
