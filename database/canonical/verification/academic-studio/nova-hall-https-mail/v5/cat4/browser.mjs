import {Cat4PracticeError} from './practice.mjs';

const paths = new Map([['/__pilot/zh/cat4','zh'],['/__pilot/en/cat4','en']]);
const choices = ['A','B','C','D'];
const versionPattern = /^[a-f0-9]{64}$/;
const attemptPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const headers = {
  'Cache-Control':'private, no-store',
  'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy':'strict-origin',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
};
const copy = {
  zh:{
    lang:'zh-Hans', title:'CAT4 风格推理练习', back:'返回学习空间', backTeacher:'返回教师工作台',
    waiting:'教研发布题库后，可开始随机练习。', noBank:'题库待导入。', start:'开始随机练习',
    retry:'再练一组', submit:'提交答案', active:'已发布', staged:'待发布', held:'待复核题目',
    publish:'向本班发布', report:'练习记录',
    unavailable:'暂时无法打开练习，请稍后重试。', invalid:'请检查练习地址或提交内容。',
    missing:'找不到这组练习。', conflict:'练习状态已变化，请返回练习页刷新。',
    types:{verbal:'文字推理',quantitative:'数量推理',nonverbal:'非文字推理',spatial:'空间推理'},
    correct:'正确', incorrect:'错误', selected:'你的答案', answer:'正确答案',
    score:'答对 {correct} / {total} 题', completed:'本班已提交 {completed} 组练习',
    counts:'{approved} 道可用，{review} 道待复核', version:'版本',
  },
  en:{
    lang:'en', title:'CAT4-style reasoning practice', back:'Back to learning space', backTeacher:'Back to teacher workspace',
    waiting:'Practice will be available when the teacher publishes the question bank.', noBank:'The question bank has yet to be imported.',
    start:'Start practice', retry:'Try another set', submit:'Submit answers', active:'Published', staged:'Unpublished',
    held:'Questions under review', publish:'Publish for this class', report:'Practice activity',
    unavailable:'Practice is temporarily unavailable. Try again shortly.',
    invalid:'Check the practice address or submitted answers.', missing:'This practice set could not be found.',
    conflict:'The practice has changed. Return to the practice page and refresh.',
    types:{verbal:'Verbal reasoning',quantitative:'Quantitative reasoning',nonverbal:'Nonverbal reasoning',spatial:'Spatial reasoning'},
    correct:'Correct', incorrect:'Incorrect', selected:'Your answer', answer:'Correct answer',
    score:'{correct} of {total} correct', completed:'{completed} sets submitted in this class',
    counts:'{approved} available, {review} under review', version:'Version',
  },
};
const style = '<style>' +
  ':root{font-family:system-ui,"Segoe UI Symbol",sans-serif;color:#1a3332;background:#f3f6f4}' +
  'body{margin:0}main{box-sizing:border-box;max-width:46rem;margin:0 auto;padding:2rem 1rem 4rem}' +
  'h1{margin:.6rem 0 1.4rem;font-size:clamp(1.65rem,4vw,2.35rem)}h2{font-size:1.18rem}p{line-height:1.5}' +
  'a{color:#155749;font-weight:650}section,fieldset{background:#fff;border:1px solid #c5d6ce;border-radius:.65rem;padding:1rem;margin:1rem 0}' +
  'fieldset{min-width:0}legend{font-weight:650;max-width:100%;padding:0 .25rem}' +
  'label{display:flex;align-items:center;gap:.65rem;box-sizing:border-box;min-height:44px;margin:.35rem 0;padding:.4rem .55rem;' +
  'border:1px solid #d9e4de;border-radius:.35rem;cursor:pointer;overflow-wrap:anywhere}' +
  'label:has(input:checked){background:#edf7f2;border-color:#347568}' +
  'input[type="radio"]{margin:0;flex:0 0 auto;accent-color:#155749}' +
  'button{font:inherit;font-weight:650;background:#155749;color:white;border:0;border-radius:.35rem;min-height:44px;padding:.6rem 1rem;cursor:pointer}' +
  '.back{display:inline-flex;align-items:center;min-height:44px}summary{box-sizing:border-box;min-height:44px;padding:.6rem 0;cursor:pointer}' +
  '.prompt,.option{white-space:pre-wrap;overflow-wrap:anywhere}.type{display:block;color:#3e5d55;font-weight:500;margin-bottom:.4rem}' +
  '.result{border-left:.25rem solid #28675a;padding-left:.65rem}.miss{border-color:#a24c35}' +
  '.meta{color:#3e5d55}ul{line-height:1.6;padding-left:1.4rem}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #a45c28;outline-offset:2px}' +
  '@media(max-width:480px){main{padding:1rem .85rem max(2.5rem,env(safe-area-inset-bottom))}section,fieldset{padding:.75rem}button{width:100%}}' +
  '</style>';

function escape(value) {
  return String(value).replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function format(text, values) {
  return text.replace(/\{(\w+)\}/g, (match,key) => escape(values[key] ?? match));
}

function page(labels,locale,workspace,body,status=200) {
  const back = workspace === 'teacher' ? labels.backTeacher : labels.back;
  return new Response('<!doctype html><html lang="'+labels.lang+'"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>'+labels.title+'</title>'+style +
    '<main><a class="back" href="/__pilot/'+locale+'/'+workspace+'">'+back+'</a><h1>'+labels.title+'</h1>'+body+'</main></html>',
  {status,headers});
}

function action(path,intent,label,fields='') {
  return '<form method="post" action="'+path+'"><input type="hidden" name="action" value="'+intent+'">'+fields+
    '<button type="submit">'+label+'</button></form>';
}

function teacherPage(path,summary,labels) {
  const outcome = summary.activeVersion
    ? '<section><h2>'+labels.report+'</h2><p>'+format(labels.completed,summary.outcomes)+'</p></section>' : '';
  if (!summary.banks.length) return '<p>'+labels.noBank+'</p>';
  const versions = summary.banks.map(bank => {
    const live = bank.version === summary.activeVersion;
    const publish = bank.ready && !live
      ? action(path,'publish',labels.publish,'<input type="hidden" name="version" value="'+escape(bank.version)+'">') : '';
    const rows = Object.entries(labels.types).map(([type,label]) =>
      '<li>'+label+' · '+format(labels.counts,bank.counts[type])+'</li>').join('');
    const held = bank.heldQuestions?.length ? '<details><summary>'+labels.held+'</summary><ul>'+
      bank.heldQuestions.map(question => '<li class="prompt">'+escape(question.id+' · '+question.prompt)+'</li>').join('')+
      '</ul></details>' : '';
    return '<section><h2>'+labels.version+' '+escape(bank.version.slice(0,12))+'</h2><p class="meta">'+
      (live ? labels.active : labels.staged)+'</p><ul>'+rows+'</ul>'+held+publish+'</section>';
  }).join('');
  return outcome+versions;
}

function studentPage(path,attempt,summary,labels) {
  if (!attempt) {
    return summary.activeVersion ? action(path,'start',labels.start) : '<p>'+labels.waiting+'</p>';
  }
  if (attempt.status === 'completed') {
    const result = new Map(attempt.results.map(row => [row.id,row]));
    const items = attempt.questions.map(question => {
      const row = result.get(question.id);
      return '<section><h2 class="prompt">'+escape(question.prompt)+'</h2><p class="result'+(row.correct ? '' : ' miss')+
        '"><strong>'+(row.correct ? labels.correct : labels.incorrect)+'</strong><br>'+labels.selected+' · '+
        escape(row.selected+' '+question.choices[choices.indexOf(row.selected)])+'<br>'+labels.answer+' · '+
        escape(row.correctAnswer+' '+question.choices[choices.indexOf(row.correctAnswer)])+'</p></section>';
    }).join('');
    return '<p><strong>'+format(labels.score,{correct:attempt.score,total:attempt.total})+'</strong></p>'+
      items+action(path,'start',labels.retry);
  }

  const fields = attempt.questions.map((question,index) => {
    const options = question.choices.map((text,choice) => '<label><input type="radio" name="answer.'+
      escape(question.id)+'" value="'+choices[choice]+'"'+(choice === 0 ? ' required' : '')+'><span class="option">'+
      choices[choice]+' · '+escape(text)+'</span></label>').join('');
    return '<fieldset><legend><span class="type">'+(index+1)+' / '+attempt.questions.length+' · '+
      labels.types[question.type]+'</span><span class="prompt">'+escape(question.prompt)+'</span></legend>'+options+'</fieldset>';
  }).join('');
  return action(path,'submit',labels.submit,'<input type="hidden" name="attempt" value="'+
    escape(attempt.attemptId)+'">'+fields);
}

function respond(status,more={}) {
  return new Response(null,{status,headers:{...headers,...more}});
}

async function readAction(request) {
  if ((request.headers.get('content-type') || '').split(';',1)[0] !== 'application/x-www-form-urlencoded') {
    return null;
  }
  const text = await request.text();
  if (text.length > 8192) return null;
  const form = new URLSearchParams(text);
  if (new Set(form.keys()).size !== form.size) return null;
  return form;
}

export function cat4WorkspaceLink(path,workspace) {
  if (!['teacher','student'].includes(workspace)) return '';
  const locale = path.startsWith('/__pilot/zh/') ? 'zh' : 'en';
  return '<a href="/__pilot/'+locale+'/cat4">'+copy[locale].title+'</a>';
}

export function createCat4Handler({origin,practice,cohortId,members,resolveUser}) {
  if (!members?.teacher || !members?.student || !cohortId || typeof resolveUser !== 'function') {
    throw new Error('CAT4 requires an authorized practice cohort');
  }

  return async request => {
    const target = new URL(request.url);
    const locale = paths.get(target.pathname);
    if (!locale) return null;
    const labels = copy[locale];
    const method = request.method;
    const suppliedOrigin = request.headers.get('origin');
    if (target.origin !== origin || (suppliedOrigin !== null && suppliedOrigin !== origin) ||
        (method === 'POST' && suppliedOrigin !== origin)) return respond(403);
    if (!['GET','POST'].includes(method)) return respond(405,{Allow:'GET, POST'});

    let user;
    try {
      user = await resolveUser(request);
    } catch {
      return respond(503);
    }
    if (!user) return respond(303,{Location:'/__pilot/'+locale+'/login'});
    const workspace = user.workspace;
    if (!['teacher','student'].includes(workspace) || user.id !== members[workspace]) return respond(403);
    const wrongInput = () => page(labels,locale,workspace,'<p>'+labels.invalid+'</p>',400);
    const redirect = query => respond(303,{Location:target.pathname+query});

    try {
      if (method === 'GET') {
        const hasOnlyAttempt = workspace === 'student' && target.searchParams.size === 1 &&
          attemptPattern.test(target.searchParams.get('attempt') ?? '');
        if (target.search && !hasOnlyAttempt) return wrongInput();
        if (hasOnlyAttempt) {
          const attempt = practice.getAttempt(cohortId,user.id,target.searchParams.get('attempt'));
          return page(labels,locale,workspace,studentPage(target.pathname,attempt,null,labels));
        }
        const body = workspace === 'teacher' ? teacherPage(target.pathname,practice.teacherSummary(cohortId),labels) :
          studentPage(target.pathname,null,practice.studentStatus(cohortId),labels);
        return page(labels,locale,workspace,body);
      }

      if (target.search) return wrongInput();
      const form = await readAction(request);
      if (!form) return wrongInput();
      const intent = form.get('action');
      if (intent === 'publish' && workspace === 'teacher') {
        const version = form.get('version');
        if (form.size !== 2 || !versionPattern.test(version ?? '')) return wrongInput();
        practice.activate(cohortId,version);
        return redirect('');
      }
      if (intent === 'start' && workspace === 'student' && form.size === 1) {
        const attempt = practice.createAttempt(cohortId,user.id);
        return redirect('?attempt='+attempt.attemptId);
      }
      if (intent === 'submit' && workspace === 'student') {
        const attempt = form.get('attempt');
        if (!attemptPattern.test(attempt ?? '')) return wrongInput();
        const answers = Object.fromEntries([...form].filter(([key,value]) =>
          key.startsWith('answer.') && choices.includes(value)).map(([key,value]) => [key.slice(7),value]));
        if (form.size !== Object.keys(answers).length+2) return wrongInput();
        practice.submitAttempt(cohortId,user.id,attempt,answers);
        return redirect('?attempt='+attempt);
      }
      return respond(403);
    } catch (error) {
      if (error instanceof Cat4PracticeError) {
        const message = {400:labels.invalid,404:labels.missing,409:labels.conflict}[error.status] ?? labels.unavailable;
        return page(labels,locale,workspace,'<p>'+message+'</p>',error.status);
      }
      throw error;
    }
  };
}
