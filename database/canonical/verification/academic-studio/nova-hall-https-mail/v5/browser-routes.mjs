import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadCorePasswordShowcase,showSignedInWorkspace} from './core-password-showcase.mjs';
import {cat4WorkspaceLink} from './cat4/browser.mjs';

const roles = ['teacher','student','guardian'];
const workspaces = new Map(roles.map(role => [role, `/__pilot/${role}`]));
const routes = new Map(roles.flatMap(role => [
  [`/__pilot/${role}`,{role,locale:'en',login:'/__pilot/login'}],
  [`/__pilot/en/${role}`,{role,locale:'en',login:'/__pilot/en/login'}],
  [`/__pilot/zh/${role}`,{role,locale:'zh',login:'/__pilot/zh/login'}],
]));
const brand = '/brand/official/v3/phoenix-nova-bilingual-b@2x.png';
const html = {'Content-Type':'text/html; charset=utf-8'};
const security = {
  'Cache-Control':'private, no-store',
  'Content-Security-Policy':"default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:",
  'Referrer-Policy':'same-origin',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
};
const copy = {
  en:{lang:'en',switchTo:'zh',switchLabel:'简体中文',signOut:'Sign out',nav:'Account actions',shortcuts:'Quick access',
    roles:{teacher:'Teacher Workspace',student:'Student Learning Space',guardian:'Guardian Growth Centre'}},
  zh:{lang:'zh-Hans',switchTo:'en',switchLabel:'English',signOut:'退出登录',nav:'账号操作',shortcuts:'快捷入口',
    roles:{teacher:'教师工作台',student:'学生学习空间',guardian:'家长成长中心'}},
};
const style = `<style>
  .nova-pilot-toolbar {
    display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:.65rem 1rem;
    background:#fbf8f0; color:#173d3d; padding:.65rem clamp(.75rem,4vw,3rem); border-bottom:1px solid #deded3;
  }
  .nova-pilot-identity,.nova-pilot-toolbar nav { display:flex; align-items:center; min-width:0; gap:.4rem; flex-wrap:wrap; }
  .nova-pilot-identity img { object-fit:contain; max-width:100%; height:auto; width:112px; }
  .nova-pilot-identity strong { font-size:1rem; line-height:1.25; }
  .nova-pilot-shortcuts:empty { display:none; }
  .nova-pilot-account { grid-column:3; }
  .nova-pilot-toolbar form { margin:0; }
  .nova-pilot-toolbar nav a,.nova-pilot-toolbar nav button {
    box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center; min-height:44px;
    color:inherit; font:inherit; font-size:.875rem; padding:.35rem .65rem; background:#fff;
    border:1px solid #d5e0d6; border-radius:.5rem; text-decoration:none; text-align:center; cursor:pointer;
  }
  .nova-pilot-toolbar nav a:focus-visible,.nova-pilot-toolbar nav button:focus-visible {
    outline:2px solid #286758; outline-offset:2px;
  }
  #nova-courses,#nova-assignments,#nova-reports,#teacher-create-title,#student-todays-lessons-title {
    scroll-margin-block-start:1rem;
  }
  @media(max-width:680px) {
    .nova-pilot-toolbar { grid-template-columns:minmax(0,1fr) auto; }
    .nova-pilot-identity { grid-column:1; grid-row:1; }
    .nova-pilot-identity img { width:96px; }
    .nova-pilot-identity strong { flex-basis:100%; }
    .nova-pilot-account { grid-column:2; grid-row:1; justify-content:flex-end; }
    .nova-pilot-shortcuts { grid-column:1/-1; }
    .nova-pilot-shortcuts a { flex:0 1 auto; }
    [data-nova-hall-session-preview] input:not([type="checkbox"]):not([type="radio"]),
    [data-nova-hall-session-preview] select,[data-nova-hall-session-preview] textarea { font-size:16px; }
  }
</style>`;

const response = (status,body = null,headers = {}) => new Response(body,{status,headers:{...security,...headers}});
const redirect = location => response(303,null,{Location:location});

function asset(directory,filename,type) {
  const path = join(directory,filename);
  const info = lstatSync(path);
  if (!info.isFile() || info.size < 1 || info.size > 12 * 1024 * 1024) {
    throw new Error('Invalid Nova Hall verification asset');
  }
  return {body:readFileSync(path),type};
}

function decorate(workspace,{locale,role,cat4Student}) {
  const labels = copy[locale];
  const title = labels.roles[role];
  const teacherCat4 = cat4Student && role === 'teacher' ? cat4WorkspaceLink(`/__pilot/${locale}/teacher`,role) : '';
  const toolbar = `<header class="nova-pilot-toolbar" data-nova-private-chrome>
    <div class="nova-pilot-identity"><img src="${brand}" alt="Phoenix Nova" width="132" height="44"><strong>${title}</strong></div>
    <nav class="nova-pilot-shortcuts" aria-label="${labels.shortcuts}">${teacherCat4}</nav>
    <nav class="nova-pilot-account" aria-label="${labels.nav}">
      <a href="/__pilot/${labels.switchTo}/${role}" hreflang="${labels.switchTo}" data-nova-workspace-language>${labels.switchLabel}</a>
      <form method="post" action="/__pilot/logout" data-nova-signout><button type="submit">${labels.signOut}</button></form>
    </nav>
  </header>`;
  return workspace.replace(/(<html\b[^>]*?\blang=")[^"]+(")/i,`$1${labels.lang}$2`)
    .replace(/<title>[^<]*<\/title>/i,`<title>${title} · Nova Hall</title>${style}`)
    .replace(/<body(\b[^>]*)>/i,
      `<body$1 data-nova-hall-session-preview data-nova-workspace-role="${role}"${cat4Student && role === 'student' ? ' data-cat4-enabled="true"' : ''}>${toolbar}`);
}

/** The relying party owns login and logout. Only the presentation routes live here. */
export function createBrowserRoutes({origin,core,assetDirectory,showcaseDirectory,cat4Student = false}) {
  const url = new URL(origin);
  if (url.origin !== origin || url.protocol !== 'https:' || url.hostname !== 'localhost' ||
      typeof core?.handleAuth !== 'function') {
    throw new Error('Browser workspace requires the isolated HTTPS relying party');
  }
  const workspace = asset(assetDirectory,'workspace.html',html['Content-Type']).body.toString('utf8');
  if (!/<body\b[^>]*>/i.test(workspace) || !/<\/body>/i.test(workspace)) {
    throw new Error('Invalid Nova Hall verification workspace');
  }
  const showcase = showcaseDirectory && loadCorePasswordShowcase(showcaseDirectory);
  const assets = new Map([
    ['/__pilot/preview.js',asset(assetDirectory,'preview.js','text/javascript; charset=utf-8')],
    ['/__pilot/preview.css',asset(assetDirectory,'preview.css','text/css; charset=utf-8')],
    ['/academy/pcm-recorder.js',asset(assetDirectory,'pcm-recorder.js','text/javascript; charset=utf-8')],
    [brand,asset(assetDirectory,'logo.png','image/png')],
  ]);

  async function resolveWorkspace(request) {
    const cookie = request.headers.get('cookie');
    if (!cookie) return {workspace:null};
    const auth = await core.handleAuth(new Request(`${origin}/core-pilot/session`,{headers:{cookie}}));
    if (!auth?.ok) return {unavailable:true};
    return {workspace:(await auth.json()).user?.workspace};
  }

  return async request => {
    const {pathname,search,origin:targetOrigin} = new URL(request.url);
    const route = routes.get(pathname);
    const file = assets.get(pathname);
    const display = request.method === 'GET' && showcase?.(pathname);
    if (pathname !== '/' && !route && !file && !display) return null;
    if (targetOrigin !== origin || search) return response(403);
    if (request.method !== 'GET') return response(405);
    if (pathname === '/') return redirect('/__pilot/login');
    if (pathname === brand) return response(200,file.body,{'Content-Type':file.type});
    if (display) {
      const session = display.language && await resolveWorkspace(request);
      const destination = workspaces.get(session?.workspace);
      const body = destination ? showSignedInWorkspace(display.body,display.language,destination) : display.body;
      return response(200,body,{'Content-Type':display.type});
    }

    const session = await resolveWorkspace(request);
    if (session.unavailable) return response(503);
    if (!workspaces.has(session.workspace)) return file ? response(401) : redirect(route.login);
    if (route && route.role !== session.workspace) return response(403);
    return file ? response(200,file.body,{'Content-Type':file.type}) :
      response(200,decorate(workspace,{...route,cat4Student}),html);
  };
}
