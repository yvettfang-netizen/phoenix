import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { handleStudentApplicationHub } from '../../../../website/phoenix-nova-website-v5/lib/student-application-hub-bff.ts'

/** Real loopback HTTP from synthetic Core sessions through the website adapter into Canonical. */
export async function exerciseFamilyWeb({ version, uri, parent, external, studentId, fflate }) {
  const sessions = new Map([['fixture-family', parent], ['fixture-other', external]].map(([id, bearer]) => {
    const hash = randomBytes(32).toString('hex')
    return [id, { bearer, hash, created: Date.now(), cookie: randomBytes(24).toString('hex') }]
  }))
  const path = '/api/student-application-hub/'
  const published = new Set()
  const config = {
    origin: '',
    async verifySession(request) {
      const cookie = request.headers.get('cookie')
      for (const [id, session] of sessions) if (cookie === 'family_acceptance=' + session.cookie) return {
        id, username: 'synthetic', token_hash: session.hash, created_at: session.created, valid_until: session.created + 60000
      }
      return null
    },
    async recordAccess(_id, action) { published.add(action) },
  }
  const provider = {
    async resolve({ customerId, sessionHash }) {
      const session = sessions.get(customerId)
      if (!session || session.hash !== sessionHash) return null
      return { token: session.bearer, async assertCurrent() { assert.equal(sessions.get(customerId), session) } }
    }
  }
  const flags = { STUDENT_APPLICATION_HUB_ENABLED: 'true', FAMILY_P1_ENABLED: '1', SERVICE_WORKBENCH_ENABLED: 'true',
    CUSTOMER_CANONICAL_BRIDGE_ENABLED: 'true', STUDENT_APPLICATION_HUB_API_ORIGIN: new URL(uri()).origin }
  const server = createServer(async (incoming, outgoing) => {
    try {
      const method = incoming.method
      const options = { method, headers: incoming.headers }
      if (method !== 'GET' && method !== 'HEAD') {
        options.body = Readable.toWeb(incoming)
        options.duplex = 'half'
      }
      const url = new URL(incoming.url, config.origin)
      const result = await handleStudentApplicationHub(new Request(config.origin + url.pathname + url.search, options),
        flags, 'development', url.pathname.slice(path.length), config, provider)
      outgoing.writeHead(result.status, Object.fromEntries(result.headers))
      outgoing.end(Buffer.from(await result.arrayBuffer()))
    } catch { outgoing.writeHead(500).end() }
  }).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    config.origin = 'http://127.0.0.1:' + server.address().port
    const cookie = name => 'family_acceptance=' + sessions.get(name).cookie
    const familyCookie = cookie('fixture-family')
    const otherCookie = cookie('fixture-other')
    const family = (resource, init) => fetch(config.origin + path + resource, {
      ...init, headers: { Cookie: familyCookie, Origin: config.origin, ...init?.headers }
    })
    const other = resource => fetch(config.origin + path + resource, { headers: { Cookie: otherCookie } })
    const student = 'students/' + studentId(3)
    const json = async (pending, expected) => {
      const response = await pending
      const data = await response.json()
      assert.equal(response.status, expected, data.error?.code)
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
      return data
    }
    assert.ok((await json(family('students'), 200)).some(row => row.studentId === studentId(3)))
    const draft = await json(family(student + '/profile'), 200)
    const saved = await json(family(student + '/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: draft.revision, entryMode: draft.entryMode, sections: draft.sections }) }), 200)
    assert.equal(saved.revision, draft.revision + 1)
    await json(other(student + '/profile'), 403)
    const history = await json(family(student + '/profile/revisions'), 200)
    assert.equal(history.items[0].revision, saved.revision)
    assert.ok(history.items.every((item) => !('sections' in item)))
    await json(other(student + '/profile/revisions'), 403)

    const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    const docx = fflate.zipSync({
      '[Content_Types].xml': fflate.strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      'word/document.xml': fflate.strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>School: Synthetic Family OS</w:t></w:r></w:p></w:body></w:document>'),
      'word/media/synthetic.bin': new Uint8Array(600 * 1024)
    }, { level: 0 })
    const form = new FormData()
    form.set('category', 'SUPPLEMENTAL')
    form.set('file', new File([docx], 'synthetic-family.docx', { type: docxMime }))
    const uploaded = await json(family(student + '/materials', { method: 'POST', body: form,
      headers: { 'Idempotency-Key': 'family-web-synthetic-upload-0001' } }), 201)
    assert.ok(uploaded.sizeBytes > 512 * 1024)
    const material = student + '/materials/' + uploaded.documentId + '/versions/' + uploaded.versionId
    const result = await family(material + '/download')
    assert.equal(result.status, 200)
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), Buffer.from(docx))
    await json(other(material + '/download'), 403)
    await json(family(material, { method: 'DELETE' }), 200)
    await json(family(material + '/download'), 403)
    sessions.delete('fixture-family')
    await json(family(student + '/profile'), 401)
    assert.ok(published.has('CANONICAL_ACCESS_PREPARED') && published.has('CANONICAL_ACCESS_DENIED'))
    console.log(`PASS PG${version} real Family OS website bridge HTTP, session-scoped profile/save, multipart originals, cross-Family scope and withdrawal`)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}
