import { familyP1Auth, familyP1Enabled, readCustomerSession } from "./family-p1-session";

type AcademyProvider = {
  handle(request: Request, identity: {customerId: string; sessionHash: string}): Promise<Response>;
};

const failure = (status: number, error: string) =>
  Response.json({error}, {status, headers: {"Cache-Control": "private, no-store"}});

export async function handleAcademyPilot(request: Request, settings: Record<string, unknown>, mode?: string) {
  if (!familyP1Enabled(settings, mode) || settings.ACADEMY_PILOT_ENABLED !== "true") {
    return failure(404, "NOT_FOUND");
  }
  const config = familyP1Auth(settings);
  const provider = settings.ACADEMY_PILOT_PROVIDER as AcademyProvider | undefined;
  if (!config || typeof provider?.handle !== "function") return failure(503, "ACADEMY_UNAVAILABLE");
  const origin = request.headers.get("origin");
  if (new URL(request.url).origin !== config.origin ||
      (origin !== null && origin !== config.origin) ||
      (request.method === "POST" && origin !== config.origin) ||
      request.headers.get("sec-fetch-site") === "cross-site" || request.headers.has("authorization")) {
    return failure(403, "ACCESS_DENIED");
  }
  try {
    const session = await readCustomerSession(request, config, {touch: false});
    if (!session) return failure(401, "AUTH_REQUIRED");
    const result = await provider.handle(request, {customerId: session.id, sessionHash: session.token_hash});
    const current = await readCustomerSession(request, config, {touch: false});
    if (!current || current.id !== session.id || current.token_hash !== session.token_hash) {
      return failure(401, "AUTH_REQUIRED");
    }
    const headers = new Headers(result.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(result.body, {status: result.status, headers});
  } catch {
    return failure(503, "ACADEMY_UNAVAILABLE");
  }
}
