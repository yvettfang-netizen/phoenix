import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createV5OidcSession} from './oidc-session.mjs';
import {openV5HttpsTransport} from './transport-https.mjs';
import {createV5CoreBackchannel} from './core-backchannel.mjs';
import {checkedDeploymentOrigins,checkedHttpsOrigin} from './ingress-origins.mjs';
import {loadWebsiteHandlers} from './website-handlers.mjs';

const privateOrigin = 'https://localhost';
const workspaceTypes = ['teacher','student','guardian'];
const workspaceRoutes = new Map(workspaceTypes.flatMap(workspace => [
  [`/__pilot/${workspace}`,{workspace,locale:'en'}],
  [`/__pilot/en/${workspace}`,{workspace,locale:'en'}],
  [`/__pilot/zh/${workspace}`,{workspace,locale:'zh'}],
]));
const privateHeaders = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const workbenchHeaders = {...privateHeaders,'Referrer-Policy':'strict-origin',
  'Content-Security-Policy':"default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:"};
const forbidden = ['authorization','x-customer-id','x-family-id','x-principal-id','x-role'];
const publicBrand = '/brand/official/v3/phoenix-nova-bilingual-b@2x.png';
const authorizedAssets = new Set(['/__pilot/assets/workbench.css','/__pilot/assets/workbench.js','/__pilot/assets/askwise-world.webp','/academy/pcm-recorder.js']);

const denied = (status,headers={}) => new Response(null,{status,headers:{...privateHeaders,...headers}});

function privateRequest(request) {
  const target = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.delete('host');
  if (headers.has('origin')) headers.set('origin',privateOrigin);
  return new Request(privateOrigin + target.pathname + target.search,{method:request.method,headers,
    ...(request.body && {body:request.body,duplex:'half'})});
}

function sessionRequest(origin,request) {
  const headers = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('Cookie',cookie);
  return new Request(origin+'/core-pilot/session',{headers});
}

function protectWorkbench(response,head) {
  if (!(response instanceof Response) || response.status !== 200) return denied(404);
  const headers = new Headers(response.headers);
  for (const name of ['set-cookie','location','access-control-allow-origin','access-control-allow-credentials']) headers.delete(name);
  for (const [name,value] of Object.entries(workbenchHeaders)) headers.set(name,value);
  if (head) headers.delete('Content-Length');
  return new Response(head ? null : response.body,{headers});
}

export function createV5IngressHandler({origin, core, teaching, workbench}) {
  checkedHttpsOrigin(origin);
  if (typeof core?.handle !== 'function' || typeof core.handleAuth !== 'function' ||
      typeof teaching?.academy !== 'function' || typeof teaching.familyLearning !== 'function' ||
      typeof workbench?.render !== 'function' || typeof workbench.asset !== 'function') {
    throw new Error('V5 ingress requires the authorized workbench and Canonical route bindings');
  }
  return async request => {
    const target = new URL(request.url);
    const browserOrigin = request.headers.get('origin');
    if (target.origin !== origin || target.username || target.password || target.hash ||
        (browserOrigin !== null && browserOrigin !== origin) ||
        (request.method === 'POST' && browserOrigin !== origin) ||
        forbidden.some(name => request.headers.has(name))) {
      return denied(403);
    }
    const auth = await core.handle(request);
    if (auth) return auth;
    if (target.pathname.startsWith('/api/academy/')) return teaching.academy(privateRequest(request));
    if (target.pathname === '/api/family-learning') return teaching.familyLearning(privateRequest(request));

    const view = workspaceRoutes.get(target.pathname);
    const brand = target.pathname === publicBrand;
    const asset = authorizedAssets.has(target.pathname) || brand;
    if (!view && !asset) return denied(404);
    if (target.search) return denied(400);
    if (request.method !== 'GET' && request.method !== 'HEAD') return denied(405);
    if (brand) return protectWorkbench(await workbench.asset(target.pathname),request.method === 'HEAD');

    let workspace;
    try {
      const signedIn = await core.handleAuth(sessionRequest(origin,request));
      if (!signedIn?.ok) return denied(503);
      workspace = (await signedIn.json()).user?.workspace;
    } catch {
      return denied(503);
    }
    if (!workspaceTypes.includes(workspace)) return view ? denied(303,{Location:`/__pilot/${view.locale}/login`}) : denied(401);
    if (view && view.workspace !== workspace) return denied(403);
    if (target.pathname === '/__pilot/assets/askwise-world.webp' && workspace !== 'student') return denied(403);
    const result = view ? await workbench.render(view) : await workbench.asset(target.pathname);
    return protectWorkbench(result,request.method === 'HEAD');
  };
}

/**
 * The composed host provides real app/binder pools, identity binding, private
 * media and the built workbench. It owns their lifetime and the configured
 * ingress certificate. This service never opens a public listening socket.
 */
export async function startV5Ingress({checkout,origin,issuer,callbackUri,clientId,clientSecret,coreBackchannel,tls,
  proxyClientCa,port = 0,resolveActor,appPool,binderPool,mediaStore,resolveLesson09TeacherGuide,workbench,
  singleProcessSessions,forwardLoginLocale = false}) {
  checkedDeploymentOrigins({origin,issuer,callbackUri});
  if (singleProcessSessions !== true) throw new Error('V5 ingress session storage is process-local');
  const fetchFromCore = createV5CoreBackchannel({...coreBackchannel,issuer});
  const core = createV5OidcSession({origin,issuer,clientId,clientSecret,resolveActor,callbackUri,fetchFromCore,forwardLoginLocale});
  const bindings = pathToFileURL(resolve(checkout,
    'database/canonical/forward-candidates/academic-studio/runtime/academy-teaching-bindings.mjs'));
  const [{createPrivateAcademyTeachingBindings},{handleAcademyPilot,handleFamilyLearningPilot,suggestFeedback}] =
    await Promise.all([import(bindings),loadWebsiteHandlers(checkout)]);
  const privateAuth = {origin:privateOrigin,recordAccess:core.auth.recordAccess,
    verifySession:(request,options) => core.auth.verifySession(sessionRequest(origin,request),options)};
  // Only requests validated against the configured browser origin are
  // translated to the existing private Canonical bindings.
  const settings = await createPrivateAcademyTeachingBindings({mode:'development',origin:privateOrigin,auth:privateAuth,
    resolveBoundSession:core.resolveBoundSession,appPool,binderPool,mediaStore,suggestFeedback,resolveLesson09TeacherGuide});
  const teaching = {academy:request => handleAcademyPilot(request,settings,'development'),
    familyLearning:request => handleFamilyLearningPilot(request,settings,'development')};
  const handler = createV5IngressHandler({origin,core,teaching,workbench});
  return openV5HttpsTransport(handler,{tls,port,ingress:{origin,proxyClientCa}});
}
