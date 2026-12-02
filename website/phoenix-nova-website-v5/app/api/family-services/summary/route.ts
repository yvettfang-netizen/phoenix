import {env} from "cloudflare:workers";
import {handleCustomerServices,type CustomerCanonicalProvider} from "@/lib/customer-canonical-bridge";
import {customerAuthConfig} from "@/db/customer-auth";
import {familyP1Auth,familyP1Enabled} from "@/lib/family-p1-session";
export const dynamic="force-dynamic";
async function handle(request:Request){
 const values=env as unknown as Record<string,unknown>;
 const mode=process.env.NODE_ENV;
 const config=familyP1Enabled(values,mode)?familyP1Auth(values):customerAuthConfig();
 return handleCustomerServices(request,values,mode,"summary",config,values.CUSTOMER_CANONICAL_PROVIDER as CustomerCanonicalProvider|undefined);
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE,handle as OPTIONS};
