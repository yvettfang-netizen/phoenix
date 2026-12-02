import { env } from "cloudflare:workers";
import { customerAuthConfig } from "@/db/customer-auth";
import { familyP1Auth, familyP1Enabled } from "@/lib/family-p1-session";
import { handleIdentityProfile } from "@/lib/identity-journey-profile";

export const dynamic = "force-dynamic";

function handle(request: Request) {
  const settings = env as unknown as Record<string, unknown>;
  // The local P1 review gate never falls back to a broader session binding.
  // The non-P1 candidate keeps its server-owned Canonical identity adapter;
  // the handler still enforces its independent provider and rollout gates.
  const config = familyP1Enabled(settings, process.env.NODE_ENV)
    ? familyP1Auth(settings)
    : customerAuthConfig();
  return handleIdentityProfile(request, settings, config);
}

export { handle as GET, handle as POST };
