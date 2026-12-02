export type RealmLocale="zh"|"en";
export type RealmId="peak"|"nexus"|"hall"|"harmony";
export const realms=[
{id:"peak",space:"SP01",label:["观澜台","PEAK"],english:"PEAK",guardian:["凤凰 · 掌舵","Phoenix · command"],role:["Founder","Founder"],description:["水晶球 · 双视图 · 今日三件事","Crystal sphere · dual views · today's three tasks"]},
{id:"nexus",space:"SP02",label:["经纬殿","NEXUS"],english:"NEXUS",guardian:["青龙 · 守序","Azure dragon · stewardship"],role:["员工 / 顾问","Staff / advisers"],description:["Corporate OS · CRM · 服务项目","Corporate OS · CRM · service projects"]},
{id:"hall",space:"SP08",label:["启明堂","Nova Hall"],english:"NOVA HALL",guardian:["鳌鱼 · 问思洲 ASKWISE","Aoyu · ASKWISE"],role:["教师 / 学生","Teachers / students"],description:["课堂 · 作业 · 教师发布反馈","Lessons · assignments · published feedback"]},
{id:"harmony",space:"SP07",label:["凤启家序","Family OS"],english:"FAMILY OS",guardian:["麒麟 · 和序原 HARMONY","Qilin · HARMONY"],role:["家庭 / 家长","Families / parents"],description:["家庭四域 · 身份旅程 · 服务进度","Four family domains · identity journey · service progress"]}
] as const;
export function realmVisualEnabled(settings:Record<string,unknown>){return settings.FOUR_REALMS_V21_ENABLED==="1";}
export function realmArtEnabled(settings:Record<string,unknown>){return realmVisualEnabled(settings)&&settings.FOUR_REALMS_V21_APPROVED_ART==="1";}
// These fixed paths may be linked only after the operator verifies the existing private gateway owns them.
// This is a navigation toggle, not identity or authorization.
export function protectedRealmDestination(id:RealmId,settings:Record<string,unknown>):string|null{
 if(!realmVisualEnabled(settings))return null;
 if(id==="peak"&&settings.FOUR_REALMS_PEAK_GATEWAY_VERIFIED==="1")return "/nova";
 if(id==="nexus"&&settings.FOUR_REALMS_NEXUS_GATEWAY_VERIFIED==="1")return "/realms/qinglong/corporate-os";
 return null;
}

/** A homepage identity summary is explicitly the signed-in subject, never a selected demo family/member. */
export function identityHomeReadEnabled(input:{account:boolean;demo:boolean;reviewOnly:boolean;member:string|null}):boolean { return input.account&&!input.demo&&!input.reviewOnly&&input.member===null; }
