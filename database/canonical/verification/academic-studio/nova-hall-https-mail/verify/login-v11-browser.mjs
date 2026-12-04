import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const form = '[data-login-form]';
const tab = role => `[data-role-tab][data-role="${role}"]`;
const identifier = '#identifier';
const password = '#password';
const submit = '[data-login-submit]';
const error = '[data-login-error]';

async function openLogin(page,origin,issuer,locale) {
  const response = await page.goto(origin+`/__pilot/${locale}/login`,{waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  assert.equal(new URL(page.url()).origin+new URL(page.url()).pathname,issuer+'/authorize');
  assert.equal(new URL(page.url()).searchParams.get('ui_locales'),locale);
  assert.match(response.headers()['content-security-policy'],/script-src 'sha256-[A-Za-z0-9+/=]+'/);
  assert.doesNotMatch(response.headers()['content-security-policy'],/unsafe-(inline|eval)/);
  assert.equal(response.headers()['cache-control'],'no-store');
  await page.locator('[data-password-toggle]').waitFor();
}

async function fill(page,entry,role) {
  await page.locator(tab(role)).click();
  await page.locator(identifier).fill(role === 'student' ? entry.studentId : entry.email);
  await page.locator(password).fill(entry.password);
}

export async function signInBranded({page,origin,issuer,entry,locale='zh',touch=false,role=entry.workspace,expectedPath}) {
  await openLogin(page,origin,issuer,locale);
  await fill(page,entry,role);
  const path = expectedPath ?? `/__pilot/${locale}/${entry.workspace}`;
  const completed = page.waitForURL(url=>url.origin===origin && url.pathname===path);
  if (touch) await page.locator(submit).tap();
  else await page.locator(submit).click();
  await completed;
}

async function checkLayout(page) {
  const result = await page.evaluate(async () => {
    await document.fonts.ready;
    const form = document.querySelector('[data-login-form]');
    const inputs = [...form.querySelectorAll('input:not([type="hidden"])')];
    const colors = [getComputedStyle(form.querySelector('label')).color,getComputedStyle(form.closest('.auth')).backgroundColor];
    const columns = getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(/\s+/).length;
    return {viewport:innerWidth,content:document.documentElement.scrollWidth,columns,colors,
      rootFont:parseFloat(getComputedStyle(document.documentElement).fontSize),
      fields:inputs.map(input=>input.getBoundingClientRect().height),
      button:form.querySelector('[data-login-submit]').getBoundingClientRect().height};
  });
  assert.equal(result.viewport,result.content);
  assert(result.button>=44 && result.fields.every(height=>height>=44));
  return result;
}

async function capture(page,output,file) {
  await page.screenshot({path:join(output,file+'.png'),animations:'disabled',fullPage:true});
}

async function userSession(context,origin,role) {
  const session = (await context.cookies(origin)).find(cookie=>cookie.name==='__Host-nova-oidc-session');
  assert(session?.secure && session.httpOnly && session.sameSite==='Lax',role);
  return session;
}

async function submitRejected(page,origin,issuer,entry) {
  await openLogin(page,origin,issuer,'en');
  await fill(page,entry,'student');
  const fields = await page.evaluate(()=>{
    const element = document.querySelector('[data-login-form]');
    return Object.fromEntries(new FormData(element));
  });
  const result = await page.request.post(issuer+'/authorize',{headers:{Origin:new URL(issuer).origin},
    form:fields,maxRedirects:0});
  const markup = await result.text();
  assert.equal(result.status(),401);
  assert.match(markup,/Sign-in failed\. Check your details or restart sign-in\./);
  assert.doesNotMatch(markup,/not activated|not found|account exists/i);
  assert(!markup.includes(entry.password));
  return markup.match(/<div class="alert"[\s\S]+?<\/div>/)?.[0];
}

export async function verifyLoginV11({browser,safari,devices,contextFor,origin,issuer,output,entries,
  registrationEmail,broker,sink,enterPassword}) {
  const student = entries.find(entry=>entry.sub==='https-mail-student');
  const teacher = entries.find(entry=>entry.workspace==='teacher');
  const guardian = entries.find(entry=>entry.workspace==='guardian');
  const inactive = entries.find(entry=>entry.unactivated);
  const incorrectPassword = randomBytes(12).toString('base64url');
  const profiles = [
    ['ipad-portrait',safari,devices['iPad Pro 11'],'student'],
    ['ipad-landscape',safari,devices['iPad Pro 11 landscape'],'guardian'],
    ['phone-390',safari,devices['iPhone 13'],'student'],
    ['desktop',browser,{viewport:{width:1440,height:980}},'teacher'],
  ];
  const screenshots = [];
  for (const [name,engine,profile,role] of profiles) {
    const context = await contextFor(engine,profile);
    const page = await context.newPage();
    await openLogin(page,origin,issuer,'zh');
    await page.getByRole('heading',{name:'欢迎来到启明堂',exact:true}).waitFor();
    await page.getByText('在问思洲，开启你的学习与思考之旅。',{exact:true}).waitFor();
    await page.locator(tab(role)).click();
    assert.equal(await page.locator(tab(role)).getAttribute('aria-selected'),'true');
    assert.equal(await page.locator(identifier).getAttribute('autocomplete'),'username');
    assert.equal(await page.locator(password).getAttribute('autocomplete'),'current-password');
    const contrast = await page.evaluate(()=>{
      const text = document.querySelector('label');
      const background = document.querySelector('.auth');
      const rgb = (color)=>color.match(/[0-9.]+/g)?.slice(0,3).map(channel=>Number(channel)/255);
      const luminance = color=>rgb(color).map(channel=>channel<=.04045 ? channel/12.92 :
        ((channel+.055)/1.055)**2.4).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
      const first = luminance(getComputedStyle(text).color);
      const second = luminance(getComputedStyle(background).backgroundColor);
      return (Math.max(first,second)+.05)/(Math.min(first,second)+.05);
    });
    assert(contrast>=4.5);
    await page.waitForFunction(()=>[...document.images].some(img=>img.naturalWidth===1040));
    assert.equal(await page.getByRole('link',{name:/WeChat|微信/}).count(),0);
    assert.equal(await page.locator('[data-aoyu-placeholder]').count(),1);
    const layout = await checkLayout(page);
    await capture(page,output,'login-'+name);
    assert.equal(layout.columns,name==='ipad-landscape' || name==='desktop' ? 2 : 1);
    await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    const zoom = await checkLayout(page);
    assert.equal(zoom.rootFont,layout.rootFont*2);
    screenshots.push({name,role,contrast:Number(contrast.toFixed(2)),...layout,
      textZoom200:{viewport:zoom.viewport,content:zoom.content,rootFont:zoom.rootFont}});
    await context.close();
  }
  const keyboard = await contextFor(browser,{viewport:{width:1440,height:980}});
  const page = await keyboard.newPage();
  await openLogin(page,origin,issuer,'en');
  await page.locator(tab('guardian')).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator(tab('teacher')).getAttribute('aria-selected'),'true');
  await page.locator(password).fill(incorrectPassword);
  await page.locator('[data-password-toggle]').click();
  assert.equal(await page.locator(password).getAttribute('type'),'text');
  await page.locator(tab('student')).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(tab('student')).getAttribute('aria-selected'),'true');
  assert.equal(await page.locator(password).inputValue(),'');
  assert.equal(await page.locator(password).getAttribute('type'),'password');
  assert.equal(await page.locator(identifier).getAttribute('type'),'text');
  assert.match(await page.locator('[data-login-recovery]').getAttribute('href'),/role=student[&]locale=en/);
  assert.equal(await page.getByRole('link',{name:/create an account|register/i}).count(),0);
  const original = page.viewportSize();
  await page.setViewportSize({width:834,height:1194});
  await checkLayout(page);
  await page.setViewportSize(original);

  const badPassword = await submitRejected(page,origin,issuer,{...student,password:incorrectPassword});
  assert.match(student.studentId,/^NH\d{2}-00001$/);
  const unknown = await submitRejected(page,origin,issuer,{...student,studentId:student.studentId.slice(0,5)+'99999'});
  const unactivated = await submitRejected(page,origin,issuer,inactive);
  assert(badPassword);
  assert.equal(badPassword,unknown);
  assert.equal(badPassword,unactivated);
  await openLogin(page,origin,issuer,'en');
  await fill(page,{...student,password:incorrectPassword},'student');
  await page.locator(submit).click();
  await page.locator(error).waitFor();
  await capture(page,output,'login-wrong-password');

  const foreign = await keyboard.request.post(issuer+'/authorize',{headers:{Origin:'https://other.example.invalid'},
    form:{request:'x',role:'student',identifier:student.studentId,password:incorrectPassword,ui_locale:'en'},maxRedirects:0});
  assert.equal(foreign.status(),403);
  const invalidCallback = await keyboard.request.get(origin+'/__pilot/oidc/callback?state=unexpected&code=bad',
    {maxRedirects:0});
  assert.equal(invalidCallback.status(),400);
  const foreignCallback = await keyboard.request.get(origin+'/__pilot/oidc/callback',
    {headers:{Origin:'https://other.example.invalid'},maxRedirects:0});
  assert.equal(foreignCallback.status(),403);
  await openLogin(page,origin,issuer,'zh');
  const wrongRedirect = new URL(page.url());
  wrongRedirect.searchParams.set('redirect_uri','https://other.example.invalid');
  assert.equal((await keyboard.request.get(wrongRedirect.toString(),{maxRedirects:0})).status(),400);

  for (const entry of [student,guardian,teacher]) {
    const context = await contextFor(browser,{viewport:{width:1440,height:980}});
    const current = await context.newPage();
    await openLogin(current,origin,issuer,'zh');
    const selected = entry.workspace === 'teacher' ? 'guardian' : entry.workspace;
    await fill(current,entry,selected);
    await current.evaluate(()=>{
      const authorize = document.querySelector('[data-login-form]');
      authorize.addEventListener('submit',()=>{
        const loading = authorize.getAttribute('aria-busy')==='true' && !authorize.querySelector('[data-login-busy]').hidden;
        console.info(loading ? 'fixture-form-loading' : 'fixture-form-idle');
      },{once:true});
    });
    const transitions = [];
    current.on('response',item=>{
      const path = new URL(item.url()).pathname;
      if (path==='/canonical-identity/authorize' || path==='/__pilot/oidc/callback') {
        transitions.push({path,status:item.status()});
      }
    });
    try {
      await Promise.all([
        current.waitForURL(origin+'/__pilot/zh/'+entry.workspace),
        current.waitForEvent('console',{predicate:line=>line.text().startsWith('fixture-form-')})
          .then(line=>assert.equal(line.text(),'fixture-form-loading')),
        current.locator(submit).click(),
      ]);
    } catch (failure) {
      throw new Error(`Branded ${entry.workspace} browser sign-in ${JSON.stringify(transitions)}`,{cause:failure});
    }
    await current.reload();
    await current.locator(`body[data-nova-workspace-role="${entry.workspace}"]`).waitFor();
    const session = await userSession(context,origin,entry.workspace);
    await capture(current,output,`signed-in-${entry.workspace}`);
    const another = entry.workspace==='teacher' ? 'student' : 'teacher';
    assert.equal((await context.request.get(origin+'/__pilot/zh/'+another,{maxRedirects:0})).status(),403);
    const signedOut = await context.request.post(origin+'/__pilot/logout',{headers:{Origin:origin},maxRedirects:0});
    assert.equal(signedOut.status(),303);
    const reused = await keyboard.request.get(origin+'/__pilot/zh/'+entry.workspace,{
      headers:{Cookie:session.name+'='+session.value},maxRedirects:0,
    });
    assert.equal(reused.status(),303);
    await context.close();
  }

  await openLogin(page,origin,issuer,'zh');
  await page.locator(tab('student')).click();
  await page.locator('[data-login-recovery]').click();
  await page.locator('input[name=studentId]').fill(student.studentId);
  await page.getByRole('button',{name:'发送重设链接',exact:true}).click();
  await page.getByRole('heading',{name:'请查收邮件',exact:true}).waitFor();
  assert.equal((await broker.mail.dispatchDue()).sent,1);
  assert(sink.linkFor({...student,issuer,kind:'reset'}));

  await openLogin(page,origin,issuer,'zh');
  await page.locator('a[href="/canonical-identity/register"]').click();
  await page.locator('input[name=email]').fill(registrationEmail);
  await page.locator('button[type=submit]').click();
  await page.getByRole('heading',{name:/请查收邮件/}).waitFor();
  assert.equal((await broker.mail.dispatchDue()).sent,1);
  const registered = {workspace:'guardian',email:registrationEmail,password:randomBytes(12).toString('base64url')};
  await enterPassword(page,sink.linkFor({...registered,issuer,kind:'activate'}),registered.password);
  await signInBranded({page,origin,issuer,entry:registered,expectedPath:'/__pilot/zh/pending-access'});
  await page.getByRole('heading',{name:/权限待开通/}).waitFor();
  assert.equal((await keyboard.request.get(origin+'/__pilot/zh/guardian',{maxRedirects:0})).status(),303);
  await keyboard.close();

  await writeFile(join(output,'login-v11-acceptance.json'),JSON.stringify({
    status:'PASS',revision:process.env.NOVA_IPAD_REVISION ?? null,fixtureEntry:origin+'/__pilot/zh/login',screenshots,
    realIpad:'IPAD_DEVICE_UAT_NOT_RUN',
    checks:['Three server-authorized destinations and refresh','Tab role cannot grant a different workspace','Keyboard and password controls',
      'Uniform errors for incorrect password, unknown or unactivated account','Origin and callback rejection',
      'Processing visible during a real POST','Old session rejected after sign-out','Student ID recovery goes to guardian',
      'Guardian registration and activation leaves access pending'],
  },null,2)+'\n');
  console.log('PASS isolated branded login, Student ID, three workspaces and Core lifecycle');
}
