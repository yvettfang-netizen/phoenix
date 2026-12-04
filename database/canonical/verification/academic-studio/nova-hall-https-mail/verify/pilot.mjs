import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {readFile,writeFile} from 'node:fs/promises';
import {get} from 'node:https';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {startBroker} from '../core/server.mjs';
import {createMailOutbox} from '../mail/outbox.mjs';
import {createSmtpTransport} from '../mail/smtp.mjs';
import {startV5HttpsPilot} from '../v5/serve-v5-https.mjs';
import {startSmtpCapture} from './smtp-capture.mjs';
import {verifyCorePasswordTeachingBrowser} from './teaching-browser.mjs';
import {createSimulatedClassroom,rehearseClassroom} from './mock-classroom.mjs';
import {verifyBusinessBrowserAudit} from './audit.mjs';
import {openCat4Practice} from '../v5/cat4/practice.mjs';

const accountPassword = () => randomBytes(12).toString('base64url');
const teacherApi = '/api/academy/teacher/workspace';
const roles = ['teacher','student','guardian'];

async function coreOrigin() {
  const listener = createServer();
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const {port} = listener.address();
  await new Promise((resolve,reject) => listener.close(error => error ? reject(error) : resolve()));
  return `https://127.0.0.1:${port}`;
}

const probe = (url, ca) => new Promise((resolve,reject) => {
  get(url,{ca,timeout:4000},response => {
    const tls = response.socket.getProtocol();
    const status = response.statusCode;
    response.resume();
    response.once('end',() => resolve({status,tls}));
  }).once('error',reject).once('timeout',function () {this.destroy(new Error('HTTPS probe timed out'));});
});

async function signIn({page,origin,issuer,entry,expected = true}) {
  await page.goto(`${origin}/__pilot/login`);
  await page.waitForURL(url => url.href.startsWith(`${issuer}/authorize`));
  await page.getByLabel('Email',{exact:true}).fill(entry.email);
  await page.getByLabel('Password',{exact:true}).fill(entry.password);
  const submit = page.waitForResponse(response => response.request().method()==='POST' &&
    response.url()===`${issuer}/authorize`);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  assert.equal((await submit).status(),expected ? 303 : 401);
  if (expected) await page.waitForURL(`${origin}/__pilot/${entry.workspace}`);
}

async function enterPassword(page,link,value) {
  await page.goto(link);
  await page.getByLabel('Password',{exact:true}).fill(value);
  await page.getByLabel('Confirm password',{exact:true}).fill(value);
  await page.getByRole('button',{name:'Set password',exact:true}).click();
  assert.equal((await page.request.get(link)).status(),410,'setup or reset link is single-use');
}

async function browserPage(browser,origins,role) {
  const context = await browser.newContext({serviceWorkers:'block',locale:'en-GB',
    viewport:role==='student'?{width:390,height:844}:{width:1280,height:920}});
  await context.route('**/*',route => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  return {context,page};
}

async function holdVerifiedFixture(issuer,origin) {
  console.log(JSON.stringify({status:'PRIVATE_FIXTURE_READY',issuer,v5:origin}));
  await new Promise(resolve => {
    const finish = () => {
      process.removeListener('SIGTERM',finish);
      process.removeListener('SIGINT',finish);
      resolve();
    };
    process.once('SIGTERM',finish);
    process.once('SIGINT',finish);
  });
}

function setUpActors(actors,issuer,query,binderPool,ipad,brandedLogin) {
  const entries = roles.map(workspace => ({...actors[workspace],workspace,
    sub:`https-mail-${workspace}`,email:`nova-hall.${workspace}@example.invalid`,password:accountPassword()}));
  if (ipad) {
    const student = entries.find(entry => entry.workspace === 'student');
    student.email = 'student-a@signin.example.invalid';
    student.deliveryEmail = entries.find(entry => entry.workspace === 'guardian').email;
    entries.push({...actors.otherStudent,workspace:'student',sub:'https-mail-other-student',
      email:'student-b@signin.example.invalid',deliveryEmail:'other-guardian@example.invalid',password:accountPassword()});
    if (brandedLogin) {
      student.student = true;
      entries.at(-1).student = true;
      entries.push({workspace:'student',sub:'https-mail-unactivated-student',email:'inactive@signin.example.invalid',
        student:true,deliveryEmail:'inactive-guardian@example.invalid',password:accountPassword(),unactivated:true});
    }
  }
  const bySubject = new Map(entries.filter(entry=>!entry.unactivated).map(entry => [entry.sub,entry]));
  // Seed only the isolated Canonical fixture. Native staff and family mappings
  // use their own trusted channels and the same Academy authorization checks.
  const values = [...bySubject.values()].filter(entry => entry.workspace !== 'teacher').map((entry,index) => {
    assert.match(entry.principalId,/^[0-9a-f-]{36}$/i);
    return `('01930000-0000-7000-8000-00000000019${index}','${issuer}','${entry.sub}','${entry.principalId}','ACTIVE')`;
  });
  query(`INSERT INTO auth.external_identities(external_identity_id,issuer,subject,principal_id,status) VALUES ${values.join(',')}`);

  return {entries,async resolveActor({issuer:checkedIssuer,subject}) {
    const entry = checkedIssuer===issuer && bySubject.get(subject);
    if (!entry) return null;
    const {workspace,principalId,personId,channel,familyId} = entry;
    if (workspace !== 'teacher') {
      const {rows:[record]} = await binderPool.query('SELECT auth.resolve_external_identity($1,$2) AS id',[issuer,subject]);
      if (record?.id !== principalId) return brandedLogin ? undefined : null;
    }
    return {workspace,principalId,personId,channel,familyId};
  }};
}

function simulateElapsedClass(query, slotId) {
  assert.match(slotId,/^[0-9a-f-]{36}$/i);
  const start = query(`WITH elapsed AS (
    UPDATE learning.schedule_slot SET starts_at=statement_timestamp()-interval '2 hours',
      ends_at=statement_timestamp()-interval '2 hours'+(ends_at-starts_at)
    WHERE slot_id='${slotId}' AND status='SCHEDULED' RETURNING slot_id,starts_at,ends_at
  ) UPDATE learning.schedule_slot_participant participant SET starts_at=elapsed.starts_at,ends_at=elapsed.ends_at
    FROM elapsed WHERE participant.slot_id=elapsed.slot_id
    RETURNING floor(extract(epoch FROM elapsed.starts_at)*1000)::bigint`);
  assert.match(start,/^\d+$/);
  return Number(start);
}

export async function runHttpsVerification({root,query,actors,refs,appPool,binderPool,mediaStore,native}) {
  const {NOVA_HTTPS_SCRATCH:scratch,NOVA_HTTPS_EVIDENCE:output,
    NOVA_HTTPS_ASSETS:assetDirectory,NOVA_IPAD_BANK:ipadBank,NOVA_LOGIN_V11:loginV11,
    NOVA_HALL_AOYU_ART_FILE:aoyuArtFile} = process.env;
  const brandedLogin = loginV11 === '1';
  if (brandedLogin) assert(ipadBank,'Branded login verification requires the approved CAT4 fixture');
  const playwrightModule = process.env.ACADEMY_PLAYWRIGHT_MODULE ?? 'playwright';
  const startedAt = new Date().toISOString();
  const ca = await readFile(join(scratch,'ca.pem'));
  const tls = async key => ({key:await readFile(join(scratch,`${key}.key`)),cert:await readFile(join(scratch,`${key}.pem`)),ca});
  const [coreTls,v5Tls,mailTls,pins] = await Promise.all([tls('core'),tls('v5'),tls('mail'),
    readFile(join(scratch,'browser-pins.json'),'utf8').then(JSON.parse)]);
  const core = await coreOrigin();
  const issuer = `${core}/canonical-identity`;
  const clientId = 'nova-hall-https-mail-verification';
  const clientSecret = randomBytes(48).toString('base64url');
  const {entries,resolveActor} = setUpActors(actors,issuer,query,binderPool,Boolean(ipadBank),brandedLogin);
  const approvedRecipients = entries.map(({email,sub,deliveryEmail,student}) => ({email,sub,deliveryEmail,student}));
  const sender = 'nova-hall@example.invalid';
  const user = 'test-account';
  const mailPassword = randomBytes(24).toString('base64url');
  const require = createRequire(import.meta.url);
  const {chromium} = require(playwrightModule);
  const authorizedSubjects = entries.filter(({workspace}) => workspace==='teacher' || workspace==='student')
    .map(({sub}) => sub);
  let browser,broker,sink,v5,classroom,practice;
  try {
    let cat4,correctById;
    if (ipadBank) {
      const bank = JSON.parse(await readFile(ipadBank,'utf8'));
      practice = openCat4Practice(join(scratch,'cat4.sqlite'));
      const {version,counts} = practice.install(bank);
      assert.equal(version,'2697d666bf41c3fe15e68b7619f153d0481f7ea58489f05c51258b162abab733');
      assert.equal(Object.keys(counts).length,4);
      assert(Object.values(counts).every(({approved,review})=>approved===25 && review===0));
      correctById = new Map(bank.questions.map(({id,answer})=>[id,answer]));
      const cohortId = 'synthetic-ipad-cat4';
      practice.activate(cohortId,version);
      cat4 = {practice,cohortId,members:{teacher:entries.find(entry=>entry.workspace==='teacher').sub,
        student:entries.filter(entry=>entry.workspace==='student').map(entry=>entry.sub)}};
    }
    v5 = await startV5HttpsPilot({checkout:root,issuer,clientId,clientSecret,resolveActor,
      appPool,binderPool,mediaStore,assetDirectory,tls:v5Tls,cat4,brandedLogin,
      handleSimulatedRoom(request,{origin,core}) {
        classroom ??= createSimulatedClassroom(origin,core,{authorizedSubjects});
        return classroom.handle(request);
      }});
    const {origin} = v5;
    assert.match(origin,/^https:\/\/localhost:\d+$/);
    const registrationEmail = 'signup-guardian@example.invalid';
    const recipients = entries.map(entry => entry.deliveryEmail ?? entry.email);
    if (brandedLogin) recipients.push(registrationEmail);
    sink = await startSmtpCapture({tls:mailTls,user,password:mailPassword,from:sender,recipients});
    const transport = createSmtpTransport({mode:'tls',host:'127.0.0.1',port:sink.port,
      servername:'localhost',ca,user,password:mailPassword});
    const encryptionKey = randomBytes(32);
    const novaHallLoginLogo = brandedLogin ? await readFile(join(root,
      'website/phoenix-nova-website-v5/public/brand/official/v3/phoenix-nova-header@2x.png')) : undefined;
    broker = await startBroker({origin:core,clientId,clientSecret,redirectUri:`${origin}/__pilot/oidc/callback`,
      stateDir:join(native.owned,'core-https'),mode:'local-test',tls:coreTls,approvedRecipients,
      novaHallLoginLogo,
      novaHallAoyuArt:aoyuArtFile ? await readFile(aoyuArtFile) : undefined,
      registrationEnabled:brandedLogin,
      mailFactory:({db,issuer,clock,allowRegisteredRecipient,assignedStudentId}) =>
        createMailOutbox({db,issuer,clock,from:sender,approvedRecipients,encryptionKey,transport,allowRegisteredRecipient,assignedStudentId})});
    const endpoints = [issuer + '/.well-known/openid-configuration', origin + '/__pilot/login'];
    const secured = await Promise.all(endpoints.map(address => probe(address,ca)));
    assert.deepEqual(secured.map(item => item.status),[200,303]);
    assert(secured.every(item => /^TLSv1\.[23]$/.test(item.tls)));
    await assert.rejects(probe(endpoints[0],[]),error =>
      ['UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN'].includes(error.code));
    console.log('PASS Core and V5 TLS certificate and hostname validation, private CA required');

    for (const entry of entries) {
      entry.studentId = broker.store.assignedStudentId(entry.sub);
      broker.store.invite({email:entry.email,sub:entry.sub});
    }
    assert.throws(() => broker.store.invite({email:'not-approved@example.invalid',sub:'unapproved-recipient'}));
    assert.deepEqual(await broker.mail.dispatchDue(),{sent:entries.length,retried:0,discarded:0});
    assert.equal(sink.count,entries.length);
    if (ipadBank) {
      const {verifyIpadStudent} = await import('./ipad-student-browser.mjs');
      const experience = brandedLogin ? await import('./login-v11-browser.mjs') : null;
      await verifyIpadStudent({playwright:require(playwrightModule),entries,sink,issuer,origin,core,output,refs,
        signIn,enterPassword,practice,correctById,cohortId:cat4.cohortId,
        loginExperience:experience && {signIn:experience.signInBranded,
          verify:options=>experience.verifyLoginV11({...options,registrationEmail,broker,sink,enterPassword})},
        revokeStudent(sub) {
          assert.equal(sub,'https-mail-student');
          const count = query(`WITH revoked AS (UPDATE auth.external_identities
            SET status='DISABLED', disabled_at=clock_timestamp()
            WHERE issuer='${issuer}' AND subject='${sub}' RETURNING 1) SELECT count(*) FROM revoked`);
          assert.equal(count,'1');
        }});
      return;
    }
    browser = await chromium.launch({headless:true,
      executablePath:process.env.NOVA_HTTPS_BROWSER,
      args:[`--ignore-certificate-errors-spki-list=${pins.core},${pins.v5}`]});
    const origins = new Set([origin,core]);
    const workspaces = {};
    for (const entry of entries) {
      const pageAndContext = await browserPage(browser,origins,entry.workspace);
      await enterPassword(pageAndContext.page,sink.linkFor({...entry,issuer,kind:'activate'}),entry.password);
      await signIn({page:pageAndContext.page,origin,issuer,entry});
      workspaces[entry.workspace] = pageAndContext;
      const cookie = (await pageAndContext.context.cookies(origin)).find(cookie => cookie.name==='__Host-nova-oidc-session');
      assert(cookie?.secure && cookie.httpOnly && cookie.sameSite==='Lax');
    }
    console.log('PASS three activation emails received over authenticated SMTP with TLS; HTTPS activation, role redirects and secure cookies confirmed');

    assert.equal((await v5.request('/__pilot/simulated-room')).status,404);
    const teaching = await verifyCorePasswordTeachingBrowser({origin,workspaces,refs,output,withAskwise:true,
      runSimulatedClassroom:details => rehearseClassroom({origin,workspaces,refs,output,classroom,...details,
        elapseSimulatedClass:slotId => simulateElapsedClass(query,slotId)})});
    verifyBusinessBrowserAudit({teaching,actors,query});
    const teacher = entries.find(entry => entry.workspace==='teacher');
    const {page,context} = await browserPage(browser,origins,'teacher');
    await page.goto(`${origin}/__pilot/login`);
    await page.getByRole('link',{name:'Forgot your password?',exact:true}).click();
    await page.getByLabel('Email',{exact:true}).fill(teacher.email);
    await page.getByRole('button',{name:'Send reset link',exact:true}).click();
    assert.deepEqual(await broker.mail.dispatchDue(),{sent:1,retried:0,discarded:0});
    assert.equal(sink.count,4);
    const replacement = {...teacher,password:accountPassword()};
    await enterPassword(page,sink.linkFor({...teacher,issuer,kind:'reset'}),replacement.password);
    assert.equal((await workspaces.teacher.context.request.get(origin+teacherApi)).status(),401);
    await signIn({page,origin,issuer,entry:teacher,expected:false});
    await signIn({page,origin,issuer,entry:replacement});
    assert.equal((await context.request.get(origin+teacherApi)).status(),200);
    assert.equal((await context.request.post(origin+'/__pilot/logout',{headers:{origin},maxRedirects:0})).status(),303);
    assert.equal((await context.request.get(origin+teacherApi)).status(),401);
    console.log('PASS reset email received over authenticated SMTP with TLS; single-use reset, old V5 session denied and new password accepted');
    await writeFile(join(output,'result.json'),JSON.stringify({result:'PASS',startedAt,endedAt:new Date().toISOString(),
      environment:'LOCAL_VERIFIED_HTTPS_AND_SMTP',coreTls:secured[0].tls,v5Tls:secured[1].tls,
      smtp:'authenticated TLS to an isolated capture service',approvedActivationMessages:3,resetMessages:1,
      externalMessages:0,oldV5SessionStatus:401,canonicalMigrations:37,teaching},null,2)+'\n');
    await browser.close();
    browser = undefined;
    if (process.env.NOVA_HTTPS_HOLD_VERIFIED_FIXTURE === '1') await holdVerifiedFixture(issuer,origin);
  } finally {
    try { await browser?.close(); }
    finally {
      try { await broker?.close(); }
      finally {
        await Promise.allSettled([sink?.close(),v5?.close()]);
        practice?.close();
      }
    }
  }
}
