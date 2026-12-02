import { env } from 'cloudflare:workers';
import { familyP1Auth } from '@/lib/family-p1-session';
import { handleCustomerServices, type CustomerCanonicalProvider } from '@/lib/customer-canonical-bridge';
import { allowedHubWebRequest, handleStudentApplicationHub, hubWebFailure, studentApplicationHubEnabled } from '@/lib/student-application-hub-bff';

export const dynamic = 'force-dynamic';
async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const values = env as unknown as Record<string, unknown>;
  const { path } = await context.params;
  const resource = path.join('/');
  const provider = values.CUSTOMER_CANONICAL_PROVIDER as CustomerCanonicalProvider | undefined;
  const mode = process.env.NODE_ENV;
  if (resource === 'projects' && studentApplicationHubEnabled(values, mode)) {
    if (!allowedHubWebRequest(request, new URL(request.url))) return hubWebFailure(403, 'ACCESS_DENIED');
    if (request.method !== 'GET') return hubWebFailure(405, 'METHOD_NOT_ALLOWED');
    return handleCustomerServices(request, values, mode, resource, familyP1Auth(values), provider);
  }
  return handleStudentApplicationHub(request, values, mode, resource, familyP1Auth(values), provider);
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE, handle as HEAD, handle as OPTIONS, handle as PATCH };
