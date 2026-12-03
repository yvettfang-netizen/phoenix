import {env} from 'cloudflare:workers';
import {handleFamilyLearningPilot} from '@/lib/family-learning';

export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return handleFamilyLearningPilot(request, env as unknown as Record<string, unknown>, process.env.NODE_ENV);
}
