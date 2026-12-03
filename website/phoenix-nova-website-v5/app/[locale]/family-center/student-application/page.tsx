import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StudentApplicationHub } from '@/components/student-application-hub';
import type { CustomerCanonicalProvider } from '@/lib/customer-canonical-bridge';
import { familyP1Auth, readCustomerSession } from '@/lib/family-p1-session';
import { studentApplicationHubEnabled } from '@/lib/student-application-hub-bff';
import { privateStudentHubPageSession } from '@/lib/private-student-hub-web';

export const dynamic = 'force-dynamic';
export const metadata = { title: '学生申请资料中心 | Student Application Hub', robots: { index: false, follow: false, nocache: true } };

export default async function StudentApplicationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== 'zh' && locale !== 'en') notFound();
  const values = env as unknown as Record<string, unknown>;
  const incoming = await headers();
  const privateSession = await privateStudentHubPageSession(values, incoming);
  if (privateSession === 'signed-out') redirect(`/${locale}/account`);
  if (privateSession === 'unavailable') notFound();
  if (privateSession === 'unconfigured') {
    if (!studentApplicationHubEnabled(values, process.env.NODE_ENV)) notFound();
    const auth = familyP1Auth(values);
    const provider = values.CUSTOMER_CANONICAL_PROVIDER as CustomerCanonicalProvider | undefined;
    if (!auth || typeof provider?.resolve !== 'function') notFound();
    const request = new Request(auth.origin + '/api/customer-auth/session', { headers: incoming });
    const session = await readCustomerSession(request, auth, { touch: false }).catch(() => null);
    if (!session) redirect(`/${locale}/account`);
  }
  return <div className="account-shell">
    <nav aria-label={locale === 'zh' ? '家序导航' : 'Family OS navigation'}>
      <Link href={`/${locale}/family-center`}>{locale === 'zh' ? '返回凤启家序' : 'Back to Family OS'}</Link>
    </nav>
    <StudentApplicationHub locale={locale}/>
  </div>;
}
