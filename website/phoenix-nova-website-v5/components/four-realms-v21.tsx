import Link from "next/link";
import { realms,type RealmId,type RealmLocale } from "@/lib/four-realms-v21";
import styles from "./four-realms-v21.module.css";
const pick=(locale:RealmLocale,pair:readonly [string,string])=>pair[locale==="zh"?0:1];
// Only optional approved WORLD artwork. No stage, student, private review or screenshot assets.
const art:Partial<Record<RealmId,string>>={nexus:"nexus-world.webp",hall:"askwise-world.webp",harmony:"qilin.webp"};
function Scene({realm,approvedArt}:{realm:RealmId;approvedArt:boolean}){
 const file=art[realm];return approvedArt&&file?<div className={styles.scene} style={{backgroundImage:`url('/images/four-realms-v21/${file}')`}} aria-hidden="true"/>:null;
}
export function RealmVisualBanner({locale,realm,approvedArt=false}:{locale:RealmLocale;realm:RealmId;approvedArt?:boolean}){
 const item=realms.find(r=>r.id===realm)!;
 return <section className={styles.banner} data-realm={realm} aria-label={pick(locale,item.label)}>
 <div className={styles.copy}><p className={styles.eyebrow}>PHOENIX NOVA™ · {item.space} · {item.english}</p><p className={styles.guardian}>{pick(locale,item.guardian)}</p><h2>{pick(locale,item.label)}</h2><p>{pick(locale,item.description)}</p><Link className={styles.back} href={`/${locale}/account#four-realms`}>{locale==="zh"?"四境入口":"Four realms"}</Link></div>
 <Scene realm={realm} approvedArt={approvedArt}/></section>;
}
export function FourRealmDirectory({locale,academyEnabled,peakDestination,nexusDestination,approvedArt=false}:{locale:RealmLocale;academyEnabled:boolean;peakDestination:string|null;nexusDestination:string|null;approvedArt?:boolean}){
 const zh=locale==="zh";
 return <section className={styles.directory} id="four-realms" aria-labelledby="four-realms-title"><p className={styles.eyebrow}>PHOENIX NOVA™ · FOUR REALMS</p><h2 id="four-realms-title">{zh?"每一个地方，都有自己的守护神":"Every realm has its guardian"}</h2><p className={styles.intro}>{zh?"选择你的工作或家庭空间。角色选择不授予权限，访问仍由现有服务端核验。":"Choose your workspace. Role selection grants no permissions; existing server authorization remains authoritative."}</p>
 <div className={styles.grid}>{realms.map(item=>{
 const destination=item.id==="peak"?peakDestination:item.id==="nexus"?nexusDestination:null;
 return <article className={styles.card} key={item.id} data-realm={item.id}><div className={styles.cardHead}><span className={styles.eyebrow}>{item.space} · {item.english}</span><span className={styles.role}>{pick(locale,item.role)}</span></div><Scene realm={item.id} approvedArt={approvedArt}/><div className={styles.copy}><p className={styles.guardian}>{pick(locale,item.guardian)}</p><h3>{pick(locale,item.label)}</h3><p>{pick(locale,item.description)}</p>
 {item.id==="harmony"?<Link className={styles.action} href={`/${locale}/family-center`}>{zh?"进入现有家序":"Open Family OS"}</Link>:item.id==="hall"&&academyEnabled?<div className={styles.actions}><Link className={styles.action} href={`/${locale}/academy/student`}>{zh?"学生工作区":"Student workspace"}</Link><Link className={styles.action} href={`/${locale}/academy/teacher`}>{zh?"教师工作区":"Teacher workspace"}</Link></div>:destination?<Link className={styles.action} href={destination}>{zh?"进入受保护原工作台":"Open protected workspace"}</Link>:<p className={styles.pending} role="status">{zh?"原工作台接入待核验，暂不开放":"Workspace connection unverified; unavailable"}</p>}</div></article>;
 })}</div></section>;
}
export function IdentityJourneyEntry({locale,onRenewal,onResidence,available}:{locale:RealmLocale;onRenewal:()=>void;onResidence:()=>void;available:boolean}){
 const zh=locale==="zh";
 return <section className={styles.journey} aria-labelledby="realm-identity-title"><p className={styles.eyebrow}>IDENTITY JOURNEY · HARMONY</p><h2 id="realm-identity-title">{zh?"我的身份 · 七年旅程":"My identity · seven-year journey"}</h2><p>{zh?"身份启程、续签准备、居留记录、永居资格复核。实际节点以获授权记录为准，不代表法定续签周期或自动获永居。":"Start, renewal, residence records and eligibility review. Actual milestones depend on authorized evidence; no fixed renewal cycle or automatic permanent residency is implied."}</p><div className={styles.actions}><button className={styles.action} type="button" onClick={onRenewal}>{zh?"查看续签记录":"Review stay dates"}</button><button className={styles.action} type="button" onClick={onResidence}>{zh?"查看七年居留":"Review residence"}</button></div>{!available&&<p role="status" className={styles.pending}>{zh?"实际身份资料待授权接入":"Authorized identity records pending"}</p>}</section>;
}

/** Visual only. Current FamilyLearning projection has no authoritative growth snapshot.
 * Never turn assignment submission, time, payment or demo numbers into growth.
 */
export function AoyuLearningStatus({locale}:{locale:RealmLocale}){
 const zh=locale==="zh";
 return <section className={styles.companion} aria-labelledby="aoyu-current-growth-title" data-aoyu-growth-state="pending">
 <p className={styles.eyebrow}>AOYU · ASKWISE</p>
 <h2 id="aoyu-current-growth-title">{zh?"我的鳌鱼 · 成长伙伴":"My Aoyu · learning companion"}</h2>
 <p role="status" className={styles.pending}>{zh?"成长记录待同步":"Growth record pending"}</p>
 <p>{zh?"当前尚未取得获授权的成长记录；课堂与作业可照常使用。":"An authorized growth record is not available yet. Lessons and assignments remain available."}</p>
 </section>;
}
