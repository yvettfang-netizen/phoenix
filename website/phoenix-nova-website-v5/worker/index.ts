/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { getDocumentLocale } from "../lib/locale-navigation";
import { runIdentityStationSchedule, type IdentityStationScheduleBindings } from "../lib/identity-journey-station-schedule";
import { wealthEdgeRequest, wealthEdgeResponse } from "../lib/wealth-edge";
import { recordWebsiteTraffic, type WebsiteTrafficDataset } from "../lib/website-traffic";
import { handlePrivateStudentHubWebRequest, privateStudentHubPage, privateStudentHubSessionPath } from "../lib/private-student-hub-web";
import { hubPrivateHeaders, hubWebFailure } from "../lib/student-application-hub-bff";

interface Env extends IdentityStationScheduleBindings {
  WEBSITE_TRAFFIC?: WebsiteTrafficDataset;
  ASSETS: Fetcher;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async scheduled(controller: { cron: string }, env: Env): Promise<void> {
    const result = await runIdentityStationSchedule(controller.cron, env);
    if (result) console.info("identity-station-schedule", result);
  },
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const original=request;
    if (new URL(original.url).pathname === privateStudentHubSessionPath) return hubWebFailure(404, "NOT_FOUND");
    const values = env as unknown as Record<string, unknown>;
    const privateHub = await handlePrivateStudentHubWebRequest(original, values);
    if (privateHub) return privateHub;
    const routed=wealthEdgeRequest(request);
    if(routed instanceof Response)return wealthEdgeResponse(routed,original);
    request=routed;
    const url = new URL(request.url);

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    // This display hint is derived from the post-routing URL by the Worker,
    // never trusted from a client header. It has no authentication meaning.
    const headers = new Headers(request.headers);
    headers.set("x-phoenix-request-origin", url.origin);
    const documentLocale = getDocumentLocale(url.pathname);
    headers.delete("x-phoenix-health-locale");
    if (documentLocale) headers.set("x-phoenix-health-locale", documentLocale);
    const response = await wealthEdgeResponse(await handler.fetch(new Request(request, { headers }), env, ctx), original);
    if (privateStudentHubPage(url, values)) {
      const responseHeaders = new Headers(response.headers);
      for (const [name, value] of Object.entries(hubPrivateHeaders)) responseHeaders.set(name, value);
      return new Response(response.body, { status: response.status, headers: responseHeaders });
    }
    recordWebsiteTraffic(original, response, env.WEBSITE_TRAFFIC);
    return response;
  },
};

export default worker;
