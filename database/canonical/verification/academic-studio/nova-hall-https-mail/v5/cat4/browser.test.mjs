import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {CAT4_HISTORY_PAGE_SIZE,openCat4Practice} from './practice.mjs';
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
  const secondStudent = 'other-approved-student';
  const handle = createCat4Handler({origin,practice,cohortId:cohort,
    members:{...subjects,student:[subjects.student,secondStudent]},async resolveUser(request) {
    const workspace = request.headers.get('x-test-workspace');
    if (!workspace) return null;
    return {workspace,id:request.headers.get('x-test-subject') || subjects[workspace]};
  }});

  const visit = (target,workspace,form,options={}) => {
    const headers = new Headers();
    if (workspace) headers.set('x-test-workspace',workspace);
    if (options.subject) headers.set('x-test-subject',options.subject);
    if (form) headers.set('origin',options.origin ?? origin);
    if (options.json) headers.set('accept','application/json');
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
  assert.equal(content.match(/<fieldset data-question/g)?.length,8);
  assert.equal(content.match(/<fieldset data-question hidden>/g)?.length,7);
  const script = content.match(/<script>([\s\S]+)<\/script>/)[1];
  const digest = createHash('sha256').update(script).digest('base64');
  assert.ok(page.headers.get('content-security-policy').includes("'sha256-"+digest+"'"));
  assert.doesNotMatch(content,/正确答案/);
  assert.doesNotMatch(content,/Question held/);
  assert.equal((await visit(location,'teacher')).status,400);
  assert.equal((await visit(location,'student',null,{subject:secondStudent})).status,404);
  const attempt = new URL(origin+location).searchParams.get('attempt');
  const pending = practice.getAttempt(cohort,subjects.student,attempt);
  const answers = Object.fromEntries(pending.questions.map(({id,choices},index) =>
    ['answer.'+id,index === 0 ? 'ABCD'[[0,1,2,3].find(choice => choices[choice] !== 'Correct')] :
      'ABCD'[choices.indexOf('Correct')]]));
  const draft = {action:'save',attempt,version,revision:'0',index:'3',...Object.fromEntries(Object.entries(answers).slice(0,4))};
  assert.equal((await visit(path,null,draft,{json:true})).status,401);
  assert.equal((await visit(path,'guardian',draft,{json:true})).status,403);
  assert.equal((await visit(path,'student',draft,{json:true,subject:secondStudent})).status,404);
  assert.equal((await visit(path,'student',{...draft,version:'0'.repeat(64)},{json:true})).status,409);
  const saved = await visit(path,'student',draft,{json:true});
  assert.equal(saved.status,200);
  const acknowledgement = await saved.json();
  assert.deepEqual(Object.keys(acknowledgement),['revision','savedAt']);
  assert.equal(acknowledgement.revision,1);
  assert.ok(acknowledgement.savedAt);
  assert.equal((await visit(path,'student',{...draft,index:'5'},{json:true})).status,409);
  assert.equal((await visit(path,'student',draft,{json:true})).status,200);
  const resumed = await (await visit(location,'student')).text();
  assert.match(resumed,/data-initial-index="3" data-revision="1"/);
  assert.equal(resumed.match(/ checked>/g)?.length,4);
  assert.match(await (await visit(path,'student')).text(),/继续未完成练习/);
  const overview = await (await visit(path+'?view=summary','student')).json();
  assert.deepEqual(overview.inProgress,{attemptId:attempt,answered:4,total:8});
  assert.equal((await visit(path+'?view=summary','teacher')).status,400);
  const isolated = await (await visit(path+'?view=summary','student',null,{subject:secondStudent})).json();
  assert.equal(isolated.inProgress,null);
  assert.equal(isolated.completed,0);

  const submission = {action:'submit',attempt,version,revision:'1',...answers};
  assert.equal((await visit(path,'student',{...submission,revision:'0'},{json:true})).status,409);
  assert.deepEqual(await (await visit(path,'student',submission,{json:true})).json(),{submitted:true});
  assert.deepEqual(await (await visit(path,'student',submission,{json:true})).json(),{submitted:true});

  const result = await visit(location,'student');
  const graded = await result.text();
  assert.match(graded,/答对 7 \/ 8 题/);
  assert.match(graded,/正确答案/);
  assert.match(graded,/data-review-result/);
  assert.match(await (await visit(path+'?view=history','student')).text(),/答对 7 \/ 8 题/);
  assert.match(await (await visit(path+'?view=mistakes','student')).text(),/1 道错题/);
  const review = await (await visit(location+'&view=mistakes','student')).text();
  assert.match(review,/对照正确答案/);
  assert.equal(review.match(/<fieldset>/g)?.length,1);
  assert.equal((await visit(location+'&view=mistakes','student',null,{subject:secondStudent})).status,404);
  assert.equal((await visit(location,'student',{action:'submit',attempt,...answers})).status,400);
  assert.match(await (await visit(path,'teacher')).text(),/本班已提交 1 组练习/);

  for (let count=0;count<CAT4_HISTORY_PAGE_SIZE;count++) {
    const current = practice.createAttempt(cohort,subjects.student);
    const correct = Object.fromEntries(current.questions.map(question =>
      [question.id,'ABCD'[question.choices.indexOf('Correct')]]));
    practice.submitAttempt(cohort,subjects.student,current.attemptId,correct);
  }
  const recent = await (await visit(path+'?view=history','student')).text();
  assert.match(recent,/下一页/);
  assert(!recent.includes(attempt));
  const older = await (await visit(path+'?view=history&page=2','student')).text();
  assert.match(older,/上一页/);
  assert(older.includes(attempt));
  assert((await (await visit(path+'?view=mistakes','student')).text()).includes(attempt));
  assert.equal((await visit(path+'?view=history&page=3','student')).status,400);
});

test('CAT4 input rejects ambiguous cohort subjects', () => {
  for (const student of [[],['duplicate','duplicate'],['unknown space'],[subjects.teacher]]) {
    assert.throws(() => createCat4Handler({origin,cohortId:cohort,members:{...subjects,student},
      resolveUser:()=>null}),/authorized practice cohort/);
  }
});
