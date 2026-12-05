import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {approveRecipients,normalizeStudentId,openBrokerStore,signInEmailBudgetKey} from './store.mjs';

const issuer = 'https://core.example.invalid/canonical-identity';
const redirect = 'https://v5.example.invalid/__pilot/oidc/callback';
const client = 'nova-hall-student-tests';
const verifier = 'x'.repeat(43);
const student = {email:'learner@signin.example.invalid',sub:'novahall-student',studentId:'NH-2345-6789',
  deliveryEmail:'guardian@example.invalid'};
const guardian = {email:student.deliveryEmail,sub:'novahall-guardian'};
const password = 'Mock-57!shale';
const resetPassword = 'Slate-79!test';
const legacyPassword = 'Sparrow-64!';
const authorization = () => ({state:'state',nonce:'nonce',redirect,client,
  challenge:createHash('sha256').update(verifier).digest('base64url')});

function open(directory, roster, messages, clock) {
  return openBrokerStore({directory,issuer,clock,mode:'local-test',approved:approveRecipients(roster,'local-test'),
    mailFactory:() => ({enqueue(message) { messages.push(message); },invalidate() {},
      dispatchDue() {},start() {},async stop() {}})});
}

function tokenOf(message) {
  return new URL(message.link).searchParams.get('token');
}

test('Student ID roster accepts only unique canonical aliases delivered to an approved guardian address', () => {
  assert.equal(normalizeStudentId('  nh-2345-aBpZ  '),'NH-2345-ABPZ');
  for (const value of [null, 'NH-I234-6789','NH-O234-6789','NH-1234-6789','NH-0234-6789',
    'NH-Ａ234-6789','NH-2345-6789\nX','learner@signin.example.invalid','NH-23456789','NT-2345-6789']) {
    assert.equal(normalizeStudentId(value),null);
  }
  const approved = approveRecipients([student,guardian],'local-test');
  assert.equal(approved.byStudentId.get(student.studentId),student.sub);
  assert.equal(approved.bySubject.get(guardian.sub),guardian.email);
  for (const invalid of [{...student,studentId:null},{...student,studentId:student.studentId.toLowerCase()},
    {...student,deliveryEmail:undefined},{...student,deliveryEmail:student.email},
    {...student,deliveryEmail:'real@example.com'}]) {
    assert.throws(()=>approveRecipients([invalid],'local-test'),/invalid or duplicate/);
  }
  assert.throws(()=>approveRecipients([student,{...student,sub:'other-student',email:'other@example.invalid'}],
    'local-test'),/invalid or duplicate/);
});

test('invitation and reset use the mapped student account while legacy email and sessions remain Core-managed', async () => {
  const directory = mkdtempSync(join(tmpdir(),'phoenix-student-id-'));
  const messages = [];
  let store = open(directory,[student,guardian],messages);
  const signIn = credentials => store.signIn({...store.beginAuthorization(authorization()),...credentials});
  try {
    const studentBudget = store.studentSignInBudgetKey(student.studentId);
    assert.equal(studentBudget,signInEmailBudgetKey(student.email));
    assert.equal(store.studentSignInBudgetKey(student.studentId.toLowerCase()),studentBudget);
    assert.equal(store.studentResetBudgetKey(student.studentId),'reset-email:'+student.email);
    assert.equal(store.studentSignInBudgetKey('nh-abcd-2345'),'sign-in-student:NH-ABCD-2345');
    assert.equal(store.studentSignInBudgetKey('NH-0011-0123'),'sign-in-student:');
    store.requestRegistration(student.email);
    assert.equal(messages.length,0);
    store.invite(student);
    store.requestStudentReset(student.studentId);
    assert.equal(messages.length,1);
    assert.equal(await signIn({studentId:student.studentId,password}),null);
    assert(await store.setPassword('activate',tokenOf(messages[0]),password));
    assert.equal(await store.setPassword('activate',tokenOf(messages[0]),password),false);

    assert.equal(await signIn({studentId:'NH-ABCD-2345',password}),null);
    assert.equal(await signIn({studentId:student.studentId,password:legacyPassword}),null);
    assert.equal(await signIn({studentId:student.studentId,email:guardian.email,password}),null);
    assert.equal(store.budgetRetrySeconds(studentBudget,1,5_000),0);
    assert(store.budgetRetrySeconds(signInEmailBudgetKey(student.email),1,5_000)>0);
    const result = await signIn({studentId:student.studentId.toLowerCase(),password});
    assert(result?.code);
    const session = store.redeem({code:result.code,client,verifier,redirect});
    assert.equal(session?.sub,student.sub);
    assert.equal(store.session(client,session.accessToken).active,true);
    const assigned = store.assignedStudentId(student.sub);
    assert.match(assigned,/^NH\d{2}-00001$/);
    assert.equal(store.studentSignInBudgetKey(assigned),studentBudget);
    const current = await signIn({studentId:assigned,password});
    assert.equal(store.redeem({code:current.code,client,verifier,redirect})?.sub,student.sub);

    store.invite(guardian);
    assert(await store.setPassword('activate',tokenOf(messages.at(-1)),legacyPassword));
    const legacy = await signIn({email:guardian.email,password:legacyPassword});
    assert.equal(store.redeem({code:legacy.code,client,verifier,redirect})?.sub,guardian.sub);
    const beforeReset = messages.length;
    store.requestStudentReset('NH-ABCD-2345');
    assert.equal(messages.length,beforeReset);
    store.requestStudentReset(student.studentId.toLowerCase());
    assert.equal(messages.length,beforeReset+1);
    assert.equal(messages.at(-1).sub,student.sub);
    assert(await store.setPassword('reset',tokenOf(messages.at(-1)),resetPassword));
    assert.equal(store.session(client,session.accessToken).active,false);
    assert.equal(await signIn({studentId:student.studentId,password}),null);
    const replacement = await signIn({studentId:student.studentId,password:resetPassword});
    const replacementSession = store.redeem({code:replacement.code,client,verifier,redirect});
    await store.close();
    store = open(directory,[guardian],messages);
    assert.equal(store.session(client,replacementSession.accessToken).active,false);
    assert.equal(await signIn({studentId:student.studentId,password:resetPassword}),null);
  } finally {
    await store.close();
    rmSync(directory,{recursive:true});
  }
});

test('server allocations are unique across restarts and withdrawn IDs are never reassigned', async t => {
  const directory = mkdtempSync(join(tmpdir(),'phoenix-student-sequence-'));
  const next = {email:'second@signin.example.invalid',sub:'novahall-second',student:true,deliveryEmail:guardian.email};
  let instant = Date.UTC(2026,5,1);
  const clock = () => instant;
  let store = open(directory,[student,guardian],[],clock);
  t.after(async () => {await store.close(); rmSync(directory,{recursive:true,force:true});});
  assert.equal(store.assignedStudentId(student.sub),'NH26-00001');
  await store.close();
  store = open(directory,[next,guardian],[],clock);
  assert.equal(store.assignedStudentId(student.sub),undefined);
  assert.equal(store.assignedStudentId(next.sub),'NH26-00002');
  await store.close();
  instant = Date.UTC(2027,5,1);
  store = open(directory,[student,next,guardian],[],clock);
  assert.equal(store.assignedStudentId(student.sub),'NH26-00001');
  assert.equal(store.assignedStudentId(next.sub),'NH26-00002');
});

test('a roster mapping cannot sign in or reset a different existing Core subject with the same email', async () => {
  const directory = mkdtempSync(join(tmpdir(),'phoenix-student-collision-'));
  const messages = [];
  let store = open(directory,[guardian],messages);
  try {
    store.requestRegistration(student.email);
    assert(await store.setPassword('activate',tokenOf(messages[0]),password));
    await store.close();
    store = open(directory,[student,guardian],messages);
    const attempt = store.beginAuthorization(authorization());
    assert.equal(await store.signIn({...attempt,studentId:student.studentId,password}),null);
    store.requestStudentReset(student.studentId);
    assert.equal(messages.length,1);
    assert.throws(()=>store.invite(student),/cannot change identity/);
    const legacy = await store.signIn({...attempt,email:student.email,password});
    assert.match(store.redeem({code:legacy.code,client,verifier,redirect}).sub,/^registration-/);
  } finally {
    await store.close();
    rmSync(directory,{recursive:true});
  }
});
