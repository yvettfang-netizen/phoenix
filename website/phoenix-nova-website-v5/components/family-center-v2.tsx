"use client";
import { useEffect, useState } from 'react';
import { BrandMark } from './brand-mark';
import { RealmVisualBanner } from './four-realms-v21';
import { IdentityJourneyEntry } from './four-realms-identity-entry';
import { identityHomeReadEnabled } from '@/lib/four-realms-v21';
import Link from 'next/link';
import { Home, CalendarDays, GraduationCap, Layers, Users, ArrowRight, Bell, ShieldCheck, Heart, Globe, Coins, Sparkles, X, Check, Pin, Settings, Briefcase, BookOpen, LockKeyhole } from 'lucide-react';
import { emptyDashboard, domains, preferredServices, scopedDashboard, verifiedDates, parseCanonicalSummaries, type DashboardView, type Domain, type ModuleState } from '@/lib/family-center-v2';
import { fixture, scenarios, type Scenario } from '@/lib/family-center-v2-fixtures';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import './family-center-v2.css';
import { FamilyServiceOverview } from './family-service-overview';
import { FamilyServiceCenterPanels } from './family-service-center-panels';
import { FamilyLearningP1 } from "./family-learning-p1";
import { ServiceProjectCards } from './service-workbench';
import { FamilyIdentityJourney } from './family-identity-journey';
import { FamilyIdentityInbox } from './family-identity-inbox';
import { FamilyIdentityTimeline } from './family-identity-timeline';
import { FamilyIdentityResidence } from './family-identity-residence';
import { FamilyIdentityProfile } from './family-identity-profile';
import { FamilyIdentityDelegations } from './family-identity-delegations';
import { FamilyIdentityStationConsent } from './family-identity-station-consent';
import { type IdentityProfileMember } from '@/lib/identity-journey-profile-contract';

type Props = {
  locale: 'zh' | 'en';
  demo?: boolean;
  canonical?: boolean;
  personalized?: boolean;
  harmony?: boolean;
  realmVisual?: boolean;
  approvedRealmArt?: boolean;
  account?: boolean;
  workbench?: boolean;
  learningP1?: boolean;
  reviewOnly?: boolean;
  identityJourneyPreview?: boolean;
  identityInbox?: boolean;
  identityConsultation?: boolean;
  identityTimeline?: boolean;
  identityResidence?: boolean;
  identityProfile?: boolean;
  identityMemberResidence?: boolean;
  identityReviewPlanning?: boolean;
  identityDelegationManagement?: boolean;
  identityStationConsent?: boolean;
};
const domainText = {education:['教育 · 成长','Education'],identity:['身份 · 规划','Identity'],health:['健康 · 守护','Health'],wealth:['财富 · 保障','Wealth']};
const icons = {education:GraduationCap,identity:Globe,health:Heart,wealth:Coins};
const nav = [
  ['overview','总览','Overview',Home],
  ['identity','我的身份','My Identity',ShieldCheck],
  ['learning','我的学习','My Learning',BookOpen],
  ['services','我的服务','My Services',Briefcase],
  ['updates','通知与待办','Notifications & To-dos',Bell],
  ['profile','我的家人','My Family',Users],
  ['access','账户与授权','Account & Consent',Settings],
] as const;
const identitySections = [
  ['profile','家庭身份','Family identity'],
  ['documents','证件管家','Documents'],
  ['renewal','续签日历','Renewal calendar'],
  ['travel','出入境记录','Travel records'],
  ['residence','七年居留','Seven-year residence'],
  ['passport','护照管理','Passports'],
] as const;
function CenterState({state,en}:{state:ModuleState;en:boolean}) {
  const text = {loading:['正在读取授权资料……','Loading authorized information…'],empty:['暂无可显示的记录。','No records to display.'],'no-permission':['未获得此项资料的访问权限。','Access to these records is not authorized.'],unavailable:['资料暂不可用，请稍后重试。','Information is temporarily unavailable.'],stale:['资料需重新核验，请刷新后再查看。','Please refresh to verify current information.'],error:['读取未完成，请重试。','Unable to load. Please retry.'],ready:['','']};
  return state==='ready'?null:<p className="fc-state" role="status" aria-live="polite">{text[state][en?1:0]}</p>;
}
export function FamilyCenterV2(props: Props) {
  // Distinct identities and modes own distinct component state.
  return <ScopedCenter key={`${props.demo?'demo':props.canonical?'canonical':'account'}:${props.locale}`} {...props}/>;
}
function ScopedCenter({
  locale, demo=false, canonical=false, personalized=false, harmony=false, account=false, workbench=false, realmVisual=false, approvedRealmArt=false,
  learningP1=false, reviewOnly=false, identityJourneyPreview=false, identityInbox=false,
  identityConsultation=false, identityTimeline=false, identityResidence=false, identityProfile=false,
  identityMemberResidence=false, identityReviewPlanning=false, identityDelegationManagement=false,
  identityStationConsent=false,
}: Props) {
  const en=locale==='en', t=(zh:string,english:string)=>en?english:zh;
  const [view,setView]=useState('overview'), [scenario,setScenario]=useState<Scenario>('multi');
  const [family,setFamily]=useState('demo-family-a'), [member,setMember]=useState<string|null>(null), [pin,setPin]=useState<Domain|null>(null);
  const [selectedIdentityMember, setSelectedIdentityMember] = useState<IdentityProfileMember | null>(null);
  const [data,setData]=useState<DashboardView>(emptyDashboard), [state,setState]=useState<ModuleState>(canonical?'loading':'unavailable');
  const [demoState,setDemoState]=useState<ModuleState>('ready');
  const [detail,setDetail]=useState<string|null>(null), [retry,setRetry]=useState(0);
  const p1AccountWorkbench=workbench&&account&&!demo&&!reviewOnly;
  const [identitySection, setIdentitySection] = useState<(typeof identitySections)[number][0]>('profile');
  const identityPreview=identityJourneyPreview&&demo&&!account;
  const identityHomeRead = realmVisual && identityHomeReadEnabled({account,demo,reviewOnly,member});
  useEffect(()=>{
    if(!canonical || account || demo) return;
    const controller=new AbortController(); let timer:ReturnType<typeof setTimeout>;
    const read=async(part:string)=>{const r=await fetch(`/api/canonical/session-projections/${part}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!r.ok)throw new Error([401,403].includes(r.status)?'denied':'unavailable');return r.json();};
    void Promise.all([read('family'),read('students')]).then(([f,s])=>{
      if(controller.signal.aborted)return;
      setData(parseCanonicalSummaries(f,s));setState('ready');
      // Authorization cannot be inferred indefinitely from a previously rendered DTO.
      timer=setTimeout(()=>{setData(emptyDashboard());setState('stale');},60_000);
    }).catch(e=>{if(!controller.signal.aborted){setData(emptyDashboard());setState(e.message==='denied'?'no-permission':'unavailable');}});
    const clear=()=>{controller.abort();clearTimeout(timer);setData(emptyDashboard());setState('stale');};
    window.addEventListener('blur',clear);
    return ()=>{controller.abort();clearTimeout(timer);window.removeEventListener('blur',clear);};
  },[canonical,account,demo,retry]);
  const source=demo?(demoState==='ready'?fixture(personalized?scenario:'new',en,family):emptyDashboard()):data;
  const selectedFamily=demo?source.families.find(f=>f.id===family):source.families[0];
  const projection=scopedDashboard(source,member), services=preferredServices(projection.services,pin), dates=verifiedDates(projection.dates), priority=dates[0];
  const moduleState:ModuleState=demo?demoState:state;
  const changeContext=()=>{setMember(null);setPin(null);setDetail(null);setSelectedIdentityMember(null);};
  const refresh=()=>{setData(emptyDashboard());setState('loading');setMember(null);setDetail(null);setRetry(n=>n+1);};
  const activeNav = view === 'identity-inbox' || view === 'assistant' || view === 'dates' ? 'updates'
    : view === 'reports' ? 'learning' : view;
  const pageTitle = nav.find(([id]) => id === activeNav);
  const go = (target: string) => {
    setDetail(null);
    setView(target);
    window.scrollTo({ top: 0 });
    document.getElementById('fc-main')?.focus({ preventScroll: true });
  };
  const navItem = ([id,zh,eng,Icon]: (typeof nav)[number], mobile=false) => {
    const shortLabel = mobile ? ({overview:t('总览','Overview'),identity:t('身份','Identity'),
      learning:t('学习','Learning'),services:t('服务','Services'),updates:t('待办','To-dos')} as Record<string,string>)[id] : null;
    const label = shortLabel ?? t(zh,eng);
    if (id==='services' && p1AccountWorkbench) return <Link className="fc-service-link" key={id} href={`/${locale}/my-services`}><Icon size={20} aria-hidden="true"/><span>{label}</span></Link>;
    return <button key={id} type="button" aria-current={activeNav===id?'page':undefined} onClick={()=>go(id)}>
      <Icon size={20} aria-hidden="true"/><span>{label}</span>
    </button>;
  };
  const membersPanel = <section className="fc-panel family-os-v3-panel">
    <div className="fc-heading"><h2>{t('我的家人','My family')}</h2>{view==='overview'&&<button type="button" onClick={()=>go('profile')}>{t('查看成员','View members')} <ArrowRight size={15}/></button>}</div>
    {selectedFamily?.members.length ? <div className="fc-members family-os-v3-members">{selectedFamily.members.map(m=><button key={m.id} type="button" aria-pressed={member===m.id} onClick={()=>{setMember(member===m.id?null:m.id);setPin(null);setDetail(null);}}>
      <span className="fc-avatar"><Users size={22} aria-hidden="true"/></span><strong>{m.name}</strong>
      <small>{m.relation==='student'?t('授权学生摘要','Authorized student summary'):t('本人','Self')}</small>
    </button>)}</div> : <CenterState state={moduleState==='ready'?'empty':moduleState} en={en}/>}
    <p className="fc-muted">{t('仅显示当前账户已获授权的成员资料。','Only members authorized for this account are shown.')}</p>
  </section>;
  return <div className={`fc-v2 family-os-v3-shell${p1AccountWorkbench?' fc-p1-services':''}`} data-family-center-v2 data-family-os-v3>
    <header className="family-os-v3-top">
      <div className="family-os-v3-brand"><BrandMark compact href={`/${locale}`} label={t('Phoenix Nova 首页','Phoenix Nova home')}/><div className="fc-product"><strong>{t('凤启家序','Family OS')}</strong>{!en&&<small>Family OS</small>}</div></div>
      <div className="family-os-v3-top-actions">
        <Link href={`/${en?'zh':'en'}/family-center`} hrefLang={en?'zh':'en'} aria-label={en?'切换至中文':'Switch to English'}>{en?'中文':'EN'}</Link>
        <button type="button" aria-label={t('通知','Notifications')} className={identityInbox?'fc-identity-inbox-toggle':undefined} onClick={()=>go(identityInbox?'identity-inbox':'updates')}><Bell size={20} aria-hidden="true"/></button>
        <button type="button" aria-label={t('账户与授权','Account & consent')} onClick={()=>go('access')}><Users size={20} aria-hidden="true"/></button>
      </div>
    </header>
    <div className="family-os-v3-layout">
      <aside className="family-os-v3-side">
        <nav className="family-os-v3-nav" aria-label={t('凤启家序导航','Family OS navigation')}>{nav.map(item=>navItem(item))}</nav>
        <div className="family-os-v3-privacy"><LockKeyhole size={16} aria-hidden="true"/><span>{t('资料仅在获授权范围内展示。','Records are shown only within your authorization.')}</span></div>
      </aside>
      <div className="family-os-v3-content">
      <main id="fc-main" className="fc-main" tabIndex={-1}>
        <div className="family-os-v3-page-head">
          <h1>{view==='overview'?t('凤启家序总览','Family OS overview'):pageTitle?t(pageTitle[1],pageTitle[2]):t('凤启家序','Family OS')}</h1>
          {view==='overview'&&<p>{t('在这里查看家庭近期事项、身份节点及服务进度。','Review upcoming family actions, identity milestones and service progress.')}</p>}
        </div>
      {reviewOnly&&<p className="fc-demo" role="note">{t('新版家序已开放浏览。家庭账号与个人资料接入中。','The new Family OS is available to browse. Family account access is being connected.')}</p>}
      {demo?<div className="fc-demo" role="note"><strong>{t('合成场景预览 · 非个人资料','Synthetic preview · no personal records')}</strong><label>{t('客户场景','Scenario')}<select aria-label={t('客户场景','Scenario')} value={scenario} onChange={e=>{setScenario(e.target.value as Scenario);changeContext();}}>{scenarios.map(s=><option key={s} value={s}>{t({multi:'多业务家庭',education:'教育客户',identity:'身份客户',health:'医疗协调客户',wealth:'财富客户',new:'新客户'}[s],{multi:'Multi-service',education:'Education',identity:'Identity',health:'Health coordination',wealth:'Wealth',new:'New customer'}[s])}</option>)}</select></label><span>{t('选择与偏好仅用于本次演示，刷新后重置。','Selections and preferences reset on refresh.')}</span></div>:p1AccountWorkbench?null:<div className="fc-demo"><ShieldCheck size={17}/>{t('仅显示经服务端授权的资料。','Only server-authorized information is displayed.')}{account?<span>{t('账户身份尚未绑定家庭服务。','Account identity is not linked to family services yet.')}</span>:null}</div>}
      {demo?<label className="fc-demo">{t('模块状态演示','Module status preview')}<select aria-label={t('模块状态演示','Module status preview')} value={demoState} onChange={e=>{setDemoState(e.target.value as ModuleState);changeContext();}}>{(['ready','loading','empty','no-permission','unavailable','stale','error'] as ModuleState[]).map(s=><option key={s} value={s}>{s}</option>)}</select></label>:null}
      {!p1AccountWorkbench&&(demo||canonical)?<div className="fc-context">{selectedFamily?<><label>{t('当前家庭','Family')}<select aria-label={t('当前家庭','Family')} value={selectedFamily.id} disabled={!demo} onChange={e=>{setFamily(e.target.value);changeContext();}}>{source.families.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label>{t('资料主体','Subject')}<select aria-label={t('资料主体','Subject')} value={member??''} onChange={e=>{setMember(e.target.value||null);setPin(null);setDetail(null);}}><option value="">{t('已授权摘要','Authorized summaries')}</option>{selectedFamily.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label></>:<span>{t('个人客户也可直接咨询，无需先创建家庭。','You can consult as an individual without creating a family.')}</span>}{canonical&&!account&&!demo?<button onClick={refresh}>{t('重新核验资料','Refresh authorization')}</button>:null}</div>:null}
      {(demo||canonical)&&moduleState!=='ready'?<CenterState state={moduleState} en={en}/>:null}
      {view==='identity'&&!identityPreview&&<div className="family-os-v3-tabs" aria-label={t('身份模块','Identity modules')}>
        {identitySections.map(([id,zh,eng])=><button key={id} type="button" aria-pressed={identitySection===id} onClick={()=>setIdentitySection(id)}>{t(zh,eng)}</button>)}
      </div>}
      {view==='identity-inbox'&&identityInbox?<><button type="button" className="fc-gold" onClick={()=>go('updates')}>{t('查看服务待办','View service to-dos')}</button><FamilyIdentityInbox locale={locale} consultationEnabled={identityConsultation} onOpenTimeline={identityTimeline?()=>{setIdentitySection('renewal');go('identity');}:undefined}/></>:view==='identity'&&!identityPreview?<>
        {identityProfile&&['profile','documents','passport'].includes(identitySection)&&<FamilyIdentityProfile
          locale={locale}
          scope={identitySection==='documents'?'documents':identitySection==='passport'?'passport':'all'}
          onMemberSelectionChange={setSelectedIdentityMember}
          reviewPlanningEnabled={identitySection==='profile' && identityReviewPlanning && account && !demo}
          identityDelegationManagement={identityDelegationManagement && account && !demo && selectedIdentityMember?.access === 'SELF' && selectedIdentityMember.ref
            ? <FamilyIdentityDelegations
              key={selectedIdentityMember.ref}
              locale={locale}
              memberRef={selectedIdentityMember.ref}
            />
            : null}
          stationConsent={identityStationConsent && account && !demo && selectedIdentityMember?.access === 'SELF'
            ? <FamilyIdentityStationConsent key={selectedIdentityMember.ref} locale={locale} memberRef={selectedIdentityMember.ref}/>
            : null}
          memberResidence={identityMemberResidence && selectedIdentityMember?.access === 'GUARDIAN' ? <FamilyIdentityResidence
            key={selectedIdentityMember.ref}
            locale={locale}
            memberRef={selectedIdentityMember.ref}
            memberLabel={selectedIdentityMember.label}
          /> : null}
        />}
        {identitySection==='renewal'&&identityTimeline?<FamilyIdentityTimeline locale={locale}/>:null}
        {(identitySection==='travel'||identitySection==='residence')&&identityResidence ? <>
          {identityProfile?<p className="fc-muted"><strong>{t('以下为登录本人模块；与上方所选成员档案分开显示。','The modules below belong to the signed-in member and are separate from the selected member profile above.')}</strong></p>:null}
          <FamilyIdentityResidence locale={locale}/>
        </>:null}
        {((['profile','documents','passport'].includes(identitySection)&&!identityProfile)||
          (identitySection==='renewal'&&!identityTimeline)||
          (['travel','residence'].includes(identitySection)&&!identityResidence))&&
          <section className="fc-panel family-os-v3-panel"><CenterState state="unavailable" en={en}/></section>}
      </>:identityPreview&&view==='identity'?<FamilyIdentityJourney locale={locale}/>:<>
      {view==='overview'&&realmVisual&&<><RealmVisualBanner locale={locale} realm="harmony" approvedArt={approvedRealmArt}/>
        <IdentityJourneyEntry locale={locale} available={identityHomeRead&&identityTimeline&&identityResidence}
          onRenewal={()=>{setIdentitySection('renewal');go('identity');}}
          onResidence={()=>{setIdentitySection('residence');go('identity');}}/>
        {identityHomeRead&&(identityTimeline||identityResidence)&&<section aria-labelledby="identity-home-self-heading" className="fc-panel" data-identity-home-summary="self">
          <h2 id="identity-home-self-heading">{t('登录本人 · 已授权身份记录','Signed-in member · authorized identity records')}</h2>
          <p className="fc-muted">{t('以下为本人记录，与家庭成员选择分开。其他成员请在身份档案中核对授权后查看。','These are your own records, separate from household member selection. Open an authorized member profile to see their records.')}</p>
          {identityTimeline&&<FamilyIdentityTimeline locale={locale} summaryOnly/>}
          {identityResidence&&<FamilyIdentityResidence locale={locale} summaryOnly/>}
        </section>}
      </>}
      {view==='overview'&&<div className="family-os-v3-dashboard">
        <section className="family-os-v3-highlight">
          <div><small>{t('下一件重要的事','Next priority')}</small>
          <h2>{priority?.title??services[0]?.title??t('暂无已核验的近期事项','No verified upcoming item')}</h2>
          <p>{priority?`${priority.date} · ${priority.source}`:services[0]?.next??t('接通授权后，可在此查看重要期限与下一步。','Important dates and next steps appear here once access is connected.')}</p></div>
          <button type="button" onClick={()=>{
            if (priority && priority.domain!=='identity') {
              setDetail(`${priority.title} · ${priority.date} · ${priority.source}`);
            } else if (!priority && services.length) {
              go('services');
            } else {
              setIdentitySection('renewal');
              go('identity');
            }
          }}>{priority && priority.domain!=='identity'?t('查看详情','View details')
            : !priority&&services.length?t('查看服务','View services')
            : t('查看身份计划','View identity plan')}<ArrowRight size={16}/></button>
        </section>
        <div className="family-os-v3-panels">
          <section className="fc-panel family-os-v3-panel"><div className="fc-heading"><h2>{t('近期事项','Upcoming actions')}</h2>
          <button type="button" onClick={()=>go('updates')}>{t('全部待办','All to-dos')} <ArrowRight size={15}/></button></div>
          {dates.slice(0,3).map(d=><button className="fc-date" key={d.id} type="button" onClick={()=>setDetail(`${d.title} · ${d.date} · ${d.source}`)}><CalendarDays size={18}/><span>{d.title}</span><time>{d.date}</time></button>)}
          {!dates.length&&<CenterState state={moduleState==='ready'?'empty':moduleState} en={en}/>}</section>
          {membersPanel}
        </div>
      </div>}
      {view==='profile'&&membersPanel}
      {view==='learning'&&!learningP1&&<section className="fc-panel"><CenterState state="unavailable" en={en}/></section>}
      {view==='learning'&&(demo||canonical)&&<button className="fc-gold" type="button" onClick={()=>go('reports')}>{t('查看学业与报告','View education & reports')}</button>}
      {view==='updates'&&<div className="family-os-v3-secondary-actions">
        {identityInbox&&<button className="fc-gold" type="button" onClick={()=>go('identity-inbox')}>{t('站内通知','Inbox')}</button>}
        {p1AccountWorkbench&&<button className="fc-gold" type="button" onClick={()=>go('assistant')}>{t('家庭助理','Family assistant')}</button>}
        {(demo||canonical)&&<button className="fc-gold" type="button" onClick={()=>go('dates')}>{t('证件与节点','Documents & key dates')}</button>}
      </div>}
      {(view==='updates'||view==='access')&&!p1AccountWorkbench&&<section className="fc-panel">
        <CenterState state="unavailable" en={en}/>
        {view==='access'&&<Link href={`/${locale}/account`}>{t('前往账户与安全','Go to account & security')}</Link>}
      </section>}
      {view==='access'&&<button className="fc-gold" type="button" onClick={()=>go('profile')}>{t('查看家庭成员','View household members')}</button>}
      {learningP1&&view==='learning'&&<FamilyLearningP1 locale={locale} reviewOnly={reviewOnly}/>}
      {reviewOnly&&(view==='overview'||view==='services')&&<section className="fc-panel">
        <div className="fc-heading"><h2><Layers aria-hidden="true"/>{t('我的服务','My Services')}</h2></div>
        <p>{t('账号接通后，可在这里查看项目进度、重要节点和分派给你的待办。','Once account access is connected, you can see project progress, key dates and tasks assigned to you here.')}</p>
        {view==='overview'&&<button type="button" className="fc-gold" onClick={()=>setView('learning')}>{t('查看学习空间','View My Learning')}</button>}
      </section>}
      {!reviewOnly&&(p1AccountWorkbench?view==='overview':view!=='learning')&&(p1AccountWorkbench?<FamilyServiceOverview locale={locale}/>:((view==='overview'||view==='services')?workbench&&!account&&!demo?<ServiceProjectCards locale={locale}/>:<section className="fc-panel"><div className="fc-heading"><h2><Layers/>{t('我的服务空间','My Services')}</h2><span>{t('与你的每次启程同行','For every beginning')}</span></div><div className="fc-services">{[...domains].sort((a,b)=>Number(b===pin)-Number(a===pin)).map(domain=>{const Icon=icons[domain],items=services.filter(s=>s.domain===domain);return <article className={`fc-service fc-${domain}`} key={domain}><div className="fc-service-picture"><Icon size={31}/><h3>{domainText[domain][en?1:0]}</h3><small>{domainText[domain][en?0:1]}</small><p>{items[0]?.title??t('了解服务，开启新的规划','Discover support for your next chapter')}</p></div><div className="fc-service-bottom"><span>{items.length?items[0].status:t('探索服务','Explore services')}</span>{items.length?<button aria-label={`${t('固定','Pin')} ${domainText[domain][en?1:0]}`} aria-pressed={pin===domain} disabled={!demo||!personalized} onClick={()=>setPin(pin===domain?null:domain)}><Pin size={16}/></button>:<Link href={`/${locale}/${domain==='education'?'admissions':domain}`} aria-label={`${t('探索','Explore')} ${domainText[domain][en?1:0]}`}><ArrowRight size={18}/></Link>}</div>{items.map(s=><button key={s.id} className="fc-service-detail" onClick={()=>setDetail(`${s.title} · ${s.status} · ${s.next}`)}>{s.next}<ArrowRight size={15}/></button>)}</article>;})}</div></section>:null))}
      {p1AccountWorkbench&&(view==='access'||view==='updates'||view==='assistant')?<FamilyServiceCenterPanels key={`${locale}:${view}`} locale={locale} panel={view}/>:null}
       {!p1AccountWorkbench&&(demo||canonical)&&<div className="fc-lower">
      {view==='dates'?<section className="fc-panel"><div className="fc-heading"><h2><CalendarDays/>{t('重要节点提醒','Key Dates')}</h2></div>{projection.dates.length?projection.dates.map(d=><button className="fc-date" key={d.id} onClick={()=>setDetail(`${d.title} · ${d.verified?d.date:t('待核验','To verify')} · ${d.source}`)}><time>{d.verified?d.date:t('待核验','To verify')}</time><span><strong>{d.title}</strong><small>{d.source}</small></span><ArrowRight size={17}/></button>):<CenterState state={moduleState==='ready'?'empty':moduleState} en={en}/>}</section>:null}
      {(view==='assistant'||view==='reports')?<section className="fc-panel fc-harmony"><div className="fc-heading"><h2><Sparkles/>{view==='reports'?t('学业与报告','Education & Reports'):t('麒麟 · 和序原','HARMONY')}</h2></div>{view==='reports'?<>{projection.reports.length?projection.reports.map(r=><button className="fc-date" key={r.id} onClick={()=>setDetail(`${r.title} · ${r.source} · ${t('仅展示合成摘要，无原始文件。','Synthetic summary only; no original files.')}`)}>{r.title}<ArrowRight size={18}/></button>):<CenterState state={moduleState==='ready'?'empty':moduleState} en={en}/>}<Link href={`/${locale}/education`}>{t('探索教育与学习支持','Explore education & learning')}<ArrowRight size={17}/></Link></>:<><p className="fc-muted">{t('你的 AI 家庭助理','Your AI Family Assistant')}</p><div className="fc-harmony-note"><p>{t('你好，每一步，都可以从容安排。','Hello. Let’s make the next step feel clear.')}</p>{demo&&harmony?services.slice(0,3).map(s=><p key={s.id}><Check size={16}/>{s.title}</p>):<p>{t('助理尚未启用。你仍可联系顾问。','The assistant is not enabled. You can still contact an adviser.')}</p>}</div><button className="fc-gold" disabled={!demo||!harmony} onClick={()=>setDetail(t('演示建议：与顾问确认事项、核验日期，再决定下一步。此处不调用 AI 或执行操作。','Sample guidance: confirm tasks and dates with your adviser. No AI call or action is performed.'))}>{t('查看只读建议 · 演示','Read-only guidance · demo')}<ArrowRight size={17}/></button></>}</section>:null}</div>}
      </>}
      <footer className="fc-footer"><Link href={`/${locale}/contact`}>{t('联系顾问','Contact an adviser')}<ArrowRight size={16}/></Link><span>PHOENIX NOVA™ · For Every Beginning.</span></footer>
    </main></div></div>
    <nav className="family-os-v3-bottom" aria-label={t('移动导航','Mobile navigation')}>{nav.slice(0,5).map(item=>navItem(item,true))}</nav>
    <Dialog open={detail!==null} onOpenChange={open=>{if(!open)setDetail(null);}}><DialogContent><DialogTitle>{t('详情','Details')}</DialogTitle><DialogDescription>{detail}</DialogDescription><button className="fc-gold" onClick={()=>setDetail(null)}><X size={17}/>{t('关闭','Close')}</button></DialogContent></Dialog>
  </div>;
}
