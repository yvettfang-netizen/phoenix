import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/v5-site";
import { CustomerAccount } from "@/components/customer-account";
import { env } from "cloudflare:workers";
import { FourRealmDirectory } from "@/components/four-realms-v21";
import { realmVisualEnabled, realmArtEnabled, protectedRealmDestination } from "@/lib/four-realms-v21";
import { familyP1Enabled, familyP1Auth } from "@/lib/family-p1-session";

export const metadata = {title:"账户登录｜Account",robots:{index:false,follow:false}};
export const dynamic = "force-dynamic";
export default async function AccountPage({params}:{params:Promise<{locale:string}>}) {
  const {locale}=await params;
  if(locale!=="zh"&&locale!=="en")notFound();
  const settings=env as unknown as Record<string,unknown>;
  return <><SiteHeader locale={locale} page="family-center"/>{realmVisualEnabled(settings)&&<FourRealmDirectory locale={locale} academyEnabled={familyP1Enabled(settings,process.env.NODE_ENV)&&settings.ACADEMY_PILOT_ENABLED==="true"&&!!familyP1Auth(settings)} peakDestination={protectedRealmDestination("peak",settings)} nexusDestination={protectedRealmDestination("nexus",settings)} approvedArt={realmArtEnabled(settings)}/>}<CustomerAccount locale={locale}/></>;
}
