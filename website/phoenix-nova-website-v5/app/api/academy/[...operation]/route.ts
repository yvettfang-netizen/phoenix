import { env } from "cloudflare:workers";
import { handleAcademyPilot } from "@/lib/academy-pilot-request";

export const dynamic = "force-dynamic";

function handle(request: Request) {
  return handleAcademyPilot(request, env as unknown as Record<string, unknown>, process.env.NODE_ENV);
}

export { handle as GET, handle as POST };
