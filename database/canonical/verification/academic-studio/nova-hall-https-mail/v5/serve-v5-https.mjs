import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createBrowserRoutes} from './browser-routes.mjs';
import {createV5OidcSession} from './oidc-session.mjs';
import {openV5HttpsTransport} from './transport-https.mjs';
import {loadWebsiteHandlers} from './website-handlers.mjs';
import {createCat4Handler} from './cat4/browser.mjs';

export async function startV5HttpsPilot({checkout, issuer, clientId, clientSecret, resolveActor, appPool,
  binderPool, mediaStore, assetDirectory, showcaseDirectory, handleSimulatedRoom, cat4, brandedLogin = false,tls,port = 0}) {
  const coreIssuer = new URL(issuer);
  if (coreIssuer.protocol !== 'https:' || coreIssuer.hostname !== '127.0.0.1') {
    throw new Error('V5 pilot requires an isolated Core HTTPS origin on 127.0.0.1');
  }
  const bindings = pathToFileURL(resolve(checkout,
    'database/canonical/forward-candidates/academic-studio/runtime/academy-teaching-bindings.mjs'));
  const [{createPrivateAcademyTeachingBindings},{handleAcademyPilot,handleFamilyLearningPilot,suggestFeedback}] =
    await Promise.all([import(bindings), loadWebsiteHandlers(checkout)]);

  let handle;
  const transport = await openV5HttpsTransport(request =>
    handle ? handle(request) : new Response(null, {status:503}), {tls, port});

  try {
    const {origin} = transport;
    const core = createV5OidcSession({origin,issuer,clientId,clientSecret,resolveActor,forwardLoginLocale:brandedLogin,
      allowPendingAccess:brandedLogin});
    const settings = await createPrivateAcademyTeachingBindings({mode:'development',origin,
      auth:core.auth,resolveBoundSession:core.resolveBoundSession,appPool,binderPool,mediaStore,
      suggestFeedback,resolveLesson09TeacherGuide:async () => undefined});
    const browserRoutes = createBrowserRoutes({origin,core,assetDirectory,showcaseDirectory,cat4Student:Boolean(cat4)});
    const cat4Routes = cat4 && createCat4Handler({origin,...cat4,async resolveUser(request) {
      const cookie = request.headers.get('cookie');
      if (!cookie) return null;
      const session = await core.handleAuth(new Request(origin+'/core-pilot/session',{headers:{cookie}}));
      if (!session.ok) throw new Error('Could not verify the CAT4 student or teacher session');
      return (await session.json()).user;
    }});

    handle = async request => {
      const path = new URL(request.url).pathname;
      if (path.startsWith('/api/academy/')) return handleAcademyPilot(request,settings,'development');
      if (path === '/api/family-learning') return handleFamilyLearningPilot(request,settings,'development');
      if (path === '/__pilot/simulated-room' && handleSimulatedRoom) {
        return handleSimulatedRoom(request, {origin,core});
      }
      return (await core.handle(request)) ?? (await cat4Routes?.(request)) ?? browserRoutes(request);
    };
    return transport;
  } catch (error) {
    await transport.close();
    throw error;
  }
}
