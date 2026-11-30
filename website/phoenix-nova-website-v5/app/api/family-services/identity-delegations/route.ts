import { env } from "cloudflare:workers";
import { familyP1Auth, familyP1Enabled } from "@/lib/family-p1-session";
import { handleIdentityDelegations } from "@/lib/identity-journey-delegations";

export const dynamic = "force-dynamic";

function handle(request: Request) {
  const settings = env as unknown as Record<string, unknown>;
  if (!familyP1Enabled(settings, process.env.NODE_ENV)) {
    return new Response(null, {status: 404, headers: {"Cache-Control": "private, no-store"}});
  }
  return handleIdentityDelegations(request, settings, familyP1Auth(settings));
}

export { handle as POST };
