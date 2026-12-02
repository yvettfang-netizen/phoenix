import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export async function prepareTeachingScreenshots() {
  if (!process.env.ACADEMY_PLAYWRIGHT_MODULE) return null;
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const website = path.join(root,'website/phoenix-nova-website-v5');
  const require = createRequire(path.join(website,'package.json'));
  const {build} = require('esbuild');
  const {chromium} = require(process.env.ACADEMY_PLAYWRIGHT_MODULE);
  const directory = path.join(root,'out/academy-consolidation/teaching-screenshots',process.argv[2]);
  await mkdir(directory,{recursive:true});
  const bundle = await build({
    stdin:{loader:'tsx', resolveDir:website, contents:`
      import {createRoot} from 'react-dom/client';
      import {AcademyOnlineWorkspace} from './components/academy-online-workspace';
      import {AcademyAssignmentWorkspace} from './components/academy-assignment-workspace';
      import {FamilyLearningP1} from './components/family-learning-p1';
      const segments = location.pathname.split('/').filter(Boolean);
      const locale = segments[1] === 'zh' ? 'zh' : 'en';
      const workspace = segments.at(-1);
      createRoot(document.getElementById('root')).render(workspace === 'guardian' ?
        <FamilyLearningP1 locale={locale}/> :
        <><AcademyOnlineWorkspace locale={locale} workspace={workspace}/><AcademyAssignmentWorkspace locale={locale} workspace={workspace}/></>);
    `},
    bundle:true, format:'iife', jsx:'automatic', outdir:'dist', write:false,
    entryNames:'preview',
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
  const familyCss = readFileSync(path.join(website,'components/family-center-v2.css'),'utf8');
  const css = familyCss + '\n' + workspaceCss + '\n.brand-asset{height:auto;width:100%;max-width:230px}';
  const page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Academy synthetic verification</title><link rel="stylesheet" href="/__pilot/preview.css"><body style="font:16px system-ui;margin:0"><main id="root"></main><script src="/__pilot/preview.js"></script></body></html>';
  return {
    serve(req,res) {
      const file = req.url === '/__pilot/preview.js' ? [js,'text/javascript'] :
        req.url === '/__pilot/preview.css' ? [css,'text/css'] :
        req.url === '/brand/official/v3/phoenix-nova-bilingual-b@2x.png' ? [logo,'image/png'] :
        /^\/__pilot\/(?:zh\/)?(teacher|student|guardian)$/.test(req.url) ? [page,'text/html; charset=utf-8'] : null;
      if (!file) return false;
      res.writeHead(200,{'Content-Type':file[1],'Cache-Control':'private, no-store'});
      res.end(file[0]);
      return true;
    },
    async schedule({origin,tokens,startsAt,meetingUrl}) {
      const browser = await chromium.launch({
        headless:true, ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {}),
      });
      const context = await browser.newContext({timezoneId:'UTC',viewport:{width:1440,height:1000}});
      try {
        await context.addCookies([{name:'academy_fixture',value:tokens.teacher,url:origin,httpOnly:true}]);
        const page = await context.newPage();
        await page.goto(origin+'/__pilot/teacher');
        await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
        await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
        await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();

        const roster = page.getByRole('combobox',{name:/^Authorised student and class/});
        const studentClass = roster.getByRole('option',{name:/Synthetic Coco/});
        await studentClass.waitFor({state:'attached'});
        assert.equal(await studentClass.count(),1);
        const classId = await studentClass.getAttribute('value');
        assert(classId,'the scheduling roster must provide a Canonical class id');
        await roster.selectOption(classId);
        await page.getByLabel('Start time',{exact:true}).fill(String(startsAt).slice(0,16));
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
        const target = roster.locator('option').filter({hasText:'Synthetic Coco'});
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
    async captureLesson09({origin,tokens,presets}) {
      const browser = await chromium.launch({headless:true,
        ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {})});
      try {
        for (const size of ['desktop','mobile']) {
          const context = await browser.newContext({viewport:size==='desktop'?{width:1440,height:1000}:{width:390,height:852}});
          try {
            await context.addCookies([{name:'academy_fixture',value:tokens.student,url:origin,httpOnly:true}]);
            const page = await context.newPage();
            await page.goto(origin+'/__pilot/student');
            const select = page.getByLabel('Published work');
            for (const preset of presets) {
              await select.getByRole('option',{name:preset.title,exact:true}).waitFor({state:'attached'});
              await select.selectOption({label:preset.title});
              const question = page.getByRole('heading',{name:preset.title,exact:true}).locator('xpath=following-sibling::p[1]');
              await question.waitFor();
              assert.equal(await question.textContent(),preset.question);
              assert.equal(await question.evaluate(el=>getComputedStyle(el).whiteSpace),'pre-wrap');
              await page.getByText('Your latest response is saved.',{exact:true}).waitFor();
              assert.equal(await page.getByRole('button',{name:'Submit response',exact:true}).count(),0);
              assert.equal(await page.getByText('SYNTHETIC_TEACHER_ONLY_REVIEW_NOTE_', {exact:false}).count(),0);
              if(size==='mobile') assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
              await page.screenshot({path:path.join(directory,'lesson09-'+(preset.key.includes('-class-')?'class':'homework')+'-'+size+'.png'),fullPage:true,animations:'disabled'});
            }
          } finally { await context.close(); }
        }
      } finally { await browser.close(); }
    },
    async capture({origin,tokens,slotId,summary,attemptId}) {
      const browser = await chromium.launch({
        headless:true, ...(process.env.ACADEMY_CHROME ? {executablePath:process.env.ACADEMY_CHROME} : {}),
      });
      try {
        for (const actor of ['teacher','student','guardian']) {
          for (const size of actor === 'guardian' ? ['desktop'] : ['desktop','mobile']) {
            const context = await browser.newContext({viewport:size === 'desktop'
              ? {width:1440,height:1000} : {width:390,height:852}});
            try {
              await context.addCookies([{name:'academy_fixture',value:tokens[actor],url:origin,httpOnly:true}]);
              const page = await context.newPage();
              await page.goto(origin+'/__pilot/'+actor);
              if (actor !== 'guardian') {
                await page.getByText('PHOENIX NOVA™', {exact:true}).first().waitFor();
                await page.getByRole('heading', {name:'Nova Hall online classroom', exact:true}).waitFor();
                await page.getByText(actor === 'teacher' ? 'Nova Hall | Teacher Workspace' : 'Nova Hall | Student Workspace', {exact:true}).first().waitFor();
              }
              if (actor === 'teacher') {
                await page.getByText(slotId,{exact:false}).first().waitFor();
                const roster = page.getByLabel('Authorized roster');
                const student = roster.locator('option').filter({hasText:'Synthetic Coco'});
                await student.waitFor({state:'attached'});
                assert.equal(await student.count(),1);
                await roster.selectOption(await student.getAttribute('value'));
                await page.getByLabel('Attempts awaiting feedback').selectOption(attemptId);
                await page.getByRole('button',{name:'Load response'}).click();
                await page.getByText('代入直线，得到一元二次方程，再使用韦达关系。',{exact:true}).waitFor();
              } else if (actor === 'student') {
                // The student must select a lesson returned by the real scoped
                // calendar API. Do not paste a fixture lesson id into the
                // fallback reference form, and do not follow the meeting link.
                const calendarLesson = page.locator('article').filter({hasText:slotId}).first();
                await calendarLesson.waitFor();
                await calendarLesson.getByRole('button',{name:'Select lesson',exact:true}).click();
                const meetingLink = calendarLesson.getByRole('link',{name:'Entry authorised',exact:true});
                await meetingLink.waitFor();
                assert.equal(await meetingLink.getAttribute('href'),'https://meeting.tencent.com/dm/synthetic-fixture');
                assert.equal(page.url(),origin+'/__pilot/student');
                assert.equal(context.pages().length,1,'the browser must not navigate to the external meeting');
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
        const browserResponse = `Synthetic browser response ${marker}: 36 bags.`;
        const browserSummary = `Synthetic browser official summary ${marker}: correct quantity; check which object the question asks you to count.`;
        const practicePrompt = 'Name the object you counted in your final answer.';

        async function withDesktopActor(actor, callback) {
          const context = await browser.newContext({viewport:{width:1440,height:1000}});
          try {
            await context.addCookies([{name:'academy_fixture',value:tokens[actor],url:origin,httpOnly:true}]);
            const page = await context.newPage();
            await page.goto(origin+'/__pilot/'+actor);
            return await callback(page);
          } finally {
            await context.close();
          }
        }

        await withDesktopActor('teacher', async page => {
          await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();

          const roster = page.getByLabel('Authorized roster');
          const rosterOption = roster.locator('option').filter({hasText:'Synthetic Coco'});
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
          await createForm.getByRole('button',{name:'Save draft',exact:true}).click();
          await page.getByText('Exercise version saved.',{exact:true}).waitFor();

          const publishForm = page.locator('form').filter({hasText:'Review and assign'}).first();
          await publishForm.getByLabel('Answer review notes').fill('Teacher reviewed the numeric rubric and unit.');
          await publishForm.getByRole('button',{name:'Confirm review and publish',exact:true}).click();
          await page.getByText(/Published assignment /).waitFor();
        });

        let browserAttemptId;
        await withDesktopActor('student', async page => {
          await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await page.getByText('Nova Hall | Student Workspace',{exact:true}).first().waitFor();

          const published = page.getByLabel('Published work');
          const option = published.locator('option').filter({hasText:exerciseTitle});
          await option.waitFor({state:'attached'});
          assert.equal(await option.count(),1);
          await published.selectOption(await option.getAttribute('value'));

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

        await withDesktopActor('teacher', async page => {
          await page.getByText('PHOENIX NOVA™',{exact:true}).first().waitFor();
          await page.getByRole('heading',{name:'Nova Hall online classroom',exact:true}).waitFor();
          await page.getByText('Nova Hall | Teacher Workspace',{exact:true}).first().waitFor();
          await page.getByRole('button',{name:'Refresh teacher workspace',exact:true}).click();

          const queue = page.getByLabel('Attempts awaiting feedback');
          const queueOption = queue.locator('option').filter({hasText:exerciseTitle});
          await queueOption.waitFor({state:'attached'});
          assert.equal(await queueOption.getAttribute('value'),browserAttemptId);
          await queue.selectOption(browserAttemptId);
          await page.getByRole('button',{name:'Load response',exact:true}).click();
          await page.getByText(browserResponse,{exact:true}).waitFor();
          await page.getByRole('button',{name:'Generate ASKWISE suggestion',exact:true}).click();
          await page.getByText(`Suggestion for teacher review. ${practicePrompt}`,{exact:true}).waitFor();

          const reviewForm = page.locator('form').filter({hasText:'Review an attempt'}).first();
          await reviewForm.getByLabel('Decision').selectOption('NEEDS_REVISION');
          await reviewForm.getByLabel('Official feedback').fill(browserSummary);
          await reviewForm.getByRole('button',{name:'Save teacher review',exact:true}).click();
          await page.getByText('Teacher review saved. Guardian visibility begins after publication.',{exact:true}).waitFor();
          await page.getByRole('button',{name:'Publish official feedback',exact:true}).click();
          await page.getByText('Teacher feedback published.',{exact:true}).waitFor();
        });

        await withDesktopActor('guardian', async page => {
          const practice = page.getByRole('button',{name:'ASKWISE practice',exact:true});
          await practice.waitFor();
          await practice.click();
          await page.getByText(browserSummary,{exact:true}).waitFor();
          assert.equal(await page.getByText(browserResponse,{exact:true}).count(),0,
            'guardian browser projection must not expose the raw answer');
          assert.equal(await page.getByText(practicePrompt,{exact:false}).count(),0,
            'guardian browser projection must not expose the internal suggestion');
        });

        console.log('PASS synthetic browser evidence: one desktop teacher/student/teacher/guardian ASKWISE transaction; five screenshot scope preserved');
        return {browserAttemptId};
      } finally {
        await browser.close();
      }
    },
  };
}
