import { env } from 'cloudflare:workers';
import { familyP1Auth } from '@/lib/family-p1-session';
import type { CustomerCanonicalProvider } from '@/lib/customer-canonical-bridge';
import { handleStudentApplicationHub } from '@/lib/student-application-hub-bff';

export const dynamic = 'force-dynamic';
async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const values = env as unknown as Record<string, unknown>;
  const { path } = await context.params;
  return handleStudentApplicationHub(request, values, process.env.NODE_ENV, path.join('/'), familyP1Auth(values),
    values.CUSTOMER_CANONICAL_PROVIDER as CustomerCanonicalProvider | undefined);
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE, handle as HEAD, handle as OPTIONS, handle as PATCH };
