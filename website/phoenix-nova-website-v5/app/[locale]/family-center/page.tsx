import {familyP1Auth, familyP1Enabled, readCustomerSession as readCanonicalSession} from "@/lib/family-p1-session";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { SiteHeader } from "@/components/v5-site";
import { CustomerAccount } from "@/components/customer-account";
import { customerAuthEnabled, customerAuthConfig } from "@/db/customer-auth";
import { readCustomerSession } from "@/lib/customer-auth";
import { env } from "cloudflare:workers";
import { FamilyCenterV2 } from "@/components/family-center-v2";
import { centerV2Enabled, centerDemoEnabled } from "@/lib/family-center-v2";
import { sessionFamilyPreviewEnabled } from "@/lib/canonical-family-projection";
import {workbenchEnabled} from "@/lib/service-workbench-bff";
import {customerBridgeEnabled,type CustomerCanonicalProvider} from "@/lib/customer-canonical-bridge";
import {identityInboxEnabled} from "@/lib/identity-journey-inbox";
import {identityConsultationEnabled} from "@/lib/identity-journey-consultation";
import {identityTimelineEnabled} from "@/lib/identity-journey-timeline";
import {identityResidenceEnabled} from "@/lib/identity-journey-residence";
import {identityProfileEnabled} from "@/lib/identity-journey-profile";
import {identityMemberResidenceEnabled} from "@/lib/identity-journey-member-residence";
import {identityReviewPlanningEnabled} from "@/lib/identity-journey-review-planning";
import {identityDelegationManagementEnabled} from "@/lib/identity-journey-delegations";
import {identityStationConsentEnabled} from "@/lib/identity-journey-station-consent";
import {studentApplicationHubEnabled} from "@/lib/student-application-hub-bff";
import {privateStudentHubPageSession} from "@/lib/private-student-hub-web";

function NewCenter({locale,account=false,learningP1=false}:{locale:"zh"|"en";account?:boolean;learningP1?:boolean}) {
  const values=env as unknown as Record<string,unknown>;
  const demo=centerDemoEnabled(values,process.env.NODE_ENV,account);
  const hubProvider=values.CUSTOMER_CANONICAL_PROVIDER as CustomerCanonicalProvider|undefined;
  return <FamilyCenterV2 locale={locale} account={account} learningP1={learningP1} workbench={account?customerBridgeEnabled(values,process.env.NODE_ENV):workbenchEnabled(values,process.env.NODE_ENV)}
    demo={demo}
    studentApplicationHub={account && !demo && typeof hubProvider?.resolve==='function' && studentApplicationHubEnabled(values,process.env.NODE_ENV)}
    identityInbox={account && !demo && identityInboxEnabled(values)}
    identityConsultation={account && !demo && identityConsultationEnabled(values)}
    identityTimeline={account && !demo && identityTimelineEnabled(values)}
    identityResidence={account && !demo && identityResidenceEnabled(values)}
    identityProfile={account && !demo && identityProfileEnabled(values)}
    identityMemberResidence={account && !demo && identityMemberResidenceEnabled(values)}
    identityReviewPlanning={account && !demo && identityReviewPlanningEnabled(values)}
    identityDelegationManagement={account && !demo && identityDelegationManagementEnabled(values)}
    identityStationConsent={account && !demo && identityStationConsentEnabled(values)}
    identityJourneyPreview={demo && values.FAMILY_IDENTITY_JOURNEY_PREVIEW==="true"}
    canonical={!account && sessionFamilyPreviewEnabled(values,process.env.NODE_ENV)}
    personalized={values.FAMILY_CENTER_PERSONALIZATION_ENABLED==="true"}
    harmony={values.FAMILY_CENTER_HARMONY_ENABLED==="true"}/>;
}

export const metadata={title:"凤启家序 | Family OS",robots:{index:false,follow:false,nocache:true}};
export const dynamic="force-dynamic";
async function ProtectedCenter({locale}:{locale:"zh"|"en"}) {
  const config=customerAuthConfig();
  if(!config)return <><SiteHeader locale={locale} page="family-center"/><CustomerAccount locale={locale}/></>;
  let user;
  try {user=await readCustomerSession(new Request(`${config.origin}/api/customer-auth/session`,{headers:await headers()}),config);}
  catch {return <><SiteHeader locale={locale} page="family-center"/><CustomerAccount locale={locale}/></>;}
  if(!user)redirect(`/${locale}/account`);
  // A verified account does not own the synthetic family shown in the UI preview.
  if(centerV2Enabled(env as unknown as Record<string,unknown>))return <><NewCenter locale={locale} account/><CustomerAccount locale={locale} familyView/></>;
  return <><SiteHeader locale={locale} page="family-center"/><CustomerAccount locale={locale} familyView/></>;
}
export default async function FamilyCenterPage({params}:{params:Promise<{locale:string}>}) {
  const {locale}=await params;if(locale!=="zh"&&locale!=="en")notFound();
  if((env as unknown as Record<string,unknown>).FAMILY_CENTER_MAINTENANCE_ENABLED==="true")return <main data-family-maintenance style={{maxWidth:700,margin:'10vh auto',padding:24}}><h1>{locale==="zh"?"凤启家序暂时维护":"Family OS temporarily unavailable"}</h1><p>{locale==="zh"?"你的资料不会在此页面显示。请稍后重试或联系顾问。":"No personal records are displayed here. Please retry later or contact an adviser."}</p><nav aria-label={locale==="zh"?"维护期间导航":"Maintenance navigation"}><Link href={`/${locale}`}>{locale==="zh"?"返回首页":"Home"}</Link>{" · "}<Link href={`/${locale}/account`}>{locale==="zh"?"账户与安全":"Account & security"}</Link>{" · "}<Link href={`/${locale}/education#consultation`}>{locale==="zh"?"联系顾问":"Contact an adviser"}</Link></nav></main>;
  const values = env as unknown as Record<string, unknown>;
  const privateSession = await privateStudentHubPageSession(values, await headers());
  if (privateSession === "signed-out") redirect(`/${locale}/account`);
  if (privateSession === "unavailable") notFound();
  if (privateSession === "active") return <FamilyCenterV2 locale={locale} account studentApplicationHub/>;
  if (familyP1Enabled(values, process.env.NODE_ENV)) {
    if (values.FAMILY_P1_UI_REVIEW === "1") return <FamilyCenterV2 locale={locale} account workbench learningP1 reviewOnly/>;
    const auth = familyP1Auth(values);
    if (auth && customerBridgeEnabled(values, process.env.NODE_ENV)) {
      const request = new Request(`${auth.origin}/api/customer-auth/session`, {headers: await headers()});
      const session = await readCanonicalSession(request, auth, {touch: false}).catch(() => undefined);
      if (session) return <NewCenter locale={locale} account learningP1/>;
    }
    return <main className="account-shell"><h1>{locale === 'zh' ? '凤启家序' : 'Family OS'}</h1>
      <p role="status">{locale === 'zh' ? '需通过凤启账户完成登录。请联系顾问核对访问权限。' : 'A verified Phoenix account is required. Contact your adviser for access.'}</p>
    </main>;
  }
  if(customerAuthEnabled())return <ProtectedCenter locale={locale}/>;
  if(centerV2Enabled(env as unknown as Record<string,unknown>))return <NewCenter locale={locale}/>;
  return <FamilyCenterV2 locale={locale} account workbench learningP1 reviewOnly/>;
}
