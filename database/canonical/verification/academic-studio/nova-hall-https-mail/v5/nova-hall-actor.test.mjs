import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createNovaHallActorResolver} from './nova-hall-actor.mjs';

const identity = {issuer:'https://identity.example.org/canonical-identity',subject:'teacher-account'};
const principalId = '01910000-0000-7000-8000-000000000001';
const personId = '01910000-0000-7000-8000-000000000002';
const familyId = '01910000-0000-7000-8000-000000000003';
const teacher = {principal_id:principalId,person_id:personId,channel:'STAFF',family_id:null,workspace:'teacher'};

test('Nova Hall resolves the exact OIDC identity for each session with no cached role', async () => {
  const calls = [];
  const resolveActor = createNovaHallActorResolver({binderPool:{
    async query(query,parameters) {
      calls.push(parameters);
      assert.match(query,/auth\.resolve_novahall_actor\(\$1,\$2\)/);
      return {rows:calls.length === 1 ? [teacher] : []};
    },
  }});
  assert.deepEqual(await resolveActor(identity),{principalId,personId,channel:'STAFF',familyId:null,workspace:'teacher'});
  assert.equal(await resolveActor(identity),null);
  assert.deepEqual(calls,[[identity.issuer,identity.subject],[identity.issuer,identity.subject]]);
});

test('Nova Hall rejects missing, ambiguous and invalid scopes', async () => {
  for (const rows of [
    [],
    [teacher,teacher],
    [{...teacher,channel:'STUDENT'}],
    [{...teacher,family_id:familyId}],
    [{...teacher,workspace:'guardian',channel:'FAMILY',family_id:null}],
    [{...teacher,principal_id:'invalid'}],
  ]) {
    const resolveActor = createNovaHallActorResolver({binderPool:{async query(){return {rows};}}});
    assert.equal(await resolveActor(identity),null);
  }
  const resolveActor = createNovaHallActorResolver({binderPool:{
    async query(){assert.fail('Invalid identity must never be queried');},
  }});
  assert.equal(await resolveActor({...identity,subject:' teacher-account'}),null);
  assert.equal(await resolveActor({...identity,issuer:'https://identity.example.org\n'}),null);
});

test('Nova Hall preserves the current family only for the guardian scope', async () => {
  const dbActor = {...teacher,workspace:'guardian',channel:'FAMILY',family_id:familyId};
  const resolveActor = createNovaHallActorResolver({binderPool:{async query(){return {rows:[dbActor]};}}});
  assert.deepEqual(await resolveActor(identity),{principalId,personId,channel:'FAMILY',familyId,workspace:'guardian'});
});
