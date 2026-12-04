import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {openCat4Practice} from './practice.mjs';
import {createCat4Handler} from './browser.mjs';

const origin = 'https://uat.example.test';
const path = '/__pilot/zh/cat4';
const cohort = 'test-class';
const subjects = {teacher:'pilot-teacher',student:'pilot-student'};
const heldPrompt = 'Question held <script>alert(1)</script>';

function fixture() {
  const types = ['verbal','quantitative','nonverbal','spatial'];
  return {questions:types.flatMap(type => Array.from({length:25},(_,index) => ({
    id:type+'-'+index,
    type,
    level:'ABC'[index%3],
    prompt:index === 0 ? heldPrompt+' '+type : 'Synthetic question '+type+' '+index,
    choices:['Correct','Wrong B','Wrong C','Wrong D'],
    answer:'A',
    status:index === 0 ? 'review' : 'approved',
  })))};
}

test('CAT4 teacher publishes only to the authorized cohort and student sees grading after submission', async t => {
  const scratch = mkdtempSync(join(tmpdir(),'nova-cat4-web-'));
  const practice = openCat4Practice(join(scratch,'practice.sqlite'));
  t.after(() => {
    practice.close();
    rmSync(scratch,{recursive:true,force:true});
  });
  const handle = createCat4Handler({origin,practice,cohortId:cohort,members:subjects,async resolveUser(request) {
    const workspace = request.headers.get('x-test-workspace');
    if (!workspace) return null;
    return {workspace,id:request.headers.get('x-test-subject') || subjects[workspace]};
  }});

  const visit = (target,workspace,form,options={}) => {
    const headers = new Headers();
    if (workspace) headers.set('x-test-workspace',workspace);
    if (options.subject) headers.set('x-test-subject',options.subject);
    if (form) headers.set('origin',options.origin ?? origin);
    return handle(new Request(origin+target,{headers,method:form ? 'POST' : 'GET',
      body:form ? new URLSearchParams(form) : undefined}));
  };
  assert.equal(await visit('/__pilot/zh/teacher','teacher'),null);
  const guest = await visit(path);
  assert.equal(guest.status,303);
  assert.equal(guest.headers.get('location'),'/__pilot/zh/login');
  assert.equal((await visit(path,'guardian')).status,403);
  assert.equal((await visit(path,'student',null,{subject:'another-student'})).status,403);
  assert.match(await (await visit(path,'teacher')).text(),/题库待导入/);
  assert.match(await (await visit(path,'student')).text(),/发布题库后/);

  const {version} = practice.install(fixture());
  const teacher = await visit(path,'teacher');
  assert.match(teacher.headers.get('cache-control'),/no-store/);
  const teacherHtml = await teacher.text();
  assert.match(teacherHtml,/向本班发布/);
  assert.ok(!teacherHtml.includes(heldPrompt));
  assert.match(teacherHtml,/&lt;script&gt;/);
  assert.equal((await visit(path,'student',{action:'publish',version})).status,403);
  assert.equal((await visit(path,'teacher',{action:'publish',version},{origin:'https://elsewhere.test'})).status,403);
  assert.equal((await visit(path,'teacher',{action:'publish',version})).status,303);

  const started = await visit(path,'student',{action:'start'});
  assert.equal(started.status,303);
  const location = started.headers.get('location');
  const page = await visit(location,'student');
  assert.equal(page.status,200);
  const content = await page.text();
  assert.equal(content.match(/<fieldset>/g)?.length,8);
  assert.doesNotMatch(content,/正确答案/);
  assert.doesNotMatch(content,/Question held/);
  assert.equal((await visit(location,'teacher')).status,400);
  const attempt = new URL(origin+location).searchParams.get('attempt');
  const pending = practice.getAttempt(cohort,subjects.student,attempt);
  const answers = Object.fromEntries(pending.questions.map(({id,choices},index) =>
    ['answer.'+id,index === 0 ? 'ABCD'[[0,1,2,3].find(choice => choices[choice] !== 'Correct')] :
      'ABCD'[choices.indexOf('Correct')]]));
  assert.equal((await visit(path,'student',{action:'submit',attempt,...answers})).status,303);

  const result = await visit(location,'student');
  const graded = await result.text();
  assert.match(graded,/答对 7 \/ 8 题/);
  assert.match(graded,/正确答案/);
  assert.equal((await visit(location,'student',{action:'submit',attempt,...answers})).status,400);
  assert.match(await (await visit(path,'teacher')).text(),/本班已提交 1 组练习/);
});
