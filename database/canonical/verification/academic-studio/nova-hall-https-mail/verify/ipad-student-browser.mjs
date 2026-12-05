import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {publishAssignment,reviewAndPublish,submitAssignment} from './teaching-browser.mjs';

const home = '/__pilot/zh/student';
const cat4 = '/__pilot/zh/cat4';
const headings = ['CAT4 推理训练','今日课堂','我的作业','我的成长'];
const attemptForm = 'form[data-attempt]';
const meetingUrl = 'https://meeting.tencent.com/dm/NovaHallSyntheticIpad';

async function publishLesson(teacher,refs) {
  const scheduled = Math.ceil((Date.now() + 10*60_000) / 60_000) * 60_000;
  const localStart = await teacher.evaluate(timestamp=>{
    const day = new Date(timestamp);
    const pad = value=>String(value).padStart(2,'0');
    return day.getFullYear()+'-'+pad(day.getMonth()+1)+'-'+pad(day.getDate())+'T'+
      pad(day.getHours())+':'+pad(day.getMinutes());
  },scheduled);
  const calendar = teacher.getByRole('region',{name:'Online lesson calendar',exact:true});
  await calendar.getByLabel('Start date',{exact:true}).fill(localStart.slice(0,10));
  await calendar.getByLabel('End date',{exact:true}).fill(localStart.slice(0,10));
  const submit = async (path,button) => {
    const response = teacher.waitForResponse(item=>item.request().method()==='POST' && item.url().endsWith(path));
    await button.click();
    return response;
  };
  assert.equal((await submit('/lessons/availability',calendar.getByRole('button',{name:'Set availability'}))).status(),200);
  const roster = teacher.getByRole('combobox',{name:/^Authorised student and class/});
  await roster.locator(`option[value="${refs.classId}"]`).waitFor({state:'attached'});
  await roster.selectOption(refs.classId);
  await teacher.getByLabel('Start time',{exact:true}).fill(localStart);
  await teacher.getByLabel(/^Tencent Meeting URL/).fill(meetingUrl);
  const created = await submit('/lessons/create',teacher.getByRole('button',{name:'Create lesson',exact:true}));
  assert.equal(created.status(),201);
  return created.json();
}

async function verifyLayout(page) {
  const layout = await page.evaluate(() => ({
    viewport:innerWidth,content:document.documentElement.scrollWidth,
  }));
  assert(layout.content <= layout.viewport,JSON.stringify(layout));
  return layout;
}

async function verifyPracticeLayout(page) {
  const layout = await verifyLayout(page);
  const row = page.locator('fieldset[data-question]:visible');
  const answer = await row.locator('label').first().boundingBox();
  const next = await page.locator('[data-next]').boundingBox();
  assert(answer.width>=44 && answer.height>=44);
  assert(next.width>=44 && next.height>=44);
  return {...layout,answerHeight:answer.height,nextHeight:next.height};
}

async function choose(page,option = 'A') {
  const row = page.locator(`${attemptForm} fieldset[data-question]:visible`);
  await row.locator(`input[type=radio][value="${option}"]`).check();
}

async function saved(page) {
  await page.locator('[data-save-status][data-state="saved"]').waitFor();
}

async function answerAndAdvance(page,option) {
  await choose(page,option);
  await saved(page);
  await page.locator('[data-next]').click();
  await saved(page);
}

async function start(page,origin) {
  await page.goto(origin+cat4);
  await page.locator('form').filter({has:page.locator('input[name="action"][value="start"]')})
    .getByRole('button').click();
  await page.waitForURL(url=>url.searchParams.has('attempt'));
  const attempt = new URL(page.url()).searchParams.get('attempt');
  assert.match(attempt,/^[0-9a-f-]{36}$/);
  await page.locator(attemptForm).waitFor();
  assert.equal(await page.locator(`${attemptForm} fieldset[data-question]`).count(),8);
  return attempt;
}

async function finish(page,origin,attempt) {
  const incomplete = await page.locator('[data-submit]').isEnabled();
  assert.equal(incomplete,true);
  await page.locator('[data-submit]').click();
  const confirm = page.locator('[data-confirm-submit]');
  await confirm.waitFor();
  const responsePromise = page.waitForResponse(response => {
    const request = response.request();
    return new URL(response.url()).pathname===cat4 && request.method()==='POST' &&
      new URLSearchParams(request.postData()).get('action')==='submit';
  });
  await confirm.click();
  const response = await responsePromise;
  assert([200,303].includes(response.status()),'submission status '+response.status());
  await page.waitForURL(url=>url.searchParams.get('attempt')===attempt);
  await page.locator('[data-attempt-score]').waitFor();
  const request = response.request();
  const repeat = await page.request.post(origin+cat4,{headers:{origin,
    'content-type':'application/x-www-form-urlencoded',accept:'application/json'},data:request.postData(),maxRedirects:0});
  assert([200,303].includes(repeat.status()),'submit replay status '+repeat.status());
}

export async function verifyIpadStudent({playwright,entries,sink,issuer,origin,core,output,refs,signIn,enterPassword,
  practice,correctById,cohortId,revokeStudent,loginExperience}) {
  const startedAt = new Date().toISOString();
  const {chromium,webkit,devices} = playwright;
  const student = entries.find(entry=>entry.sub==='https-mail-student');
  const other = entries.find(entry=>entry.sub==='https-mail-other-student');
  const teacher = entries.find(entry=>entry.workspace==='teacher');
  const guardian = entries.find(entry=>entry.workspace==='guardian');
  const browser = await chromium.launch();
  let safari;
  const contextFor = async (engine,profile={}) => {
    const context = await engine.newContext({...profile,ignoreHTTPSErrors:true,serviceWorkers:'block',
      timezoneId:'Asia/Shanghai'});
    context.setDefaultTimeout(10000);
    await context.route('**/*',route => [origin,core].includes(new URL(route.request().url()).origin) ?
      route.continue() : route.abort());
    return context;
  };
  const authenticate = async (context,entry,touch=false) => {
    const page = await context.newPage();
    if (loginExperience) {
      await loginExperience.signIn({page,origin,issuer,entry,touch,locale:touch ? 'zh' : 'en'});
    } else if (touch) {
      await page.goto(origin+'/__pilot/zh/login');
      await page.waitForURL(url=>url.href.startsWith(issuer+'/authorize?'));
      await page.getByLabel('Email',{exact:true}).fill(entry.email);
      await page.getByLabel('Password',{exact:true}).fill(entry.password);
      await page.getByRole('button',{name:'Sign in',exact:true}).tap();
      await page.waitForURL(origin+'/__pilot/zh/'+entry.workspace);
    } else await signIn({page,origin,issuer,entry});
    return page;
  };
  const screenshot = (page,name) => page.screenshot({path:join(output,name+'.png'),animations:'disabled'});
  const results = [];
  try {
    const setup = await contextFor(browser);
    const activated = await setup.newPage();
    for (const entry of entries.filter(account=>!account.unactivated)) {
      await enterPassword(activated,sink.linkFor({...entry,issuer,kind:'activate'}),entry.password);
    }
    await setup.close();
    if (loginExperience) {
      safari = await webkit.launch();
      await loginExperience.verify({browser,safari,devices,contextFor,origin,issuer,output,entries});
    }
    const teacherContext = await contextFor(browser);
    const teacherPage = await authenticate(teacherContext,teacher);
    const lesson = await publishLesson(teacherPage,refs);
    const assignment = await publishAssignment(teacherPage,refs,output);
    const guardianContext = await contextFor(browser);
    const guardianPage = await authenticate(guardianContext,guardian);
    const family = await guardianContext.request.get(origin+'/api/family-learning');
    assert.equal(family.status(),200);
    const familyData = await family.json();
    assert(familyData.students.some(entry=>entry.ref===refs.studentRef));
    assert(!familyData.students.some(entry=>entry.ref===refs.otherStudentRef));
    assert.equal((await guardianContext.request.get(origin+cat4)).status(),403);

    const guest = await contextFor(browser);
    const guestPractice = await guest.request.get(origin+cat4,{maxRedirects:0});
    assert.equal(guestPractice.status(),303);
    assert.equal(guestPractice.headers().location,'/__pilot/zh/login');
    await guest.close();

    safari ??= await webkit.launch();
    const portrait = await contextFor(safari,devices['iPad Pro 11']);
    let page = await authenticate(portrait,student,true);
    await page.goto(origin+home);
    for (const heading of headings) await page.getByRole('heading',{name:heading,exact:true}).waitFor();
    await page.getByRole('heading',{name:'今天，继续你的思考之旅。',exact:true}).waitFor();
    await page.getByText('每天一点探索，让思考慢慢成长。',{exact:true}).waitFor();
    const from = new Date(Date.now()-86_400_000).toISOString();
    const until = new Date(Date.now()+86_400_000).toISOString();
    const calendar = await portrait.request.get(origin+'/api/academy/lessons/student-calendar',{params:{from,until}});
    assert.equal(calendar.status(),200);
    assert((await calendar.json()).lessons.some(entry=>entry.id===lesson.id));
    const today = page.getByRole('region',{name:'今日课堂',exact:true});
    await today.getByRole('button',{name:'选择课堂',exact:true}).first().tap();
    await today.locator(`a[href="${meetingUrl}"]`).waitFor();
    const assigned = await portrait.request.get(origin+'/api/academy/assignments');
    assert.equal(assigned.status(),200);
    assert((await assigned.json()).assignments.some(row=>row.title===assignment.title));
    results.push({profile:'WebKit iPad portrait',home:await verifyLayout(page)});
    await screenshot(page,'ipad-student-portrait');

    const first = await start(page,origin);
    const pending = practice.getAttempt(cohortId,student.sub,first);
    assert.equal(pending.questions.length,8);
    assert.equal(new Set(pending.questions.map(question=>question.id)).size,8);
    for (const domain of ['verbal','nonverbal','quantitative','spatial']) {
      assert.equal(pending.questions.filter(question=>question.type===domain).length,2);
    }
    assert(pending.questions.every(question=>!Object.hasOwn(question,'correctAnswer')&&!Object.hasOwn(question,'answer')));
    const unsolved = await page.content();
    assert(!unsolved.includes('data-review-result'));
    await page.locator('[data-submit]').click();
    await page.locator('[data-incomplete]').waitFor();
    results[0].practice = await verifyPracticeLayout(page);
    await screenshot(page,'ipad-cat4-portrait');
    for (const option of ['A','B','C']) await answerAndAdvance(page,option);
    await choose(page,'D');
    await saved(page);

    const fourth = practice.getAttempt(cohortId,student.sub,first);
    assert.equal(Object.keys(fourth.draft.answers).length,4);
    assert.equal(fourth.draft.index,3);
    await page.reload();
    assert.equal(await page.locator('fieldset[data-question]:visible input[value=D]').isChecked(),true);
    const originalViewport = page.viewportSize();
    await page.setViewportSize({width:originalViewport.height,height:originalViewport.width});
    await verifyPracticeLayout(page);
    assert.equal(await page.locator('fieldset[data-question]:visible input[value=D]').isChecked(),true);
    await page.setViewportSize(originalViewport);
    const otherTab = await portrait.newPage();
    await otherTab.goto(origin+home);
    await page.bringToFront();
    assert.equal(await page.locator('fieldset[data-question]:visible input[value=D]').isChecked(),true);
    await otherTab.close();

    const firstUrl = page.url();
    await portrait.close();
    const landscape = await contextFor(safari,devices['iPad Pro 11 landscape']);
    page = await authenticate(landscape,student,true);
    await page.goto(origin+home);
    await page.getByRole('heading',{name:headings[0],exact:true}).waitFor();
    const continuation = page.locator(`a[href="${cat4}?attempt=${first}"]`);
    await continuation.waitFor();
    results.push({profile:'WebKit iPad landscape',home:await verifyLayout(page)});
    await screenshot(page,'ipad-student-landscape');
    await continuation.click();
    assert.equal(page.url(),firstUrl);
    assert.equal(await page.locator('fieldset[data-question]:visible input[value=D]').isChecked(),true);
    results[1].practice = await verifyPracticeLayout(page);
    await screenshot(page,'ipad-cat4-landscape');
    await landscape.setOffline(true);
    await choose(page,'B');
    await page.waitForFunction(()=> {
      const state = document.querySelector('[data-save-status]')?.dataset.state;
      return state && state !== 'saved' && state !== 'saving';
    });
    assert.deepEqual(practice.getAttempt(cohortId,student.sub,first).draft.answers,fourth.draft.answers);
    await landscape.setOffline(false);
    await saved(page);
    assert.equal(practice.getAttempt(cohortId,student.sub,first).draft.answers[fourth.questions[3].id],'B');
    await page.locator('[data-next]').click();
    await saved(page);
    for (const option of ['A','A','A']) await answerAndAdvance(page,option);
    await choose(page,'ABCD'.split('').find(letter=>letter!==correctById.get(pending.questions[7].id)));
    await saved(page);
    await finish(page,origin,first);
    const result = practice.getAttempt(cohortId,student.sub,first);
    assert.equal(result.status,'completed');
    assert.equal(result.score,result.results.filter(row=>row.selected===correctById.get(row.id)).length);
    assert(result.results.every(row=>row.correctAnswer===correctById.get(row.id)));
    const missed = result.results.filter(row=>!row.correct).length;
    assert(missed > 0);
    await screenshot(page,'ipad-cat4-result');

    const phone = await contextFor(safari,{...devices['iPhone 13'],viewport:{width:390,height:844}});
    const phonePage = await authenticate(phone,student,true);
    await phonePage.goto(origin+home);
    await phonePage.getByRole('heading',{name:headings[0],exact:true}).waitFor();
    results.push({profile:'WebKit 390px phone',home:await verifyLayout(phonePage)});
    await screenshot(phonePage,'phone-student');
    const second = await start(phonePage,origin);
    results[2].practice = await verifyPracticeLayout(phonePage);
    for (const option of ['B','C','D','A','B','C','D']) await answerAndAdvance(phonePage,option);
    await choose(phonePage,'A');
    await saved(phonePage);
    await finish(phonePage,origin,second);
    assert.equal(practice.studentProgress(cohortId,student.sub).completed,2);

    const desktop = await contextFor(browser,{viewport:{width:1440,height:980}});
    const desktopPage = await authenticate(desktop,student);
    await desktopPage.goto(origin+home);
    await desktopPage.getByRole('heading',{name:headings[0],exact:true}).waitFor();
    results.push({profile:'Chromium desktop',home:await verifyLayout(desktopPage)});
    await screenshot(desktopPage,'desktop-student');
    await desktopPage.goto(origin+cat4+'?view=history');
    await desktopPage.locator(`a[href="${cat4}?attempt=${first}"]`).first().waitFor();
    await desktopPage.locator(`a[href="${cat4}?attempt=${second}"]`).first().waitFor();
    await screenshot(desktopPage,'cat4-history');
    await desktopPage.goto(origin+cat4+'?view=mistakes');
    await desktopPage.locator(`a[href*="attempt=${first}"]`).first().waitFor();
    await screenshot(desktopPage,'cat4-mistakes');
    await start(desktopPage,origin);
    results[3].practice = await verifyPracticeLayout(desktopPage);

    const assignmentPage = await landscape.newPage();
    const openAssignment = current => current.getByText('Open assignments and teacher feedback',{exact:true}).click();
    await assignmentPage.goto(origin+'/__pilot/en/student');
    const attempt = await submitAssignment(assignmentPage,assignment,output,openAssignment);
    await reviewAndPublish({teacher:teacherPage,guardian:guardianPage,origin,assignment,attempt,refs,withAskwise:true,output});
    await assignmentPage.reload();
    await openAssignment(assignmentPage);
    await assignmentPage.getByLabel('Published work').selectOption(assignment.assignmentId);
    await assignmentPage.getByRole('region',{name:'Published teacher feedback'}).getByText(/Synthetic teacher feedback/).waitFor();
    await screenshot(assignmentPage,'ipad-student-assignment-feedback');

    const outsider = await contextFor(browser);
    await authenticate(outsider,other);
    assert.equal((await outsider.request.get(origin+cat4+'?attempt='+first)).status(),404);
    assert.equal((await desktop.request.post(origin+cat4,{headers:{origin},form:{
      action:'publish',version:pending.version,
    },maxRedirects:0})).status(),403);
    assert.equal((await desktop.request.get(origin+'/api/academy/teacher/workspace')).status(),403);
    assert.equal((await phone.request.post(origin+'/__pilot/logout',{headers:{origin},maxRedirects:0})).status(),303);
    assert.equal((await phone.request.get(origin+cat4,{maxRedirects:0})).status(),303);
    revokeStudent(student.sub);
    assert.equal((await desktop.request.get(origin+cat4+'?attempt='+first,{maxRedirects:0})).status(),303);
    if (loginExperience) {
      await loginExperience.signIn({page:desktopPage,origin,issuer,entry:student,locale:'en',expectedPath:'/__pilot/oidc/callback'});
      assert.equal((await desktop.request.get(origin+cat4,{maxRedirects:0})).status(),303);
    }
    const hash = createHash('sha256');
    for (const filename of ['workspace.html','preview.js','preview.css','logo.png','pcm-recorder.js']) {
      hash.update(filename).update(await readFile(join(process.env.NOVA_HTTPS_ASSETS,filename)));
    }
    await writeFile(join(output,'ipad-acceptance.json'),JSON.stringify({
      status:'PASS',startedAt,endedAt:new Date().toISOString(),revision:process.env.NOVA_IPAD_REVISION ?? null,
      environment:'Isolated loopback HTTPS, Phoenix Core, Canonical PostgreSQL, SQLite rehearsal and local SMTP only',
      fixtureEntry:origin+home,bankVersion:pending.version,workbenchDigest:hash.digest('hex'),
      realIpad:'IPAD_DEVICE_UAT_NOT_RUN',profiles:results,
      checks:['Guardian mailbox delivery and independent Core account','Authorized class, assignment submission and published feedback',
        'Eight unique questions, two per domain',
        'Four saved answers through reload and fresh login','Offline acknowledged only after persisted reconnect',
        'Versioned score and repeat submit idempotency','Two historical rounds and mistakes','Cross student and family refused',
        'Anonymous, student publishing, teacher-only data, signed-out and revoked denied'],
    },null,2)+'\n');
    console.log('PASS isolated iPad student browser acceptance');
  } finally {
    await Promise.allSettled([safari?.close(),browser.close()]);
  }
}
