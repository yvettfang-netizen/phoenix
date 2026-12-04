import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import nodemailer from 'nodemailer';
import smtpServer from 'smtp-server';
import {createMailOutbox} from './outbox.mjs';
import {createGmailSmtpTransport,createSmtpTransport} from './smtp.mjs';

const issuer = 'https://localhost:8443/canonical-identity';
const from = 'phoenix@example.invalid';
const teacher = {email:'teacher@example.invalid',sub:'teacher-pilot'};
const student = {email:'student@example.invalid',sub:'student-pilot'};
const token = () => randomBytes(32).toString('base64url');
const link = (kind, value) => `${issuer}/${kind}?token=${value}`;

test('outbox records roll back atomically, survive a reopen and retry without raw link persistence', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'phoenix-mail-test-'));
  const database = join(directory, 'core.sqlite');
  let now = Date.now();
  let failure = true;
  const received = [];
  const encryptionKey = randomBytes(32);
  const transport = {async send(mail) {
    received.push(mail);
    if (failure) throw new Error('Transient SMTP service failure');
  }};
  let db = new DatabaseSync(database);
  let worker;
  const begin = () => createMailOutbox({db, issuer, from, approvedRecipients:[teacher,student],
    encryptionKey, transport, clock:() => now});
  const invite = {...teacher, kind:'activate', link:link('activate',token()),expiresAt:now+600_000};

  try {
    worker = begin();
    db.exec('BEGIN IMMEDIATE');
    worker.enqueue(invite);
    assert.equal(worker.pendingCount(),1);
    db.exec('ROLLBACK');
    assert.equal(worker.pendingCount(),0);
    assert.throws(() => worker.enqueue({...invite,email:student.email}), /outside/);
    assert.throws(() => worker.enqueue({...invite,link:invite.link.replace('localhost','wrong.invalid')}), /outside/);
    assert.throws(() => worker.enqueue({...invite,link:'malformed'}), /outside/);
    worker.enqueue(invite);
    const persisted = Buffer.from(db.prepare('SELECT ciphertext FROM core_email_outbox').get().ciphertext);
    assert(!persisted.includes(Buffer.from(invite.link)) && !persisted.includes(Buffer.from(invite.email)));
    assert.deepEqual(await worker.dispatchDue(),{sent:0,retried:1,discarded:0});
    assert.equal(worker.pendingCount(),1);
    await worker.stop();
    db.close();

    db = new DatabaseSync(database);
    assert.throws(() => createMailOutbox({db,issuer,from,approvedRecipients:[teacher,student],
      encryptionKey:randomBytes(32),transport,clock:() => now}), /does not unlock/);
    worker = begin();
    failure = false;
    assert.equal((await worker.dispatchDue()).sent,0);
    now += 5_000;
    const dispatch = worker.dispatchDue();
    assert.equal(worker.dispatchDue(),dispatch);
    assert.deepEqual(await dispatch,{sent:1,retried:0,discarded:0});
    assert.equal(worker.pendingCount(),0);
    assert.equal(received.length,2);
    assert.equal(received[0].messageId,received[1].messageId);
    assert(received[1].text.includes(invite.link));
    assert.equal(received[1].text.split('\n').filter(line => line.startsWith('https://')).length,1);
    assert.equal(received[1].to,teacher.email);
  } finally {
    await worker?.stop();
    db.close();
    rmSync(directory,{recursive:true});
  }
});

test('no delivery for expired, superseded, cancelled and tampered messages', async () => {
  const db = new DatabaseSync(':memory:');
  let now = Date.now();
  const delivered = [];
  const worker = createMailOutbox({db,issuer,from,approvedRecipients:[teacher,student],
    encryptionKey:randomBytes(32),transport:{async send(mail) { delivered.push(mail); }},clock:() => now});
  const reset = (account, lifetime = 60_000) => ({...account,kind:'reset',link:link('reset',token()),expiresAt:now+lifetime});
  try {
    const older = reset(teacher);
    const newer = reset(teacher);
    worker.enqueue(older);
    worker.enqueue(newer);
    worker.enqueue(reset(student,200));
    now += 300;
    assert.deepEqual(await worker.dispatchDue(),{sent:1,retried:0,discarded:1});
    assert.equal(delivered.length,1);
    assert(delivered[0].text.includes(newer.link));
    assert(!delivered[0].text.includes(older.link));
    worker.enqueue(reset(student));
    worker.invalidate(student.sub);
    assert.equal(worker.pendingCount(),0);
    worker.enqueue(reset(teacher));
    db.prepare('UPDATE core_email_outbox SET ciphertext=?').run(randomBytes(80));
    assert.deepEqual(await worker.dispatchDue(),{sent:0,retried:0,discarded:1});
    assert.equal(delivered.length,1);
  } finally {
    await worker.stop();
    db.close();
  }
});

test('activation and reset emails share the fixed sign-in page without putting the token in it', async () => {
  const db = new DatabaseSync(':memory:');
  const delivered = [];
  const loginUrl = 'https://academy.example.invalid/__pilot/zh/login';
  const options = {db, issuer, from, approvedRecipients:[teacher], encryptionKey:randomBytes(32),
    transport:{async send(mail) { delivered.push(mail); }}};
  let worker;
  try {
    for (const url of [loginUrl+'?token=example',loginUrl+'#hint',loginUrl.replace('https:','http:'),
      loginUrl.replace('academy.example.invalid','name@academy.example.invalid'),issuer+'/activate']) {
      assert.throws(() => createMailOutbox({...options,loginUrl:url}), /Invalid Core email outbox configuration/);
    }
    worker = createMailOutbox({...options,loginUrl});
    const invite = link('activate',token());
    const reset = link('reset',token());
    const expiresAt = Date.now()+60_000;
    worker.enqueue({...teacher,kind:'activate',link:invite,expiresAt});
    worker.enqueue({...teacher,kind:'reset',link:reset,expiresAt});
    assert.deepEqual(await worker.dispatchDue(),{sent:2,retried:0,discarded:0});
    for (const [subject, url] of [['Set your Phoenix password',invite],['Reset your Phoenix password',reset]]) {
      const mail = delivered.find(message => message.subject === subject);
      assert(mail?.text.includes('single-use'));
      assert.deepEqual(mail.text.split('\n').filter(line => line.startsWith('https://')),[url,loginUrl]);
    }
  } finally {
    await worker?.stop();
    db.close();
  }
});

test('registration verification mail requires the exact recipient at enqueue and rechecks it before delivery', async () => {
  const db = new DatabaseSync(':memory:');
  const registered = {sub:'registration-fixture',email:'new-learner@example.invalid'};
  const pending = new Map([[registered.sub,registered.email]]);
  const checks = [];
  const delivered = [];
  const loginUrl = 'https://academy.example.invalid/__pilot/zh/login';
  const worker = createMailOutbox({db,issuer,from,approvedRecipients:[teacher],encryptionKey:randomBytes(32),loginUrl,
    allowRegisteredRecipient(recipient) {
      checks.push(recipient);
      return recipient.kind === 'activate' && pending.get(recipient.sub) === recipient.email;
    },
    transport:{async send(mail) { delivered.push(mail); }}});
  const verification = {...registered,kind:'activate',link:link('activate',token()),expiresAt:Date.now()+60_000};
  try {
    for (const spoof of [{sub:'registration-other'}, {email:teacher.email}, {sub:teacher.sub},
      {email:registered.email.toUpperCase()}, {kind:'reset',link:link('reset',token())}]) {
      assert.throws(() => worker.enqueue({...verification,...spoof}), /outside/);
    }
    assert.equal(worker.pendingCount(),0);

    worker.enqueue(verification);
    assert.deepEqual(await worker.dispatchDue(),{sent:1,retried:0,discarded:0});
    const expectedRecipient = {...registered,kind:'activate'};
    assert.deepEqual(checks.slice(-2),[expectedRecipient,expectedRecipient]);
    assert.equal(delivered[0].to,registered.email);
    assert.equal(delivered[0].subject,'Verify your email for Nova Hall');
    assert.match(delivered[0].text,/^Open this single-use link to verify your email and set your Phoenix password\./);
    assert.deepEqual(delivered[0].text.split('\n').filter(line => line.startsWith('https://')),[verification.link,loginUrl]);

    worker.enqueue({...verification,link:link('activate',token())});
    pending.delete(registered.sub);
    assert.deepEqual(await worker.dispatchDue(),{sent:0,retried:0,discarded:1});
    assert.deepEqual(checks.slice(-2),[expectedRecipient,expectedRecipient]);
    assert.equal(worker.pendingCount(),0);
    assert.equal(delivered.length,1);
  } finally {
    await worker.stop();
    db.close();
  }
});

test('a student sign-in alias delivers only to the recorded guardian mailbox', async () => {
  const db = new DatabaseSync(':memory:');
  const delivered = [];
  const guardian = {email:'guardian@example.invalid',sub:'guardian-pilot'};
  const options = {db,issuer,from,encryptionKey:randomBytes(32),
    transport:{async send(mail) { delivered.push(mail); }}};
  const open = deliveryEmail => createMailOutbox({...options,approvedRecipients:[guardian,{...student,deliveryEmail}]});
  const invitation = {...student,kind:'activate',link:link('activate',token()),expiresAt:Date.now()+60_000};
  let worker = open(guardian.email);
  try {
    assert.throws(()=>worker.enqueue({...invitation,email:guardian.email}),/outside/);
    worker.enqueue(invitation);
    assert.deepEqual(await worker.dispatchDue(),{sent:1,retried:0,discarded:0});
    assert.equal(delivered[0].to,guardian.email);
    assert(delivered[0].text.includes('启明堂登录名: '+student.email));
    worker.enqueue({...invitation,link:link('activate',token())});
    await worker.stop();
    worker = open('new-guardian@example.invalid');
    assert.deepEqual(await worker.dispatchDue(),{sent:0,retried:0,discarded:1});
    assert.equal(delivered.length,1);
  } finally {
    await worker.stop();
    db.close();
  }
});

test('Student ID is sent only to the configured guardian and cannot change while an invite is queued', async () => {
  const db = new DatabaseSync(':memory:');
  const messages = [];
  const guardian = {email:'guardian@example.invalid',sub:'guardian-pilot'};
  const studentId = 'NH-2345-6789';
  const options = {db,issuer,from,encryptionKey:randomBytes(32),
    loginUrl:'https://academy.example.invalid/__pilot/zh/login',
    transport:{async send(message) { messages.push(message); }}};
  const open = id => createMailOutbox({...options,approvedRecipients:[
    guardian,{...student,deliveryEmail:guardian.email,studentId:id},
  ]});
  const invite = {...student,kind:'activate',link:link('activate',token()),expiresAt:Date.now()+60_000};
  let worker = open(studentId);
  try {
    worker.enqueue({...invite,studentId:'NH-ABCD-2345'});
    worker.enqueue({...guardian,kind:'activate',link:link('activate',token()),expiresAt:invite.expiresAt});
    assert.deepEqual(await worker.dispatchDue(),{sent:2,retried:0,discarded:0});
    const studentInvite = messages.find(message=>message.text.includes(invite.link));
    assert.equal(studentInvite.to,guardian.email);
    assert.match(studentInvite.text,/Student ID \/ 学生编号: NH-2345-6789/);
    assert.match(studentInvite.text,/use your Student ID and password/);
    assert(!studentInvite.text.includes('NH-ABCD-2345'));
    const guardianInvite = messages.find(message=>message!==studentInvite);
    assert.doesNotMatch(guardianInvite.text,/Student ID/);

    worker.enqueue({...invite,link:link('activate',token())});
    await worker.stop();
    worker = open('NH-ABCD-2345');
    assert.deepEqual(await worker.dispatchDue(),{sent:0,retried:0,discarded:1});
    assert.equal(messages.length,2);
  } finally {
    await worker.stop();
    db.close();
  }
});

test('SMTP requires TLS before credentials or mail on a non-STARTTLS server', async () => {
  let authentication = 0;
  let submissions = 0;
  const {SMTPServer} = smtpServer;
  const receiver = new SMTPServer({
    secure:false, disabledCommands:['STARTTLS'], authOptional:false,
    onAuth(_auth,_session,callback) { authentication++; callback(null,{user:'fixture'}); },
    onData(stream,_session,callback) { submissions++; stream.resume(); stream.once('end',() => callback()); },
  });
  await new Promise(resolve => receiver.listen(0,'127.0.0.1',resolve));
  try {
    const transport = createSmtpTransport({host:'127.0.0.1',port:receiver.server.address().port,mode:'starttls',
      servername:'localhost',user:'fixture',password:token()});
    await assert.rejects(transport.send({from,to:teacher.email,subject:'Fixture mail',text:'Test fixture',
      messageId:'<mail-fixture@example.invalid>'}), /^Error: SMTP submission failed$/);
    assert.equal(authentication,0);
    assert.equal(submissions,0);
  } finally {
    await new Promise(resolve => receiver.close(resolve));
  }
});

const gmailSender = 'smtp.fixture@gmail.com';
const appPassword = () => randomBytes(8).toString('hex');

test('Gmail direct and loopback routes authenticate using the exact Gmail TLS hostname', async t => {
  const options = [];
  t.mock.method(nodemailer,'createTransport',config => {
    options.push(config);
    return {async verify(){return true;},async sendMail(){assert.fail('Preflight must not submit mail');}};
  });
  const password = appPassword();
  const direct = createGmailSmtpTransport({sender:gmailSender,password:password.match(/.{4}/g).join(' ')});
  const alternate = createGmailSmtpTransport({sender:gmailSender,password,host:'smtp.googlemail.com'});
  const forwarded = createGmailSmtpTransport({sender:gmailSender,password,port:587,loopbackForwardPort:1587});
  assert.deepEqual(await direct.preflight(), {status:'AUTHENTICATED',route:'direct',mode:'tls'});
  assert.deepEqual(await alternate.preflight(), {status:'AUTHENTICATED',route:'direct',mode:'tls'});
  assert.deepEqual(await forwarded.preflight(), {status:'AUTHENTICATED',route:'loopback-forward',mode:'starttls'});
  assert.deepEqual(options.map(({host,port,secure,requireTLS,ignoreTLS}) => ({host,port,secure,requireTLS,ignoreTLS})),[
    {host:'smtp.gmail.com',port:465,secure:true,requireTLS:false,ignoreTLS:false},
    {host:'smtp.googlemail.com',port:465,secure:true,requireTLS:false,ignoreTLS:false},
    {host:'127.0.0.1',port:1587,secure:false,requireTLS:true,ignoreTLS:false},
  ]);
  for (const config of options) {
    assert.deepEqual(config.tls,{servername:'smtp.gmail.com',minVersion:'TLSv1.2',rejectUnauthorized:true});
    assert.deepEqual(config.auth,{user:gmailSender,pass:password});
    assert.equal(config.forceAuth,true);
    assert.equal(config.logger,false);
    assert.equal(config.debug,false);
  }
});

test('Gmail allows only its configured hosts and keeps the alternate host direct', () => {
  const config = {sender:gmailSender,password:appPassword()};
  assert.throws(() => createGmailSmtpTransport({...config,host:'mail.example.invalid'}),/Invalid Gmail SMTP host/);
  assert.throws(() => createGmailSmtpTransport({...config,host:'127.0.0.1'}),/Invalid Gmail SMTP host/);
  assert.throws(() => createGmailSmtpTransport({
    ...config,host:'smtp.googlemail.com',loopbackForwardPort:2465,
  }),/requires a direct connection/);
});

test('Gmail rejects a different sender and returns only a redacted auth failure', async t => {
  t.mock.method(nodemailer,'createTransport',() => ({
    async verify(){throw Object.assign(new Error('provider detail'),{code:'EAUTH',response:'private provider detail'});},
    async sendMail(){assert.fail('The other sender must never reach the relay');},
  }));
  const config = {sender:gmailSender,password:appPassword()};
  const transport = createGmailSmtpTransport(config);
  assert.throws(() => createGmailSmtpTransport({...config,port:25}),/requires port/);
  assert.throws(() => createGmailSmtpTransport({...config,loopbackForwardPort:'1587'}),/forwarding port/);
  assert.throws(() => createGmailSmtpTransport({...config,sender:'smtp@example.invalid'}),/exact Gmail/);
  assert.throws(() => createGmailSmtpTransport({...config,password:'password-with-a-newline\n'}),/app password/);
  await assert.rejects(transport.send({from:'other@gmail.com'}),{permanent:true});
  assert.deepEqual(await transport.preflight(),{status:'FAILED',reason:'AUTHENTICATION_REJECTED',route:'direct',mode:'tls'});
});

test('Gmail forwarded STARTTLS rejects a plaintext relay before authentication or mail', async () => {
  let authentication = 0;
  let submissions = 0;
  const {SMTPServer} = smtpServer;
  const receiver = new SMTPServer({secure:false,disabledCommands:['STARTTLS'],authOptional:false,
    onAuth(_auth,_session,callback){authentication++;callback(null,{user:'fixture'});},
    onData(stream,_session,callback){submissions++;stream.resume();stream.once('end',()=>callback());},
  });
  await new Promise(resolve => receiver.listen(0,'127.0.0.1',resolve));
  try {
    const transport = createGmailSmtpTransport({sender:gmailSender,password:appPassword(),port:587,
      loopbackForwardPort:receiver.server.address().port});
    assert.deepEqual(await transport.preflight(),{status:'FAILED',reason:'TLS_UNAVAILABLE',route:'loopback-forward',mode:'starttls'});
    assert.equal(authentication,0);
    assert.equal(submissions,0);
  } finally {
    await new Promise(resolve => receiver.close(resolve));
  }
});

test('Gmail forwarded implicit TLS rejects an untrusted relay certificate before authentication', async () => {
  let authentication = 0;
  const {SMTPServer} = smtpServer;
  const receiver = new SMTPServer({secure:true,authOptional:false,
    onAuth(_auth,_session,callback){authentication++;callback(null,{user:'fixture'});},
  });
  // The fixture's bundled certificate is not trusted by the Gmail transport.
  receiver.on('error', () => {});
  await new Promise(resolve => receiver.listen(0,'127.0.0.1',resolve));
  try {
    const transport = createGmailSmtpTransport({sender:gmailSender,password:appPassword(),
      loopbackForwardPort:receiver.server.address().port});
    assert.equal((await transport.preflight()).status,'FAILED');
    assert.equal(authentication,0);
  } finally {
    await new Promise(resolve => receiver.close(resolve));
  }
});
