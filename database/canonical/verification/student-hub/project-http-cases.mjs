import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createStaffSessionAuthenticator } from '../../forward-candidates/website-consultation/staff-session.mjs'
import { createWebsiteConsultationStaffHandler } from '../../forward-candidates/website-consultation/staff-http.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// Project/share verification is deliberately kept separate from profile and
// material cases.  The fixture creates one synthetic student/project family,
// then exercises the HTTP boundary using the same source of truth as the
// runtime.  It does not use the FileStore or insert snapshot rows directly.
export async function exerciseProjectSnapshots(deps) {
  const {
    version, uri, seed, id, studentId, parent, external, status, profile, fflate,
    addStaffToken, verifyRecovery, verifyFamilyWeb, nextRateLimitWindow
  } = deps
  assert.equal(typeof addStaffToken, 'function', 'staff resolver must be provided by the fixture')
  assert.equal(typeof profile, 'function', 'profile HTTP helper must be provided by the fixture')
  const { rows: [{ workbenchCustomerList }] } = await seed.query(
    "SELECT to_regprocedure('service.workbench_customer_list()') IS NOT NULL AS \"workbenchCustomerList\"")
  assert.equal(workbenchCustomerList, false,
    'project discovery must not depend on the prohibited Workbench candidate functions')

  const family = id(100)
  const parentPerson = id(1)
  const parentPrincipal = id(201)
  const student = 60
  const studentPerson = id(student)
  const staffA = 8
  const staffB = 9
  const staffC = 10
  const staffAPerson = id(staffA)
  const staffBPerson = id(staffB)
  const staffCPerson = id(staffC)
  const staffAPrincipal = id(200 + staffA)
  const staffBPrincipal = id(200 + staffB)
  const staffCPrincipal = id(200 + staffC)

  // IDs are in a range not used by profile/material fixtures.  They are
  // deterministic so a failure can be investigated without exposing secrets.
  const organization = id(6000)
  const otherOrganization = id(6001)
  const client = id(6010)
  const project = id(6020)
  const healthProject = id(6021)
  const mixedProject = id(6022)
  const party = id(6030)
  const healthParty = id(6031)
  const mixedParty = id(6032)
  const subject = id(6040)
  const healthSubject = id(6041)
  const mixedSubject = id(6042)
  const mixedDomain = id(6043)
  const assignmentA = id(6050)
  const assignmentB = id(6051)
  const healthAssignment = id(6052)
  const assignmentC = id(6053)
  const caseId = id(6060)
  const otherFamilyCase = id(6061)
  const caseAssignmentA = id(6070)
  const caseAssignmentB = id(6071)
  const caseAssignmentC = id(6072)
  const educationGrant = id(6080)
  const documentGrant = id(6081)
  const staffAEducationGrant = id(6082)
  const staffADocumentGrant = id(6083)
  const staffBEducationGrant = id(6084)
  const staffBDocumentGrant = id(6085)
  const studentGrant = id(6086)
  const staffCEducationGrant = id(6087)
  const staffCDocumentGrant = id(6088)
  const guardian = id(6090)
  const capacity = id(6091)
  const principalStudent = id(260)

  const now = "now() - interval '1 hour'"
  const future = "now() + interval '1 day'"

  // The Hub source fixture owns the test cluster and is the only code allowed
  // to write its synthetic rows.  All inserts are scoped to this case and use
  // the migrator connection; HTTP still has only execute-only privileges.
  const fixture = await seed.connect()
  try {
    // Keep every fixture insert on one checked-out connection. Pool-level
    // queries are allowed to hop connections and would not share BEGIN.
    const seed = fixture
    await seed.query('BEGIN')
    await seed.query(
      "INSERT INTO core.people(person_id,display_name) VALUES($1,'Synthetic Snapshot Student') ON CONFLICT DO NOTHING",
      [studentPerson])
    await seed.query(
      "INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES($1,$2,'FAMILY','ACTIVE') ON CONFLICT DO NOTHING",
      [principalStudent, studentPerson])
    await seed.query(
      'INSERT INTO core.family_memberships(membership_id,family_id,person_id,membership_role,valid_from) VALUES($1,$2,$3,\'MEMBER\',now()-interval \'1 day\') ON CONFLICT DO NOTHING',
      [id(6100), family, studentPerson])
    await seed.query(
      'INSERT INTO core.student_profiles(person_id) VALUES($1) ON CONFLICT DO NOTHING',
      [studentPerson])
    await seed.query(
      "INSERT INTO integration.public_ids(entity_kind,public_id,canonical_id) VALUES('STUDENT_PROFILE',$1,$2) ON CONFLICT DO NOTHING",
      [studentId(student), studentPerson])
    await seed.query(
      "INSERT INTO core.civil_capacity_history(capacity_record_id,person_id,capacity_status,evidence_ref,verified_by_principal_id) VALUES($1,$2,'MINOR_VERIFIED','synthetic://project-snapshot',$3) ON CONFLICT DO NOTHING",
      [capacity, studentPerson, parentPrincipal])
    await seed.query(
      "INSERT INTO core.guardian_authorities(authority_id,family_id,guardian_person_id,subject_person_id,evidence_level,scope,valid_from,valid_until) VALUES($1,$2,$3,$4,'VERIFIED','EDUCATION',now()-interval '1 day',now()+interval '1 day') ON CONFLICT DO NOTHING",
      [guardian, family, parentPerson, studentPerson])

    for (const [person, principal, name] of [
      [staffAPerson, staffAPrincipal, 'Synthetic Education Advisor A'],
      [staffBPerson, staffBPrincipal, 'Synthetic Cross Organization Advisor'],
      [staffCPerson, staffCPrincipal, 'Synthetic Project Manager']
    ]) {
      await seed.query(
        'INSERT INTO core.people(person_id,display_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [person, name])
      await seed.query(
        "INSERT INTO auth.principals(principal_id,person_id,principal_kind,status) VALUES($1,$2,'ADVISOR','ACTIVE') ON CONFLICT (principal_id) DO UPDATE SET person_id=EXCLUDED.person_id,principal_kind='ADVISOR',status='ACTIVE'",
        [principal, person])
    }
    // Family authorizer grant and per-advisor grants are deliberately distinct.
    // Staff access must not inherit the family actor's Consent row.
    for (const [consent, grantor, grantee, purpose] of [
      [educationGrant, parentPerson, parentPerson, 'EDUCATION_CASE'],
      [documentGrant, parentPerson, parentPerson, 'DOCUMENT_READ'],
      [staffAEducationGrant, parentPerson, staffAPerson, 'EDUCATION_CASE'],
      [staffADocumentGrant, parentPerson, staffAPerson, 'DOCUMENT_READ'],
      [staffBEducationGrant, parentPerson, staffBPerson, 'EDUCATION_CASE'],
      [staffBDocumentGrant, parentPerson, staffBPerson, 'DOCUMENT_READ'],
      [staffCEducationGrant, parentPerson, staffCPerson, 'EDUCATION_CASE'],
      [staffCDocumentGrant, parentPerson, staffCPerson, 'DOCUMENT_READ'],
      // Student consent is not used by this case, but keeps the synthetic
      // subject's independent grant path explicit for later probes.
      [studentGrant, studentPerson, studentPerson, 'EDUCATION_CASE']
    ]) {
      await seed.query(
        "INSERT INTO consent.grants(consent_id,family_id,grantor_person_id,grantee_person_id,subject_person_id,purpose,data_class,status,granted_at,expires_at) VALUES($1,$2,$3,$4,$5,$6,'EDUCATION','ACTIVE',now()-interval '1 hour',now()+interval '1 day') ON CONFLICT DO NOTHING",
        [consent, family, grantor, grantee, studentPerson, purpose])
    }

    await seed.query(
      "INSERT INTO core.organizations(organization_id,legal_name,display_name,organization_type,country_code,registration_reference_digest,created_by_principal_id,updated_by_principal_id) VALUES($1,'Synthetic Education Organization','Synthetic Education Organization','SERVICE_PROVIDER','HK',repeat('a',64),$2,$2) ON CONFLICT DO NOTHING",
      [organization, parentPrincipal])
    await seed.query(
      "INSERT INTO core.organizations(organization_id,legal_name,display_name,organization_type,country_code,registration_reference_digest,created_by_principal_id,updated_by_principal_id) VALUES($1,'Synthetic Other Organization','Synthetic Other Organization','SERVICE_PROVIDER','HK',repeat('b',64),$2,$2) ON CONFLICT DO NOTHING",
      [otherOrganization, parentPrincipal])
    await seed.query(
      "INSERT INTO crm.clients(client_id,family_id,client_code,lifecycle_status,relationship_started_at,created_by_principal_id,updated_by_principal_id) VALUES($1,$2,'SYNTHETIC_HUB_60','ACTIVE',now()-interval '1 day',$3,$3) ON CONFLICT DO NOTHING",
      [client, family, parentPrincipal])
    await seed.query(
      "INSERT INTO service.projects(service_project_id,client_id,family_id,project_code,project_name,project_status,primary_domain,start_at,created_by_principal_id,updated_by_principal_id) VALUES($1,$2,$3,'SYNTHETIC_HUB_EDU','Synthetic education project','ACTIVE','EDUCATION',now()-interval '1 day',$4,$4) ON CONFLICT DO NOTHING",
      [project, client, family, parentPrincipal])
    await seed.query(
      "INSERT INTO service.projects(service_project_id,client_id,family_id,project_code,project_name,project_status,primary_domain,start_at,created_by_principal_id,updated_by_principal_id) VALUES($1,$2,$3,'SYNTHETIC_HUB_HEALTH','Synthetic health project','ACTIVE','HEALTH',now()-interval '1 day',$4,$4) ON CONFLICT DO NOTHING",
      [healthProject, client, family, parentPrincipal])
    await seed.query(
      "INSERT INTO service.projects(service_project_id,client_id,family_id,project_code,project_name,project_status,primary_domain,start_at,created_by_principal_id,updated_by_principal_id) VALUES($1,$2,$3,'SYNTHETIC_HUB_MIXED','Synthetic mixed-domain education project','ACTIVE','EDUCATION',now()-interval '1 day',$4,$4) ON CONFLICT DO NOTHING",
      [mixedProject, client, family, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_parties(project_party_id,service_project_id,party_role,organization_id,valid_from,status,created_by_principal_id) VALUES($1,$2,'CONTRACTING_PARTY',$3,now()-interval '1 hour','ACTIVE',$4) ON CONFLICT DO NOTHING",
      [party, project, organization, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_parties(project_party_id,service_project_id,party_role,organization_id,valid_from,status,created_by_principal_id) VALUES($1,$2,'CONTRACTING_PARTY',$3,now()-interval '1 hour','ACTIVE',$4) ON CONFLICT DO NOTHING",
      [healthParty, healthProject, organization, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_parties(project_party_id,service_project_id,party_role,organization_id,valid_from,status,created_by_principal_id) VALUES($1,$2,'CONTRACTING_PARTY',$3,now()-interval '1 hour','ACTIVE',$4) ON CONFLICT DO NOTHING",
      [mixedParty, mixedProject, organization, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_subjects(project_subject_id,service_project_id,family_id,subject_person_id,subject_role,data_scope,access_status,status,valid_from,created_by_principal_id) VALUES($1,$2,$3,$4,'SERVICE_RECIPIENT','EDUCATION','REFERENCE_ONLY','ACTIVE',now()-interval '1 hour',$5) ON CONFLICT DO NOTHING",
      [subject, project, family, studentPerson, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_subjects(project_subject_id,service_project_id,family_id,subject_person_id,subject_role,data_scope,access_status,status,valid_from,created_by_principal_id) VALUES($1,$2,$3,$4,'SERVICE_RECIPIENT','HEALTH','REFERENCE_ONLY','ACTIVE',now()-interval '1 hour',$5) ON CONFLICT DO NOTHING",
      [healthSubject, healthProject, family, studentPerson, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_subjects(project_subject_id,service_project_id,family_id,subject_person_id,subject_role,data_scope,access_status,status,valid_from,created_by_principal_id) VALUES($1,$2,$3,$4,'SERVICE_RECIPIENT','EDUCATION','REFERENCE_ONLY','ACTIVE',now()-interval '1 hour',$5) ON CONFLICT DO NOTHING",
      [mixedSubject, mixedProject, family, studentPerson, parentPrincipal])
    await seed.query(
      "INSERT INTO service.project_domains(project_domain_id,service_project_id,business_domain,created_by_principal_id) VALUES($1,$2,'HEALTH',$3) ON CONFLICT DO NOTHING",
      [mixedDomain, mixedProject, parentPrincipal])
    // Keep a real page boundary in the discovery fixture.  These are all
    // active Education projects for the selected student, but have no staff
    // assignments or snapshots.  The discovery contract must still return
    // them because it is project-scoped, not Workbench-share scoped.
    for (let ordinal = 1; ordinal <= 20; ordinal++) {
      const pageProject = id(7000 + ordinal)
      const pageParty = id(7100 + ordinal)
      const pageSubject = id(7200 + ordinal)
      const code = 'SYNTHETIC_HUB_PAGE_' + String(ordinal).padStart(2, '0')
      await seed.query(
        "INSERT INTO service.projects(service_project_id,client_id,family_id,project_code,project_name,project_status,primary_domain,start_at,created_by_principal_id,updated_by_principal_id) VALUES($1,$2,$3,$4,$5,'ACTIVE','EDUCATION',now()-interval '1 day',$6,$6) ON CONFLICT DO NOTHING",
        [pageProject, client, family, code, 'Synthetic education page project ' + ordinal, parentPrincipal])
      await seed.query(
        "INSERT INTO service.project_parties(project_party_id,service_project_id,party_role,organization_id,valid_from,status,created_by_principal_id) VALUES($1,$2,'CONTRACTING_PARTY',$3,now()-interval '1 hour','ACTIVE',$4) ON CONFLICT DO NOTHING",
        [pageParty, pageProject, organization, parentPrincipal])
      await seed.query(
        "INSERT INTO service.project_subjects(project_subject_id,service_project_id,family_id,subject_person_id,subject_role,data_scope,access_status,status,valid_from,created_by_principal_id) VALUES($1,$2,$3,$4,'SERVICE_RECIPIENT','EDUCATION','REFERENCE_ONLY','ACTIVE',now()-interval '1 hour',$5) ON CONFLICT DO NOTHING",
        [pageSubject, pageProject, family, studentPerson, parentPrincipal])
    }
    for (const [assignment, principal, assignmentOrg, assignmentRole] of [
      [assignmentA, staffAPrincipal, organization, 'OBSERVER'],
      [assignmentB, staffBPrincipal, otherOrganization, 'SPECIALIST']
    ]) {
      await seed.query(
        "INSERT INTO service.project_assignments(project_assignment_id,service_project_id,principal_id,assignment_role,status,valid_from,assigned_by_principal_id) VALUES($1,$2,$3,$4,'ACTIVE',now()-interval '1 hour',$5) ON CONFLICT DO NOTHING",
        [assignment, project, principal, assignmentRole, parentPrincipal])
      await seed.query(
        "INSERT INTO service.student_hub_assignment_org(assignment_id,organization_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [assignment, assignmentOrg])
    }
    await seed.query(
      "INSERT INTO service.project_assignments(project_assignment_id,service_project_id,principal_id,assignment_role,status,valid_from,assigned_by_principal_id) VALUES($1,$2,$3,'PROJECT_MANAGER','ACTIVE',now()-interval '1 hour',$4) ON CONFLICT DO NOTHING",
      [assignmentC, project, staffCPrincipal, parentPrincipal])
    await seed.query(
      "INSERT INTO service.student_hub_assignment_org(assignment_id,organization_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [assignmentC, organization])
    // Approval is a separately provisioned capability; the manager title and
    // ordinary project assignment alone must not confer it.
    await seed.query(
      'INSERT INTO service.student_hub_project_approval_assignments(assignment_id) VALUES($1) ON CONFLICT DO NOTHING',
      [assignmentC])
    await seed.query(
      "INSERT INTO service.project_assignments(project_assignment_id,service_project_id,principal_id,assignment_role,status,valid_from,assigned_by_principal_id) VALUES($1,$2,$3,'SPECIALIST','ACTIVE',now()-interval '1 hour',$4) ON CONFLICT DO NOTHING",
      [healthAssignment, healthProject, staffAPrincipal, parentPrincipal])
    await seed.query(
      "INSERT INTO service.student_hub_assignment_org(assignment_id,organization_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [healthAssignment, organization])
    await seed.query(
      "INSERT INTO casework.cases(case_id,family_id,subject_person_id,title,status,created_by_principal_id) VALUES($1,$2,$3,'Synthetic Student Hub project case','OPEN',$4) ON CONFLICT DO NOTHING",
      [caseId, family, studentPerson, parentPrincipal])
    // Both family contexts are valid at Core. Only the selected project's
    // bound family is allowed to discover its shares.
    await seed.query(
      "INSERT INTO casework.cases(case_id,family_id,subject_person_id,title,status,created_by_principal_id) VALUES($1,$2,$3,'Synthetic Separate Family case','OPEN',$4)",
      [otherFamilyCase, id(101), id(5), id(204)])
    await seed.query(
      "INSERT INTO casework.advisor_assignments(assignment_id,case_id,advisor_person_id,valid_from,valid_until,assigned_by_principal_id) VALUES($1,$2,$3,now()-interval '1 hour',now()+interval '1 day',$4)",
      [id(6073), otherFamilyCase, staffAPerson, id(204)])
    for (const [assignment, advisor] of [[caseAssignmentA, staffAPerson], [caseAssignmentB, staffBPerson], [caseAssignmentC, staffCPerson]]) {
      await seed.query(
        "INSERT INTO casework.advisor_assignments(assignment_id,case_id,advisor_person_id,valid_from,valid_until,assigned_by_principal_id) VALUES($1,$2,$3,now()-interval '1 hour',now()+interval '1 day',$4) ON CONFLICT DO NOTHING",
        [assignment, caseId, advisor, parentPrincipal])
    }
    await seed.query('COMMIT')
  } catch (error) {
    await fixture.query('ROLLBACK')
    throw error
  } finally {
    fixture.release()
  }

  const save = async (expectedRevision, sections) => {
    const response = await profile(parent, student, {
      expectedRevision,
      entryMode: expectedRevision === 0 ? 'GUIDED' : 'RESUME_FIRST',
      sections
    })
    return status(response, 200)
  }
  const initialProfile = await save(0, { education: [{ school: 'Synthetic Snapshot School', level: 'SECONDARY' }] })
  assert.equal(initialProfile.revision, 1)

  const staffToken = randomBytes(24).toString('hex')
  const otherStaffToken = randomBytes(24).toString('hex')
  const managerToken = randomBytes(24).toString('hex')
  const otherFamilyStaffToken = randomBytes(24).toString('hex')
  addStaffToken(staffToken, { n: staffA, family: 100, organizationId: organization })
  addStaffToken(otherStaffToken, { n: staffB, family: 100, organizationId: otherOrganization })
  addStaffToken(managerToken, { n: staffC, family: 100, organizationId: organization })
  addStaffToken(otherFamilyStaffToken, { n: staffA, family: 101, organizationId: organization })

  const snapshotUrl = (studentPublicId, projectId, snapshotId = '') =>
    uri() + '/' + studentPublicId + '/projects/' + projectId + '/snapshots' + (snapshotId ? '/' + snapshotId : '')
  const request = async (token, studentPublicId, projectId, method, body, key) => {
    const headers = { Authorization: 'Bearer ' + token }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (key) headers['Idempotency-Key'] = key
    return fetch(snapshotUrl(studentPublicId, projectId), {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    })
  }
  const read = async (response, expected) => {
    const result = await response
    const body = await result.json()
    assert.equal(result.status, expected, 'unexpected project HTTP status: ' + result.status + '/' + (body.error?.code ?? 'success'))
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    return body
  }
  const readSnapshot = async (token, projectId, snapshotId, expected = 200) => {
    const response = await fetch(snapshotUrl(studentId(student), projectId, snapshotId), {
      headers: { Authorization: 'Bearer ' + token }
    })
    return read(Promise.resolve(response), expected)
  }
  const listSnapshots = async (token, studentPublicId, projectId, expected = 200) => {
    const response = await fetch(snapshotUrl(studentPublicId, projectId), {
      headers: { Authorization: 'Bearer ' + token }
    })
    const body = await read(Promise.resolve(response), expected)
    if (expected === 200) {
      assert.ok(body && Array.isArray(body.items), 'snapshot list must return items')
      assert.deepEqual(Object.keys(body).sort(), ['items'])
    }
    return body
  }
  const projectListUrl = (studentPublicId, before = '') =>
    uri() + '/' + studentPublicId + '/projects' + (before ? '/before/' + before : '')
  const listProjects = async (token, studentPublicId, before = '', expected = 200) => {
    const response = await fetch(projectListUrl(studentPublicId, before), {
      headers: { Authorization: 'Bearer ' + token }
    })
    const body = await read(Promise.resolve(response), expected)
    if (expected === 200) {
      assert.deepEqual(Object.keys(body).sort(), ['items', 'nextBefore'])
      assert.ok(Array.isArray(body.items), 'project discovery must return items')
      assert.ok(body.items.every(item => {
        assert.deepEqual(Object.keys(item).sort(), ['domain', 'id', 'status', 'title'])
        return item.domain === 'EDUCATION' && item.status === 'ACTIVE'
      }), 'project discovery must return only active Education summaries')
    }
    return body
  }
  const staffShares = async (token, projectId, expected = 200) => {
    const url = new URL(`../projects/${projectId}/snapshots`, uri() + '/')
    const body = await read(fetch(url, { headers: { Authorization: 'Bearer ' + token } }), expected)
    return body.items
  }
  const crmOrigin = 'https://synthetic-crm.example.invalid'
  const crmPrefix = '/internal/website-consultations'
  const crmIssuer = 'https://synthetic-core.example.invalid'
  const crmTokens = new Map([['same-organization', staffToken], ['other-organization', otherStaffToken], ['project-manager', managerToken]])
  const crmAuthenticate = createStaffSessionAuthenticator({
    async readStaffSession(req) {
      const subject = req.headers.get('cookie')?.split('=')[1]
      if (!crmTokens.has(subject)) return null
      return { profile: 'STAFF', issuer: crmIssuer, subject, brokerAssertion: subject,
        expiresAt: Date.now() + 60000, assertCurrent: async () => crmTokens.has(subject) }
    },
    brokerVerifier: { async verify(subject) {
      return { aud: 'phoenix-canonical-postgresql', iss: crmIssuer, sub: subject, exp: Math.floor(Date.now() / 1000) + 60 }
    } }
  })
  const crmRequest = (suffix, subject, body) => {
    const handler = createWebsiteConsultationStaffHandler({
      origin: crmOrigin, authenticateStaff: crmAuthenticate,
      gatewayPool: { connect() { throw new Error('CRM lead access must stay out of the Project bridge') } }, contactKey: Buffer.alloc(32, 7),
      studentHub: { upstreamOrigin: new URL(uri()).origin, async resolveProjectSession(identity, requestedProject) {
        if (identity.issuer !== crmIssuer || requestedProject !== project || !crmTokens.has(identity.subject)) return null
        return { token: crmTokens.get(identity.subject), assertCurrent: async () => crmTokens.has(identity.subject) }
      } }
    })
    return handler(new Request(crmOrigin + crmPrefix + suffix, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(subject ? { Cookie: 'example=' + subject } : {}),
        ...(body === undefined ? {} : { Origin: crmOrigin, 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body)
    }))
  }
  const crmShares = '/service-projects/' + project + '/student-application/snapshots'
  // Discovery is a real Family HTTP call backed by the candidate function,
  // not a synthetic Workbench response.  Twenty-one eligible Education
  // projects force the 20-item keyset boundary; the Health project is a
  // same-family negative control and must never leak into either page.
  const firstProjects = await listProjects(parent, studentId(student))
  assert.equal(firstProjects.items.length, 20)
  assert.ok(firstProjects.nextBefore, 'project discovery must expose a cursor at page size 20')
  assert.ok(!firstProjects.items.some(item => item.id === healthProject))
  const secondProjects = await listProjects(parent, studentId(student), firstProjects.nextBefore)
  assert.equal(secondProjects.items.length, 1)
  assert.equal(secondProjects.nextBefore, null)
  const discovered = [...firstProjects.items, ...secondProjects.items]
  assert.equal(new Set(discovered.map(item => item.id)).size, 21)
  assert.ok(discovered.some(item => item.id === project))
  assert.ok(!discovered.some(item => item.id === healthProject))
  assert.ok(!discovered.some(item => item.id === mixedProject),
    'an Education primary project with a HEALTH secondary domain must be excluded')
  await listSnapshots(parent, studentId(student), mixedProject, 403)
  await read(fetch(uri() + '/' + studentId(student) + '/projects/' + mixedProject + '/checklist/enrolled', {
    headers: { Authorization: 'Bearer ' + parent }
  }), 403)
  const siblingProjects = await listProjects(parent, studentId(3))
  assert.deepEqual(siblingProjects, { items: [], nextBefore: null },
    'same-family sibling may list only their own projects')
  await listProjects(external, studentId(student), '', 403)
  await listProjects(staffToken, studentId(student), '', 403)
  assert.deepEqual(await staffShares(staffToken, project), [], 'assignment alone cannot reveal a student before sharing')
  await staffShares(parent, project, 403)
  await staffShares(otherStaffToken, project, 403)
  await staffShares(otherFamilyStaffToken, project, 403)
  await staffShares(staffToken, healthProject, 403)

  const makeDocx = label => Buffer.from(fflate.zipSync({
    '[Content_Types].xml': fflate.strToU8('<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    'word/document.xml': fflate.strToU8('<w:document><w:body><w:p><w:r><w:t>Project snapshot ' + label + '</w:t></w:r></w:p></w:body></w:document>'),
    'word/media/synthetic.bin': new Uint8Array(600 * 1024)
  }, { level: 0 }))
  const upload = async (bytes, key, doc, revision, category = 'RESUME') => {
    const form = new FormData()
    form.set('file', new Blob([new Uint8Array(bytes)], { type: docxType }), doc ? 'snapshot-replacement.docx' : 'snapshot.docx')
    form.set('category', category)
    if (revision) form.set('revision', String(revision))
    const path = uri() + '/' + studentId(student) + '/materials' + (doc ? '/' + doc : '')
    const response = await fetch(path, {
      method: doc ? 'PUT' : 'POST',
      headers: { Authorization: 'Bearer ' + parent, 'Idempotency-Key': key },
      body: form
    })
    return read(Promise.resolve(response), doc ? 200 : 201)
  }

  const firstBytes = makeDocx('v1')
  const firstMaterial = await upload(firstBytes, 'snapshot-material-v1', null, null)
  assert.equal(firstMaterial.revision, 1)
  assert.equal(firstMaterial.sha256, digest(firstBytes))

  const createBody = { profileRevision: 1, versionIds: [firstMaterial.versionId] }
  const createKey = 'snapshot-create-v1-' + randomBytes(5).toString('hex')
  const created = await read(request(parent, studentId(student), project, 'POST', createBody, createKey), 201)
  assert.equal(created.profileRevision, 1)
  assert.equal(created.materials.length, 1)
  assert.deepEqual(created.materials[0], {
    versionId: firstMaterial.versionId,
    category: 'RESUME',
    sha256: firstMaterial.sha256
  })
  const replay = await read(request(parent, studentId(student), project, 'POST', createBody, createKey), 201)
  assert.deepEqual(replay, created)

  // Same organization and live ADVISOR/project/case/grant scope can read.
  assert.deepEqual(await readSnapshot(staffToken, project, created.id), created)
  assert.deepEqual(await staffShares(staffToken, project), [{
    id: created.id, projectId: project, studentId: studentId(student), studentName: 'Synthetic Snapshot Student',
    profileRevision: created.profileRevision, sharedAt: created.sharedAt
  }])
  const crmWorkspace = '/workbench?serviceProject=' + project
  assert.equal((await crmRequest(crmWorkspace)).status, 401)
  assert.equal((await crmRequest(crmWorkspace, 'other-organization')).status, 403)
  const workspace = await crmRequest(crmWorkspace, 'same-organization')
  assert.equal(workspace.status, 200)
  const workspaceMarkup = await workspace.text()
  assert.ok(workspaceMarkup.includes('data-project-id="' + project + '"'))
  assert.ok(!workspaceMarkup.includes('Synthetic Snapshot Student'), 'initial CRM HTML must not embed student data')
  assert.deepEqual((await read(crmRequest(crmShares, 'same-organization'), 200)).items.map(share => share.id), [created.id])
  // A valid project assignment with the wrong organization must not read.
  await readSnapshot(otherStaffToken, project, created.id, 403)

  // A project of the wrong primary domain and a project/subject mismatch are
  // denied before any snapshot row can be created.
  await read(request(parent, studentId(student), healthProject, 'POST', { profileRevision: 1, versionIds: [] }, 'snapshot-health-deny-0001'), 403)
  await read(request(parent, studentId(2), project, 'POST', { profileRevision: 1, versionIds: [] }, 'snapshot-subject-deny-0001'), 403)

  // Replacing the document invalidates a pinned old version immediately.
  const replacementBytes = makeDocx('v2')
  const replacement = await upload(replacementBytes, 'snapshot-material-v2', firstMaterial.documentId, 1)
  assert.equal(replacement.documentId, firstMaterial.documentId)
  assert.equal(replacement.revision, 2)
  await readSnapshot(parent, project, created.id, 403)
  assert.deepEqual(await staffShares(staffToken, project), [], 'replacing a pinned version closes staff discovery')

  // A material-free snapshot lets us prove profile revisions are pinned even
  // as the current profile advances.
  const profilePinned = await read(request(parent, studentId(student), project, 'POST', {
    profileRevision: 1, versionIds: []
  }, 'snapshot-profile-pin-0001'), 201)
  assert.equal(profilePinned.profileRevision, 1)
  const changedProfile = await save(1, { education: [{ school: 'Synthetic Snapshot School V2', level: 'UNDERGRADUATE',
    program: 'Synthetic programme' }] })
  assert.equal(changedProfile.revision, 2)
  const stillPinned = await readSnapshot(parent, project, profilePinned.id)
  assert.deepEqual(stillPinned, profilePinned)
  assert.equal(stillPinned.sections.education[0].school, 'Synthetic Snapshot School')
  const profileRevokeResponse = await fetch(snapshotUrl(studentId(student), project, profilePinned.id), {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + parent }
  })
  await read(Promise.resolve(profileRevokeResponse), 200)
  await readSnapshot(parent, project, profilePinned.id, 403)

  // A current material snapshot is used for an immediate family Consent
  // revocation check.  The old snapshot remains revoked by replacement above.
  const current = await read(request(parent, studentId(student), project, 'POST', {
    profileRevision: 2, versionIds: [replacement.versionId]
  }, 'snapshot-current-v2-0001'), 201)
  assert.equal(current.materials[0].versionId, replacement.versionId)
  // The review snapshot contains a second, independently approved original.
  // This distinguishes a material pending changes from usable field evidence.
  const certificate = await upload(makeDocx('separate certificate evidence'), 'snapshot-certificate-field-evidence',
    null, null, 'CERTIFICATE')
  const reviewSnapshot = await read(request(parent, studentId(student), project, 'POST', {
    profileRevision: 2, versionIds: [replacement.versionId, certificate.versionId]
  }, 'snapshot-for-review-0001'), 201)
  // Collection reads are bounded and contain only current, family-authorized
  // snapshots.  The replaced material snapshot and explicitly revoked profile
  // snapshot must not reappear, and the response must not expose sections or
  // any staff/private metadata.
  const listed = await listSnapshots(parent, studentId(student), project)
  assert.deepEqual(listed.items.map(item => item.id), [reviewSnapshot.id, current.id])
  for (const item of listed.items) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'materials', 'profileRevision', 'projectId', 'sharedAt', 'studentId'])
    assert.equal(item.projectId, project)
    assert.equal(item.studentId, studentId(student))
    assert.ok(!('sections' in item) && !('report' in item) && !('requestKey' in item))
    for (const material of item.materials) {
      assert.deepEqual(Object.keys(material).sort(), ['category', 'sha256', 'versionId'])
      const pinned = material.versionId === replacement.versionId ? replacement : certificate
      assert.equal(material.versionId, pinned.versionId)
      assert.equal(material.sha256, pinned.sha256)
      if (pinned === certificate) assert.equal(item.id, reviewSnapshot.id)
    }
  }
  assert.equal(listed.items.some(item => item.id === created.id), false)
  assert.equal(listed.items.some(item => item.id === profilePinned.id), false)
  assert.deepEqual((await staffShares(staffToken, project)).map(item => item.id), [reviewSnapshot.id, current.id])
  // Foreign family, wrong subject, and a non-education project are denials,
  // not empty collections.  Advisor list enumeration is deliberately not part
  // of this family-only contract; the existing staff single GET remains tested.
  await listSnapshots(external, studentId(student), project, 403)
  await listSnapshots(parent, studentId(2), project, 403)
  await listSnapshots(parent, studentId(student), healthProject, 403)
  const checklist = (token, status, expected = 200) => read(fetch(
    uri() + '/' + studentId(student) + '/projects/' + project + '/checklist/' + status,
    { headers: { Authorization: 'Bearer ' + token } }), expected)
  assert.deepEqual(await checklist(parent, 'enrolled'), { configured: false, schoolStatus: 'ENROLLED', items: [] })
  await seed.query(`INSERT INTO service.student_hub_project_material_requirements
    (project_id,category,required,school_status) VALUES
      ($1,'ENROLLMENT',true,'ENROLLED'),($1,'GRADUATION',true,'GRADUATED'),
      ($1,'RESUME',true,NULL),($1,'PORTFOLIO',false,NULL)`, [project])
  const enrolled = await checklist(parent, 'enrolled')
  assert.equal(enrolled.configured, true)
  assert.deepEqual(enrolled.items, [
    { category: 'ENROLLMENT', required: true, when: 'ENROLLED', status: 'MISSING' },
    { category: 'PORTFOLIO', required: false, status: 'MISSING' },
    { category: 'RESUME', required: true, status: 'AWAITING_REVIEW' }
  ])
  assert.equal((await checklist(parent, 'graduated')).items[0].category, 'GRADUATION')
  assert.equal((await checklist(parent, 'undetermined')).items[0].status, 'AWAITING_SCHOOL_STATUS')
  await checklist(external, 'enrolled', 403)
  const decisionRoute = versionId => '/materials/' + versionId + '/review'
  const readDecision = (token, scope, versionId, expected = 200, body) => read(fetch(
    snapshotUrl(studentId(student), project, scope) + decisionRoute(versionId), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body)
    }), expected)
  const pendingDecision = await readDecision(parent, current.id, replacement.versionId)
  assert.deepEqual(pendingDecision, { versionId: replacement.versionId, status: 'SUBMITTED', note: null, reviewedAt: null, canReview: false })
  assert.equal((await readDecision(managerToken, current.id, replacement.versionId)).canReview, true)
  await readDecision(external, current.id, replacement.versionId, 403)
  await readDecision(otherStaffToken, current.id, replacement.versionId, 403)
  await readDecision(parent, current.id, firstMaterial.versionId, 404)
  const supplement = { decision: 'CHANGES_REQUESTED', note: 'Synthetic request to supplement dates' }
  await readDecision(parent, current.id, replacement.versionId, 403, supplement)
  await readDecision(staffToken, current.id, replacement.versionId, 403, supplement)
  await readDecision(managerToken, current.id, replacement.versionId, 422, { ...supplement, note: '   ' })
  const crmReview = '/service-projects/' + project + '/student-application/students/' + studentId(student) +
    '/projects/' + project + '/snapshots/' + current.id + decisionRoute(replacement.versionId)
  const recorded = await read(crmRequest(crmReview, 'project-manager', supplement), 201)
  assert.equal(recorded.status, 'CHANGES_REQUESTED')
  assert.equal(recorded.note, supplement.note)
  assert.equal(recorded.canReview, false)
  assert.deepEqual(await readDecision(parent, reviewSnapshot.id, replacement.versionId), recorded)
  await readDecision(managerToken, reviewSnapshot.id, replacement.versionId, 409, { decision: 'APPROVED', note: '' })
  const withChanges = await checklist(parent, 'enrolled')
  assert.equal(withChanges.items.find(item => item.category === 'RESUME').status, 'CHANGES_REQUESTED')
  assert.ok(!JSON.stringify(withChanges).includes(supplement.note))
  await assert.rejects(seed.query('UPDATE service.student_hub_project_material_reviews SET note=note'),
    { code: 'P0001', message: 'EDUCATION_RECORD_APPEND_ONLY' })

  // Start a new isolated rate-limit window for the field-review contract.
  // Each phase still uses the same production quota and the existing live HTTP route.
  nextRateLimitWindow()
  const profileReviewPath = (snapshotId, inProject = project, subject = studentId(student)) =>
    snapshotUrl(subject, inProject, snapshotId) + '/profile-review'
  const profileDecision = (token, snapshotId, expected = 200, decisions) => read(fetch(
    profileReviewPath(snapshotId), {
      method: decisions === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, ...(decisions === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: decisions === undefined ? undefined : JSON.stringify({ decisions })
    }), expected)
  const fieldVerified = { section: 'education', rowIndex: 0, field: 'school', status: 'VERIFIED',
    note: 'Synthetic adviser compared the school name with the original', evidenceVersionId: certificate.versionId }
  const fieldChanges = { section: 'education', rowIndex: 0, field: 'level', status: 'CHANGES_REQUESTED',
    note: 'Synthetic request for level confirmation', evidenceVersionId: null }
  const emptyProfileReview = { profileRevision: 2, canReview: false, decisions: [] }
  assert.deepEqual(await profileDecision(parent, reviewSnapshot.id), emptyProfileReview)
  assert.deepEqual(await profileDecision(managerToken, reviewSnapshot.id), { ...emptyProfileReview, canReview: true })
  assert.deepEqual(await profileDecision(staffToken, reviewSnapshot.id), emptyProfileReview)
  await profileDecision(external, reviewSnapshot.id, 403)
  await profileDecision(otherStaffToken, reviewSnapshot.id, 403)
  await profileDecision(parent, profilePinned.id, 403)
  await profileDecision(parent, reviewSnapshot.id, 403, [fieldChanges])
  await profileDecision(staffToken, reviewSnapshot.id, 403, [fieldChanges])
  for (const url of [profileReviewPath(reviewSnapshot.id, healthProject), profileReviewPath(reviewSnapshot.id, project, studentId(2))]) {
    await read(fetch(url, { headers: { Authorization: 'Bearer ' + parent } }), 403)
  }
  await profileDecision(managerToken, reviewSnapshot.id, 422, [fieldVerified])
  await readDecision(managerToken, reviewSnapshot.id, certificate.versionId, 201, { decision: 'APPROVED', note: '' })
  await profileDecision(managerToken, reviewSnapshot.id, 422, [{ ...fieldVerified, evidenceVersionId: replacement.versionId }])
  await profileDecision(managerToken, current.id, 422, [fieldVerified])
  await profileDecision(managerToken, reviewSnapshot.id, 422, [fieldChanges, { ...fieldVerified, rowIndex: 29 }])
  await profileDecision(managerToken, reviewSnapshot.id, 422, [{ ...fieldChanges, note: '核'.repeat(171) }])
  await profileDecision(managerToken, reviewSnapshot.id, 422, [fieldChanges, fieldChanges])
  assert.deepEqual(await profileDecision(parent, reviewSnapshot.id), emptyProfileReview, 'rejected batches are atomic')
  const crmProfileReview = '/service-projects/' + project + '/student-application/students/' + studentId(student) +
    '/projects/' + project + '/snapshots/' + reviewSnapshot.id + '/profile-review'
  const savedProfileReview = await read(crmRequest(crmProfileReview, 'project-manager',
    { decisions: [fieldVerified, fieldChanges] }), 201)
  assert.equal(savedProfileReview.profileRevision, 2)
  assert.equal(savedProfileReview.canReview, true)
  assert.deepEqual(savedProfileReview.decisions.map(({ reviewedAt, ...item }) => {
    assert.ok(Number.isFinite(Date.parse(reviewedAt)))
    return item
  }), [fieldChanges, fieldVerified])
  assert.deepEqual(await profileDecision(parent, reviewSnapshot.id), { ...savedProfileReview, canReview: false })
  assert.deepEqual(await profileDecision(parent, current.id), emptyProfileReview, 'another share does not inherit field decisions')
  const programme = { ...fieldChanges, field: 'program', note: 'Synthetic request for programme details' }
  await profileDecision(managerToken, reviewSnapshot.id, 409, [programme, fieldChanges])
  assert.deepEqual(await profileDecision(parent, reviewSnapshot.id), { ...savedProfileReview, canReview: false })
  const concurrent = await Promise.all([1, 2].map(async () => {
    const response = await fetch(profileReviewPath(reviewSnapshot.id), {
      method: 'POST', headers: { Authorization: 'Bearer ' + managerToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisions: [programme] })
    })
    await response.json()
    return response.status
  }))
  assert.deepEqual(concurrent.sort(), [201, 409])
  assert.equal((await read(profile(parent, student), 200)).review, 'UNVERIFIED')
  await assert.rejects(seed.query('UPDATE service.student_hub_project_profile_reviews SET note=note'),
    { code: 'P0001', message: 'EDUCATION_RECORD_APPEND_ONLY' })

  nextRateLimitWindow()
  const { exerciseProjectReviews } = await import('./project-review-http-cases.mjs')
  await exerciseProjectReviews({
    version, uri, seed, id, studentId, parent, external, project, snapshot: reviewSnapshot.id, student,
    organization, staffAPrincipal, parentPrincipal, fflate,
    currentVersionId: replacement.versionId, currentBytes: replacementBytes,
    oldVersionId: firstMaterial.versionId, oldBytes: firstBytes,
    verifyRecovery, oldSnapshotId: created.id, revokedSnapshotId: profilePinned.id,
    staffToken, otherStaffToken, managerToken
  })
  const readCurrentMaterial = async (token, expected) => {
    const response = await fetch(snapshotUrl(studentId(student), project, current.id) +
      '/materials/' + replacement.versionId + '/download', {
        headers: { Authorization: 'Bearer ' + token }
      })
    assert.equal(response.status, expected)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    if (expected === 200) assert.deepEqual(Buffer.from(await response.arrayBuffer()), replacementBytes)
    else await response.arrayBuffer()
  }
  await readCurrentMaterial(parent, 200)
  const supplied = await upload(makeDocx('v3 supplied dates'), 'snapshot-material-v3', replacement.documentId, 2)
  await readDecision(parent, current.id, replacement.versionId, 403)
  await profileDecision(parent, reviewSnapshot.id, 403)
  await profileDecision(managerToken, reviewSnapshot.id, 403)
  assert.equal((await checklist(parent, 'enrolled')).items.find(item => item.category === 'RESUME').status, 'MISSING')
  const suppliedShare = await read(request(parent, studentId(student), project, 'POST', {
    profileRevision: 2, versionIds: [supplied.versionId]
  }, 'snapshot-supplied-v3-0001'), 201)
  assert.equal((await readDecision(parent, suppliedShare.id, supplied.versionId)).status, 'SUBMITTED')
  assert.equal((await readDecision(managerToken, suppliedShare.id, supplied.versionId, 201, { decision: 'APPROVED', note: '' })).status, 'APPROVED')
  assert.deepEqual(await profileDecision(parent, suppliedShare.id), emptyProfileReview)
  await profileDecision(managerToken, suppliedShare.id, 201, [{ ...fieldVerified, evidenceVersionId: supplied.versionId }])
  assert.equal((await checklist(parent, 'enrolled')).items.find(item => item.category === 'RESUME').status, 'APPROVED')

  const portfolioBytes = makeDocx('first portfolio original')
  const portfolio = await upload(portfolioBytes, 'snapshot-portfolio-first', null, null, 'PORTFOLIO')
  const anotherPortfolio = await upload(makeDocx('separate portfolio original'), 'snapshot-portfolio-second', null, null, 'PORTFOLIO')
  assert.notEqual(portfolio.documentId, anotherPortfolio.documentId)
  const portfolioShare = await read(request(parent, studentId(student), project, 'POST', {
    profileRevision: 2, versionIds: [portfolio.versionId, anotherPortfolio.versionId]
  }, 'snapshot-portfolio-pair'), 201)
  const portfolioStatus = async () => (await checklist(parent, 'enrolled')).items.find(item => item.category === 'PORTFOLIO').status
  assert.equal(await portfolioStatus(), 'AWAITING_REVIEW')
  assert.equal((await readDecision(managerToken, portfolioShare.id, portfolio.versionId, 201, supplement)).status, 'CHANGES_REQUESTED')
  assert.equal(await portfolioStatus(), 'AWAITING_REVIEW', 'another original in the category still awaits its review')
  assert.equal((await readDecision(managerToken, portfolioShare.id, anotherPortfolio.versionId, 201,
    { decision: 'APPROVED', note: '' })).status, 'APPROVED')
  assert.equal(await portfolioStatus(), 'APPROVED')
  assert.equal((await readDecision(parent, portfolioShare.id, portfolio.versionId)).status, 'CHANGES_REQUESTED')
  assert.equal((await readDecision(parent, portfolioShare.id, anotherPortfolio.versionId)).status, 'APPROVED')
  const pinnedPortfolio = await fetch(snapshotUrl(studentId(student), project, portfolioShare.id) +
    '/materials/' + portfolio.versionId + '/download', { headers: { Authorization: 'Bearer ' + parent } })
  assert.equal(pinnedPortfolio.status, 200)
  assert.deepEqual(Buffer.from(await pinnedPortfolio.arrayBuffer()), portfolioBytes)
  console.log(`PASS PG${version} configured portfolio category, separate originals, version decisions and pinned download`)

  assert.equal((await save(2, { education: [{ school: 'Synthetic Snapshot School V3' }] })).revision, 3)
  const noDocuments = await read(request(parent, studentId(student), project, 'POST', {
    profileRevision: 3, versionIds: []
  }, 'snapshot-no-documents-0001'), 201)
  assert.deepEqual(await profileDecision(parent, noDocuments.id), { ...emptyProfileReview, profileRevision: 3 })
  assert.equal((await profileDecision(parent, suppliedShare.id)).profileRevision, 2)
  // Seed authorized profile-only shares past the list boundary without making
  // dozens of equivalent network requests; the checklist and list are read
  // through their real Family HTTP routes and its Canonical app role.
  const newerSnapshotIds = Array.from({ length: 20 }, (_, index) => id(10800 + index))
  await seed.query(`INSERT INTO service.student_hub_project_snapshots
    (snapshot_id,project_id,project_subject_id,project_party_id,organization_id,family_id,student_person_id,
      profile_revision,authorizer_id,request_key,education_grant_id,created_at)
    SELECT new_share.id,s.project_id,s.project_subject_id,s.project_party_id,s.organization_id,s.family_id,s.student_person_id,
      s.profile_revision,s.authorizer_id,'snapshot-checklist-overflow-'||new_share.ordinality,s.education_grant_id,
      clock_timestamp()+new_share.ordinality * interval '1 millisecond'
    FROM service.student_hub_project_snapshots s
    CROSS JOIN unnest($2::uuid[]) WITH ORDINALITY new_share(id,ordinality)
    WHERE s.snapshot_id=$1`, [noDocuments.id, newerSnapshotIds])
  const paged = await listSnapshots(parent, studentId(student), project)
  assert.equal(paged.items.length, 20)
  assert.ok(!paged.items.some(item => item.id === suppliedShare.id || item.id === portfolioShare.id))
  const pastFirstPage = await checklist(parent, 'enrolled')
  assert.equal(pastFirstPage.items.find(item => item.category === 'RESUME').status, 'APPROVED')
  assert.equal(pastFirstPage.items.find(item => item.category === 'PORTFOLIO').status, 'APPROVED')
  assert.ok(!JSON.stringify(pastFirstPage).includes(anotherPortfolio.versionId))
  await seed.query(`INSERT INTO service.student_hub_project_snapshot_revocations(snapshot_id,revoked_by)
    SELECT snapshot_id,authorizer_id FROM service.student_hub_project_snapshots WHERE snapshot_id=ANY($1::uuid[])`, [newerSnapshotIds])
  console.log(`PASS PG${version} checklist retains authorised live materials beyond the paginated snapshot list`)

  await seed.query("UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id=$1", [documentGrant])
  assert.deepEqual((await listSnapshots(parent, studentId(student), project)).items.map(item => item.id), [noDocuments.id])
  assert.equal((await checklist(parent, 'enrolled')).items.find(item => item.category === 'RESUME').status, 'MISSING')
  await readCurrentMaterial(parent, 403)
  await readSnapshot(parent, project, current.id, 403)
  await readSnapshot(staffToken, project, current.id, 403)
  await readDecision(parent, suppliedShare.id, supplied.versionId, 403)
  await readDecision(managerToken, suppliedShare.id, supplied.versionId, 403)
  await profileDecision(parent, suppliedShare.id, 403)
  await profileDecision(managerToken, suppliedShare.id, 403)
  assert.deepEqual((await staffShares(staffToken, project)).map(item => item.id), [noDocuments.id])

  const projectEvidence = { project, mixedProject, student: studentId(student), snapshot: created.id, staffToken, otherStaffToken }
  if (verifyFamilyWeb) {
    nextRateLimitWindow()
    await verifyFamilyWeb({ project, mixedProject, student: studentId(student),
      async approveSnapshot(snapshotId) {
        const url = snapshotUrl(studentId(student), project, snapshotId) + '/review'
        const content = {
          summary: 'Synthetic browser adviser review',
          items: [{ title: 'Synthetic browser programme',
            sourceUrl: 'https://synthetic.example.edu/programs/browser',
            assessment: 'Synthetic source reviewed by the isolated adviser fixture' }]
        }
        const post = (token, suffix, body) => fetch(url + suffix, { method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify(body) })
        const reviewed = await read(post(staffToken, '', { expectedRevision: 0, content }), 201)
        const approval = { reviewId: reviewed.id, expectedRevision: reviewed.revision }
        await read(post(staffToken, '/approve', approval), 403)
        const approved = await read(post(managerToken, '/approve', approval), 200)
        assert.equal(approved.status, 'APPROVED')
        assert.deepEqual(approved.content, content)
        return approved
      }
    })
  }
  // Leave no active source material for this synthetic student in the later
  // material counts, while preserving immutable versions and snapshot audit.
  await seed.query("UPDATE consent.grants SET status='WITHDRAWN',withdrawn_at=clock_timestamp() WHERE consent_id IN ($1,$2,$3,$4,$5,$6,$7)",
    [educationGrant, staffAEducationGrant, staffADocumentGrant, staffBEducationGrant, staffBDocumentGrant,
      staffCEducationGrant, staffCDocumentGrant])
  assert.deepEqual(await staffShares(staffToken, project), [], 'revoked education consent closes staff discovery')
  assert.deepEqual((await read(crmRequest(crmShares, 'same-organization'), 200)).items, [])
  await listProjects(parent, studentId(student), '', 403)
  await listProjects(parent, studentId(student), firstProjects.nextBefore, 403)
  console.log(`PASS PG${version} project discovery HTTP paging, mixed Health filtering, sibling/foreign isolation and consent withdrawal without Workbench candidates`)
  console.log(`PASS PG${version} project snapshot HTTP pinning and scoped staff discovery, replacement invalidation, profile revision pin and Consent revocation`)
  console.log(`PASS PG${version} existing private CRM staff gateway, scoped same-origin workspace and live Canonical project shares`)
  console.log(`PASS PG${version} project-pinned material review, checklist supplement and replacement approval, old decision and consent isolation`)
  console.log(`PASS PG${version} exact profile-field decisions, approved evidence, scoped CRM and family reads, overlapping reviewer conflict and revocation`)
  return projectEvidence
}

// Runner compatibility name retained while the project case moves from the
// profile fixture into its own acceptance phase.
export const exerciseProjects = exerciseProjectSnapshots
