import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// Uses the actual V5 app routes, not a standalone HTML or a replacement workspace.
// Private role and gateway access is intentionally not supplied in this smoke test.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const cwd = process.cwd();
const out = resolve(process.env.FOUR_REALMS_EVIDENCE_DIR ?? 'outputs/four-realms-site');
const origin = 'http://127.0.0.1:4398';
const vars = join(cwd, '.dev.vars');
const sha = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
const checks = [];
let server, browser, ownedVars = false, log = '', success = false;
const pass = (check, detail = {}) => {checks.push({check,status:'PASS',...detail});console.log('PASS '+check);};
await mkdir(out,{recursive:true});
try {
  // Exclusive creation: never read or replace a user's existing local environment.
  await writeFile(vars, 'FOUR_REALMS_V21_ENABLED=1\nFOUR_REALMS_V21_APPROVED_ART=0\nFAMILY_P1_ENABLED=1\nFAMILY_P1_UI_REVIEW=1\nACADEMY_PILOT_ENABLED=false\n',{flag:'wx'});
  ownedVars = true;
  const vite = join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
  server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', '4398', '--strictPort'], {
    cwd,
    env: { ...process.env, WRANGLER_LOG_PATH: '.wrangler/wrangler.log' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  const record = bytes => {log=(log+bytes.toString()).slice(-60000);};
  server.stdout.on('data',record);server.stderr.on('data',record);
  let ready = false;
  for(let i=0;i<50;i++){
    if(server.exitCode!==null)throw Error('V5 server exited during startup');
    try{ const r=await fetch(origin+'/zh/account',{signal:AbortSignal.timeout(5000)});if(r.ok && (await r.text()).includes('four-realms')){ready=true;break;} }catch{}
    await delay(800);
  }
  assert(ready,'Actual V5 account route did not start with review flags');
  browser = await chromium.launch({headless:true});
  for(const locale of ['zh','en']){
    for(const width of [1440,390,320]){
      const context=await browser.newContext({viewport:{width,height:width>700?960:844}});
      const page=await context.newPage();
      const errors=[]; const forbidden=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',r=>{const u=new URL(r.url());if(u.origin===origin && (/^\/api\/family-services\/identity-(?:timeline|residence)/.test(u.pathname)||/aoyu.*(?:stage|chenglin)/i.test(u.pathname)))forbidden.push(u.pathname);});
      try {
      const response=await page.goto(origin+'/'+locale+'/account',{waitUntil:'domcontentloaded'});
      assert.equal(response?.status(),200);
      const directory=page.locator('#four-realms');await directory.waitFor();
      assert.deepEqual(await directory.locator('[data-realm]').evaluateAll(es=>es.map(e=>e.getAttribute('data-realm'))),['peak','nexus','hall','harmony']);
      assert.equal(await directory.locator('a[href="/nova"],a[href="/realms/qinglong/corporate-os"],a[href*="/academy/"]').count(),0);
      assert.equal(await directory.locator('[role=status]').count(),3);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,locale+' account overflow at '+width);
      if(width!==320)await directory.screenshot({path:join(out,'account-'+locale+'-'+width+'.png')});
      await directory.locator('a[href="/'+locale+'/family-center"]').click();
      await page.waitForURL('**/'+locale+'/family-center');
      await page.locator('[data-family-os-v3]').waitFor();
      await page.locator('#realm-identity-title').waitFor();
      await page.locator('[data-identity-journey-ready="true"]').waitFor({timeout:45000});
      const residenceAction=page.getByRole('button',{name:locale==='zh'?'查看七年居留':'Review residence',exact:true});
      assert.equal(await residenceAction.isEnabled(),true);
      assert.equal(await residenceAction.evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');
      assert.equal(await page.locator('[data-identity-home-summary]').count(),0,'Review must never fetch or show real identity summaries');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,locale+' family overflow at '+width);
      if(width!==320)await page.screenshot({path:join(out,'family-'+locale+'-'+width+'.png'),fullPage:true});
      await residenceAction.click();
      await page.getByRole('button',{name:locale==='zh'?'七年居留':'Seven-year residence',exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:locale==='zh'?'七年居留':'Seven-year residence',exact:true}).getAttribute('aria-pressed'),'true');
      assert.deepEqual(forbidden,[],'Review leaked a protected request or stage asset');
      assert.deepEqual(errors,[],'Browser page errors');
      pass(locale+' '+width+': actual account/family routes, four cards, role gate, responsive width, residence navigation and no sensitive reads');
      } catch (error) {
        await page.screenshot({path:join(out,'failure-'+locale+'-'+width+'.png'),fullPage:true}).catch(()=>{});
        await writeFile(join(out,'failure-'+locale+'-'+width+'.json'),JSON.stringify({url:page.url(),errors,forbidden,error:String(error),interactive:await page.locator('[data-identity-journey-ready]').getAttribute('data-identity-journey-ready').catch(()=>null)},null,2));
        throw error;
      } finally { await context.close(); }
    }
  }
  const request=await browser.newContext();
  for(const route of ['/zh/academy/student','/zh/academy/teacher','/en/academy/student','/en/academy/teacher']){
    const response=await request.request.get(origin+route,{maxRedirects:0});
    assert.equal(response.status(),404,route+' must stay closed without Academy provider');
    pass(route+': existing teaching gate denies without provider');
  }
  // A typed 404 from the existing handler is required. A generic framework
  // 404 would mean the UI's residence endpoint was never mounted.
  for(const [route,method] of [
    ['/api/family-services/identity-timeline','GET'],
    ['/api/family-services/identity-residence','GET'],
    ['/api/family-services/identity-residence','POST'],
    ['/api/family-services/identity-member-residence','POST']
  ]){
    const response=await request.request.fetch(origin+route,{method,
      ...(method==='POST'?{headers:{Origin:origin,'Content-Type':'application/json'},data:{}}:{})});
    assert.equal(response.status(),404,route+' stays closed without its provider');
    assert.match(response.headers()['cache-control']??'',/private.*no-store/);
    assert.equal((await response.json()).error.code,'NOT_FOUND',route+' must reach the gated real handler');
    pass(method+' '+route+': real HTTP adapter present, closed without provider, private no-store');
  }
  await request.close();
  success=true;
} finally {
  await browser?.close();
  if(server && server.exitCode===null){try{if(process.platform==='win32')server.kill();else process.kill(-server.pid,'SIGTERM');}catch{}}
  if(ownedVars)await unlink(vars);
  await writeFile(join(out,'report.json'),JSON.stringify({sourceSha:sha,status:success?'PASS':'FAIL',scope:'ACTUAL_V5_DEVELOPMENT_ROUTES_SYNTHETIC_REVIEW_ONLY',checks,actualPeakNexus:'BLOCKED_NO_VERIFIED_GATEWAY',authorizedAcademy:'NOT_RUN_NO_PROVIDER',realFamilyData:'NOT_RUN_NO_PROVIDER',approvedWorldArt:'NOT_ENABLED_IN_PUBLIC_CI',production:'NOT_RUN'},null,2)+'\n');
  if(!success)await writeFile(join(out,'server-failure.log'),log);
}
