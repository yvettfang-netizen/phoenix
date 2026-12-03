import assert from 'node:assert/strict'
import { restoreEncryptedBackup } from './material-http-cases.mjs'

export function createProjectRecoveryVerifier(recovery, { version, uri, startHttp, parent, external, fflate }) {
  return async ({ project, snapshot, student, approvedReview, currentVersionId, currentBytes,
    staffToken, otherStaffToken, oldSnapshotId, revokedSnapshotId }) => {
    assert.ok(snapshot && oldSnapshotId && revokedSnapshotId && new Set([snapshot, oldSnapshotId, revokedSnapshotId]).size === 3)
    const snapshotPath = id => uri() + '/' + student + '/projects/' + project + '/snapshots/' + id
    const fetchAs = (token, id, path = '') => fetch(snapshotPath(id) + path, { headers: { Authorization: 'Bearer ' + token } })
    const readProjectPages = async () => {
      const readPage = async (suffix = '') => {
        const response = await fetch(uri() + '/' + student + '/projects' + suffix, { headers: { Authorization: 'Bearer ' + parent } })
        assert.equal(response.status, 200)
        return response.json()
      }
      const first = await readPage()
      assert.equal(first.items.length, 20)
      assert.ok(first.nextBefore)
      const second = await readPage('/before/' + first.nextBefore)
      assert.deepEqual(second.items.map(item => item.id), [project])
      assert.equal(second.nextBefore, null)
      return [first, second]
    }
    const history = '/review/exports/' + approvedReview.id
    const readSheet = async () => {
      const response = await fetchAs(parent, snapshot, history + '.xlsx')
      assert.equal(response.status, 200)
      const archive = fflate.unzipSync(new Uint8Array(await response.arrayBuffer()))
      return Buffer.from(archive['xl/worksheets/sheet1.xml']).toString('utf8')
    }
    const source = await fetchAs(parent, snapshot)
    assert.equal(source.status, 200)
    const sourceSnapshot = await source.json()
    const decisionPath = '/materials/' + currentVersionId + '/review'
    const sourceDecisionResponse = await fetchAs(parent, snapshot, decisionPath)
    assert.equal(sourceDecisionResponse.status, 200)
    const sourceDecision = await sourceDecisionResponse.json()
    assert.equal(sourceDecision.status, 'CHANGES_REQUESTED')
    const sourceProfileReviewResponse = await fetchAs(parent, snapshot, '/profile-review')
    assert.equal(sourceProfileReviewResponse.status, 200)
    const sourceProfileReview = await sourceProfileReviewResponse.json()
    assert.equal(sourceProfileReview.profileRevision, sourceSnapshot.profileRevision)
    assert.ok(sourceProfileReview.decisions.some(item => item.status === 'VERIFIED' && item.evidenceVersionId))
    assert.ok(sourceProfileReview.decisions.some(item => item.status === 'CHANGES_REQUESTED' && item.note))
    const sourceSheet = await readSheet()
    assert.ok(sourceSheet.includes(approvedReview.id))
    const sourceProjects = await readProjectPages()
    const backup = await restoreEncryptedBackup(recovery, true)
    await startHttp(backup)
    try {
      const restored = await fetchAs(parent, snapshot)
      assert.equal(restored.status, 200)
      assert.deepEqual(await restored.json(), sourceSnapshot)
      assert.deepEqual(await readProjectPages(), sourceProjects)
      const review = await fetchAs(staffToken, snapshot, '/review')
      assert.equal(review.status, 200)
      assert.deepEqual(await review.json(), approvedReview)
      assert.equal(await readSheet(), sourceSheet)
      const decision = await fetchAs(parent, snapshot, decisionPath)
      assert.equal(decision.status, 200)
      assert.deepEqual(await decision.json(), sourceDecision)
      const profileReview = await fetchAs(parent, snapshot, '/profile-review')
      assert.equal(profileReview.status, 200)
      assert.deepEqual(await profileReview.json(), sourceProfileReview)

      const download = '/materials/' + currentVersionId + '/download'
      const original = await fetchAs(staffToken, snapshot, download)
      assert.equal(original.status, 200)
      assert.deepEqual(Buffer.from(await original.arrayBuffer()), currentBytes)

      for (const [token, id, path] of [
        [otherStaffToken, snapshot, history + '.xlsx'], [external, snapshot, download],
        [parent, oldSnapshotId, ''], [parent, revokedSnapshotId, ''], [external, snapshot, decisionPath],
        [external, snapshot, '/profile-review'], [otherStaffToken, snapshot, '/profile-review']
      ]) {
        const denied = await fetchAs(token, id, path)
        assert.equal(denied.status, 403)
        await denied.arrayBuffer()
      }
      console.log(`PASS PG${version} clean encrypted project recovery preserved approved report, original bytes, pinned decisions, discovery pages and mixed Health exclusion`)
    } finally {
      await startHttp()
    }
  }
}
