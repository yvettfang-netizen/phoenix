import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export async function buildTeachingWorkspaceAssets({embeddedPilot = false} = {}) {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const website = path.join(root,'website/phoenix-nova-website-v5');
  const require = createRequire(path.join(website,'package.json'));
  const {build} = require('esbuild');
  const bundle = await build({
    stdin:{loader:'tsx', resolveDir:website, contents:`
      import {createRoot} from 'react-dom/client';
      import {AcademyOnlineWorkspace} from './components/academy-online-workspace';
      import {AcademyAssignmentWorkspace} from './components/academy-assignment-workspace';
      import {AcademyReportsWorkspace} from './components/academy-reports-workspace';
      import {AcademyStudentHome} from './components/academy-student-home';
      import {FamilyLearningP1} from './components/family-learning-p1';
      const segments = location.pathname.split('/').filter(Boolean);
      const locale = segments[1] === 'zh' ? 'zh' : 'en';
      const workspace = segments.at(-1);
      createRoot(document.getElementById('root')).render(workspace === 'guardian' ?
        <FamilyLearningP1 locale={locale}/> :
        workspace === 'student' && ${embeddedPilot} && document.body.dataset.cat4Enabled === 'true' ?
          <AcademyStudentHome locale={locale}/> :
        workspace === 'reviewer' ? <AcademyReportsWorkspace locale={locale}/> :
        <><div id="nova-courses"><AcademyOnlineWorkspace locale={locale} workspace={workspace} embeddedPilot={${embeddedPilot}}/></div>
          <div id="nova-assignments"><AcademyAssignmentWorkspace locale={locale} workspace={workspace}/></div>
          {workspace === 'teacher' && <div id="nova-reports"><AcademyReportsWorkspace locale={locale}/></div>}</>);
    `},
    bundle:true, format:'iife', jsx:'automatic', outdir:'dist', write:false,nodePaths:[path.join(website,'node_modules')],
    entryNames:'preview',
    ...(embeddedPilot ? {define:{'process.env.NODE_ENV':'"production"'}} : {}),
    alias:{'next/image':fileURLToPath(new URL('./nova-hall-https-mail/release/workbench-image.tsx',import.meta.url))},
    plugins:[{name:'synthetic-workspace-navigation',setup(plugin){
      plugin.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'test'}));
      plugin.onLoad({filter:/^link$/,namespace:'test'},()=>({
        loader:'jsx',contents:'export default function Link(p) { return <a {...p}/> }',resolveDir:website,
      }));
    }}],
  });
  const js = bundle.outputFiles.find(file=>file.path.endsWith('.js')).contents;
  const workspaceCss = bundle.outputFiles.find(file=>file.path.endsWith('.css'))?.text ?? '';
  const publicFiles = path.join(website,'public');
  const {readFileSync} = await import('node:fs');
  const logo = readFileSync(path.join(publicFiles,'brand/official/v3/phoenix-nova-bilingual-b@2x.png'));
  const pcmRecorder = readFileSync(path.join(publicFiles,'academy/pcm-recorder.js'),'utf8');
  const familyCss = readFileSync(path.join(website,'components/family-center-v2.css'),'utf8');
  const css = familyCss + '\n' + workspaceCss + '\n.brand-asset{height:auto;width:100%;max-width:230px}';
  const page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Academy synthetic verification</title><link rel="stylesheet" href="/__pilot/preview.css"><body style="font:16px system-ui;margin:0"><main id="root"></main><script src="/__pilot/preview.js"></script></body></html>';
  return {js,css,logo,pcmRecorder,page};
}

export async function prepareTeachingScreenshots({privateGuide=false,studentName}) {
  if (!process.env.ACADEMY_PLAYWRIGHT_MODULE) return null;
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const website = path.join(root,'website/phoenix-nova-website-v5');
  const require = createRequire(path.join(website,'package.json'));
  const {chromium} = require(process.env.ACADEMY_PLAYWRIGHT_MODULE);
  const directory = path.join(root,'out/academy-consolidation/teaching-screenshots',
    privateGuide ? 'private-'+process.argv[2] : process.argv[2]);
  await mkdir(directory,{recursive:true});
  const {js,css,logo,pcmRecorder,page} = await buildTeachingWorkspaceAssets();
  return {
    serve(req,res) {
      const file = req.url === '/__pilot/preview.js' ? [js,'text/javascript'] :
        req.url === '/__pilot/preview.css' ? [css,'text/css'] :
        req.url === '/academy/pcm-recorder.js' ? [pcmRecorder,'text/javascript; charset=utf-8'] :
        req.url === '/brand/official/v3/phoenix-nova-bilingual-b@2x.png' ? [logo,'image/png'] :
        /^\/__pilot\/(?:zh\/)?(teacher|student|guardian|reviewer)$/.test(req.url) ? [page,'text/html; charset=utf-8'] : null;
      if (!file) return false;
      res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'private, no-store'});
      res.end(file[0]);
      return true;
    },
    async changeLearningReport({origin,tokens,record,actor}) {
      const teacher=actor==='teacher';
      const browser=await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      try {
        const context=await browser.newContext({viewport:teacher?{width:390,height:852}:{width:1440,height:1000}});
        await context.addCookies([{name:'academy_fixture',value:tokens[actor],url:origin,httpOnly:true}]);
        const page=await context.newPage();
        await page.goto(origin+'/__pilot/'+actor);
        const entry=page.locator(`[data-report-id="${record.id}"]`);
        await entry.getByText(record.summary,{exact:true}).waitFor();
        const button=entry.getByRole('button',{name:teacher?'Submit for review':'Publish',exact:true});
        const [response]=await Promise.all([
          page.waitForResponse(res=>res.url()===origin+'/api/academy/reports/transition'&&res.request().method()==='POST'),
          button.click(),
        ]);
        assert.equal(response.status(),200);
        assert.equal((await response.json()).status,teacher?'SUBMITTED':'PUBLISHED');
        await entry.getByText(teacher?'Submitted':'Published',{exact:true}).waitFor();
        assert.equal(await button.count(),0);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
        await page.getByRole('region',{name:'Teaching records and reports'}).screenshot({
          path:path.join(directory,`lesson09-learning-report-${actor}.png`),animations:'disabled'});
      } finally { await browser.close(); }
    },
    async schedule({origin,tokens,startsAt,meetingUrl}) {
      const browser = await chromium.launch({
        headless:true, ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {}),
      });
      const timezone='Asia/Hong_Kong';
      const context = await browser.newContext({timezoneId:timezone,viewport:{width:1440,height:1000}});
      try {
        await context.addCookies([{name:'academy_fixture',value:tokens.teacher,url:origin,httpOnly:true}]);
        const page = await context.newPage();
        await page.goto(origin+'/__pilot/teacher');
        await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
        await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
        await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();

        const roster = page.getByRole('combobox',{name:/^Authorised student and class/});
        const studentClass = roster.getByRole('option',{name:studentName});
        await studentClass.waitFor({state:'attached'});
        assert.equal(await studentClass.count(),1);
        const classId = await studentClass.getAttribute('value');
        assert(classId,'the scheduling roster must provide a Canonical class id');
        await roster.selectOption(classId);
        const localStart=new Intl.DateTimeFormat('sv-SE',{timeZone:timezone,dateStyle:'short',timeStyle:'short',
          hourCycle:'h23'}).format(new Date(startsAt)).replace(' ','T');
        await page.getByLabel('Start time',{exact:true}).fill(localStart);
        await page.getByLabel(/^Tencent Meeting URL/).fill(meetingUrl);

        const createResponse = page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method()==='POST'
            && url.origin===origin
            && url.pathname==='/api/academy/lessons/create';
        });
        const [response] = await Promise.all([
          createResponse,
          page.getByRole('button',{name:'Create lesson',exact:true}).click(),
        ]);
        assert.equal(response.status(),201,'browser lesson creation must return HTTP 201');
        const scheduled=response.request().postDataJSON();
        assert.equal(scheduled.timezone,timezone);
        assert.equal(new Date(scheduled.startsAt).toISOString(),startsAt);
        const payload = await response.json();
        assert(payload && typeof payload.id==='string','browser lesson creation must return {id}');
        assert.equal(page.url(),origin+'/__pilot/teacher');
        assert.equal(context.pages().length,1,'lesson creation must not navigate to an external meeting');
        return {id:payload.id};
      } finally {
        await context.close();
        await browser.close();
      }
    },
    async publishLesson09({origin,tokens,preset,privateNote}) {
      const browser = await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      const context = await browser.newContext({viewport:{width:1440,height:1000}});
      try {
        await context.addCookies([{name:'academy_fixture',value:tokens.teacher,url:origin,httpOnly:true}]);
        const page = await context.newPage();
        await page.goto(origin+'/__pilot/teacher');
        const roster = page.getByLabel('Authorized roster');
        const target = roster.locator('option').filter({hasText:studentName});
        await target.waitFor({state:'attached'});
        await roster.selectOption(await target.getAttribute('value'));
        const form = page.locator('form').filter({hasText:'Create an exercise'}).first();
        // A reusable teacher-reviewed lesson must not inherit a previous exercise's rubric.
        await form.getByLabel('Reuse an ASKWISE topic').selectOption('ELLIPSE_VIETA');
        await form.locator('summary').filter({hasText:'Numeric rubric (optional)'}).click();
        await form.getByLabel('Expected number').fill('36');
        await form.getByLabel('Expected unit').fill('beads');
        await form.getByLabel('Practice prompt').fill('Previous exercise only.');
        const buttonName = preset.key.includes('-class-') ? 'Lesson 09 class template (60 min)' : 'Lesson 09 homework template (30 min)';
        await form.getByRole('button',{name:buttonName,exact:true}).click();
        for (const label of ['Reuse an ASKWISE topic','Expected number','Expected unit','Practice prompt']) {
          assert.equal(await form.getByLabel(label).inputValue(),'');
        }
        assert.equal(await form.getByLabel('Exercise key').inputValue(),preset.key);
        assert.equal(await form.getByLabel('Title').inputValue(),preset.title);
        assert.equal(await form.getByLabel('Question').inputValue(),preset.question);
        const [created] = await Promise.all([
          page.waitForResponse(r=>new URL(r.url()).pathname==='/api/academy/exercises/create' && r.request().method()==='POST'),
          form.getByRole('button',{name:'Save draft',exact:true}).click(),
        ]);
        assert.equal(created.status(),201);
        const draft = await created.json();
        await page.getByText('Exercise version saved.',{exact:true}).waitFor();
        const publishForm = page.locator('form').filter({hasText:'Review and assign'}).first();
        await publishForm.getByLabel('Answer review notes').fill(privateNote);
        const [published] = await Promise.all([
          page.waitForResponse(r=>new URL(r.url()).pathname==='/api/academy/assignments/publish' && r.request().method()==='POST'),
          publishForm.getByRole('button',{name:'Confirm review and publish',exact:true}).click(),
        ]);
        assert.equal(published.status(),201);
        const output = await published.json();
        assert.equal(output.versionId,draft.versionId);
        await page.getByText(/Published assignment /).waitFor();
        return {exerciseId:draft.exerciseId,versionId:draft.versionId,assignmentId:output.assignmentId};
      } finally {
        await context.close();
        await browser.close();
      }
    },
    async submitLesson09({origin,tokens,preset,assignmentId,versionId,raw}) {
      const browser = await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      const context = await browser.newContext({viewport:{width:390,height:852}});
      try {
        await context.addCookies([{name:'academy_fixture',value:tokens.student,url:origin,httpOnly:true}]);
        const page = await context.newPage();
        await page.goto(origin+'/__pilot/student');
        await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
        await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
        await page.getByText('Nova Hall | Student Workspace',{exact:true}).first().waitFor();

        const published = page.getByLabel('Published work');
        const option = published.locator('option').filter({hasText:preset.title});
        await option.waitFor({state:'attached'});
        assert.equal(await option.count(),1,'the published Lesson 09 title must be unique');
        assert.equal(await option.getAttribute('value'),assignmentId);
        await published.selectOption(assignmentId);

        await page.getByRole('heading',{name:preset.title,exact:true}).waitFor();
        const answer = page.getByLabel('Your independent response');
        const responseForm = page.locator('form').filter({has:answer});
        const question = page.getByText(preset.question,{exact:true});
        await question.waitFor();
        assert.equal(await question.textContent(),preset.question);
        await answer.fill(raw);
        const classroom = page.getByRole('region',{name:'Classroom lesson plan',exact:true});
        const goals = classroom.getByRole('region',{name:'Learning goals'});
        assert.deepEqual(await goals.getByRole('listitem').allTextContents(),preset.lessonPlan.goals);
        const [firstSection,secondSection] = preset.lessonPlan.sections;
        const start = classroom.getByRole('button',{name:'Start step-by-step lesson'});
        const previous = classroom.getByRole('button',{name:'Previous',exact:true});
        const next = classroom.getByRole('button',{name:'Next',exact:true});
        await start.click();
        await classroom.getByText(firstSection.body,{exact:true}).waitFor();
        assert(await previous.isDisabled());
        await next.click();
        await classroom.getByText(secondSection.body,{exact:true}).waitFor();
        assert.equal(await classroom.getByText(firstSection.body,{exact:true}).count(),0);
        await previous.click();
        await classroom.getByText(firstSection.body,{exact:true}).waitFor();
        await classroom.getByRole('button',{name:'Show full worksheet'}).click();
        assert.equal(await question.textContent(),preset.question);
        await start.click();
        assert.equal(await answer.inputValue(),raw);
        const lessonKind = preset.key.includes('-class-') ? 'class' : 'homework';
        await page.screenshot({path:path.join(directory,'lesson09-classroom-'+lessonKind+'-mobile.png'),fullPage:true,animations:'disabled'});

        const [response] = await Promise.all([
          page.waitForResponse(res => {
            const url = new URL(res.url());
            return res.request().method()==='POST' && url.origin===origin
              && url.pathname==='/api/academy/assignments/submit';
          }),
          responseForm.getByRole('button',{name:'Submit response',exact:true}).click(),
        ]);
        assert.equal(response.status(),201,'browser Lesson 09 submission must return HTTP 201');
        const request = response.request().postDataJSON();
        assert(request && typeof request==='object','student submission must send JSON');
        assert.equal(request.assignmentId,assignmentId);
        assert.equal(request.versionId,versionId);
        assert.equal(request.previousAttemptId,null);
        assert.equal(typeof request.requestId,'string');
        assert.deepEqual(request.answer,{response:raw});
        const attempt = await response.json();
        assert(attempt && typeof attempt.attemptId==='string','submission response must return {attemptId}');
        assert.equal(attempt.assignmentId,assignmentId);
        assert.equal(attempt.versionId,versionId);
        const submitted = page.getByRole('status').filter({hasText:'Submitted with attempt reference'}).first();
        await submitted.waitFor();
        assert((await submitted.textContent())?.includes(attempt.attemptId));
        const geometry = await page.evaluate(() => ({
          viewport:document.documentElement.clientWidth, content:document.documentElement.scrollWidth,
        }));
        assert(geometry.content<=geometry.viewport,'student submission workspace must fit a 390px viewport');
        assert.equal(page.url(),origin+'/__pilot/student');
        assert.equal(context.pages().length,1,'student submission must stay in the synthetic preview');
        return {request,attempt};
      } finally {
        await context.close();
        await browser.close();
      }
    },
    async submitYear8Practice({origin,tokens,code,title,prompt,submission,criteria}) {
      const browser=await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      try {
        const context=await browser.newContext({viewport:{width:390,height:852}});
        await context.addCookies([{name:'academy_fixture',value:tokens.student,url:origin,httpOnly:true}]);
        const page=await context.newPage();
        await page.goto(origin+'/__pilot/student');
        const published=page.getByLabel('Published work');
        await published.getByRole('option',{name:title,exact:true}).waitFor({state:'attached'});
        await published.selectOption(submission.assignmentId);
        const visiblePrompt=page.getByText(prompt,{exact:true});
        assert.equal(await visiblePrompt.textContent(),prompt);
        const workspace=page.getByRole('region',{name:'ASKWISE assignments'});
        assert(!(await workspace.textContent()).includes(criteria));
        const response=workspace.getByLabel('Your independent response');
        await response.fill(submission.answer.response);
        assert.equal(await response.inputValue(),submission.answer.response);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
        await workspace.screenshot({path:path.join(directory,`year8-${code.toLowerCase()}-mobile.png`),animations:'disabled'});
        const [saved]=await Promise.all([
          page.waitForResponse(res=>res.url()===origin+'/api/academy/assignments/submit'&&res.request().method()==='POST'),
          workspace.getByRole('button',{name:'Submit response',exact:true}).click(),
        ]);
        assert.equal(saved.status(),201);
        const attempt=await saved.json();
        assert.equal(attempt.assignmentId,submission.assignmentId);
        assert.equal(attempt.versionId,submission.versionId);
        await page.getByRole('status').filter({hasText:attempt.attemptId}).waitFor();
        await page.reload();
        await published.getByRole('option',{name:title,exact:true}).waitFor({state:'attached'});
        await published.selectOption(submission.assignmentId);
        await workspace.getByText('Your latest response is saved.',{exact:true}).waitFor();
        return {attempt,submission:saved.request().postDataJSON()};
      } finally {
        await browser.close();
      }
    },
    async recordLesson09Audio({origin,tokens,preset,assignmentId,versionId,previousAttemptId}) {
      const browser = await chromium.launch({headless:true,
        args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'],
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      const studentContext = await browser.newContext({viewport:{width:390,height:852}});
      let studentClosed = false;
      try {
        await studentContext.addCookies([{name:'academy_fixture',value:tokens.student,url:origin,httpOnly:true}]);
        const page = await studentContext.newPage();
        const latestAttempt = async () => {
          const response=await page.request.get(origin+'/api/academy/assignments');
          assert.equal(response.status(),200);
          return (await response.json()).assignments.find(item=>item.id===assignmentId)?.latestAttemptId;
        };
        assert.equal(await latestAttempt(),previousAttemptId);
        await page.goto(origin+'/__pilot/student');
        await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
        await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
        await page.getByText('Nova Hall | Student Workspace',{exact:true}).first().waitFor();

        const published = page.getByLabel('Published work');
        const option = published.locator('option').filter({hasText:preset.title});
        await option.waitFor({state:'attached'});
        assert.equal(await option.count(),1,'the published Lesson 09 title must be unique');
        assert.equal(await option.getAttribute('value'),assignmentId);
        await published.selectOption(assignmentId);

        await page.getByRole('heading',{name:preset.title,exact:true}).waitFor();
        assert.equal(await page.getByText(preset.question,{exact:true}).textContent(),preset.question);
        await page.getByText('Your latest response is saved.',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Try again',exact:true}).click();
        const responseForm = page.locator('form').filter({has:page.getByLabel('Your independent response')});
        await responseForm.getByLabel('Your independent response').fill('Synthetic speaking notes for the Lesson 09 recording.');

        await responseForm.getByRole('button',{name:'Start recording',exact:true}).click();
        const stop = responseForm.getByRole('button',{name:'Stop recording',exact:true});
        await stop.waitFor();
        assert(await responseForm.getByRole('button',{name:'Submit revision',exact:true}).isDisabled(),
          'recording must finish before the student can submit');
        // Keep the fake stream active long enough for the real worklet to emit
        // samples; a zero-duration WAV is rejected by the Canonical media gate.
        await page.waitForTimeout(1000);
        await stop.click();
        const preview = responseForm.getByLabel('Recording preview',{exact:true});
        await preview.waitFor();
        assert(await preview.getAttribute('src'),'the recorder must create a preview URL');

        const [response] = await Promise.all([
          page.waitForResponse(res => {
            const url = new URL(res.url());
            return res.request().method()==='POST' && url.origin===origin
              && url.pathname==='/api/academy/assignments/submit-media';
          }),
          responseForm.getByRole('button',{name:'Submit revision',exact:true}).click(),
        ]);
        assert.equal(response.status(),201,'browser Lesson 09 audio submission must return HTTP 201');
        const submitted = await response.json();
        assert(submitted && typeof submitted.attemptId==='string','media submission must return {attemptId}');
        assert.equal(submitted.assignmentId,assignmentId);
        assert.equal(submitted.versionId,versionId);
        assert.equal(submitted.replayed,false);
        assert.equal(submitted.media?.mediaType,'audio/wav');
        assert(Number.isSafeInteger(submitted.media?.byteLength) && submitted.media.byteLength>44,
          'browser recording must contain non-empty WAV samples');

        const status = page.getByText(/Attachment submitted with attempt reference/).first();
        await status.waitFor();
        assert((await status.textContent())?.includes(submitted.attemptId));
        await page.getByText('Your latest response is saved.',{exact:true}).waitFor();
        assert.equal(await latestAttempt(),submitted.attemptId);
        const mediaUrl = '/api/academy/attempts/media?attemptId='+encodeURIComponent(submitted.attemptId);
        const history = page.getByRole('region',{name:'Submitted attachments',exact:true});
        await history.waitFor();
        const ownAudio = history.locator(`audio[aria-label="Submitted speaking recording"][src="${mediaUrl}"]`);
        const ownDownload = history.locator(`a[download][href="${mediaUrl}"]`);
        await ownAudio.waitFor();
        await ownDownload.waitFor();
        assert.equal(await ownAudio.count(),1,'student history must show the submitted recording');
        assert.equal(await ownDownload.count(),1,'student history must show one own download URL');
        assert.equal(await ownDownload.getAttribute('href'),mediaUrl);
        assert.equal(page.url(),origin+'/__pilot/student');
        assert.equal(studentContext.pages().length,1,'student recording must stay in the synthetic preview');
        const geometry = await page.evaluate(() => ({
          viewport:document.documentElement.clientWidth, content:document.documentElement.scrollWidth,
        }));
        assert(geometry.content<=geometry.viewport,'student audio workspace must fit a 390px viewport');
        await page.screenshot({path:path.join(directory,'lesson09-audio-'+
          (preset.key.includes('-class-')?'class':'homework')+'-student-mobile.png'),
          fullPage:true,animations:'disabled'});

        await studentContext.close();
        studentClosed = true;

        const teacherContext = await browser.newContext({viewport:{width:1440,height:1000}});
        try {
          await teacherContext.addCookies([{name:'academy_fixture',value:tokens.teacher,url:origin,httpOnly:true}]);
          const teacherPage = await teacherContext.newPage();
          await teacherPage.goto(origin+'/__pilot/teacher');
          await teacherPage.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await teacherPage.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await teacherPage.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();

          const roster = teacherPage.getByLabel('Authorized roster');
          const student = roster.locator('option').filter({hasText:studentName});
          await student.waitFor({state:'attached'});
          assert.equal(await student.count(),1);
          await roster.selectOption(await student.getAttribute('value'));

          const queue = teacherPage.getByLabel('Attempts awaiting feedback');
          const queued = queue.locator(`option[value="${submitted.attemptId}"]`);
          await queued.waitFor({state:'attached'});
          assert.equal(await queued.count(),1,'teacher queue must contain the exact audio attempt');
          await queue.selectOption(submitted.attemptId);
          const [detailResponse] = await Promise.all([
            teacherPage.waitForResponse(res => {
              const url = new URL(res.url());
              return res.request().method()==='GET' && url.origin===origin
                && url.pathname==='/api/academy/attempts/detail'
                && url.searchParams.get('attemptId')===submitted.attemptId;
            }),
            teacherPage.getByRole('button',{name:'Load response',exact:true}).click(),
          ]);
          assert.equal(detailResponse.status(),200,'teacher audio attempt detail must return HTTP 200');
          const detail = await detailResponse.json();
          assert.equal(detail.attemptId,submitted.attemptId);
          assert.equal(detail.versionId,versionId);
          assert.deepEqual(detail.media,{mediaType:'audio/wav',byteLength:submitted.media.byteLength});

          const teacherAudio = teacherPage.getByLabel('Submitted speaking recording',{exact:true});
          const teacherDownload = teacherPage.locator(`a[download][href="${mediaUrl}"]`);
          await teacherAudio.waitFor();
          await teacherDownload.waitFor();
          assert.equal(await teacherAudio.getAttribute('src'),mediaUrl);
          await teacherAudio.evaluate(player => {
            player.preload='metadata';
            player.load();
          });
          await teacherPage.waitForFunction(src => {
            const player=document.querySelector('audio[src="'+src+'"]');
            return player?.readyState>=1 && player.duration>0 && player.duration<=60;
          },mediaUrl,{timeout:10000});
          assert.equal(await teacherDownload.count(),1,'teacher must show the exact own download URL');
          assert.equal(await teacherDownload.getAttribute('href'),mediaUrl);
          assert.equal(teacherPage.url(),origin+'/__pilot/teacher');
          assert.equal(teacherContext.pages().length,1,'teacher recording review must stay in the synthetic preview');
          await teacherPage.screenshot({path:path.join(directory,'lesson09-audio-'+
            (preset.key.includes('-class-')?'class':'homework')+'-teacher-desktop.png'),
            fullPage:true,animations:'disabled'});
        } finally {
          await teacherContext.close();
        }
        return submitted;
      } finally {
        if (!studentClosed) await studentContext.close();
        await browser.close();
      }
    },
    async reviewLesson09({origin,tokens,preset,attemptId,versionId,raw,summary,mistakeReason,verifyBeforePublication}) {
      assert.equal(typeof verifyBeforePublication,'function','review helper requires the publication gate callback');
      const browser = await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      const context = await browser.newContext({viewport:{width:1440,height:1000}});
      try {
        await context.addCookies([{name:'academy_fixture',value:tokens.teacher,url:origin,httpOnly:true}]);
        const page = await context.newPage();
        await page.goto(origin+'/__pilot/teacher');
        await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
        await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
        await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();

        const roster = page.getByLabel('Authorized roster');
        const student = roster.locator('option').filter({hasText:studentName});
        await student.waitFor({state:'attached'});
        assert.equal(await student.count(),1);
        await roster.selectOption(await student.getAttribute('value'));

        const queue = page.getByLabel('Attempts awaiting feedback');
        const queued = queue.locator('option').filter({hasText:preset.title});
        await queued.waitFor({state:'attached'});
        assert.equal(await queued.count(),1,'the queued Lesson 09 title must be unique');
        assert.equal(await queued.getAttribute('value'),attemptId);
        await queue.selectOption(attemptId);
        const [detailResponse] = await Promise.all([
          page.waitForResponse(res => {
            const url = new URL(res.url());
            return res.request().method()==='GET' && url.origin===origin
              && url.pathname==='/api/academy/attempts/detail'
              && url.searchParams.get('attemptId')===attemptId;
          }),
          page.getByRole('button',{name:'Load response',exact:true}).click(),
        ]);
        assert.equal(detailResponse.status(),200,'teacher attempt detail must return HTTP 200');
        const detail = await detailResponse.json();
        assert.equal(detail.attemptId,attemptId);
        assert.equal(detail.versionId,versionId);
        assert.equal(detail.answer?.response,raw);
        const rawAnswer = page.getByText(raw,{exact:true});
        await rawAnswer.waitFor();
        assert.equal(await rawAnswer.count(),1,'teacher UI must show the exact raw answer once');

        const reviewForm = page.locator('form').filter({hasText:'Review an attempt'}).first();
        await reviewForm.getByLabel('Decision').selectOption('NEEDS_REVISION');
        assert.equal(await reviewForm.getByLabel('Decision').inputValue(),'NEEDS_REVISION');
        await reviewForm.getByLabel('Official feedback').fill(summary);
        await reviewForm.getByLabel('Mistake reason for student (optional)').fill(mistakeReason);
        if (preset.key.includes('-class-')) {
          await page.screenshot({path:path.join(directory,'lesson09-mistake-teacher-desktop.png'),fullPage:true,animations:'disabled'});
        }
        const [reviewResponse] = await Promise.all([
          page.waitForResponse(res => {
            const url = new URL(res.url());
            return res.request().method()==='POST' && url.origin===origin
              && url.pathname==='/api/academy/attempts/review';
          }),
          reviewForm.getByRole('button',{name:'Save teacher review',exact:true}).click(),
        ]);
        assert.equal(reviewResponse.status(),201,'browser teacher review must return HTTP 201');
        const reviewRequest = reviewResponse.request().postDataJSON();
        assert(reviewRequest && typeof reviewRequest==='object','teacher review must send JSON');
        assert.equal(reviewRequest.attemptId,attemptId);
        assert.equal(reviewRequest.versionId,versionId);
        assert.equal(reviewRequest.decision,'NEEDS_REVISION');
        assert.equal(reviewRequest.summary,summary);
        assert.equal(reviewRequest.mistakeReason,mistakeReason);
        assert.equal(typeof reviewRequest.requestId,'string');
        const review = await reviewResponse.json();
        assert(review && typeof review.reviewId==='string','teacher review response must return {reviewId}');
        assert.equal(review.attemptId,attemptId);
        await page.getByText('Teacher review saved. Guardian visibility begins after publication.',{exact:true}).waitFor();
        await verifyBeforePublication(review.reviewId);

        const [publicationResponse] = await Promise.all([
          page.waitForResponse(res => {
            const url = new URL(res.url());
            return res.request().method()==='POST' && url.origin===origin
              && url.pathname==='/api/academy/reviews/publish';
          }),
          page.getByRole('button',{name:'Publish official feedback',exact:true}).click(),
        ]);
        assert.equal(publicationResponse.status(),201,'browser review publication must return HTTP 201');
        const publicationRequest = publicationResponse.request().postDataJSON();
        assert(publicationRequest && typeof publicationRequest==='object','review publication must send JSON');
        assert.equal(publicationRequest.reviewId,review.reviewId);
        assert.equal(typeof publicationRequest.requestId,'string');
        const publication = await publicationResponse.json();
        assert(publication && typeof publication.reviewId==='string','publication response must return {reviewId}');
        assert.equal(publication.reviewId,review.reviewId);
        await page.getByText('Teacher feedback published.',{exact:true}).waitFor();
        assert.equal(page.url(),origin+'/__pilot/teacher');
        assert.equal(context.pages().length,1,'teacher review must stay in the synthetic preview');
        return {review,publication};
      } finally {
        await context.close();
        await browser.close();
      }
    },
    async captureGuardianLesson09({origin,tokens,preset,summary,guardianFixture}) {
      const browser = await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      try {
        for (const size of ['desktop','mobile']) {
          const viewport = size==='desktop'?{width:1440,height:1000}:{width:390,height:852};
          const context = await browser.newContext({viewport});
          try {
            await context.addCookies([{name:'academy_fixture',value:tokens.guardian,url:origin,httpOnly:true}]);
            const page = await context.newPage();
            await page.goto(origin+'/__pilot/guardian');
            if (preset.key.includes('-class-')) {
              for (const value of [guardianFixture.publicCard,guardianFixture.publicReport]) {
                const disclosure = page.locator('details').filter({has:page.getByText(value,{exact:true})});
                await disclosure.locator('summary').click();
              }
              await page.getByText(guardianFixture.publicCard,{exact:true}).waitFor();
              await page.getByText(guardianFixture.publicReport,{exact:true}).waitFor();
              await page.getByText('Late',{exact:true}).waitFor();
              for (const value of [guardianFixture.privateCard,guardianFixture.privateReport,guardianFixture.retractedReport]) {
                assert.equal(await page.getByText(value,{exact:true}).count(),0);
              }
              const fits = await page.evaluate(() => document.documentElement.scrollWidth<=document.documentElement.clientWidth);
              assert(fits,'guardian course, attendance and progress must fit the viewport');
              await page.screenshot({path:path.join(directory,'lesson09-guardian-operations-'+size+'.png'),
                fullPage:true,animations:'disabled'});
            }
            const practice = page.getByRole('button',{name:'ASKWISE practice',exact:true});
            await practice.waitFor();
            await practice.click();
            await page.getByText(preset.title,{exact:true}).waitFor();
            await page.getByText(summary,{exact:true}).waitFor();
            for (const marker of ['SYNTHETIC_PRIVATE_','SYNTHETIC_TEACHER_ONLY_REVIEW_NOTE_','SYNTHETIC_RESPONSE_']) {
              assert.equal(await page.getByText(marker,{exact:false}).count(),0,
                `guardian projection must not expose ${marker}`);
            }
            if(size==='mobile') {
              const geometry = await page.evaluate(() => ({
                viewport:document.documentElement.clientWidth, content:document.documentElement.scrollWidth,
              }));
              assert(geometry.content<=geometry.viewport,'guardian ASKWISE practice must fit a 390px viewport');
            }
            await page.screenshot({path:path.join(directory,'lesson09-guardian-'+
              (preset.key.includes('-class-')?'class':'homework')+'-'+size+'.png'),fullPage:true,animations:'disabled'});
          } finally { await context.close(); }
        }
      } finally { await browser.close(); }
    },
    async captureLesson09({origin,tokens,presets,reviews,correction,teacherGuide}) {
      if (reviews) assert.equal(reviews.length,presets.length,'Lesson 09 reviews must follow preset order');
      const browser = await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      let correctedAttempt;
      try {
        for (const size of ['desktop','mobile']) {
          const viewport = size==='desktop'?{width:1440,height:1000}:{width:390,height:852};
          const context = await browser.newContext({viewport});
          try {
            await context.addCookies([{name:'academy_fixture',value:tokens.student,url:origin,httpOnly:true}]);
            const page = await context.newPage();
            await page.goto(origin+'/__pilot/student');
            const select = page.getByLabel('Published work');
            const mistakes = page.getByRole('region',{name:'Mistake review',exact:true});
            const rowFor = preset => mistakes.getByRole('listitem').filter({hasText:preset.title});
            const openQuestion = preset => rowFor(preset).getByRole('button',{name:'Review this question',exact:true}).click();
            for (const [index,preset] of presets.entries()) {
              await select.getByRole('option',{name:preset.title,exact:true}).waitFor({state:'attached'});
              if (reviews) {
                await rowFor(preset).getByText(reviews[index].mistakeReason,{exact:true}).waitFor();
                await openQuestion(preset);
                assert.equal(await select.inputValue(),reviews[index].assignmentId);
              } else {
                await select.selectOption({label:preset.title});
              }
              const question = page.getByText(preset.question,{exact:true});
              await question.waitFor();
              const classroom = page.getByRole('region',{name:'Classroom lesson plan',exact:true});
              assert.equal(await classroom.count(),1,'switching published work must remove the prior classroom');
              assert.equal(await question.textContent(),preset.question);
              assert.equal(await question.evaluate(el=>getComputedStyle(el).whiteSpace),'pre-wrap');
              await page.getByText('Your latest response is saved.',{exact:true}).waitFor();
              assert.equal(await page.getByRole('button',{name:'Submit response',exact:true}).count(),0);
              if (reviews) {
                const expected = reviews[index];
                assert(expected && typeof expected.summary==='string');
                const feedback = page.getByRole('region',{name:'Published teacher feedback',exact:true});
                await feedback.waitFor();
                await feedback.getByText(expected.summary,{exact:true}).waitFor();
                assert.equal(await feedback.getByText(expected.summary,{exact:true}).count(),1);
                await feedback.getByText('Needs revision',{exact:true}).waitFor();
                await feedback.getByText(expected.mistakeReason,{exact:true}).waitFor();
              }
              assert.equal(await page.getByText('SYNTHETIC_TEACHER_ONLY_REVIEW_NOTE_', {exact:false}).count(),0);
              assert.equal(await page.getByRole('button',{name:'Open Lesson 09 teacher guide'}).count(),0);
              assert.equal(await page.getByText('Class reference answers',{exact:true}).count(),0);
              if(size==='mobile') assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
              const lessonKind = preset.key.includes('-class-') ? 'class' : 'homework';
              await page.screenshot({path:path.join(directory,'lesson09-'+lessonKind+'-'+size+'.png'),fullPage:true,animations:'disabled'});
              if (size==='desktop') {
                await classroom.getByRole('button',{name:'Start step-by-step lesson'}).click();
                await classroom.getByRole('button',{name:'Next',exact:true}).click();
                await classroom.getByText(preset.lessonPlan.sections[1].body,{exact:true}).waitFor();
                await page.screenshot({path:path.join(directory,'lesson09-classroom-'+lessonKind+'-desktop.png'),fullPage:true,animations:'disabled'});
              }
            }
            if (reviews) {
              await page.screenshot({path:path.join(directory,'lesson09-mistake-student-'+size+'.png'),fullPage:true,animations:'disabled'});
            }
            if (correction && size==='mobile') {
              await openQuestion(presets[0]);
              await page.getByText('Your latest response is saved.',{exact:true}).waitFor();
              await page.getByRole('button',{name:'Try again',exact:true}).click();
              const answer = page.getByLabel('Your independent response');
              await answer.waitFor();
              assert.equal(await answer.count(),1,'switching published work must remove the prior answer form');
              const form = page.locator('form').filter({has:answer});
              await answer.fill(correction);
              const [response] = await Promise.all([
                page.waitForResponse(res=>res.request().method()==='POST' &&
                  new URL(res.url()).pathname==='/api/academy/assignments/submit'),
                form.getByRole('button',{name:'Submit revision',exact:true}).click(),
              ]);
              assert.equal(response.status(),201);
              const request = response.request().postDataJSON();
              assert.deepEqual(request.answer,{response:correction});
              assert.equal(request.assignmentId,reviews[0].assignmentId);
              assert.equal(request.versionId,reviews[0].versionId);
              assert.equal(request.previousAttemptId,reviews[0].attemptId);
              correctedAttempt=await response.json();
            }
          } finally { await context.close(); }
          const teacher = await browser.newContext({viewport});
          try {
            await teacher.addCookies([{name:'academy_fixture',value:tokens.teacher,url:origin,httpOnly:true}]);
            const page = await teacher.newPage();
            await page.goto(origin+'/__pilot/teacher');
            const roster = page.getByLabel('Authorized roster');
            await roster.locator('option').nth(1).waitFor({state:'attached'});
            await roster.selectOption({index:1});
            const open = page.getByRole('button',{name:'Open Lesson 09 teacher guide',exact:true});
            const [response] = await Promise.all([
              page.waitForResponse(res=>new URL(res.url()).pathname==='/api/academy/teacher/lesson-guides'),
              open.click(),
            ]);
            assert.equal(response.status(),200);
            assert.equal(response.headers()['cache-control'],'private, no-store');
            const guide = page.getByRole('article',{name:teacherGuide.title,exact:true});
            for (const {heading,body} of teacherGuide.sections) {
              await guide.getByRole('heading',{name:heading,exact:true}).waitFor();
              assert.equal(await guide.getByText(body,{exact:true}).count(),1);
            }
            if(size==='mobile') assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
            await page.screenshot({path:path.join(directory,'lesson09-teacher-guide-'+size+'.png'),fullPage:true,animations:'disabled'});
            await roster.selectOption({index:0});
            await guide.waitFor({state:'detached'});
          } finally { await teacher.close(); }
        }
      } finally { await browser.close(); }
      if (correction) assert(correctedAttempt,'student must submit a correction from the mistake queue');
      return correctedAttempt;
    },
    async capture({origin,tokens,slotId,startsAt,courseTitle,summary,attemptId}) {
      const browser = await chromium.launch({
        headless:true, ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {}),
      });
      const lessonDay = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong'}).format(new Date(startsAt));
      const lessonDayInHongKong = new Date(lessonDay+'T00:15:00+08:00');
      try {
        for (const actor of ['teacher','student','guardian']) {
          for (const size of actor === 'guardian' ? ['desktop'] : ['desktop','mobile']) {
            const context = await browser.newContext({
              viewport:size==='desktop' ? {width:1440,height:1000} : {width:390,height:852},
              ...(actor==='student' ? {timezoneId:'UTC'} : {}),
            });
            try {
              await context.addCookies([{name:'academy_fixture',value:tokens[actor],url:origin,httpOnly:true}]);
              const page = await context.newPage();
              // The slot and browser deliberately disagree on the date.
              if (actor==='student') await page.clock.setFixedTime(lessonDayInHongKong);
              await page.goto(origin+'/__pilot/'+actor);
              if (actor !== 'guardian') {
                await page.getByText('PHOENIX NOVA™', {exact:true}).first().waitFor();
                await page.getByRole('heading', {name:'Nova Hall online classroom', exact:true}).waitFor();
                await page.getByText(actor === 'teacher' ? 'Nova Hall | Teacher Workspace' : 'Nova Hall | Student Workspace', {exact:true}).first().waitFor();
              }
              if (actor === 'teacher') {
                await page.getByText(slotId,{exact:false}).first().waitFor();
                const roster = page.getByLabel('Authorized roster');
                const student = roster.locator('option').filter({hasText:studentName});
                await student.waitFor({state:'attached'});
                assert.equal(await student.count(),1);
                await roster.selectOption(await student.getAttribute('value'));
                await page.getByLabel('Attempts awaiting feedback').selectOption(attemptId);
                await page.getByRole('button',{name:'Load response'}).click();
                await page.getByText('代入直线，得到一元二次方程，再使用韦达关系。',{exact:true}).waitFor();
              } else if (actor === 'student') {
                const today = page.getByRole('region',{name:/^Today[’']s lessons$/});
                await today.getByText(courseTitle,{exact:true}).first().waitFor();
                assert.equal(await today.locator('a[href*="meeting.tencent.com"]').count(),0);
                // The student must select a lesson returned by the real scoped
                // calendar API. Do not paste a fixture lesson id into the
                // fallback reference form, and do not follow the meeting link.
                const calendar = page.locator('section[aria-labelledby="student-calendar-title"]');
                const calendarLesson = calendar.locator(':scope > div > article').filter({hasText:slotId}).first();
                await calendarLesson.waitFor();
                await calendarLesson.getByRole('button',{name:'Select lesson',exact:true}).click();
                const meetingLink = calendarLesson.getByRole('link',{name:'Entry authorised',exact:true});
                await meetingLink.waitFor();
                assert.equal(await meetingLink.getAttribute('href'),'https://meeting.tencent.com/dm/synthetic-fixture');
                assert.equal(page.url(),origin+'/__pilot/student');
                assert.equal(context.pages().length,1,'the browser must not navigate to the external meeting');
                if (size==='desktop') {
                  const future = new Date(Date.parse(startsAt)+3*86_400_000).toISOString().slice(0,10);
                  await calendar.getByLabel('Start date').fill(future);
                  await calendar.getByLabel('End date').fill(future);
                  const [updated] = await Promise.all([
                    page.waitForResponse(res=>{
                      const url=new URL(res.url());
                      return url.pathname==='/api/academy/lessons/student-calendar' &&
                        url.searchParams.get('from')?.startsWith(future);
                    }),
                    calendar.getByRole('button',{name:'Read my lessons'}).click(),
                  ]);
                  assert.equal(updated.status(),200);
                  assert.deepEqual((await updated.json()).lessons,[]);
                  await calendarLesson.waitFor({state:'detached'});
                  await today.getByText(courseTitle,{exact:true}).first().waitFor();
                }
                await page.getByRole('option',{name:'Ratio and units'}).waitFor({state:'attached'});
                await page.getByLabel('Published work').selectOption({label:'Ratio and units'});
                await page.getByText('A recipe for two students', {exact:false}).waitFor();
              } else {
                await page.getByRole('button',{name:'ASKWISE practice'}).click();
                await page.getByText(summary,{exact:true}).waitFor();
                assert.equal(await page.getByText('750 L.',{exact:false}).count(),0);
              }
              if (actor !== 'guardian' && size === 'desktop') {
                const zhPage = await context.newPage();
                await zhPage.goto(origin+'/__pilot/zh/'+actor);
                await zhPage.getByRole('heading', {name:'启明堂线上课堂', exact:true}).waitFor();
                await zhPage.getByText('PHOENIX NOVA™', {exact:true}).first().waitFor();
                await zhPage.getByText(actor === 'teacher' ? '启明堂｜教师工作区' : '启明堂｜学生工作区', {exact:true}).first().waitFor();
                if (actor==='student') await zhPage.getByRole('region',{name:'今日课程',exact:true}).waitFor();
                await zhPage.close();
              }
              if (size === 'mobile') {
                const geometry = await page.evaluate(() => ({
                  viewport:document.documentElement.clientWidth, content:document.documentElement.scrollWidth,
                }));
                assert(geometry.content<=geometry.viewport,`${actor} workspace must fit a 390px viewport`);
              }
              await page.screenshot({path:path.join(directory,`${actor}-${size}.png`),fullPage:true,animations:'disabled'});
            } finally {
              await context.close();
            }
          }
        }

        // Keep the five screenshot capture scope above unchanged. This is one
        // additional desktop-only synthetic browser transaction, using the
        // existing teacher/student/guardian components and the same fixture
        // sessions; it creates no local store or real-world record.
        const marker = randomUUID().replaceAll('-','').slice(0,12);
        const exerciseTitle = `Browser synthetic numeric ${marker}`;
        const exerciseKey = `BROWSER-${marker}`;
        const browserQuestion = `Synthetic original numeric question ${marker}: three bags each hold twelve beads. How many beads are there?`;
        const revisedQuestion = `${browserQuestion} Revised for version 2.`;
        const browserResponse = `Synthetic browser response ${marker}: 36 bags.`;
        const browserSummary = `Synthetic browser official summary ${marker}: correct quantity; check which object the question asks you to count.`;
        const practicePrompt = 'Name the object you counted in your final answer.';
        const originalCriteria = `PRIVATE V1 ${marker}: award up to 10 points for quantity and unit.`;
        const revisedCriteria = `PRIVATE V2 ${marker}: award up to 20 points for quantity and unit.`;

        async function withActor(actor, callback, viewport={width:1440,height:1000}) {
          const context = await browser.newContext({viewport});
          try {
            await context.addCookies([{name:'academy_fixture',value:tokens[actor],url:origin,httpOnly:true}]);
            const page = await context.newPage();
            await page.goto(origin+'/__pilot/'+actor);
            return await callback(page);
          } finally {
            await context.close();
          }
        }

        await withActor('teacher', async page => {
          await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();

          const roster = page.getByLabel('Authorized roster');
          const rosterOption = roster.locator('option').filter({hasText:studentName});
          await rosterOption.waitFor({state:'attached'});
          assert.equal(await rosterOption.count(),1);
          await roster.selectOption(await rosterOption.getAttribute('value'));

          const createForm = page.locator('form').filter({hasText:'Create an exercise'}).first();
          await createForm.getByRole('button',{name:'Lesson 09 class template (60 min)',exact:true}).click();
          assert.match(await createForm.getByLabel('Question').inputValue(), /A\. Interview/);
          await createForm.getByRole('button',{name:'Lesson 09 homework template (30 min)',exact:true}).click();
          assert.match(await createForm.getByLabel('Question').inputValue(), /A\. Speaking/);
          await createForm.getByLabel('Exercise key').fill(exerciseKey);
          await createForm.getByLabel('Title').fill(exerciseTitle);
          await createForm.getByLabel('Question').fill(browserQuestion);
          await createForm.locator('summary').filter({hasText:'Numeric rubric (optional)'}).click();
          await createForm.getByLabel('Expected number').fill('36');
          await createForm.getByLabel('Expected unit').fill('beads');
          await createForm.getByLabel('Practice prompt').fill(practicePrompt);
          await createForm.getByLabel('Maximum points (optional)').fill('10');
          await createForm.getByLabel('Private grading criteria (optional)').fill(originalCriteria);
          await createForm.getByRole('button',{name:'Save draft',exact:true}).click();
          await page.getByText('Exercise version saved.',{exact:true}).waitFor();

          const publishForm = page.locator('form').filter({hasText:'Review and assign'}).first();
          await publishForm.getByLabel('Answer review notes').fill('Teacher reviewed the numeric rubric and unit.');
          await publishForm.getByRole('button',{name:'Confirm review and publish',exact:true}).click();
          await page.getByText(/Published assignment /).waitFor();
        });

        let browserAttemptId;
        let originalAssignmentId;
        await withActor('student', async page => {
          await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await page.getByText('Nova Hall | Student Workspace',{exact:true}).first().waitFor();

          const published = page.getByLabel('Published work');
          const option = published.locator('option').filter({hasText:exerciseTitle});
          await option.waitFor({state:'attached'});
          assert.equal(await option.count(),1);
          originalAssignmentId = await option.getAttribute('value');
          await published.selectOption(originalAssignmentId);

          const responseForm = page.locator('form').filter({hasText:'Your independent response'}).first();
          await responseForm.getByLabel('Your independent response').fill(browserResponse);
          await responseForm.getByLabel('Final number, if applicable').fill('36');
          await responseForm.getByLabel('Unit, if applicable').fill('bags');
          await responseForm.getByRole('button',{name:'Submit response',exact:true}).click();
          const submitted = page.getByRole('status').filter({hasText:'Submitted with attempt reference'}).first();
          await submitted.waitFor();
          const text = await submitted.textContent();
          browserAttemptId = text?.match(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
          assert(browserAttemptId,'the synthetic browser submission must return an attempt reference');
          await page.reload();
          await published.selectOption({label:exerciseTitle});
          await page.getByText('Your latest response is saved.',{exact:true}).waitFor();
          assert.equal(await page.getByRole('button',{name:'Submit response',exact:true}).count(),0);
          await page.getByRole('button',{name:'Try again',exact:true}).click();
          await page.getByRole('button',{name:'Submit revision',exact:true}).waitFor();
        });

        await withActor('teacher', async page => {
          await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();
          await page.getByRole('button',{name:'Refresh teacher workspace',exact:true}).click();

          const roster = page.getByLabel('Authorized roster');
          const student = roster.locator('option').filter({hasText:studentName});
          await student.waitFor({state:'attached'});
          await roster.selectOption(await student.getAttribute('value'));
          const createForm = page.locator('form').filter({hasText:'Create an exercise'}).first();
          const existing = createForm.getByLabel('Existing exercise');
          await existing.selectOption({label:`${exerciseTitle} · Version 1`});
          assert.equal(await createForm.getByLabel('Private grading criteria (optional)').inputValue(),originalCriteria);
          await createForm.getByLabel('Question').fill(revisedQuestion);
          await createForm.getByLabel('Maximum points (optional)').fill('20');
          await createForm.getByLabel('Private grading criteria (optional)').fill(revisedCriteria);
          await createForm.getByRole('button',{name:'Save version 2',exact:true}).click();
          await page.getByText('Exercise version saved.',{exact:true}).waitFor();
          const publishForm = page.locator('form').filter({hasText:'Review and assign'}).first();
          await publishForm.getByLabel('Answer review notes').fill('Teacher reviewed the revised grading criteria.');
          await publishForm.getByRole('button',{name:'Confirm review and publish',exact:true}).click();
          await page.getByText(/Published assignment /).waitFor();

          const queue = page.getByLabel('Attempts awaiting feedback');
          const queueOption = queue.locator('option').filter({hasText:exerciseTitle});
          await queueOption.waitFor({state:'attached'});
          assert.equal(await queueOption.getAttribute('value'),browserAttemptId);
          await queue.selectOption(browserAttemptId);
          await page.getByRole('button',{name:'Load response',exact:true}).click();
          await page.getByText(browserResponse,{exact:true}).waitFor();
          await page.getByText(originalCriteria,{exact:false}).waitFor();
          await page.getByRole('button',{name:'Generate ASKWISE suggestion',exact:true}).click();
          await page.getByText(`Suggestion for teacher review. ${practicePrompt}`,{exact:true}).waitFor();

          const reviewForm = page.locator('form').filter({hasText:'Review an attempt'}).first();
          await reviewForm.getByLabel('Decision').selectOption('NEEDS_REVISION');
          await reviewForm.getByLabel('Official feedback').fill(browserSummary);
          const points = reviewForm.getByLabel('Points (out of 10)');
          assert.equal(await points.getAttribute('max'),'10');
          await points.fill('11');
          assert(await points.evaluate(input=>input.validity.rangeOverflow));
          await points.fill('8');
          await reviewForm.getByRole('button',{name:'Save teacher review',exact:true}).click();
          await page.getByText('Teacher review saved. Guardian visibility begins after publication.',{exact:true}).waitFor();
          await page.getByRole('button',{name:'Publish official feedback',exact:true}).click();
          await page.getByText('Teacher feedback published.',{exact:true}).waitFor();
        });

        async function assertPrivateCriteriaAbsent(page) {
          for (const privateCriteria of [originalCriteria,revisedCriteria]) {
            assert.equal(await page.getByText(privateCriteria,{exact:false}).count(),0);
          }
        }
        for (const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
          await withActor('student', async page => {
            const published = page.getByLabel('Published work');
            const secondOption = published.locator('option').filter({hasText:`${exerciseTitle} · Version 2`});
            await secondOption.waitFor({state:'attached'});
            await published.selectOption(await secondOption.getAttribute('value'));
            await page.getByText(revisedQuestion,{exact:true}).waitFor();
            await assertPrivateCriteriaAbsent(page);
            await published.selectOption(originalAssignmentId);
            await page.getByText(browserQuestion,{exact:true}).waitFor();
            await page.getByText('Score 8/10',{exact:true}).waitFor();
            await assertPrivateCriteriaAbsent(page);
          },viewport);

          await withActor('guardian', async page => {
            const practice = page.getByRole('button',{name:'ASKWISE practice',exact:true});
            await practice.waitFor();
            await practice.click();
            await page.getByText(browserSummary,{exact:true}).waitFor();
            assert.equal(await page.getByText(browserResponse,{exact:true}).count(),0,
              'guardian browser projection must not expose the raw answer');
            assert.equal(await page.getByText(practicePrompt,{exact:false}).count(),0,
              'guardian browser projection must not expose the internal suggestion');
            await assertPrivateCriteriaAbsent(page);
          },viewport);
        }

        console.log('PASS browser exercise revision: distinct prompts, original 10-point limit, student and guardian privacy at 1440px and 390px');
        return {browserAttemptId};
      } finally {
        await browser.close();
      }
    },
  };
}
