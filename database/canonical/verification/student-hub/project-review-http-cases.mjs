import assert from 'node:assert/strict'

const reviewContent = (suffix, sourceUrl = 'https://synthetic.example.edu/programs/compass') => ({
  summary: 'Synthetic advisor review ' + suffix,
  items: [{
    title: 'Synthetic programme ' + suffix,
    sourceUrl,
    assessment: 'Synthetic evidence assessment ' + suffix
  }]
})

/**
 * Exercises project review/approval through the HTTP boundary.  The project
 * snapshot fixture provisions the scoped staff identities and approval
 * capability; this case only drives the route and observes the resulting
 * authorization/version behaviour.
 */
export async function exerciseProjectReviews(deps) {
  const {
    version, uri, seed, id, studentId, parent, project, snapshot, student,
    organization, staffAPrincipal, parentPrincipal,
    staffToken, otherStaffToken, managerToken, external, fflate,
    currentVersionId, currentBytes, oldVersionId, oldBytes,
    verifyRecovery, oldSnapshotId, revokedSnapshotId
  } = deps
  assert.equal(typeof project, 'string', 'project id is required')
  assert.equal(typeof snapshot, 'string', 'snapshot id is required')
  assert.equal(typeof staffToken, 'string', 'ordinary staff token is required')
  assert.equal(typeof otherStaffToken, 'string', 'cross-org staff token is required')
  assert.equal(typeof managerToken, 'string', 'approval staff token is required')

  // The fixture is the only trusted capability-provisioning path.  This check
  // prevents a passing test that accidentally relies on an unscoped manager.
  const capability = await seed.query(
    'SELECT count(*)::int AS n FROM service.student_hub_project_approval_assignments a JOIN service.project_assignments p ON p.project_assignment_id=a.assignment_id WHERE p.service_project_id=$1',
    [project])
  assert.equal(capability.rows[0].n, 1)

  const publicStudent = typeof student === 'string' ? student : studentId(student)
  const snapshotPath = uri() + '/' + publicStudent + '/projects/' + project + '/snapshots/' + snapshot
  const reviewPath = suffix => snapshotPath + '/review' + suffix
  const call = async (token, method, suffix = '', body) => {
    const headers = { Authorization: 'Bearer ' + token }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch(reviewPath(suffix), {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    })
    return response
  }
  const read = async (response, expected) => {
    const result = await response
    const body = await result.json()
    assert.equal(result.status, expected,
      'unexpected project review HTTP status: ' + result.status + '/' + (body.error?.code ?? 'success'))
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    return body
  }
  const get = (token, expected = 200) => read(call(token, 'GET'), expected)
  const draft = (token, expectedRevision, content, expected = 201) =>
    read(call(token, 'POST', '', { expectedRevision, content }), expected)
  const approve = (token, reviewId, expectedRevision, expected = 200) =>
    read(call(token, 'POST', '/approve', { reviewId, expectedRevision }), expected)

  // Content validation rejects non-HTTPS source evidence before any review row
  // is written.  This is a synthetic URL only; no external fetch is performed.
  await get(staffToken, 404)
  await get(parent, 404)
  await draft(staffToken, 0, reviewContent('observer'), 403)
  await seed.query(
    "INSERT INTO service.project_assignments(project_assignment_id,service_project_id,principal_id,assignment_role,status,valid_from,assigned_by_principal_id) VALUES($1,$2,$3,'SPECIALIST','ACTIVE',now()-interval '1 hour',$4)",
    [id(6249), project, staffAPrincipal, parentPrincipal])
  await seed.query(
    'INSERT INTO service.student_hub_assignment_org(assignment_id,organization_id) VALUES($1,$2)',
    [id(6249), organization])
  await draft(staffToken, 0, reviewContent('invalid', 'http://not-allowed.example'), 422)
  await draft(staffToken, 0, reviewContent('invalid', 'https://embedded@synthetic.example.edu/programs/compass'), 422)

  const first = await draft(staffToken, 0, reviewContent('one'))
  assert.equal(first.revision, 1)
  assert.equal(first.status, 'REVIEWED')
  assert.deepEqual(first.content, reviewContent('one'))
  assert.equal(first.approvedAt, null)

  // A family can see only an approved review.  Staff can see the live draft,
  // while an otherwise valid assignment from another organization cannot.
  await get(parent, 404)
  const staffDraft = await get(staffToken)
  assert.deepEqual(staffDraft, first)
  const unapprovedExport = await fetch(snapshotPath + '/review/exports/' + first.id + '.pdf', {
    headers: { Authorization: 'Bearer ' + staffToken }
  })
  assert.equal(unapprovedExport.status, 404)
  assert.equal(unapprovedExport.headers.get('cache-control'), 'private, no-store')
  await unapprovedExport.arrayBuffer()
  await get(otherStaffToken, 403)

  // Ordinary advisors cannot approve, even when they authored a valid review.
  await approve(staffToken, first.id, 1, 403)
  await approve(otherStaffToken, first.id, 1, 403)
  const approvedFirst = await approve(managerToken, first.id, 1)
  assert.equal(approvedFirst.status, 'APPROVED')
  assert.equal(approvedFirst.approvedAt !== null, true)
  assert.deepEqual(await approve(managerToken, first.id, 1), approvedFirst)
  assert.deepEqual(await get(parent), approvedFirst)

  // A new draft supersedes the previously approved review for family view.
  const second = await draft(staffToken, 1, reviewContent('two'))
  assert.equal(second.revision, 2)
  await get(parent, 404)
  await get(staffToken)
  // The approval carries the expected immutable revision; stale approval is
  // fenced before the manager can approve the new draft.
  await approve(managerToken, second.id, 1, 409)
  await approve(managerToken, first.id, 2, 409)
  const approvedSecond = await approve(managerToken, second.id, 2)
  assert.equal(approvedSecond.status, 'APPROVED')
  assert.equal(approvedSecond.revision, 2)
  assert.deepEqual(await get(parent), approvedSecond)

  // A separately permitted manager may draft, but must not approve their own
  // content.  A subsequent ordinary-advisor draft provides a fresh revision
  // for the manager's valid approval path.
  const own = await draft(managerToken, 2, reviewContent('manager-own'))
  assert.equal(own.revision, 3)
  await approve(managerToken, own.id, 3, 403)
  // A second manager in the same organization still needs an approval grant.
  await seed.query(
    "INSERT INTO service.project_assignments(project_assignment_id,service_project_id,principal_id,assignment_role,status,valid_from,assigned_by_principal_id) VALUES($1,$2,$3,'PROJECT_MANAGER','ACTIVE',now()-interval '1 hour',$4)",
    [id(6250), project, staffAPrincipal, parentPrincipal])
  await seed.query(
    'INSERT INTO service.student_hub_assignment_org(assignment_id,organization_id) VALUES($1,$2)',
    [id(6250), organization])
  await approve(staffToken, own.id, 3, 403)
  await get(parent, 404)
  const fourth = await draft(staffToken, 3, reviewContent('four'))
  assert.equal(fourth.revision, 4)
  await approve(managerToken, fourth.id, 3, 409)
  const approvedFourth = await approve(managerToken, fourth.id, 4)
  assert.equal(approvedFourth.status, 'APPROVED')
  assert.equal(approvedFourth.revision, 4)
  assert.deepEqual(await get(parent), approvedFourth)
  assert.equal(approvedFourth.snapshotId, snapshot)
  assert.equal(approvedFourth.projectId, project)
  assert.equal(approvedFourth.profileRevision, 2)
  const { exerciseProjectDeliveries } = await import('./project-delivery-http-cases.mjs')
  await exerciseProjectDeliveries({
    version, uri, studentId, parent, external, project, snapshot, student,
    staffToken, otherStaffToken, managerToken, approvedReview: approvedFourth,
    currentVersionId, currentBytes, oldVersionId, oldBytes, fflate, seed,
    verifyRecovery, oldSnapshotId, revokedSnapshotId, staleReviewId: first.id
  })
  const history = await seed.query(
    'SELECT r.revision,a.review_id IS NOT NULL AS approved FROM service.student_hub_project_reviews r LEFT JOIN service.student_hub_project_review_approvals a USING(review_id) WHERE r.snapshot_id=$1 ORDER BY r.revision',
    [snapshot])
  assert.deepEqual(history.rows, [
    { revision: 1, approved: true }, { revision: 2, approved: true },
    { revision: 3, approved: false }, { revision: 4, approved: true }
  ])
  await assert.rejects(seed.query(
    'UPDATE service.student_hub_project_reviews SET content=content WHERE review_id=$1', [first.id]
  ), /EDUCATION_RECORD_APPEND_ONLY/)
  await assert.rejects(seed.query(
    'DELETE FROM service.student_hub_project_review_approvals WHERE review_id=$1', [first.id]
  ), /EDUCATION_RECORD_APPEND_ONLY/)

  // Delivery cases perform the single explicit share revoke and verify that
  // both family and staff review reads remain denied afterward.
  console.log(`PASS PG${version} project review draft/approval scope, immutable revisions, stale/self-approval fencing, family visibility and revocation`)
}
