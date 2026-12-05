import {createHash} from 'node:crypto';
import {CAT4_HISTORY_PAGE_SIZE, Cat4PracticeError} from './practice.mjs';

const paths = new Map([['/__pilot/zh/cat4','zh'],['/__pilot/en/cat4','en']]);
const choices = ['A','B','C','D'];
const versionPattern = /^[a-f0-9]{64}$/;
const attemptPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const subjectPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const naturalNumberPattern = /^(?:0|[1-9][0-9]{0,15})$/;
const headers = {
  'Cache-Control':'private, no-store',
  'Content-Type':'text/html; charset=utf-8',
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
    practice:'CAT4 练习', question:'第 {current} / {total} 题', previous:'上一题', next:'下一题',
    questionList:'题目进度', answered:'已答', unanswered:'未答', progress:'已答 {current} / {total} 题',
    continue:'继续未完成练习', latest:'最近一次成绩', history:'历史练习', mistakes:'错题复练',
    pages:'第 {current} / {total} 页', previousPage:'上一页', nextPage:'下一页',
    noHistory:'完成一组练习后，成绩会显示在这里。', noMistakes:'目前没有可复练的错题。',
    misses:'{wrong} 道错题', mistakeHelp:'先自己再做一遍，再对照答案。复练不会改动已提交的成绩。',
    reveal:'对照正确答案', allResults:'查看本次全部结果', backPractice:'返回 CAT4 练习',
    confirmTitle:'提交这组练习？', confirmBody:'提交后可查看成绩和错题，已提交答案无法修改。',
    confirm:'确认提交', cancel:'继续检查', incomplete:'还有未作答的题目，请完成后再提交。',
    saving:'正在保存…', saved:'已保存到服务器', noDraft:'选择答案后会自动保存。',
    offline:'当前离线。最近一次已保存的答案可在联网后恢复。',
    offlineDirty:'当前离线。新改动只保留在本页，请保持页面打开，联网后自动重试。',
    failed:'改动尚未确认保存。请检查网络并重试。',
    remoteConflict:'此练习已在其他页面更新，请刷新获取服务器版本。',
    signInAgain:'当前无法验证练习权限，请重新登录。',
    retrySave:'重试保存', reload:'加载服务器版本', loginAgain:'重新登录', submitting:'正在提交…',
    submitFailed:'提交尚未得到确认，请重试。若服务器已经收到，仍会显示同一份成绩。',
    noScript:'请启用 JavaScript 使用逐题切换、自动保存和提交确认。',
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
    practice:'CAT4 Practice', question:'Question {current} / {total}', previous:'Previous', next:'Next',
    questionList:'Question progress', answered:'Answered', unanswered:'Unanswered', progress:'{current} of {total} answered',
    continue:'Resume practice', latest:'Latest result', history:'Practice history', mistakes:'Retry missed questions',
    pages:'Page {current} / {total}', previousPage:'Previous page', nextPage:'Next page',
    noHistory:'Your results will appear after you complete a practice set.', noMistakes:'No missed questions to retry yet.',
    misses:'{wrong} missed', mistakeHelp:'Try each question again before checking the answer. This will not change your score.',
    reveal:'Check the correct answer', allResults:'See all results for this set', backPractice:'Back to CAT4 practice',
    confirmTitle:'Submit this practice set?', confirmBody:'You can review your score and missed questions. Submitted answers are final.',
    confirm:'Confirm submission', cancel:'Keep checking', incomplete:'Answer each question before you submit.',
    saving:'Saving…', saved:'Saved to the server', noDraft:'Answers save automatically after you select them.',
    offline:'You are offline. The last saved answers can be restored when you reconnect.',
    offlineDirty:'You are offline. Keep this page open so new changes can sync when you reconnect.',
    failed:'Saving is unconfirmed. Check your connection and try again.',
    remoteConflict:'This attempt was updated on another page. Reload to see the saved version.',
    signInAgain:'Your access could not be verified. Sign in again.',
    retrySave:'Retry saving', reload:'Load saved version', loginAgain:'Sign in again', submitting:'Submitting…',
    submitFailed:'Submission is unconfirmed. Try again to see your result if it was already received.',
    noScript:'Enable JavaScript to move between questions, autosave and confirm before submitting.',
  },
};
const style = `<style>
  :root { color-scheme:light; font-family:system-ui,"Segoe UI Symbol",sans-serif; color:#173432; background:#f4f6f0; }
  *, *::before, *::after { box-sizing:border-box; }
  body { margin:0; }
  main {
    max-width:64rem; margin-inline:auto;
    padding:max(1rem,env(safe-area-inset-top)) max(1rem,env(safe-area-inset-right))
      max(2.5rem,env(safe-area-inset-bottom)) max(1rem,env(safe-area-inset-left));
  }
  h1,h2,p,legend,a { overflow-wrap:anywhere; }
  h1 { margin:.35rem 0 1.25rem; font-size:clamp(1.6rem,4vw,2.5rem); line-height:1.16; }
  h2 { margin:.2rem 0 .65rem; font-size:clamp(1.12rem,2.5vw,1.45rem); }
  p { line-height:1.55; max-width:64ch; }
  a { color:#155749; font-weight:650; text-underline-offset:.18em; }
  a,button,summary { touch-action:manipulation; }
  section,fieldset,.steps {
    background:#fff; border:1px solid #c4d2c8; border-radius:.75rem; min-inline-size:0; padding:clamp(.9rem,2.2vw,1.4rem);
  }
  section { margin-block:1rem; }
  fieldset { margin:0; }
  legend { padding:.15rem .35rem; max-inline-size:100%; font-weight:650; }
  .prompt,.option { white-space:pre-wrap; overflow-wrap:anywhere; }
  .prompt { line-height:1.5; max-width:62ch; }
  .type,.meta { color:#3e5d55; }
  .type { display:block; font-size:.96rem; }
  .answers { display:grid; gap:.6rem; }
  label {
    display:grid; grid-template-columns:auto auto minmax(0,1fr); align-items:center; gap:.55rem;
    min-block-size:52px; padding:.55rem .7rem; border:1px solid #cad9cf; border-radius:.52rem;
    cursor:pointer; line-height:1.4; touch-action:manipulation;
  }
  label:has(input:checked) { background:#e2f1e8; border-color:#296252; }
  input[type="radio"] { margin:0; accent-color:#155749; inline-size:1.15rem; block-size:1.15rem; }
  button,.control {
    display:inline-flex; align-items:center; justify-content:center; min-height:44px; min-width:44px;
    padding:.55rem .9rem; border:1px solid #155749; border-radius:.5rem; background:#155749;
    color:#fff; font:inherit; font-weight:650; text-decoration:none; text-align:center; cursor:pointer;
  }
  button.secondary,.control.secondary,.steps button { color:#155749; background:#fff; border-color:#87a69b; }
  button:disabled { cursor:default; opacity:.5; }
  .back { display:inline-flex; align-items:center; min-height:44px; }
  summary { min-height:44px; padding:.55rem 0; cursor:pointer; }
  .attempt { max-width:60rem; margin-inline:auto; }
  .attempt-bar,.control-row { display:flex; flex-wrap:wrap; align-items:center; gap:.55rem; }
  .attempt-bar { align-items:baseline; gap:.35rem 1rem; margin-bottom:.9rem; }
  .attempt-bar h2 { margin:0; }
  .save-status { margin:0; }
  .save-status[data-tone="warning"] { color:#7c391f; }
  .attempt-frame { display:grid; align-items:start; gap:.9rem; }
  .steps { display:grid; gap:.55rem; }
  .steps p { margin:0; }
  .step-buttons { display:grid; grid-template-columns:repeat(auto-fit,minmax(44px,1fr)); gap:.35rem; }
  .steps button { padding:0; }
  .steps button[data-answered="true"] { background:#edf5ed; border-bottom:4px solid #366a4b; }
  .steps button[aria-current="step"] { color:#fff; background:#155749; border-color:#155749; }
  .control-row { margin-block:1rem; }
  .navigation .control-row > * { flex:1 1 auto; }
  .result { border-left:.25rem solid #28675a; padding-left:.65rem; }
  .miss { border-color:#a24c35; }
  .result-link { display:inline-flex; min-height:44px; align-items:center; }
  .record-list { list-style:none; margin:0; padding:0; }
  .record-list li + li { border-top:1px solid #dbe3db; }
  .record-list li a { display:flex; align-items:center; min-height:44px; padding:.4rem 0; }
  dialog {
    width:min(32rem,calc(100% - 2rem)); padding:1.25rem; border:1px solid #c4d2c8; border-radius:.75rem; color:inherit;
  }
  dialog::backdrop { background:#13292699; }
  :focus-visible { outline:3px solid #9b4d27; outline-offset:3px; }
  [hidden] { display:none !important; }
  @media (orientation:landscape) and (min-width:54rem) {
    .attempt-frame { grid-template-columns:minmax(0,1fr) minmax(11rem,14rem); }
    .steps { grid-column:2; grid-row:1/3; }
    .step-buttons { grid-template-columns:repeat(4,minmax(0,1fr)); }
  }
  @media (max-width:28rem) {
    .navigation button[type="submit"] { flex-basis:100%; }
  }
</style>`;

const attemptScript = String.raw`
(() => {
  const form = document.querySelector('form[data-attempt]');
  if (!form) return;
  const label = JSON.parse(form.dataset.copy);
  const questions = [...form.querySelectorAll('fieldset[data-question]')];
  const steps = [...form.querySelectorAll('[data-step]')];
  const heading = form.querySelector('[data-position]');
  const progress = form.querySelector('[data-progress]');
  const alert = form.querySelector('[data-incomplete]');
  const notice = form.querySelector('[data-save-status]');
  const previous = form.querySelector('[data-previous]');
  const next = form.querySelector('[data-next]');
  const retry = form.querySelector('[data-retry-save]');
  const reload = form.querySelector('[data-reload]');
  const login = form.querySelector('[data-login-again]');
  const submit = form.querySelector('[data-submit]');
  const confirmation = form.querySelector('dialog');
  let index = Number(form.dataset.initialIndex);
  let revision = Number(form.dataset.revision);
  let change = 0;
  let acknowledged = 0;
  let unconfirmed = null;
  let inFlight = null;
  let submitting = false;
  let blocked = false;

  const dirty = () => change !== acknowledged;
  const checked = question => question.querySelector('input:checked');
  const render = (message, current) => message.replace('{current}',current).replace('{total}',questions.length);

  function status(state, warning = false) {
    notice.dataset.state = state;
    notice.dataset.tone = warning ? 'warning' : 'normal';
    notice.textContent = label[state];
    retry.hidden = !['failed','offlineDirty'].includes(state);
    reload.hidden = state !== 'remoteConflict';
    login.hidden = state !== 'signInAgain';
  }

  function show(focus = false) {
    heading.textContent = render(label.question,index+1);
    progress.textContent = render(label.progress,questions.filter(checked).length);
    questions.forEach((question,number) => {
      question.hidden = number !== index;
      question.disabled = submitting;
      const step = steps[number];
      const answered = Boolean(checked(question));
      step.disabled = submitting;
      step.dataset.answered = String(answered);
      step.setAttribute('aria-label',render(label.question,number+1) + ' · ' +
        (answered ? label.answered : label.unanswered));
      if (number === index) step.setAttribute('aria-current','step');
      else step.removeAttribute('aria-current');
    });
    previous.disabled = submitting || index === 0;
    next.disabled = submitting || index === questions.length-1;
    submit.disabled = submitting || blocked;
    if (focus) heading.focus();
  }

  function fields(action) {
    const body = new URLSearchParams();
    body.set('action',action);
    body.set('attempt',form.dataset.attempt);
    body.set('version',form.dataset.version);
    body.set('revision',String(revision));
    if (action === 'save') body.set('index',String(index));
    for (const question of questions) {
      const selected = checked(question);
      if (selected) body.set(selected.name,selected.value);
    }
    return body;
  }

  async function post(action,body = fields(action)) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),8000);
    try {
      const response = await fetch(form.action,{
        method:'POST',headers:{Accept:'application/json'},body,
        credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
      });
      if ([401,403,404,409].includes(response.status)) {
        blocked = true;
        status([401,403].includes(response.status) ? 'signInAgain' : 'remoteConflict',true);
        show();
        return null;
      }
      if (response.ok) return await response.json();
    } catch {
      // The server has not acknowledged this request. Keep the current answers in this page.
    } finally {
      clearTimeout(timeout);
    }
    status(action === 'submit' ? 'submitFailed' : navigator.onLine ? 'failed' : 'offlineDirty',true);
    return null;
  }

  async function drain() {
    while (dirty() && !blocked) {
      if (!navigator.onLine) {
        status('offlineDirty',true);
        return false;
      }
      unconfirmed ??= {change,body:fields('save')};
      status('saving');
      const result = await post('save',unconfirmed.body);
      if (!result) return false;
      if (!Number.isSafeInteger(result.revision) || result.revision < revision || !result.savedAt) {
        status('failed',true);
        return false;
      }
      revision = result.revision;
      acknowledged = unconfirmed.change;
      unconfirmed = null;
      status(dirty() ? 'saving' : 'saved');
    }
    return !blocked;
  }

  function sync() {
    inFlight ??= drain().finally(() => { inFlight = null; });
    return inFlight;
  }

  function update(focus = false) {
    change++;
    alert.hidden = true;
    show(focus);
    void sync();
  }

  function go(to) {
    if (!submitting && to !== index) {
      index = to;
      update(true);
    }
  }

  async function submitAttempt() {
    if (submitting || blocked) return;
    submitting = true;
    show();
    try {
      if (!await sync()) return;
      if (!navigator.onLine) {
        status('submitFailed',true);
        return;
      }
      status('submitting');
      const result = await post('submit');
      if (result?.submitted === true) window.location.assign(window.location.pathname + window.location.search);
      else if (result) status('submitFailed',true);
    } finally {
      submitting = false;
      show();
    }
  }

  for (const element of form.querySelectorAll('[data-enhanced]')) element.hidden = false;
  form.addEventListener('change',event => {
    if (event.target.matches('input[type=radio]')) update();
  });
  previous.addEventListener('click',() => go(index-1));
  next.addEventListener('click',() => go(index+1));
  for (const [number,step] of steps.entries()) step.addEventListener('click',() => go(number));
  retry.addEventListener('click',() => void sync());
  form.addEventListener('submit',event => {
    event.preventDefault();
    const unanswered = questions.findIndex(question => !checked(question));
    if (unanswered !== -1) {
      go(unanswered);
      alert.hidden = false;
      heading.focus();
      return;
    }
    if (typeof confirmation.showModal === 'function') confirmation.showModal();
    else if (window.confirm(label.confirmBody)) void submitAttempt();
  });
  form.querySelector('[data-cancel-submit]').addEventListener('click',() => confirmation.close());
  form.querySelector('[data-confirm-submit]').addEventListener('click',() => {
    confirmation.close();
    void submitAttempt();
  });
  window.addEventListener('offline',() => {
    if (!blocked) status(dirty() ? 'offlineDirty' : 'offline',true);
  });
  window.addEventListener('online',() => {
    if (blocked) return;
    if (!dirty()) {
      status(revision > 0 ? 'saved' : 'noDraft');
      return;
    }
    const request = inFlight;
    if (!request) void sync();
    else void request.then(saved => {
      if (!saved && !blocked && navigator.onLine) void sync();
    });
  });
  window.addEventListener('pageshow',event => {
    if (event.persisted && !dirty()) window.location.reload();
  });
  document.addEventListener('visibilitychange',() => {
    if (dirty() && navigator.onLine) void sync();
  });
  status(revision > 0 ? 'saved' : 'noDraft');
  show();
})();`;
const csp = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const attemptCsp = csp + "; connect-src 'self'; script-src 'sha256-" +
  createHash('sha256').update(attemptScript).digest('base64') + "'";

function escape(value) {
  return String(value).replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function format(text, values) {
  return text.replace(/\{(\w+)\}/g, (match,key) => escape(values[key] ?? match));
}

function page(labels,locale,workspace,body,status=200,practiceScript=false) {
  const back = workspace === 'teacher' ? labels.backTeacher : labels.back;
  return new Response('<!doctype html><html lang="'+labels.lang+'"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>'+labels.title+'</title>'+style +
    '</head><body><main><a class="back" href="/__pilot/'+locale+'/'+workspace+'">'+back+'</a><h1>'+
    (practiceScript ? labels.practice : labels.title)+'</h1>'+body+'</main>' +
    (practiceScript ? '<script>'+attemptScript+'</script>' : '')+'</body></html>',
  {status,headers:{...headers,'Content-Security-Policy':practiceScript ? attemptCsp : csp}});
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

function attemptLink(path,id,view) {
  return path+'?attempt='+escape(id)+(view ? '&amp;view='+view : '');
}

function scoreLabel(entry,labels) {
  return format(labels.score,{correct:entry.score,total:entry.total});
}

function historyPage(path,{history,historyTotal},labels,view,pageNumber) {
  const missedOnly = view === 'mistakes';
  const title = missedOnly ? labels.mistakes : labels.history;
  const empty = missedOnly ? labels.noMistakes : labels.noHistory;
  const date = new Intl.DateTimeFormat(labels.lang,{dateStyle:'medium',timeZone:'Asia/Shanghai'});
  const entries = history.map(row => '<li><a href="'+attemptLink(path,row.attemptId,missedOnly ? 'mistakes' : null)+'">'+
    escape(date.format(new Date(row.completedAt)))+' · '+scoreLabel(row,labels)+
    (row.wrong ? ' · '+format(labels.misses,row) : '')+'</a></li>').join('');
  const lastPage = Math.ceil(historyTotal/CAT4_HISTORY_PAGE_SIZE);
  const pageLink = (number,text) => '<a class="control secondary" href="'+path+'?view='+view+'&amp;page='+number+'">'+text+'</a>';
  const pages = lastPage > 1 ? '<nav class="control-row" aria-label="'+title+'">'+
    (pageNumber > 1 ? pageLink(pageNumber-1,labels.previousPage) : '')+
    '<span>'+format(labels.pages,{current:pageNumber,total:lastPage})+'</span>'+
    (pageNumber < lastPage ? pageLink(pageNumber+1,labels.nextPage) : '')+'</nav>' : '';
  return '<a class="back" href="'+path+'">'+labels.backPractice+'</a><section><h2>'+title+'</h2>'+
    (entries ? '<ul class="record-list">'+entries+'</ul>' : '<p>'+empty+'</p>')+pages+'</section>';
}

function practiceHome(path,summary,labels) {
  const {openAttempt,history,activeVersion} = summary;
  const latest = history[0];
  const practiceAction = openAttempt
    ? '<a class="control" href="'+attemptLink(path,openAttempt.attemptId)+'">'+labels.continue+'</a><p class="meta">'+
      format(labels.progress,{current:openAttempt.answered,total:openAttempt.total})+'</p>'
    : activeVersion ? action(path,'start',labels.start) : '<p>'+labels.waiting+'</p>';
  const result = latest ? '<section><h2>'+labels.latest+'</h2><a class="result-link" href="'+
    attemptLink(path,latest.attemptId)+'">'+scoreLabel(latest,labels)+'</a></section>' : '';
  return '<section>'+practiceAction+'</section>'+result+'<nav class="control-row">'+
    '<a class="control secondary" href="'+path+'?view=history">'+labels.history+'</a>'+
    '<a class="control secondary" href="'+path+'?view=mistakes">'+labels.mistakes+'</a></nav>';
}

function answerOptions(question,selected) {
  return '<div class="answers">'+question.choices.map((text,choice) => {
    const key = choices[choice];
    return '<label><input type="radio" name="answer.'+escape(question.id)+'" value="'+key+'"'+
      (key === selected ? ' checked' : '')+'><strong>'+key+'</strong><span class="option">'+escape(text)+'</span></label>';
  }).join('')+'</div>';
}

function completedPage(path,attempt,labels,missedOnly) {
  const results = new Map(attempt.results.map(row => [row.id,row]));
  const attempted = missedOnly ? attempt.questions.filter(question => !results.get(question.id).correct) : attempt.questions;
  const items = attempted.map(question => {
    const row = results.get(question.id);
    const answer = escape(row.correctAnswer+' · '+question.choices[choices.indexOf(row.correctAnswer)]);
    if (missedOnly) return '<section><fieldset><legend><span class="type">'+labels.types[question.type]+
      '</span><span class="prompt">'+escape(question.prompt)+'</span></legend>'+answerOptions(question)+'</fieldset>'+
      '<details><summary>'+labels.reveal+'</summary><p>'+answer+'</p></details></section>';
    return '<section><h2 class="prompt">'+escape(question.prompt)+'</h2><p class="result'+(row.correct ? '' : ' miss')+
      '"><strong>'+(row.correct ? labels.correct : labels.incorrect)+'</strong><br>'+labels.selected+' · '+
      escape(row.selected+' · '+question.choices[choices.indexOf(row.selected)])+'<br>'+labels.answer+' · '+answer+'</p></section>';
  }).join('');
  if (missedOnly) {
    return '<h2>'+labels.mistakes+'</h2><p>'+(items ? labels.mistakeHelp : labels.noMistakes)+'</p>'+items+
      '<a class="control secondary" href="'+attemptLink(path,attempt.attemptId)+'">'+labels.allResults+'</a>';
  }
  const review = attempt.score < attempt.total ? '<a class="control secondary" data-review-result href="'+
    attemptLink(path,attempt.attemptId,'mistakes')+'">'+labels.mistakes+'</a>' : '';
  return '<p><strong data-attempt-score>'+scoreLabel(attempt,labels)+'</strong></p><div class="control-row">'+review+
    '<a class="control secondary" href="'+path+'?view=history">'+labels.history+'</a></div>'+items+
    action(path,'start',labels.retry);
}

function pendingPage(path,attempt,labels) {
  const {questions,draft} = attempt;
  const clientLabels = Object.fromEntries([
    'question','progress','answered','unanswered','confirmBody','saving','saved','noDraft','offline','offlineDirty',
    'failed','remoteConflict','signInAgain','submitting','submitFailed',
  ].map(key => [key,labels[key]]));
  const fields = questions.map(({id,type,prompt},index) => '<fieldset data-question'+(index === draft.index ? '' : ' hidden')+
    '><legend><span class="type">'+labels.types[type]+'</span><span class="prompt">'+escape(prompt)+'</span></legend>'+
    answerOptions(questions[index],draft.answers[id])+'</fieldset>').join('');
  const steps = questions.map((_,index) => '<button type="button" data-step="'+index+'">'+(index+1)+'</button>').join('');
  const position = format(labels.question,{current:draft.index+1,total:questions.length});
  const progress = format(labels.progress,{current:Object.keys(draft.answers).length,total:questions.length});
  return '<form class="attempt" method="post" action="'+path+'" data-attempt="'+escape(attempt.attemptId)+
    '" data-version="'+escape(attempt.version)+'" data-initial-index="'+draft.index+'" data-revision="'+draft.revision+
    '" data-copy="'+escape(JSON.stringify(clientLabels))+'"><div class="attempt-bar">'+
    '<h2 data-position tabindex="-1">'+position+'</h2>'+
    '<p class="save-status meta" role="status" data-save-status>'+ (draft.savedAt ? labels.saved : labels.noDraft)+'</p></div>'+
    '<noscript><p>'+labels.noScript+'</p></noscript><div class="attempt-frame"><div>'+fields+'</div>'+
    '<nav class="steps" aria-label="'+labels.questionList+'" data-enhanced hidden><p data-progress>'+progress+'</p>'+
    '<div class="step-buttons">'+steps+'</div></nav>'+
    '<div class="navigation" data-enhanced hidden><p role="alert" data-incomplete hidden>'+labels.incomplete+'</p>'+
    '<div class="control-row"><button type="button" class="secondary" data-previous>'+labels.previous+'</button>'+
    '<button type="button" class="secondary" data-next>'+labels.next+'</button>'+
    '<button type="submit" data-submit>'+labels.submit+'</button></div>'+
    '<button type="button" class="secondary" data-retry-save hidden>'+labels.retrySave+'</button>'+
    '<a class="control secondary" data-reload hidden href="'+attemptLink(path,attempt.attemptId)+'">'+labels.reload+'</a>'+
    '<a class="control secondary" data-login-again hidden href="'+path.replace(/cat4$/,'login')+'">'+labels.loginAgain+'</a></div></div>'+
    '<dialog aria-labelledby="confirm-title" aria-describedby="confirm-description">'+
    '<h2 id="confirm-title">'+labels.confirmTitle+'</h2><p id="confirm-description">'+labels.confirmBody+'</p>'+
    '<div class="control-row"><button type="button" class="secondary" data-cancel-submit autofocus>'+labels.cancel+'</button>'+
    '<button type="button" data-confirm-submit>'+labels.confirm+'</button></div></dialog></form>';
}

function summaryJson(summary) {
  const brief = entry => entry && ({attemptId:entry.attemptId,score:entry.score,total:entry.total,completedAt:entry.completedAt});
  const [latest,previous] = summary.history;
  const inProgress = summary.openAttempt && {attemptId:summary.openAttempt.attemptId,
    answered:summary.openAttempt.answered,total:summary.openAttempt.total};
  return {available:Boolean(summary.activeVersion),inProgress,completed:summary.completed,latest:brief(latest) ?? null,
    previous:previous ? {score:previous.score,total:previous.total} : null,domains:summary.domains,incorrectCount:summary.wrong};
}

function respond(status,more={}) {
  return new Response(null,{status,headers:{...headers,'Content-Security-Policy':csp,...more}});
}

function json(body,status=200) {
  return new Response(JSON.stringify(body),{status,headers:{...headers,
    'Content-Security-Policy':csp,'Content-Type':'application/json; charset=utf-8'}});
}

function naturalNumber(value) {
  const number = Number(value);
  return naturalNumberPattern.test(value ?? '') && Number.isSafeInteger(number) ? number : null;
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
  const students = Array.isArray(members?.student) ? members.student : [members?.student];
  const validSubject = id => typeof id === 'string' && subjectPattern.test(id);
  if (!validSubject(members?.teacher) || !students.length || !students.every(validSubject) ||
      new Set(students).size !== students.length || students.includes(members.teacher) || !cohortId ||
      typeof resolveUser !== 'function') {
    throw new Error('CAT4 requires an authorized practice cohort');
  }
  const studentIds = new Set(students);

  return async request => {
    const target = new URL(request.url);
    const locale = paths.get(target.pathname);
    if (!locale) return null;
    const labels = copy[locale];
    const method = request.method;
    const wantsJson = method === 'POST' && request.headers.get('accept') === 'application/json';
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
    if (!user) return wantsJson ? respond(401) : respond(303,{Location:'/__pilot/'+locale+'/login'});
    const workspace = user.workspace;
    if (!(workspace === 'teacher' && user.id === members.teacher) &&
        !(workspace === 'student' && studentIds.has(user.id))) return respond(403);
    const wrongInput = () => wantsJson ? json({error:'CAT4_INVALID_ACTION'},400) :
      page(labels,locale,workspace,'<p>'+labels.invalid+'</p>',400);
    const redirect = query => respond(303,{Location:target.pathname+query});
    const path = target.pathname;

    try {
      if (method === 'GET') {
        if (workspace === 'teacher') {
          return target.search ? wrongInput() : page(labels,locale,workspace,
            teacherPage(path,practice.teacherSummary(cohortId),labels));
        }
        const {searchParams} = target;
        const attemptId = searchParams.get('attempt');
        const view = searchParams.get('view');
        const pageValue = searchParams.get('page');
        if (searchParams.size !== Number(attemptId !== null)+Number(view !== null)+Number(pageValue !== null)) return wrongInput();
        if (attemptId !== null) {
          if (!attemptPattern.test(attemptId) || pageValue !== null || (view !== null && view !== 'mistakes')) return wrongInput();
          const attempt = practice.getAttempt(cohortId,user.id,attemptId);
          if (attempt.status === 'completed') {
            return page(labels,locale,workspace,completedPage(path,attempt,labels,view === 'mistakes'));
          }
          if (view) return wrongInput();
          return page(labels,locale,workspace,pendingPage(path,attempt,labels),200,true);
        }
        if (view !== null && !['summary','history','mistakes'].includes(view)) return wrongInput();
        if (pageValue !== null && (view === null || view === 'summary')) return wrongInput();
        const pageNumber = pageValue === null ? 1 : naturalNumber(pageValue);
        const historyOffset = (pageNumber-1)*CAT4_HISTORY_PAGE_SIZE;
        if (!pageNumber || !Number.isSafeInteger(historyOffset)) return wrongInput();
        const summary = practice.studentProgress(cohortId,user.id,{historyOffset,historyWrongOnly:view === 'mistakes'});
        if (view === 'summary') return json(summaryJson(summary));
        if (historyOffset > 0 && historyOffset >= summary.historyTotal) return wrongInput();
        const body = view ? historyPage(path,summary,labels,view,pageNumber) : practiceHome(path,summary,labels);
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
      if (workspace === 'student' && (intent === 'save' || intent === 'submit')) {
        const attempt = form.get('attempt');
        if (!attemptPattern.test(attempt ?? '')) return wrongInput();
        const answers = Object.fromEntries([...form].filter(([key,value]) =>
          key.startsWith('answer.') && choices.includes(value)).map(([key,value]) => [key.slice(7),value]));
        const answerCount = Object.keys(answers).length;
        const version = form.get('version');
        const revision = naturalNumber(form.get('revision'));
        const versioned = versionPattern.test(version ?? '') && revision !== null;
        if (intent === 'save') {
          const index = naturalNumber(form.get('index'));
          if (form.size !== answerCount+5 || !versioned || index === null) return wrongInput();
          const {draft} = practice.saveDraft(cohortId,user.id,attempt,{answers,index,version,revision});
          return json({revision:draft.revision,savedAt:draft.savedAt});
        }
        if (versioned ? form.size !== answerCount+4 : (wantsJson || form.size !== answerCount+2)) return wrongInput();
        practice.submitAttempt(cohortId,user.id,attempt,answers,versioned ? {version,revision} : undefined);
        return wantsJson ? json({submitted:true}) : redirect('?attempt='+attempt);
      }
      return respond(403);
    } catch (error) {
      if (error instanceof Cat4PracticeError) {
        if (wantsJson) return json({error:error.code},error.status);
        const message = {400:labels.invalid,404:labels.missing,409:labels.conflict}[error.status] ?? labels.unavailable;
        return page(labels,locale,workspace,'<p>'+message+'</p>',error.status);
      }
      throw error;
    }
  };
}
