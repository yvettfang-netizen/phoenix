import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { id } from './cluster.mjs';

const candidateDirectory = new URL('../../forward-candidates/service-workbench/advisor-read-audit-request-id/', import.meta.url);
const signature = `audit.record_access_event(text,text,uuid,text,text)`;

function loadCandidate() {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', candidateDirectory), 'utf8'));
  function readVerified(name) {
    const bytes = readFileSync(new URL(name, candidateDirectory));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.files[name], name);
    assert(!bytes.includes(13), `${name} must use LF`);
    return bytes.toString('utf8');
  }
  return { forward: readVerified('forward.sql'), rollback: readVerified('rollback.sql'), sha256: manifest.files['forward.sql'] };
}

export async function advisorReadAuditRegression(db, rt) {
  const { forward, rollback, sha256 } = loadCandidate();
  assert.equal(db.sql('SELECT current_database()'), 'phoenix_canonical_dev');
  assert.equal(db.sql('SELECT count(*) FROM canonical_migrations.applied'), '38');

  const auditMetadata = () => db.sql(`
    SELECT jsonb_build_object('oid', oid, 'owner', proowner, 'acl', proacl::text,
      'securityDefiner', prosecdef, 'volatility', provolatile, 'config', proconfig,
      'directExecute', has_function_privilege('workbench_app', oid, 'EXECUTE'),
      'directInsert', has_table_privilege('workbench_app', 'audit.access_events', 'INSERT'))
    FROM pg_proc WHERE oid = '${signature}'::regprocedure;`);
  const originalDefinition = db.sql(`SELECT pg_get_functiondef('${signature}'::regprocedure)`);
  const originalMetadata = auditMetadata();
  const { directExecute, directInsert } = JSON.parse(originalMetadata);
  assert.equal(directExecute, false);
  assert.equal(directInsert, false);

  db.sql(`BEGIN;\n${forward}\nCOMMIT;`);
  try {
    assert.equal(auditMetadata(), originalMetadata);
    assert.notEqual(db.sql(`SELECT pg_get_functiondef('${signature}'::regprocedure)`), originalDefinition);
    const before = db.sql('SELECT coalesce(max(event_id), 0) FROM audit.access_events');
    assert.match(before, /^[0-9]+$/);

    const list = await rt.call('advisor-a', 'projects');
    const detail = await rt.call('advisor-a', `projects/${id(310)}`);
    const family = await rt.call('client-a', 'projects');
    assert.deepEqual([list.status, detail.status, family.status], [200, 200, 200]);
    assert(list.body.items.some(project => project.id === id(310)));
    assert.equal(detail.body.project.id, id(310));

    const audits = JSON.parse(db.sql(`
      SELECT coalesce(jsonb_agg(jsonb_build_object('kind', resource_kind, 'resource', resource_id,
        'principal', principal_id, 'family', family_id, 'nonce', request_nonce, 'decision', decision)
        ORDER BY event_id), '[]'::jsonb)
      FROM audit.access_events
      WHERE event_id > ${before} AND action = 'READ' AND resource_kind IN ('SERVICE_WORKBENCH_LIST', 'SERVICE_WORKBENCH');`));
    assert.deepEqual(audits.map(({ nonce, ...scope }) => scope), [
      { kind: 'SERVICE_WORKBENCH_LIST', resource: null, principal: id(210), family: id(100), decision: 'ALLOW' },
      { kind: 'SERVICE_WORKBENCH', resource: id(310), principal: id(210), family: id(100), decision: 'ALLOW' },
      { kind: 'SERVICE_WORKBENCH_LIST', resource: null, principal: id(201), family: id(100), decision: 'ALLOW' },
    ]);
    assert.match(audits[0].nonce ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
    assert.match(audits[1].nonce ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
    assert.notEqual(audits[0].nonce, audits[1].nonce);
    assert.equal(audits[2].nonce, null);
  } finally {
    db.sql(`BEGIN;\n${rollback}\nCOMMIT;`);
    assert.equal(db.sql(`SELECT pg_get_functiondef('${signature}'::regprocedure)`), originalDefinition);
    assert.equal(auditMetadata(), originalMetadata);
  }

  console.log(`PASS adviser list and detail Canonical request nonce, unchanged family scope, ACL and rollback (${sha256})`);
  return { name: 'Adviser Workbench Canonical audit request nonce', status: 'PASS', candidateSha256: sha256 };
}
