import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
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
                await page.getByRole('textbox',{name:'Lesson reference'}).fill(slotId);
                await page.getByRole('button',{name:'Check authorisation and join'}).click();
                await page.getByRole('link',{name:'Entry authorised'}).waitFor();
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
              await page.screenshot({path:path.join(directory,`${actor}-${size}.png`),fullPage:true,animations:'disabled'});
            } finally {
              await context.close();
            }
          }
        }
        console.log('PASS five screenshots of actual workspace components using real Canonical HTTP records and synthetic session fixtures');
      } finally {
        await browser.close();
      }
    },
  };
}
