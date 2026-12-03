import assert from 'node:assert/strict'
import { createHash, createPublicKey, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { createServer as createHttpsServer, request as httpsRequest } from 'node:https'
import { Readable } from 'node:stream'
import { createPrivateStudentHubWeb, privateStudentHubSessionPath } from '../../../../website/phoenix-nova-website-v5/lib/private-student-hub-web.ts'

/** Verified private HTTPS and synthetic Core sessions through the website adapter into real Canonical. */
export async function exerciseFamilyWeb({ version, uri, parent, external, studentId, projectEvidence, fflate, ca, key, cert }) {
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
        id, username: 'synthetic', token_hash: session.hash, created_at: session.created, valid_until: session.created + 300000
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
  assert(projectEvidence?.project && projectEvidence?.student, 'project discovery fixture must be returned by the real PG case')
  let gateway, worker, assets
  const server = createHttpsServer({ key, cert }, async (incoming, outgoing) => {
    try {
      const method = incoming.method
      const options = { method, headers: incoming.headers }
      if (method !== 'GET' && method !== 'HEAD') {
        options.body = Readable.toWeb(incoming)
        options.duplex = 'half'
      }
      const url = new URL(incoming.url, config.origin)
      // Match the hosting platform: built static assets are served before
      // invoking the application Worker.
      const result = worker && url.pathname.startsWith('/_next/static/')
        ? await assets(new Request(url))
        : worker ? await worker.dispatchFetch(url.href, options) : await gateway.fetch(new Request(url, options))
      outgoing.writeHead(result.status, Object.fromEntries(result.headers))
      outgoing.end(Buffer.from(await result.arrayBuffer()))
    } catch { outgoing.writeHead(500).end() }
  }).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    config.origin = 'https://localhost:' + server.address().port
    gateway = createPrivateStudentHubWeb({
      auth: config, customer: provider, hubApiOrigin: new URL(uri()).origin,
    })
    const send = async (resource, init) => {
      const request = new Request(new URL(resource, config.origin), init)
      const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined
      return new Promise((resolve, reject) => {
        const client = httpsRequest(request.url, {
          ca, method: request.method, headers: Object.fromEntries(request.headers), rejectUnauthorized: true,
          lookup(_hostname, options, callback) {
            if (options.all) callback(null, [{ address: '127.0.0.1', family: 4 }])
            else callback(null, '127.0.0.1', 4)
          },
        }, response => resolve(new Response(response.statusCode === 204 ? null : Readable.toWeb(response), {
          status: response.statusCode, headers: response.headers,
        })))
        client.setTimeout(20000, () => client.destroy(new Error('Private Family HTTPS timed out')))
        client.on('error', reject)
        client.end(body)
      })
    }
    const cookie = name => 'family_acceptance=' + sessions.get(name).cookie
    const familyCookie = cookie('fixture-family')
    const otherCookie = cookie('fixture-other')
    const family = (resource, init) => send(path + resource, {
      ...init, headers: { Cookie: familyCookie, Origin: config.origin, ...init?.headers }
    })
    const other = resource => send(path + resource, { headers: { Cookie: otherCookie } })
    const student = 'students/' + studentId(3)
    const json = async (pending, expected) => {
      const response = await pending
      const data = await response.json()
      assert.equal(response.status, expected, data.error?.code)
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
      return data
    }
    assert.equal((await send(privateStudentHubSessionPath, { headers: { Cookie: familyCookie } })).status, 204)
    await json(send(privateStudentHubSessionPath), 401)
    await json(send('/v1/service-workbench/projects', { headers: { Cookie: familyCookie } }), 404)
    const selectedStudent = projectEvidence.student
    const projectsPath = 'students/' + selectedStudent + '/projects'
    const projects = await json(family(projectsPath), 200)
    assert.equal(projects.items.length, 20)
    assert.ok(projects.nextBefore, 'private Family web must preserve the project cursor')
    assert.ok(projects.items.every(item => item.domain === 'EDUCATION' && item.status === 'ACTIVE'))
    assert.ok(projects.items.every(item => !Object.hasOwn(item, 'stage')), 'discovery must not expose Workbench-only fields')
    const olderProjects = await json(family(projectsPath + '/before/' + projects.nextBefore), 200)
    assert.equal(olderProjects.items.length, 1)
    assert.equal(olderProjects.nextBefore, null)
    const discoveredProjects = [...projects.items, ...olderProjects.items]
    assert.equal(new Set(discoveredProjects.map(item => item.id)).size, 21)
    assert.ok(discoveredProjects.some(item => item.id === projectEvidence.project))
    assert.ok(!discoveredProjects.some(item => item.domain === 'HEALTH'))
    assert.ok(!discoveredProjects.some(item => item.id === projectEvidence.mixedProject),
      'private Family web must exclude an Education project with a HEALTH secondary domain')
    await json(other(projectsPath), 403)
    assert.deepEqual(await json(family('students/' + studentId(3) + '/projects'), 200), { items: [], nextBefore: null })
    await json(family(projectsPath, { method: 'POST' }), 405)
    await json(family(projectsPath, { headers: { Origin: 'https://foreign.example.test' } }), 403)
    assert.ok((await json(family('students'), 200)).some(row => row.studentId === selectedStudent))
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
    if (process.env.STUDENT_HUB_TEST_BUILT_WEB === '1') {
      const { createV5Worker } = await import('../../../../website/phoenix-nova-website-v5/tests/worker-fixture.mjs')
      const { exerciseBuiltFamilyWeb } = await import('./family-web-browser-cases.mjs')
      const assetRoot = resolve(fileURLToPath(new URL('../../../../website/phoenix-nova-website-v5/dist/client/', import.meta.url)))
      assets = async request => {
        const target = resolve(assetRoot, '.' + decodeURIComponent(new URL(request.url).pathname))
        if (!target.startsWith(assetRoot + sep)) return new Response(null, { status: 404 })
        try {
          const bytes = await readFile(target)
          const mime = target.endsWith('.js') ? 'text/javascript' : target.endsWith('.css') ? 'text/css' : 'application/octet-stream'
          return new Response(bytes, { headers: { 'Content-Type': mime } })
        } catch { console.log('built_web_asset_missing', new URL(request.url).pathname); return new Response(null, { status: 404 }) }
      }
      worker = createV5Worker({
        STUDENT_HUB_PRIVATE_WEB_ENABLED: 'true', STUDENT_APPLICATION_HUB_ENABLED: 'true',
        STUDENT_HUB_PRIVATE_WEB_ORIGIN: config.origin,
      }, { serviceBindings: {
        ASSETS: assets,
        STUDENT_HUB_PRIVATE_WEB: async request => {
          const method = request.method
          return gateway.fetch(new Request(request.url, { method, headers: request.headers,
            ...(method === 'GET' || method === 'HEAD' ? {} : { body: await request.arrayBuffer() }) }))
        },
      } })
      const certificateSpki = createHash('sha256').update(createPublicKey(key).export({ type: 'spki', format: 'der' })).digest('base64')
      await exerciseBuiltFamilyWeb({ origin: config.origin, familyCookie, otherCookie,
        student: studentId(3), projectEvidence, send, sessions, docx, certificateSpki,
        approveSnapshot: projectEvidence.approveSnapshot, fflate })
    }
    sessions.delete('fixture-family')
    await json(family(student + '/profile'), 401)
    await json(family(projectsPath), 401)
    assert.ok(published.has('CANONICAL_ACCESS_PREPARED') && published.has('CANONICAL_ACCESS_DENIED'))
    console.log(`PASS PG${version} verified private Family HTTPS into Canonical, student-bound Education project discovery, profile/save, multipart originals, cross-Family scope and withdrawal`)
  } finally {
    if (worker) await worker.dispose()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}
