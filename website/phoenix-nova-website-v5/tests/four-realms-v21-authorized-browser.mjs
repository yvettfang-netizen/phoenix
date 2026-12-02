// Isolated real React components + real HTTP handler boundary; providers are synthetic.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {handleIdentityTimeline} from '../lib/identity-journey-timeline.ts';
import {handleIdentityResidence} from '../lib/identity-journey-residence.ts';
import {handleAcademyPilot} from '../lib/academy-pilot-request.ts';

const require=createRequire(import.meta.url);
const {build}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const website=fileURLToPath(new URL('..',import.meta.url));
const out=resolve(process.env.FOUR_REALMS_AUTHORIZED_EVIDENCE_DIR??'outputs/four-realms-authorized');
await mkdir(out,{recursive:true});
const entry=[
 'import React from "react";',
 'import {createRoot} from "react-dom/client";',
 'import {FamilyCenterV2} from "./components/family-center-v2";',
 'import {AcademyOnlineWorkspace} from "./components/academy-online-workspace";',
 'import {AcademyAssignmentWorkspace} from "./components/academy-assignment-workspace";',
 'const parts=location.pathname.split("/"); const locale=parts[1]==="zh"?"zh":"en";',
 'const workspace=parts[3]==="teacher"?"teacher":"student";',
 'const root=createRoot(document.getElementById("root"));',
 'root.render(parts[2]==="family-center"?<FamilyCenterV2 locale={locale} account realmVisual identityTimeline identityResidence/>:<main><AcademyOnlineWorkspace locale={locale} workspace={workspace} realmVisual/><AcademyAssignmentWorkspace locale={locale} workspace={workspace}/></main>);'
].join('\n');
const bundle=await build({
 stdin:{contents:entry,resolveDir:website,sourcefile:'four-realms-authorized.tsx',loader:'tsx'},
 bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',jsx:'automatic',
 outfile:join(out,'app.js'),alias:{'@':website},external:['/images/*','/brand/*'],plugins:[{name:'test-framework-adapters',setup(b){
  b.onResolve({filter:/^next\/(?:link|image)$/},a=>({path:a.path,namespace:'test-adapter'}));
  b.onLoad({filter:/.*/,namespace:'test-adapter'},a=>({loader:'jsx',resolveDir:website,contents:a.path==='next/link'
   ?'import React from "react";export default function Link({href,children,prefetch,...p}){return <a href={href} {...p}>{children}</a>}'
   :'import React from "react";export default function Image({unoptimized,priority,...p}){return <img {...p}/>}' }));
 }}],
});
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js'));
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css'));
assert(js&&css,'React and actual component CSS must bundle');
const uid=n=>'01900000-0000-7000-8000-'+String(n).padStart(12,'0');
const currentYear=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Hong_Kong',year:'numeric'}).format(new Date()));
const current=String(currentYear+2)+'-05-31';
const previous=String(currentYear-1)+'-05-31';
const day=String(currentYear-1)+'-01-15';
const records=[{id:uid(31),from:String(currentYear-1)+'-01-01',untilBefore:String(currentYear-1)+'-02-01',place:'HK',absenceReason:null,expectedReturnOn:null,source:'OFFICIAL_RECORD'}];
const task={id:uid(11),versionId:uid(12),version:1,title:'Synthetic approved exercise',question:'Explain your reasoning.'};
const roster=[{classId:uid(21),classLabel:'Synthetic authorized class',courseVersionId:uid(22),enrollmentId:uid(23),studentName:'Synthetic learner',schedulingCandidate:true}];
const revoked=new Set(),audit=[],calls=[];
let submits=0,reportWrites=0,origin;
const scopeFor=(identity,role)=>identity.customerId===role&&identity.sessionHash==='test-'+role&&!revoked.has(role);
const auth={
 origin:'',
 async verifySession(request){
  const role=/\brealm_test=(family|student|teacher|unrelated)\b/.exec(request.headers.get('cookie')??'')?.[1];
  if(!role||revoked.has(role))return null;
  return {id:role,username:'Synthetic '+role,token_hash:'test-'+role,created_at:Date.now()-1000,valid_until:Date.now()+120000};
 },
 async recordAccess(id,action){audit.push({id,action});}
};
const timelineProvider={async resolve(identity){
 if(!scopeFor(identity,'family'))return null;
 return {async assertCurrent(){return scopeFor(identity,'family');},async listAuthorized(){return [
  {id:uid(1),validUntil:current,recordedAt:'2025-01-01T00:00:00Z',current:true},
  {id:uid(2),validUntil:previous,recordedAt:'2024-01-01T00:00:00Z',current:false}
 ];}};
}};
const residenceProvider={async resolveRead(identity){
 if(!scopeFor(identity,'family'))return null;
 return {async assertCurrent(){return scopeFor(identity,'family');},async listAuthorized(){return {records,canReport:true,movements:[{on:day,direction:'ARRIVAL'}]};}};
},async resolveReport(){reportWrites++;return null;}};
const academyProvider={async handle(request,identity){
 const path=new URL(request.url).pathname;
 const role=identity.customerId;
 const ok=data=>Response.json(data);
 const deny=()=>Response.json({error:'ASSIGNMENT_ACCESS_DENIED'},{status:403});
 if(!scopeFor(identity,role))return deny();
 if(role==='teacher'&&request.method==='GET'&&path==='/api/academy/teacher/workspace')return ok({roster,work:[]});
 if(role==='teacher'&&request.method==='GET'&&path==='/api/academy/lessons/calendar')return ok({lessons:[]});
 if(role==='student'&&request.method==='GET'&&path==='/api/academy/lessons/student-calendar')return ok({lessons:[]});
 if(role==='student'&&request.method==='GET'&&path==='/api/academy/assignments')return ok({assignments:[task]});
 if(role==='student'&&request.method==='POST'&&path==='/api/academy/assignments/submit'){
  const value=await request.json();
  assert.equal(value.assignmentId,task.id);
  assert.equal(value.versionId,task.versionId);
  assert.equal(value.answer.response,'Synthetic answer');
  assert.match(value.requestId,/^[0-9a-f-]{36}$/i);
  submits++;return ok({attemptId:uid(13)});
 }
 return deny();
}};
const identitySettings={
 FAMILY_IDENTITY_TIMELINE_ENABLED:'true',FAMILY_IDENTITY_TIMELINE_PROVIDER:timelineProvider,
 FAMILY_IDENTITY_RESIDENCE_ENABLED:'true',FAMILY_IDENTITY_RESIDENCE_PROVIDER:residenceProvider,
 FAMILY_IDENTITY_RESIDENCE_REPORT_ENABLED:'true'
};
const server=createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,origin);
  if(url.pathname==='/app.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end(js.contents);return;}
  if(url.pathname==='/app.css'){res.writeHead(200,{'content-type':'text/css'});res.end(css.contents);return;}
  if(['/brand/official/v3/phoenix-nova-bilingual-b@2x.png','/images/fengqi-digital-immortals.png'].includes(url.pathname)){
   res.writeHead(200,{'content-type':'image/png'});res.end(await readFile(join(website,'public',url.pathname.slice(1))));return;
  }
  if(url.pathname.startsWith('/api/')){
   const chunks=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
   const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(','):v);
   const method=req.method??'GET';
   const request=new Request(url,{method,headers,...(method==='POST'?{body:Buffer.concat(chunks)}:{})});
   let response;
   if(url.pathname==='/api/family-services/identity-timeline')response=await handleIdentityTimeline(request,identitySettings,auth);
   else if(url.pathname==='/api/family-services/identity-residence')response=await handleIdentityResidence(request,identitySettings,auth);
   else if(url.pathname.startsWith('/api/academy/'))response=await handleAcademyPilot(request,{
    FAMILY_P1_ENABLED:'1',ACADEMY_PILOT_ENABLED:'true',CANONICAL_CUSTOMER_AUTH_ENABLED:'1',
    CUSTOMER_AUTH_ORIGIN:origin,CANONICAL_CUSTOMER_AUTH_PROVIDER:auth,ACADEMY_PILOT_PROVIDER:academyProvider
   },'development');
   else response=Response.json({error:'TEST_ROUTE_UNAVAILABLE'},{status:404});
   calls.push({path:url.pathname,method,status:response.status,cache:response.headers.get('cache-control')});
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  res.writeHead(200,{'content-type':'text/html'});
  res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><style>body{margin:0}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
 }catch(e){console.error('Synthetic handler failure:',e.message);res.writeHead(500);res.end();}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
origin='http://127.0.0.1:'+server.address().port;auth.origin=origin;
const checks=[],errors=[];
let browser,lastPage,success=false;
const pass=check=>{checks.push({check,status:'PASS'});console.log('PASS '+check);};
async function open(role,path,width){
 const context=await browser.newContext({viewport:{width,height:width>700?960:844}});
 if(role)await context.addCookies([{name:'realm_test',value:role,url:origin,httpOnly:true}]);
 const page=await context.newPage();lastPage=page;
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+path);return page;
}
async function widthOk(page){
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Horizontal page overflow');
}
async function assertFamilySummary(page){
 const section=page.locator('[data-identity-home-summary="self"]');await section.waitFor();
 await section.locator('[data-date-status="current"]').waitFor();
 await section.locator('.fc-residence-years article').first().waitFor();
 assert.equal(await section.locator('[data-date-status="historical"]').count(),0);
 assert.equal(await section.locator('time[datetime="'+current+'"]').count(),1);
 assert.equal(await section.locator('.fc-residence-years article').count(),7);
 assert.equal(await section.locator('[data-identity-travel-movements]').count(),0);
 assert.equal(await section.locator('form').count(),0,'Summary cannot report residence');
 return section;
}
try{
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390]){
  const page=await open('family','/en/family-center',width);
  const summary=await assertFamilySummary(page);
  await widthOk(page);
  await page.screenshot({path:join(out,'family-authorized-'+width+'.png'),fullPage:true});
  pass('Authorized family summary uses real handlers: current expiry, seven years, no history/movement/report controls @ '+width);
  if(width===1440){
   await page.getByRole('button',{name:'Review stay dates',exact:true}).click();
   await page.locator('[data-date-status="historical"]').waitFor();
   assert.equal(await page.locator('time[datetime="'+previous+'"]').count(),1);
   pass('Existing full renewal detail still includes authorized history');
   await page.getByRole('button',{name:'Overview',exact:true}).filter({visible:true}).first().click();
   await assertFamilySummary(page);
  }
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await summary.getByText('Refresh to recheck your access.',{exact:true}).waitFor();
  assert.equal(await summary.locator('[data-date-status],.fc-residence-years article').count(),0);
  await summary.getByRole('button',{name:'Refresh stay dates',exact:true}).click();
  await summary.getByRole('button',{name:'Refresh records',exact:true}).click();
  await assertFamilySummary(page);
  pass('Pagehide clears sensitive data and refresh obtains fresh authorization @ '+width);
  revoked.add('family');
  await summary.getByRole('button',{name:'Refresh stay dates',exact:true}).click();
  await summary.getByRole('button',{name:'Refresh records',exact:true}).click();
  await summary.getByText('Your current session cannot access these dates.',{exact:true}).waitFor();
  await summary.getByText('Your current session cannot access these records.',{exact:true}).waitFor();
  assert.equal(await summary.locator('[data-date-status],.fc-residence-years article').count(),0);
  pass('Revoked synthetic session cannot re-read previously displayed summary @ '+width);
  await page.context().close();revoked.delete('family');
 }
 for(const role of [null,'unrelated']){
  const page=await open(role,'/en/family-center',390);
  await page.getByText('Your current session cannot access these dates.',{exact:true}).waitFor();
  await page.getByText('Your current session cannot access these records.',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-date-status],.fc-residence-years article').count(),0);
  pass((role??'anonymous')+' has no identity data in isolated component/handler');
  await page.context().close();
 }
 const student=await open('student','/en/academy/student',390);
 const growth=student.locator('[data-aoyu-growth-state="pending"]');await growth.waitFor();
 const before=await growth.innerText();
 await student.getByRole('combobox',{name:'Published work'}).locator('option').filter({hasText:task.title}).waitFor({state:'attached'});
 await student.getByRole('combobox',{name:'Published work'}).selectOption(task.id);
 await student.getByRole('textbox',{name:'Your independent response'}).fill('Synthetic answer');
 await student.getByRole('button',{name:'Submit response',exact:true}).click();
 await student.getByText('Submitted with attempt reference '+uid(13),{exact:true}).waitFor();
 assert.equal(submits,1);assert.equal(await growth.innerText(),before);
 assert.doesNotMatch(before,/42%|Chenglin|成鳞/);
 await widthOk(student);
 await student.screenshot({path:join(out,'academy-student-390.png'),fullPage:true});
 pass('Student submits existing assignment through real HTTP handler; growth remains pending');
 revoked.add('student');
 await student.getByRole('button',{name:'Refresh assignments'}).click();
 await student.getByText('Sign in again to continue.',{exact:true}).waitFor();
 assert.equal(await student.getByRole('combobox',{name:'Published work'}).locator('option').count(),1);
 assert.equal(await growth.innerText(),before);
 pass('Student revoked: assignment refresh clears options, growth not fabricated');
 await student.context().close();revoked.delete('student');
 const teacher=await open('teacher','/en/academy/teacher',1440);
 await teacher.getByRole('combobox',{name:'Authorized roster'}).locator('option').filter({hasText:'Synthetic learner'}).waitFor({state:'attached'});
 assert.equal(await teacher.locator('[data-aoyu-growth-state]').count(),0);
 await widthOk(teacher);await teacher.screenshot({path:join(out,'academy-teacher-1440.png'),fullPage:true});
 pass('Teacher workspace preserves authorized roster and no student growth panel');
 await teacher.context().close();
 const wrong=await open('student','/en/academy/teacher',390);
 await wrong.getByText('This session cannot perform this action.',{exact:true}).waitFor();
 assert.equal(await wrong.getByRole('combobox',{name:'Authorized roster'}).locator('option').count(),1);
 pass('Wrong role denied by synthetic role provider through real handler');
 await wrong.context().close();
 assert.equal(reportWrites,0);
 assert(calls.filter(c=>c.path.includes('identity-')).every(c=>c.method==='GET'));
 assert(calls.every(c=>c.cache?.includes('no-store')));
 assert(audit.some(x=>x.action==='IDENTITY_TIMELINE_READ_PREPARED'));
 assert(audit.some(x=>x.action==='IDENTITY_RESIDENCE_READ_PREPARED'));
 assert.deepEqual(errors,[]);
 pass('No residence writes, no-cache responses, real handler audit checkpoints, no page errors');
 success=true;
}finally{
 if(!success&&lastPage&&!lastPage.isClosed())await lastPage.screenshot({path:join(out,'failure.png'),fullPage:true}).catch(()=>{});
 await browser?.close();
 await new Promise(done=>server.close(done));
 await writeFile(join(out,'report.json'),JSON.stringify({
  sourceSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  candidateHead:process.env.FOUR_REALMS_CANDIDATE_HEAD??null,status:success?'PASS':'FAIL',
  scope:'ACTUAL_REACT_COMPONENTS_REAL_HTTP_HANDLERS_SYNTHETIC_PROVIDERS_ONLY',
  checks,calls,errors,submits,reportWrites,production:'NOT_RUN',realRoles:'NOT_RUN',approvedArt:'OFF'
 },null,2)+'\n');
}
