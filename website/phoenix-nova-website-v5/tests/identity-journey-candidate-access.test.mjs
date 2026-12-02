import assert from 'node:assert/strict';
import test from 'node:test';
import {handleIdentityTimeline, identityTimelinePath} from '../lib/identity-journey-timeline.ts';
import {handleIdentityDelegations} from '../lib/identity-journey-delegations.ts';
import {identityDelegationsPath, identityDelegationNoticeVersion} from '../lib/identity-journey-delegations-contract.ts';

const origin='https://family.synthetic.invalid';
const auth={
  origin,
  async verifySession(){
    return {id:'synthetic-member',username:'synthetic-member',token_hash:'synthetic-session',
      created_at:Date.now(),valid_until:Date.now()+60000};
  },
  async recordAccess(){},
};

test('identity timeline returns separate revisions and checks current authority again before response',async()=>{
  const dates=[
    {id:'01910000-0000-7000-8100-000000000001',validUntil:'2030-06-01',recordedAt:'2026-01-01T00:00:00.000Z',current:false},
    {id:'01910000-0000-7000-8100-000000000002',validUntil:'2031-06-01',recordedAt:'2026-01-02T00:00:00.000Z',current:true},
  ];
  let current=true, revokeDuringRead=false;
  const env={
    FAMILY_IDENTITY_TIMELINE_ENABLED:'true',
    FAMILY_IDENTITY_TIMELINE_PROVIDER:{async resolve(identity){
      assert.deepEqual(identity,{customerId:'synthetic-member',sessionHash:'synthetic-session'});
      return {
        async assertCurrent(){return current;},
        async listAuthorized(){
          if(revokeDuringRead)current=false;
          return dates.map(date=>({...date,privateEvidence:'do not release'}));
        },
      };
    }},
  };
  const endpoint=origin+identityTimelinePath;
  assert.equal((await handleIdentityTimeline(new Request(endpoint),{},auth)).status,404);
  const allowed=await handleIdentityTimeline(new Request(endpoint),env,auth);
  assert.equal(allowed.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await allowed.json(),{dates});
  revokeDuringRead=true;
  assert.equal((await handleIdentityTimeline(new Request(endpoint),env,auth)).status,403);
  assert.equal((await handleIdentityTimeline(new Request(endpoint+'?member=other'),env,auth)).status,403);
});

test('identity delegation keeps issuance closed with revoke available under current independent scope',async()=>{
  const ref=prefix=>prefix+'_'+'a'.repeat(24);
  const memberRef=ref('member');
  const requestRef='01910000-0000-4000-8100-000000000001';
  const grantRef=ref('delegation');
  const request=body=>new Request(origin+identityDelegationsPath,{
    method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({memberRef,requestRef,...body}),
  });
  let active=true;
  let mutations=0;
  const env={
    FAMILY_IDENTITY_PROFILE_ENABLED:'true',
    FAMILY_IDENTITY_PROFILE_PROVIDER:{resolveRoster(){},resolveMember(){}},
    FAMILY_IDENTITY_DELEGATION_MANAGEMENT_ENABLED:'true',
    FAMILY_IDENTITY_DELEGATION_MANAGEMENT_PROVIDER:{async resolveSelf(identity,member){
      assert.equal(identity.customerId,'synthetic-member');
      assert.equal(member,memberRef);
      return {
        async assertCurrent(){return active;},
        async revokeAuthorized(change){
          assert.deepEqual(change,{grantRef,requestRef});
          mutations++;
          return 'REVOKED';
        },
      };
    }},
  };
  const issue={action:'issue',recipientRef:ref('recipient'),caseRefs:[ref('case')],
    through:'2099-01-01',noticeVersion:identityDelegationNoticeVersion,confirmed:true};
  assert.equal((await handleIdentityDelegations(request(issue),env,auth)).status,403);
  assert.equal(mutations,0);
  const revoke=()=>handleIdentityDelegations(request({action:'revoke',grantRef}),env,auth);
  assert.equal((await revoke()).status,200);
  active=false;
  assert.equal((await revoke()).status,403);
  assert.equal(mutations,1);
});
