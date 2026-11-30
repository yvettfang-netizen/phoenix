import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFamilyLearning} from '../lib/family-learning.ts';

const require=createRequire(import.meta.url);
const {build}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const website=fileURLToPath(new URL('..',import.meta.url));
const evidence=resolve(process.env.FAMILY_LEARNING_EVIDENCE_DIR ?? '../../out/academy-consolidation/family-learning-browser');
const component=await build({
  stdin:{loader:'tsx', resolveDir:website, contents:[
    "import {createRoot} from 'react-dom/client';",
    "import {FamilyLearningP1} from './components/family-learning-p1';",
    "const locale = new URLSearchParams(window.location.search).get('locale') === 'zh' ? 'zh' : 'en';",
    "createRoot(document.getElementById('root')).render(<FamilyLearningP1 locale={locale}/>);",
  ].join('\n')},
  bundle:true, write:false, platform:'browser', jsx:'automatic',
  plugins:[{name:'isolated-router-stub',setup(build){
    build.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'test'}));
    build.onLoad({filter:/^link$/,namespace:'test'},()=>({
      loader:'jsx',resolveDir:website,
      contents:"export default function Link({href, children}) { return <a href={href}>{children}</a> }",
    }));
  }}],
});
const alpha=synthetic('a','Algebra','Check the denominator');
const beta=synthetic('b','Civics','Separate facts and claims');
function synthetic(ref,title,practiceTitle) {
  return {ref:'stu_'+ref.repeat(32), name:'Synthetic '+ref.toUpperCase(),
    courses:[{title,practiceTitle,status:'REVIEWED',answer:'PRIVATE ORIGINAL ANSWER',
      teacherArrangement:{publication:'DRAFT',teacherName:'DRAFT TEACHER'},
      feedback:{publication:'PUBLISHED',summary:`Teacher summary for ${title}.`,
        nextPractice:'Try one follow-up exercise.',modelSuggestion:'PRIVATE ENGINE SUGGESTION'}}]};
}
let outage=false, revoked=false;
const auth={
  async verifySession(request) {
    const identity=/\bfamily_test=(guardian|student|other)\b/.exec(request.headers.get('cookie')??'')?.[1];
    if(!identity)return null;
    return {id:identity,username:identity,token_hash:'synthetic-'+identity,created_at:Date.now(),valid_until:Date.now()+60000};
  },
  async recordAccess() {},
};
const provider={async resolve({customerId,sessionHash}){
  assert.equal(sessionHash,'synthetic-'+customerId);
  if(customerId==='other'||customerId==='guardian'&&revoked)return null;
  return {
    async assertCurrent(){},
    async readAssignedProgress(){
      return customerId==='guardian'?{role:'PARENT',students:[alpha,beta]}:{role:'STUDENT',students:[alpha]};
    },
  };
}};
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,auth.origin);
    if(url.pathname==='/app.js'){
      res.writeHead(200,{'content-type':'text/javascript'});
      res.end(component.outputFiles[0].contents);
      return;
    }
    if(url.pathname==='/api/family-learning'){
      const response=await readFamilyLearning(new Request(url,{headers:req.headers}),auth,outage?undefined:provider);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    res.writeHead(200,{'content-type':'text/html'});
    res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Family learning</title><div id="root"></div><script src="/app.js"></script>');
  } catch {
    res.writeHead(500);
    res.end();
  }
});
let browser;
await new Promise((ready,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',ready);});
auth.origin='http://127.0.0.1:'+server.address().port;
const checks=[];
try {
  browser=await chromium.launch({headless:true,...(process.env.FAMILY_LEARNING_CHROMIUM?
    {executablePath:process.env.FAMILY_LEARNING_CHROMIUM}:{})});
  async function open(identity,viewport,locale='en'){
    const context=await browser.newContext({viewport});
    if(identity)await context.addCookies([{name:'family_test',value:identity,url:auth.origin,httpOnly:true}]);
    const page=await context.newPage();
    await page.goto(auth.origin+'/?locale='+locale);
    return page;
  }
  const guardian=await open('guardian',{width:1440,height:900});
  await guardian.getByRole('button',{name:'Nova Hall',exact:true}).waitFor();
  assert.doesNotMatch(await guardian.locator('.fc-learning-nav').innerText(), /(?:Nova|Phoenix) Academy/i);
  const guardianZh=await open('guardian',{width:390,height:844},'zh');
  await guardianZh.getByRole('button',{name:'启明堂',exact:true}).waitFor();
  assert.equal(await guardianZh.getByRole('button',{name:'Nova Hall',exact:true}).count(),0);
  await guardianZh.context().close();
  checks.push('Family Learning shows Nova Hall in English and 启明堂 in Chinese');
  const children=guardian.getByRole('combobox',{name:'Choose a student'});
  await children.selectOption(beta.ref);
  await guardian.getByText('Teacher arrangement pending publication.').waitFor();
  assert.equal(await guardian.getByText('DRAFT TEACHER').count(),0);
  await guardian.getByRole('button',{name:'ASKWISE practice'}).click();
  await guardian.getByText('Separate facts and claims').waitFor();
  await guardian.getByText('Teacher summary for Civics.').waitFor();
  assert.equal(await guardian.getByText('PRIVATE ORIGINAL ANSWER').count(),0);
  assert.equal(await guardian.getByText('PRIVATE ENGINE SUGGESTION').count(),0);
  checks.push('Guardian sees only published course and practice projections for selected student');

  const student=await open('student',{width:390,height:844});
  await student.getByText('Teacher arrangement pending publication.').waitFor();
  assert.equal(await student.getByRole('combobox').count(),0);
  await student.getByRole('button',{name:'ASKWISE practice'}).click();
  await student.getByText('Check the denominator').waitFor();
  await student.getByText('Teacher summary for Algebra.').waitFor();
  assert.equal(await student.getByText('Separate facts and claims').count(),0);
  checks.push('Phone-width student view displays the self projection and no child chooser');

  const other=await open('other',{width:768,height:900});
  await other.getByText('This account has no access to learning records.').waitFor();
  const unauthenticated=await open(null,{width:390,height:844});
  await unauthenticated.getByRole('link',{name:'Sign in to see learning records'}).waitFor();
  checks.push('An unrelated account is denied and a missing session asks for sign-in');

  outage=true;
  await student.reload();
  await student.getByText('Learning records are temporarily unavailable.').waitFor();
  assert.equal(await student.getByText('Algebra').count(),0);
  outage=false;
  await student.getByRole('button',{name:'Retry'}).click();
  await student.getByText('Teacher arrangement pending publication.').waitFor();
  checks.push('Provider outage clears the projection and a retry reloads fresh authorized data');

  revoked=true;
  await guardian.reload();
  await guardian.getByText('This account has no access to learning records.').waitFor();
  assert.equal(await guardian.getByRole('combobox').count(),0);
  checks.push('Revocation clears prior guardian data on the next request');
  await mkdir(evidence,{recursive:true});
  const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const sourceState=execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim()?'WORKING_TREE':'COMMITTED';
  await writeFile(join(evidence,'report.json'),JSON.stringify({
    scope:'SYNTHETIC_COMPONENT_AND_HTTP_HANDLER',status:'PASS',sourceSha,sourceState,checks,
  },null,2)+'\n');
  for(const check of checks)console.log('PASS '+check);
} finally {
  await browser?.close();
  await new Promise(done=>server.close(done));
}
