import assert from 'node:assert/strict';

const project = '01940000-0115-7000-a000-000000000033';
const principalId = '01940000-0115-7000-a000-000000000016';
const actorPersonId = '01940000-0115-7000-a000-000000000013';
const familyId = '01940000-0115-7000-a000-000000000010';
const ticket = '01940000-0115-7000-a000-000000000097';
let fixture;

export function preparePg({ failAt, failure, projectionStatus = 'ALLOW' } = {}) {
  fixture = { calls: [], releases: [], failAt, failure, projectionStatus };
  return fixture;
}

function observe(step, parameters) {
  fixture.calls.push({ step, parameters });
  if (step === fixture.failAt) throw fixture.failure;
}

class Pool {
  constructor({ user }) {
    this.role = user.replace('resume115_', '');
  }

  on() {}

  end() {}

  async query(statement, parameters) {
    assert.equal(this.role, 'portal');
    if (statement.startsWith('SELECT current_database()')) {
      observe('startup');
      return { rows: [{ db: 'phoenix_crm115_resume_fixture', socket: true, network: '', bound: true }] };
    }
    assert.match(statement, /issue115_private\.read_portal/);
    observe('portal', parameters);
    return { rows: [{ result: { decision: 'ALLOW', data: { projectId: project, principalId, actorPersonId, familyId } } }] };
  }

  async connect() {
    const role = this.role;
    observe('connect:' + role);
    let released = false;
    return {
      async query(statement, parameters) {
        assert.equal(released, false);
        if (statement.startsWith('SET ROLE ')) {
          observe('set:' + role);
          return { rows: [] };
        }
        if (statement === 'RESET ROLE') {
          observe('reset:' + role);
          return { rows: [] };
        }
        if (statement.includes('auth.issue_context_ticket')) {
          assert.equal(role, 'binder');
          observe('issue', parameters);
          return { rows: [{ ticket }] };
        }
        assert.equal(role, 'workbench');
        if (statement.includes('auth.redeem_context_ticket')) {
          assert.deepEqual(parameters, [ticket, principalId]);
          observe('redeem', parameters);
          return { rows: [] };
        }
        if (statement.includes('auth.clear_context')) {
          observe('clear');
          return { rows: [] };
        }
        if (statement.includes('service.workbench_staging_staff_mixed_health')) {
          assert.deepEqual(parameters, [project]);
          observe('mixed-health', parameters);
          return { rows: [{ mixed: false }] };
        }
        assert.match(statement, /service\.workbench_(list|snapshot)/);
        const detail = statement.includes('workbench_snapshot');
        assert.deepEqual(parameters, detail ? [project] : []);
        observe('projection', parameters);
        const item = { id: project, domain: 'EDUCATION' };
        const data = detail
          ? { project: { ...item, staff: true, write: true, manage: true }, subjects: [], materials: [], deliverables: [] }
          : { items: [item] };
        return { rows: [{ value: { status: fixture.projectionStatus, data } }] };
      },
      release(error) {
        assert.equal(released, false);
        released = true;
        fixture.releases.push({ role, error });
      },
    };
  }
}

export default { Pool };
