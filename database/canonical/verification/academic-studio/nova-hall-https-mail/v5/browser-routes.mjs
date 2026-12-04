import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadCorePasswordShowcase,showSignedInWorkspace} from './core-password-showcase.mjs';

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
  en:{lang:'en',switchTo:'zh',switchLabel:'简体中文',signOut:'Sign out',nav:'Account actions',
    roles:{teacher:'Teacher Workspace',student:'Student Learning Space',guardian:'Guardian Growth Centre'}},
  zh:{lang:'zh-Hans',switchTo:'en',switchLabel:'English',signOut:'退出登录',nav:'账号操作',
    roles:{teacher:'教师工作台',student:'学生学习空间',guardian:'家长成长中心'}},
};
const style = `<style>
  .nova-pilot-toolbar { background:#fbf8f0; color:#173d3d; padding:.75rem clamp(.75rem,4vw,3rem); border-bottom:1px solid #deded3; }
  .nova-pilot-toolbar, .nova-pilot-toolbar nav { display:flex; align-items:center; gap:.75rem 1.25rem; flex-wrap:wrap; }
  .nova-pilot-toolbar nav { margin-inline-start:auto; }
  .nova-pilot-toolbar nav a, .nova-pilot-toolbar nav button { color:inherit; font:inherit; }
  .nova-pilot-toolbar img { object-fit:contain; }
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

function decorate(workspace,{locale,role}) {
  const labels = copy[locale];
  const title = labels.roles[role];
  const toolbar = `<header class="nova-pilot-toolbar" data-nova-private-chrome>
    <img src="${brand}" alt="Phoenix Nova" width="132" height="44">
    <strong>${title}</strong>
    <nav aria-label="${labels.nav}">
      <a href="/__pilot/${labels.switchTo}/${role}" hreflang="${labels.switchTo}" data-nova-workspace-language>${labels.switchLabel}</a>
      <form method="post" action="/__pilot/logout" data-nova-signout><button type="submit">${labels.signOut}</button></form>
    </nav>
  </header>`;
  return workspace.replace(/(<html\b[^>]*?\blang=")[^"]+(")/i,`$1${labels.lang}$2`)
    .replace(/<title>[^<]*<\/title>/i,`<title>${title} · Nova Hall</title>${style}`)
    .replace(/<body(\b[^>]*)>/i,
      `<body$1 data-nova-hall-session-preview data-nova-workspace-role="${role}">${toolbar}`);
}

/** The relying party owns login and logout. Only the presentation routes live here. */
export function createBrowserRoutes({origin,core,assetDirectory,showcaseDirectory}) {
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
    return file ? response(200,file.body,{'Content-Type':file.type}) : response(200,decorate(workspace,route),html);
  };
}
