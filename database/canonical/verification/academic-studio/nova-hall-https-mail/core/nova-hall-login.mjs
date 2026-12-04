import {createHash} from 'node:crypto';

const roles = ['student','guardian','teacher'];
const labels = {
  zh:{
    lang:'zh-CN', product:'启明堂 Nova Hall', journey:'在问思洲，开启你的学习与思考之旅。',
    welcome:'欢迎来到启明堂', welcomeDetail:'每天一点探索，让思考慢慢成长。',
    realm:'四境 · 问思洲', companion:'鳌鱼', companionRole:'问思洲的学习伙伴',
    selectRole:'选择登录身份', password:'密码', show:'显示', hide:'隐藏',
    showPassword:'显示密码', hidePassword:'隐藏密码', submit:'登录', loading:'正在登录…',
    recovery:'忘记密码？', registration:'注册账号',
    retry:seconds => `请在约 ${seconds} 秒后重试。`,
    roles:{
      student:{tab:'学生', identifier:'Student ID', help:'请使用家长或管理员提供的 Student ID。', invite:'首次使用？请家长或管理员开通账号，再通过邀请邮件设置独立密码。'},
      guardian:{tab:'家长', identifier:'电子邮箱', help:'请使用收到邀请或完成验证的邮箱。', invite:'首次使用？打开邀请邮件里的激活链接，按提示设置密码。'},
      teacher:{tab:'老师', identifier:'工作邮箱', help:'请使用本人获授权的工作邮箱。', invite:'首次使用？请联系管理员开通教师账号，再通过邀请邮件设置密码。'},
    },
  },
  en:{
    lang:'en', product:'启明堂 Nova Hall', journey:'Explore, learn and think in AskWise World.',
    welcome:'Welcome to Nova Hall', welcomeDetail:'Explore a little each day, and let your thinking grow.',
    realm:'Four Realms · AskWise World', companion:'Aoyu', companionRole:'Your learning companion in AskWise World',
    selectRole:'Choose how to sign in', password:'Password', show:'Show', hide:'Hide',
    showPassword:'Show password', hidePassword:'Hide password', submit:'Sign in', loading:'Signing in…',
    recovery:'Forgot your password?', registration:'Create an account',
    retry:seconds => `Try again in about ${seconds} seconds.`,
    roles:{
      student:{tab:'Student', identifier:'Student ID', help:'Use the Student ID issued by your guardian or administrator.', invite:'New here? Ask your guardian or administrator to create your account, then use the invitation email to set your own password.'},
      guardian:{tab:'Guardian', identifier:'Email', help:'Use the email address you verified or received an invitation at.', invite:'New here? Open the activation link in your invitation email to set your password.'},
      teacher:{tab:'Teacher', identifier:'Work email', help:'Use your own authorised work email address.', invite:'New here? Ask your administrator to enable your teacher account, then set a password using your invitation email.'},
    },
  },
};

const style = `
  :root { color-scheme:light; --canvas:#f3f2ea; --paper:#fffdf8; --ink:#172f29; --muted:#425c51;
    --green:#195446; --line:#cad7c9; --active:#e2eee8; --gold:#80643b;
    font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;
    font-size:100%; line-height:1.5; color:var(--ink); background:var(--canvas); }
  *,::before,::after { box-sizing:border-box; }
  [hidden] { display:none !important; }
  body { margin:0; min-height:100vh; min-height:100svh; }
  button,input { font:inherit; }
  a { color:var(--green); text-underline-offset:.2em; }
  :where(button,input,a):focus-visible { outline:3px solid #387866; outline-offset:3px; }
  .layout { max-inline-size:76rem; margin-inline:auto; padding:max(2rem,env(safe-area-inset-top,0px))
    max(2rem,env(safe-area-inset-right,0px)) max(2rem,env(safe-area-inset-bottom,0px))
    max(2rem,env(safe-area-inset-left,0px)); display:grid; gap:1rem;
    grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr); align-items:stretch; }
  .brand,.auth { min-inline-size:0; border:1px solid var(--line); border-radius:clamp(.9rem,2vw,1.65rem); }
  .brand { position:relative; isolation:isolate; overflow:hidden; display:flex; flex-direction:column;
    justify-content:space-between; gap:2rem; padding:clamp(1.6rem,4.8vw,4.5rem); min-block-size:34rem;
    background:linear-gradient(155deg,#f1f1e1 3%,#e9efe2 47%,#dbe8d7 100%); }
  .brand::before,.brand::after { content:""; position:absolute; pointer-events:none; z-index:-1; }
  .brand::before { inset:auto -26% -20% -21%; block-size:72%; border-radius:47% 70% 0 0; rotate:-10deg;
    background:repeating-radial-gradient(ellipse at center bottom,transparent 0,transparent 34px,#60774b20 35px,
    transparent 36px,transparent 49px); }
  .brand::after { inset:auto -22% -30% 12%; block-size:69%; border-radius:67% 55% 0 0; rotate:12deg;
    background:repeating-radial-gradient(ellipse at center bottom,transparent 0,transparent 28px,#816a3d20 29px,
    transparent 30px,transparent 46px); }
  .wordmark { display:block; object-fit:contain; object-position:left center; max-inline-size:100%;
    inline-size:min(11rem,80%); max-block-size:3.6rem; }
  .brand-name { font-weight:750; font-size:.9rem; letter-spacing:.1em; color:var(--green); }
  .realm { margin:1.6rem 0 .45rem; color:var(--gold); font-size:.9rem; font-weight:650; }
  .product { margin:0; max-inline-size:16ch; font-size:clamp(2.2rem,5.2vw,4.4rem);
    line-height:1.12; font-weight:700; letter-spacing:-.045em; }
  .product-en { display:block; color:#284b40; font-size:.78em; letter-spacing:-.03em; }
  .journey { margin:.95rem 0 0; max-inline-size:34ch; color:var(--muted); font-size:clamp(1rem,1.4vw,1.2rem); }
  .companion { margin:0; min-block-size:8rem; align-self:start; display:flex; gap:1rem; flex-direction:column;
    justify-content:flex-end; max-inline-size:100%; }
  .companion-image { display:block; max-inline-size:100%; inline-size:min(15rem,80vw); max-block-size:12rem;
    object-fit:contain; object-position:left bottom; }
  .companion-image[data-official-art] { inline-size:min(24rem,100%); max-block-size:15rem; }
  .companion figcaption { padding:.44rem 0 .44rem .8rem; border-inline-start:2px solid #957541; }
  .companion-title { display:block; font-size:1.05rem; font-weight:700; }
  .companion-caption { display:block; color:var(--muted); font-size:.82rem; }
  .auth { background:var(--paper); display:flex; justify-content:center; align-items:center;
    padding:clamp(1.35rem,3.7vw,3.5rem); }
  .auth-content { inline-size:min(100%,28rem); min-inline-size:0; }
  h1 { margin:0; font-size:clamp(1.85rem,3vw,2.7rem); line-height:1.2; letter-spacing:-.03em; }
  .welcome { margin:.65rem 0 1.45rem; color:var(--muted); }
  .role-group-title { margin:0 0 .44rem; font-weight:650; font-size:.92rem; }
  .tabs { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.18rem; padding:.26rem;
    background:#f0f3eb; border:1px solid var(--line); border-radius:.72rem; }
  .tab { min-inline-size:0; min-block-size:44px; padding:.52rem .38rem; background:transparent; color:var(--muted);
    border:1px solid transparent; border-radius:.5rem; font-weight:650; cursor:pointer; overflow-wrap:anywhere; }
  .tab[aria-selected=true] { color:var(--ink); border-color:#95b9a7; background:var(--active); }
  form { margin-top:1.15rem; }
  .field { display:grid; gap:.32rem; margin-top:.85rem; }
  label { display:block; font-weight:650; color:var(--ink); }
  .field input { min-inline-size:0; inline-size:100%; min-block-size:50px; padding:.68rem .74rem;
    border:1px solid #748e80; border-radius:.53rem; background:#fff; color:var(--ink); font-size:max(16px,1rem); }
  .field input[aria-invalid=true] { border-color:#9e402e; }
  .field input:focus-visible { outline-offset:2px; }
  .password-controls { display:flex; gap:.43rem; align-items:stretch; }
  .password-controls input { flex:1 1 auto; }
  .toggle { flex:0 0 auto; min-inline-size:3.3rem; min-block-size:44px; white-space:nowrap; padding:.45rem .65rem;
    background:#f3f6ef; color:var(--green); border-radius:.53rem; border:1px solid #99afa2; cursor:pointer; }
  .help { margin:0; font-size:.85rem; line-height:1.45; color:var(--muted); }
  .account-action { margin:.12rem 0; display:flex; flex-wrap:wrap; justify-content:flex-end; }
  .account-action a,.invite a { display:inline-flex; align-items:center; min-block-size:44px; font-weight:650; }
  .submit { inline-size:100%; min-block-size:50px; margin-top:.72rem; padding:.66rem 1rem; appearance:none;
    border:1px solid var(--green); border-radius:.58rem; background:var(--green); color:#fff; font-weight:700;
    cursor:pointer; display:flex; justify-content:center; align-items:center; gap:.65rem; }
  .submit:disabled { cursor:wait; background:#446f5f; }
  .progress { inline-size:.95em; block-size:.95em; border:2px solid #ffffff91; border-inline-end-color:#fff;
    border-radius:50%; animation:turn .7s linear infinite; }
  .live { position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
  @keyframes turn { to { transform:rotate(1turn); } }
  .invite { margin:1.1rem 0 0; padding-top:.9rem; border-top:1px solid var(--line); color:var(--muted);
    overflow-wrap:anywhere; font-size:.9rem; }
  .invite p { margin:0; }
  .alert { margin:.7rem 0 0; padding:.66rem .8rem; border:1px solid #d09a89; border-radius:.5rem;
    background:#f9ede7; color:#742a21; overflow-wrap:anywhere; }
  .alert:focus { outline:2px solid #a35143; outline-offset:2px; }
  .alert p { margin:0; }
  .alert p + p { margin-top:.3rem; }
  @media (prefers-reduced-motion:reduce) { .progress { animation:none; } }
  @media (max-width:57rem), (orientation:portrait) {
    .layout { max-inline-size:45rem; grid-template-columns:minmax(0,1fr);
      padding-inline:max(1.3rem,env(safe-area-inset-left,0px)) max(1.3rem,env(safe-area-inset-right,0px)); }
    .brand { min-block-size:0; gap:1rem; padding:clamp(1.2rem,4vw,2.1rem); }
    .companion { min-block-size:0; flex-direction:row; align-items:end; justify-content:flex-start; }
    .companion-image { inline-size:6rem; max-block-size:5rem; }
    .companion-image[data-official-art] { inline-size:clamp(5rem,24vw,10rem); max-block-size:7rem; }
    .product { max-inline-size:none; }
    .product-en { display:inline; }
    .realm { margin:.9rem 0 .3rem; }
    .auth { padding:clamp(1.25rem,4vw,2rem); }
  }
  @media (max-width:36rem) {
    .layout { gap:.62rem; padding-block:max(.6rem,env(safe-area-inset-top,0px))
      max(.8rem,env(safe-area-inset-bottom,0px));
      padding-inline:max(.65rem,env(safe-area-inset-left,0px)) max(.65rem,env(safe-area-inset-right,0px)); }
    .brand { gap:.15rem; }
    .wordmark { inline-size:7.7rem; max-block-size:2.35rem; }
    .product { font-size:1.75rem; }
    .journey { font-size:.88rem; margin-top:.32rem; }
    .realm { margin-top:.42rem; font-size:.77rem; }
    .companion { margin-top:.35rem; }
    .companion figcaption { padding-block:0; }
    .companion-title { font-size:.8rem; }
    .companion-caption { display:none; }
    .companion-image { inline-size:2.25rem; max-block-size:2rem; }
    .companion-image[data-official-art] { inline-size:3.25rem; max-block-size:3rem; }
    .auth { padding:1.15rem; }
    .welcome { margin-bottom:1rem; }
  }
  @media (forced-colors:active) {
    .tab[aria-selected=true] { border:2px solid Highlight; }
    .submit { border:2px solid ButtonText; }
  }
`;

const script = `
  const form = document.querySelector('[data-login-form]');
  const tabs = Array.from(document.querySelectorAll('[data-role-tab]'));
  const panel = document.getElementById('login-panel');
  const identifier = document.getElementById('identifier');
  const identifierLabel = document.getElementById('identifier-label');
  const identifierHelp = document.getElementById('identifier-help');
  const password = document.getElementById('password');
  const toggle = document.querySelector('[data-password-toggle]');
  const submit = document.querySelector('[data-login-submit]');
  const submitLabel = document.querySelector('[data-login-submit-label]');
  const progress = document.querySelector('[data-login-busy]');
  const live = document.querySelector('[data-login-live]');
  const invites = Array.from(document.querySelectorAll('[data-role-invite]'));
  const recovery = document.querySelector('[data-login-recovery]');
  const alert = document.querySelector('[data-login-error]');
  const role = document.getElementById('login-role');
  const locale = document.getElementById('login-locale').value;

  function reveal(visible) {
    password.type = visible ? 'text' : 'password';
    toggle.textContent = visible ? toggle.dataset.hide : toggle.dataset.show;
    toggle.setAttribute('aria-label',visible ? toggle.dataset.hideLabel : toggle.dataset.showLabel);
  }
  function busy(active) {
    form.setAttribute('aria-busy',String(active));
    submit.disabled = active;
    for (const tab of tabs) tab.disabled = active;
    progress.hidden = !active;
    submitLabel.textContent = active ? submit.dataset.loading : submit.dataset.ready;
    live.textContent = active ? submit.dataset.loading : '';
  }
  function select(tab) {
    if (form.getAttribute('aria-busy') === 'true' || tab.dataset.role === role.value) return;
    role.value = tab.dataset.role;
    for (const item of tabs) {
      item.setAttribute('aria-selected',String(item === tab));
      item.tabIndex = item === tab ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby',tab.id);
    identifier.value = '';
    identifier.type = tab.dataset.fieldType;
    identifier.inputMode = tab.dataset.inputMode;
    identifier.removeAttribute('aria-invalid');
    password.value = '';
    password.removeAttribute('aria-invalid');
    reveal(false);
    identifierLabel.textContent = tab.dataset.identifier;
    identifierHelp.textContent = tab.dataset.help;
    if (alert) alert.hidden = true;
    for (const invite of invites) invite.hidden = invite.dataset.roleInvite !== role.value;
    if (recovery) {
      const path = new URL(recovery.dataset.loginRecovery,location.origin);
      path.searchParams.set('role',role.value);
      path.searchParams.set('locale',locale);
      recovery.href = path.pathname + path.search;
    }
  }
  for (const tab of tabs) {
    tab.addEventListener('click',() => select(tab));
    tab.addEventListener('keydown',event => {
      const current = tabs.indexOf(tab);
      const sizes = tabs.length;
      const moves = {ArrowLeft:(current + sizes - 1) % sizes,ArrowRight:(current + 1) % sizes,Home:0,End:sizes - 1};
      if (!Object.hasOwn(moves,event.key)) return;
      event.preventDefault();
      const target = tabs[moves[event.key]];
      select(target);
      target.focus();
    });
  }
  toggle.hidden = false;
  toggle.addEventListener('click',() => reveal(password.type === 'password'));
  form.addEventListener('submit',event => {
    if (form.getAttribute('aria-busy') === 'true') {
      event.preventDefault();
      return;
    }
    busy(true);
  });
  window.addEventListener('pageshow',event => {
    busy(false);
    if (event.persisted) {
      password.value = '';
      reveal(false);
    }
  });
  if (alert) alert.focus({preventScroll:true});
`;

const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const scriptHash = "'sha256-" + createHash('sha256').update(script).digest('base64') + "'";
const styleHash = "'sha256-" + createHash('sha256').update(style).digest('base64') + "'";
const dummyOrigin = 'https://core.example.invalid';

function path(value,{required = false} = {}) {
  if (value === undefined && !required) return null;
  if (typeof value !== 'string' || !/^\/(?!\/)/.test(value) || /[\r\n\t\\]/.test(value)) {
    throw new Error('Nova Hall login requires a same-origin path');
  }
  const url = new URL(value,dummyOrigin);
  if (url.origin !== dummyOrigin || url.hash) throw new Error('Nova Hall login requires a same-origin path');
  return url.pathname + url.search;
}

function redirectOrigin(value) {
  if (value === undefined) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.origin !== value) throw new Error('Nova Hall login requires an exact HTTPS callback origin');
  return ' ' + url.origin;
}

function roleLink(href,role,locale) {
  const url = new URL(href,dummyOrigin);
  url.searchParams.set('role',role);
  url.searchParams.set('locale',locale);
  return url.pathname + url.search;
}

export function novaHallSignIn({locale = 'zh',role = 'guardian',authorizePath,requestToken,message,retryAfter,
  registrationHref,recoveryHref,brandImage,aoyuImage,formRedirectOrigin} = {}) {
  const language = locale === 'en' ? 'en' : 'zh';
  const copy = labels[language];
  const selected = roles.includes(role) ? role : 'guardian';
  const selectedCopy = copy.roles[selected];
  const authorizer = path(authorizePath,{required:true});
  const registration = path(registrationHref);
  const recovery = path(recoveryHref);
  const brand = path(brandImage);
  const aoyu = path(aoyuImage);
  const hasRetry = Number.isSafeInteger(retryAfter) && retryAfter > 0;
  const hasError = Boolean(message);
  const fieldType = value => value === 'student' ? 'text' : 'email';
  const tab = value => {
    const choice = copy.roles[value];
    return `<button type="button" class="tab" id="login-tab-${value}" role="tab" aria-controls="login-panel"
      aria-selected="${selected === value}" tabindex="${selected === value ? 0 : -1}" data-role-tab data-role="${value}"
      data-field-type="${fieldType(value)}" data-input-mode="${fieldType(value)}"
      data-identifier="${escape(choice.identifier)}" data-help="${escape(choice.help)}">${escape(choice.tab)}</button>`;
  };
  const invite = value => `<div data-role-invite="${value}"${selected === value ? '' : ' hidden'}>
    <p>${escape(copy.roles[value].invite)}</p>${value === 'guardian' && registration ?
      `<a href="${escape(registration)}">${escape(copy.registration)}</a>` : ''}</div>`;
  const invalid = hasError && !hasRetry ? ' aria-invalid="true"' : '';
  const csp = `default-src 'none'; style-src ${styleHash}; script-src ${scriptHash}; img-src 'self'; form-action 'self'${redirectOrigin(formRedirectOrigin)}; frame-ancestors 'none'; base-uri 'none'`;
  const body = `<!doctype html><html lang="${copy.lang}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>${escape(copy.product)} | Phoenix Nova</title><style>${style}</style></head><body>
    <main class="layout"><section class="brand" aria-label="${escape(copy.product)}">
      <div>${brand ? `<img class="wordmark" src="${escape(brand)}" alt="Phoenix Nova">` :
        '<div class="brand-name">PHOENIX NOVA</div>'}
        <p class="realm">${escape(copy.realm)}</p><p class="product">启明堂 <span class="product-en">Nova Hall</span></p>
        <p class="journey">${escape(copy.journey)}</p></div>
      <figure class="companion"${aoyu ? '' : ' data-aoyu-placeholder'}>
        ${aoyu ? `<img class="companion-image" data-official-art src="${escape(aoyu)}" alt="">` : ''}
        <figcaption><strong class="companion-title">${escape(copy.companion)}</strong>
          <span class="companion-caption">${escape(copy.companionRole)}</span></figcaption></figure>
      </section><section class="auth" aria-labelledby="login-title"><div class="auth-content">
        <h1 id="login-title">${escape(copy.welcome)}</h1><p class="welcome">${escape(copy.welcomeDetail)}</p>
        <p class="role-group-title" id="login-role-label">${escape(copy.selectRole)}</p>
        <div class="tabs" role="tablist" aria-labelledby="login-role-label">${roles.map(tab).join('')}</div>
        <div id="login-panel" role="tabpanel" aria-labelledby="login-tab-${selected}">
          ${hasError || hasRetry ? `<div class="alert" data-login-error role="alert" tabindex="-1">
            ${hasError ? `<p>${escape(message)}</p>` : ''}
            ${hasRetry ? `<p>${escape(copy.retry(retryAfter))}</p>` : ''}</div>` : ''}
          <form method="post" action="${escape(authorizer)}" data-login-form aria-busy="false">
            <input type="hidden" name="request" value="${escape(requestToken)}">
            <input type="hidden" name="role" id="login-role" value="${selected}">
            <input type="hidden" name="ui_locale" id="login-locale" value="${language}">
            <div class="field"><label for="identifier" id="identifier-label">${escape(selectedCopy.identifier)}</label>
              <input id="identifier" name="identifier" type="${fieldType(selected)}" inputmode="${fieldType(selected)}"
                autocomplete="username" autocapitalize="off" spellcheck="false" aria-describedby="identifier-help" maxlength="254" required${invalid}>
              <p class="help" id="identifier-help">${escape(selectedCopy.help)}</p></div>
            <div class="field"><label for="password">${escape(copy.password)}</label><div class="password-controls">
              <input id="password" name="password" type="password" autocomplete="current-password" maxlength="128" required${invalid}>
              <button class="toggle" type="button" data-password-toggle aria-controls="password" hidden
                aria-label="${escape(copy.showPassword)}" data-show="${escape(copy.show)}" data-hide="${escape(copy.hide)}"
                data-show-label="${escape(copy.showPassword)}" data-hide-label="${escape(copy.hidePassword)}">${escape(copy.show)}</button>
              </div></div>
            ${recovery ? `<div class="account-action"><a data-login-recovery="${escape(recovery)}"
              href="${escape(roleLink(recovery,selected,language))}">${escape(copy.recovery)}</a></div>` : ''}
            <button class="submit" type="submit" data-login-submit data-ready="${escape(copy.submit)}" data-loading="${escape(copy.loading)}">
              <span class="progress" data-login-busy aria-hidden="true" hidden></span>
              <span data-login-submit-label>${escape(copy.submit)}</span></button>
          </form><span class="live" data-login-live role="status"></span><div class="invite">${roles.map(invite).join('')}</div>
        </div></div></section></main><script>${script}</script></body></html>`;
  return {body,csp};
}
