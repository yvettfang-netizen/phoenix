import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {mkdtemp, realpath, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {test} from 'node:test';
import {isMainThread, parentPort, Worker, workerData} from 'node:worker_threads';
import {approveRecipients, openBrokerStore, registrationAddress} from './store.mjs';

const minute = 60_000;
const issuer = 'https://localhost:12345/canonical-identity';
const owner = {sub:'fixture-teacher',email:'fixture-teacher@example.invalid'};
const other = {sub:'fixture-student',email:'fixture-student@example.invalid'};
const newAddress = 'new-student@example.invalid';
const password = 'Practice-test12';
const clockStart = 1_800_000_000_000;

function fixture(directory, {clock = () => clockStart, roster = [owner,other]} = {}) {
  let db, allowRegisteredRecipient, rejectMail = false;
  const store = openBrokerStore({directory,issuer,clock,mode:'local-test',approved:approveRecipients(roster,'local-test'),
    mailFactory(settings) {
      ({db,allowRegisteredRecipient} = settings);
      db.exec(`CREATE TABLE IF NOT EXISTS test_registration_mail (
        sub TEXT NOT NULL, email TEXT NOT NULL, kind TEXT NOT NULL, link TEXT NOT NULL, expires_at INTEGER NOT NULL,
        PRIMARY KEY(sub,kind)
      ) STRICT`);
      return {
        enqueue(message) {
          assert(roster.some(({sub,email}) => sub === message.sub && email === message.email) || allowRegisteredRecipient(message));
          db.prepare('INSERT INTO test_registration_mail VALUES(?,?,?,?,?)')
            .run(message.sub,message.email,message.kind,message.link,message.expiresAt);
          if (rejectMail) throw new Error('synthetic queue failure');
        },
        invalidate(sub,kind) {
          if (kind) db.prepare('DELETE FROM test_registration_mail WHERE sub=? AND kind=?').run(sub,kind);
          else db.prepare('DELETE FROM test_registration_mail WHERE sub=?').run(sub);
        },
        start() {},
        async stop() {},
        async dispatchDue() {},
      };
    },
  });
  return {store,db,allowRegisteredRecipient,failMail() { rejectMail = true; },
    account(email) { return db.prepare('SELECT sub,email,status,revision FROM accounts WHERE email=?').get(email); },
    mail(email,kind = 'activate') { return db.prepare('SELECT * FROM test_registration_mail WHERE email=? AND kind=?').get(email,kind); },
    messagesIssued(sub) { return db.prepare("SELECT count(*) AS total FROM audit WHERE subject=? AND action='activate_link_issued'").get(sub).total; },
  };
}

async function inDirectory(work) {
  const parent = await realpath(tmpdir());
  const directory = await mkdtemp(join(parent, 'nova-registration-'));
  try { return await work(directory); }
  finally {
    const owned = await realpath(directory);
    assert.equal(dirname(owned),parent);
    assert.match(basename(owned),/^nova-registration-[A-Za-z0-9]+$/);
    await rm(owned,{recursive:true});
  }
}

function token(message) {
  return new URL(message.link).searchParams.get('token');
}

if (isMainThread) {
  test('registration accepts canonical mail addresses and separates fixture and deployed policies', () => {
    assert.equal(registrationAddress(' New.Student+Pilot@gmail.com ','private-staging'),'new.student+pilot@gmail.com');
    for (const email of [newAddress,'test@example.test','test@example.org','test@a.example.com','test@lab.internal',
      'test@lab.localhost','test@lab.example','missing-at.test']) {
      assert.equal(registrationAddress(email,'private-staging'),null);
    }
    assert.equal(registrationAddress(newAddress.toUpperCase(),'local-test'),newAddress);
    assert.equal(registrationAddress('test@gmail.com','local-test'),null);
  });

  test('concurrent requests for one normalized email create one activation and one unbound subject', async () => inDirectory(async directory => {
    await fixture(directory).store.close();
    const signal = new SharedArrayBuffer(4);
    async function submit(email) {
      const worker = new Worker(new URL(import.meta.url),{workerData:{directory,email,signal}});
      const [code] = await once(worker,'exit');
      assert.equal(code,0);
    }
    const workers = await Promise.allSettled([submit(newAddress),submit(newAddress.toUpperCase())]);
    for (const outcome of workers) if (outcome.status === 'rejected') throw outcome.reason;
    const state = fixture(directory);
    try {
      const account = state.account(newAddress);
      assert.match(account.sub,/^registration-[0-9a-f-]{36}$/);
      assert.equal(account.status,'INVITED');
      assert.equal(state.messagesIssued(account.sub),1);
      assert.equal(state.db.prepare('SELECT count(*) AS total FROM accounts').get().total,1);
      const mail = state.mail(newAddress);
      assert.equal(mail.sub,account.sub);
      assert.equal(state.allowRegisteredRecipient({sub:account.sub,email:newAddress,kind:'activate'}),true);
      assert.equal(state.allowRegisteredRecipient({sub:account.sub,email:newAddress,kind:'reset'}),false);
      assert.equal(state.allowRegisteredRecipient({sub:account.sub,email:newAddress.toUpperCase(),kind:'activate'}),false);
      assert.equal(state.allowRegisteredRecipient({sub:owner.sub,email:newAddress,kind:'activate'}),false);
    } finally { await state.store.close(); }
  }));

  test('registration resend invalidates older tokens and a verified registration survives restart and password reset', async () => inDirectory(async directory => {
    let now = clockStart;
    let state = fixture(directory,{clock:() => now});
    try {
      assert.equal(state.store.requestRegistration(newAddress),undefined);
      const initial = state.mail(newAddress);
      assert.equal(initial.expires_at-now,30*minute);
      const sub = initial.sub;

      now += minute-1;
      state.store.requestRegistration(newAddress);
      assert.equal(token(state.mail(newAddress)),token(initial));
      assert.equal(state.messagesIssued(sub),1);

      now++;
      state.store.requestRegistration(newAddress);
      const refreshed = state.mail(newAddress);
      assert.equal(refreshed.sub,sub);
      assert.equal(state.store.linkIsActive('activate',token(initial)),false);
      assert.equal(state.store.linkIsActive('activate',token(refreshed)),true);

      now += 30*minute;
      assert.equal(state.store.linkIsActive('activate',token(refreshed)),false);
      state.store.requestRegistration(newAddress);
      const finalInvite = state.mail(newAddress);
      assert.equal(finalInvite.sub,sub);
      assert.equal(state.messagesIssued(sub),3);
      assert(await state.store.setPassword('activate',token(finalInvite),password));
      assert.equal(await state.store.setPassword('activate',token(finalInvite),'Practice-new13'),false);
      assert.equal(state.allowRegisteredRecipient({sub,email:newAddress,kind:'activate'}),false);

      await state.store.close();
      state = fixture(directory,{clock:() => now});
      assert.equal(state.account(newAddress).status,'ACTIVE');
      assert.equal(state.mail(newAddress),undefined);
      assert.equal(state.allowRegisteredRecipient({sub,email:newAddress,kind:'reset'}),true);
      state.store.requestRegistration(newAddress);
      assert.equal(state.mail(newAddress),undefined);
      assert.equal(state.messagesIssued(sub),3);

      const verifier = 'A'.repeat(43);
      const redirect = 'https://localhost:23456/__pilot/oidc/callback';
      const client = 'fixture-workspace';
      const flow = {state:'fixture-state',nonce:'fixture-nonce',challenge:createHash('sha256').update(verifier).digest('base64url'),redirect,client};
      const bound = state.store.beginAuthorization(flow);
      const authenticated = await state.store.signIn({...bound,email:newAddress.toUpperCase(),password});
      assert(authenticated);
      const access = state.store.redeem({code:authenticated.code,verifier,redirect,client});
      assert.equal(access.sub,sub);
      assert.equal(state.store.session(client,access.accessToken).sub,sub);

      state.store.requestReset(newAddress);
      const reset = state.mail(newAddress,'reset');
      assert.equal(reset.sub,sub);
      assert(await state.store.setPassword('reset',token(reset),'Practice-new13'));
      assert.deepEqual(state.store.session(client,access.accessToken),{active:false});
    } finally { await state.store.close(); }
  }));

  test('registration preserves prior invitations and accounts and rolls back if queuing fails', async () => inDirectory(async directory => {
    let state = fixture(directory);
    try {
      state.store.requestRegistration(owner.email);
      assert.equal(state.account(owner.email),undefined);
      state.store.invite(owner);
      const invited = state.mail(owner.email);
      state.store.requestRegistration(owner.email.toUpperCase());
      assert.equal(state.messagesIssued(owner.sub),1);
      assert.equal(token(state.mail(owner.email)),token(invited));
      assert.equal(state.allowRegisteredRecipient({sub:owner.sub,email:owner.email,kind:'activate'}),false);
      assert(await state.store.setPassword('activate',token(invited),password));
      state.store.requestRegistration(owner.email);
      assert.equal(state.account(owner.email).status,'ACTIVE');
      state.db.prepare("UPDATE accounts SET status='REVOKED' WHERE sub=?").run(owner.sub);
      state.store.requestRegistration(owner.email);
      assert.equal(state.account(owner.email).status,'REVOKED');
      assert.equal(state.messagesIssued(owner.sub),1);
      assert.equal(state.db.prepare('SELECT count(*) AS total FROM account_registrations').get().total,0);

      await state.store.close();
      state = fixture(directory,{roster:[other]});
      state.store.requestRegistration(owner.email);
      assert.equal(state.account(owner.email).sub,owner.sub);
      assert.equal(state.account(owner.email).status,'REVOKED');
      assert.equal(state.mail(owner.email),undefined);

      state.failMail();
      assert.throws(() => state.store.requestRegistration(newAddress),/synthetic queue failure/);
      assert.equal(state.account(newAddress),undefined);
      assert.equal(state.mail(newAddress),undefined);
      assert.equal(state.db.prepare('SELECT count(*) AS total FROM account_registrations').get().total,0);
    } finally { await state.store.close(); }
  }));
} else {
  const state = fixture(workerData.directory);
  try {
    const barrier = new Int32Array(workerData.signal);
    if (Atomics.add(barrier,0,1) === 0) assert.notEqual(Atomics.wait(barrier,0,1,5000),'timed-out');
    else Atomics.notify(barrier,0);
    state.store.requestRegistration(workerData.email);
  } finally {
    await state.store.close();
    parentPort.close();
  }
}
