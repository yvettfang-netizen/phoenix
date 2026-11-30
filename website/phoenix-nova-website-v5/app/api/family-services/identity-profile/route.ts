import { env } from "cloudflare:workers";
import { familyP1Auth, familyP1Enabled } from "@/lib/family-p1-session";
import { handleIdentityProfile } from "@/lib/identity-journey-profile";

export const dynamic = "force-dynamic";

function handle(request: Request) {
  const settings = env as unknown as Record<string, unknown>;
  if (!familyP1Enabled(settings, process.env.NODE_ENV)) {
    return new Response(null, {status: 404, headers: {"Cache-Control": "private, no-store"}});
  }
  return handleIdentityProfile(request, settings, familyP1Auth(settings));
}

export { handle as GET, handle as POST };
