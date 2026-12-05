import Image from "next/image";
import Link from "next/link";
import { BookOpen, BrainCircuit, Building2, GraduationCap, Landmark, School, ShieldCheck, Sparkles } from "lucide-react";
import { SiteHeader, SiteFooter, type Locale } from "./v5-site";
import { Button } from "./ui/button";
import { EducationConsultation } from "./education-consultation";
import { LearningCourseCatalog } from "./learning-course-catalog";
import { compassPresentation, learningSteps, type EducationCopy } from "@/lib/education-content";
import { educationUniversityProfiles } from "@/lib/education-university-profiles";
import { UGC_FUNDED_INSTITUTIONS } from "@/lib/education-knowledge";
import styles from "./education-landing.module.css";

const serviceCards = [
  { id: "masters", cn: "硕士升学", en: "Master’s admissions", detail: "postgraduate", cnBody: "以学术背景、专业方向与申请周期为起点，制定适合的申请计划。", enBody: "Plan applications around academic background, subject fit and the intended cycle.", icon: GraduationCap },
  { id: "undergraduate", cn: "本科升学", en: "Undergraduate admissions", detail: "undergraduate", cnBody: "了解不同本科申请路径与资格要求，并逐校核实官方信息。", enBody: "Review undergraduate pathways and eligibility, checking each institution’s official guidance.", icon: Landmark },
  { id: "schools", cn: "中小学升学", en: "Primary & secondary admissions", detail: "primary-schools", secondary: "secondary-schools", cnBody: "按入学阶段、学校类别和家庭目标，梳理申请准备。", enBody: "Prepare by entry stage, school category and family goals.", icon: School },
  { id: "kindergarten", cn: "幼儿园升学", en: "Kindergarten admissions", detail: "kindergarten", cnBody: "了解目标学年、年龄和学校安排，向学校确认申请要求。", enBody: "Check the intended school year, age and school-specific application requirements.", icon: Sparkles },
  { id: "academic", cn: "学术提升", en: "Academic development", detail: "academic-support", cnBody: "连接课程学习、导师支持与长期学术成长。", enBody: "Connect courses and tutor support with longer-term academic growth.", icon: BookOpen },
  { id: "global", cn: "全球升学", en: "Global admissions", detail: "overseas-admissions", cnBody: "比较不同地区的教育路径，具体条件以院校官方信息为准。", enBody: "Compare education pathways across regions; institutions’ official guidance remains authoritative.", icon: Building2 },
] as const;

const schoolCards = [
  { id: "ugc", cn: "香港高校", en: "Hong Kong universities", cnBody: "浏览香港八大双语档案与官方招生入口；其他院校名录继续按官方来源补齐。", enBody: "Browse bilingual profiles and official admissions links for the eight UGC-funded universities; other institutions remain in the verified-source queue.", href: "hong-kong-universities", icon: Landmark },
  { id: "macao", cn: "澳门高校", en: "Macao higher education", cnBody: "进入澳门教育及青年发展局官方院校资料；本站院校独立档案待逐项核实。", enBody: "Open Macao’s official higher-education directory; Phoenix Nova institution profiles await field-level verification.", href: "macao-universities", icon: Building2 },
  { id: "schools", cn: "香港名校与中小学", en: "Hong Kong schools", cnBody: "按教育阶段、地区及来源已核实字段检索；本站不自行生成名校排名。", enBody: "Search by stage, district and source-verified fields; this site does not create school rankings.", href: "schools", icon: School },
  { id: "international", cn: "海外名校", en: "Overseas universities", cnBody: "查看海外升学规划入口。海外院校目录与独立档案尚待官方来源核验。", enBody: "Explore overseas admissions planning. An overseas institution directory and individual profiles await official-source verification.", href: "overseas-universities", icon: BookOpen },
] as const;

export function EducationLanding({ locale, catalogPreviewEnabled = false, freeAssessmentEnabled = false, loginHref }: { locale: Locale; catalogPreviewEnabled?: boolean; freeAssessmentEnabled?: boolean; loginHref?: string }) {
  const zh = locale === "zh";
  const t = (cn: string, en: string) => zh ? cn : en;
  const copy = (value: EducationCopy) => value[zh ? 0 : 1];
  const schoolPath = (path: string) => `/${locale}/education/${path}`;
  const universities = educationUniversityProfiles.filter(profile => UGC_FUNDED_INSTITUTIONS.some(item => item.entityId === profile.entityId));
  return <div className={styles.page} lang={zh ? "zh-CN" : "en"} data-education-landing>
    <a className={styles.skipLink} href="#education-main">{t("跳至正文", "Skip to content")}</a>
    <SiteHeader locale={locale} page="education" appearance="v3" />
    <main id="education-main">
      <section className={styles.hero} aria-labelledby="education-title">
        <Image src="/images/education-v3/education-hero.png" alt={t("国际校园中学生探索未来的示意场景", "An illustrative student exploring a global campus")} className={styles.heroImage} fill priority unoptimized sizes="100vw" />
        <div className={styles.heroInner}><div className={styles.heroCopy}>
          <p className={styles.eyebrow}>{t("PHOENIX NOVA · EDUCATION", "PHOENIX NOVA · EDUCATION")}</p>
          <h1 id="education-title">{t("立足香港，放眼全球。", "Rooted in Hong Kong. Open to the world.")}</h1>
          <p className={styles.heroSubtitle}>{t("陪伴每一段学习与升学成长。", "Support for every stage of learning and education planning.")}</p>
          <p className={styles.heroBody}>{t("从香港学校资源到全球升学规划，按学生阶段与家庭目标，找到清晰、可核实的下一步。", "From Hong Kong school resources to global admissions planning, find a clear and verifiable next step for each learner and family.")}</p>
          <div className={styles.actions}><Button asChild className={styles.primaryButton}><a href="#hong-kong-schools">{t("查看香港学校资源", "Explore Hong Kong education")}</a></Button><Button asChild variant="outline" className={styles.secondaryButton}><a href="#consultation">{t("咨询教育顾问", "Speak with an education adviser")}</a></Button></div>
        </div></div>
        <span className={styles.imageCaption}>{t("品牌场景示意 · 非真实学生案例", "Illustrative brand scene · Not a student case")}</span>
      </section>

      <section className={`${styles.section} ${styles.schoolSection}`} id="hong-kong-schools" aria-labelledby="schools-title"><div className={styles.container}>
        <header className={styles.sectionHeading}><div><p className={styles.eyebrow}>{t("香港学校资源", "HONG KONG EDUCATION RESOURCES")}</p><h2 id="schools-title">{t("从香港出发，选择可信的官方信息。", "Start with Hong Kong. Use trusted official information.")}</h2><p>{t("院校性质、课程与入学要求分别核实；页面不会推断未获官方来源支持的资料。", "Institution status, curricula and entry requirements are checked separately. Unverified facts are not inferred.")}</p></div></header>
        <form className={styles.educationSearch} method="get" action={`/${locale}/education/schools`} data-testid="education-home-search">
          <label>{t("搜索香港学校", "Search Hong Kong schools")}<input name="q" type="search" maxLength={120} placeholder={t("输入学校名称", "Enter a school name")} /></label>
          <label>{t("教育阶段", "Stage")}<select name="stage" defaultValue=""><option value="">{t("所有阶段", "All stages")}</option><option value="kindergarten">{t("幼儿园", "Kindergarten")}</option><option value="primary-schools">{t("小学", "Primary")}</option><option value="secondary-schools">{t("中学", "Secondary")}</option></select></label>
          <Button type="submit" className={styles.searchButton}>{t("搜索学校", "Search schools")}</Button>
        </form>
        <div className={styles.schoolGrid}>{schoolCards.map((card) => { const Icon = card.icon; return <article key={card.id} className={`${styles.schoolCard} ${styles[`schoolCard_${card.id}`]}`} data-testid={`school-resource-${card.id}`}>
          <div className={styles.schoolCardMark}><Icon size={25} strokeWidth={1.35} aria-hidden="true" /></div><div className={styles.schoolCardCopy}><h3>{t(card.cn, card.en)}</h3><p>{t(card.cnBody, card.enBody)}</p>
            {card.id === "ugc" && <ul className={styles.universityList}>{universities.map(profile => <li key={profile.slug}><Link href={schoolPath(`universities/${profile.slug}`)}>{profile.names[locale]}</Link></li>)}</ul>}
            {"href" in card && <div className={styles.resourceLinks}><Link className={styles.textLink} href={schoolPath(card.href)}>{t(card.id === "schools" ? "检索学校资料" : card.id === "international" ? "查看海外升学与目录状态" : "查看院校资料", card.id === "schools" ? "Search school records" : card.id === "international" ? "Overseas planning and directory status" : "View institution information")}{" ↗"}</Link></div>}
          </div></article>; })}</div>
      </div></section>

      <section className={`${styles.section} ${styles.servicesSection}`} id="education-services" aria-labelledby="services-title"><div className={styles.container}>
        <header className={styles.sectionHeading}><div><p className={styles.eyebrow}>{t("六大专业教育服务", "SIX EDUCATION SERVICES")}</p><h2 id="services-title">{t("按阶段找到所需支持。", "Find support for each stage.")}</h2><p>{t("首页聚焦服务方向，已批准的套餐与详细收费放在相应服务详情页。", "This overview focuses on service areas. Approved packages and detailed fees belong on their service pages.")}</p></div></header>
        <div className={styles.serviceGrid}>{serviceCards.map((service) => { const Icon = service.icon; return <article key={service.id} className={styles.serviceCard} data-testid="education-service">
          <Icon className={styles.serviceIcon} size={25} strokeWidth={1.3} aria-hidden="true" /><div><h3>{t(service.cn, service.en)}</h3><p>{t(service.cnBody, service.enBody)}</p></div><div className={styles.serviceLinks}><Link className={styles.textLink} href={schoolPath(service.detail)}>{t("查看服务详情", "View service details")}</Link>{"secondary" in service && <Link className={styles.textLink} href={schoolPath(service.secondary)}>{t("查看中学方向", "View secondary-school guidance")}</Link>}</div>
        </article>; })}</div>
      </div></section>

      <section className={`${styles.section} ${styles.compassSection}`} id="education-compass" aria-labelledby="compass-title"><div className={styles.container}>
        <div className={styles.compassGrid}><div><p className={styles.eyebrow}>{t("EDUCATION COMPASS", "EDUCATION COMPASS")}</p><h2 id="compass-title">{t("教育罗盘", "Education Compass")}</h2><p className={styles.lead}>{t("先看清方向，再规划成长。", "Understand first. Plan for growth.")}</p><p>{t("教育罗盘梳理学业背景、升学目标、学习需求与长期方向，为家庭提供初步规划参考。评估结果不构成学校录取或升学结果承诺。", "Education Compass helps organise academic context, admissions goals, learning needs and longer-term direction. It offers initial planning guidance, not an admissions promise.")}</p>{!freeAssessmentEnabled && <span className={styles.status} data-testid="education-compass-controlled">{t("评估入口暂未开放", "Assessment access is not open")}</span>}</div>
          <div className={styles.pathGraphic} aria-label={t("页面展示归纳，不是正式问卷维度", "Page overview, not formal assessment dimensions")}><ol>{compassPresentation.map((dimension) => <li key={dimension[1]}><strong>{copy(dimension)}</strong></li>)}</ol><p>{t("展示内容不改变正式问卷维度或规则", "This overview does not change formal assessment dimensions or rules")}</p></div></div>
        <div className={styles.compassBottom}><div className={styles.actions}>{freeAssessmentEnabled ? <Button asChild className={styles.primaryButton}><Link href={`/${locale}/education/free-assessment`}>{t("开始免费初评", "Start free assessment")}</Link></Button> : <Button type="button" disabled className={styles.primaryButton} aria-describedby="compass-availability">{t("教育评估 · 暂未开放", "Education assessment · Not open")}</Button>}<Button asChild variant="outline" className={styles.secondaryButton}><a href="#consultation">{t("了解教育咨询", "Explore education consultation")}</a></Button></div><p id="compass-availability" className={styles.small}>{freeAssessmentEnabled ? t("初评功能由现有预览开关控制。", "The assessment remains controlled by the existing preview flag.") : t("正式问卷尚未接入本网站。您可不经评估直接了解咨询。", "The formal questionnaire is not connected to this site. You may explore consultation without an assessment.")}</p></div>
        <p className={styles.privacy}><ShieldCheck size={20} aria-hidden="true" />{t("评估、咨询授权及服务交接分别处理；不会自动发送问卷答案或创建学生记录。", "Assessment, consultation consent and service handoff remain separate; answers are not sent automatically and no student record is created here.")}</p>
      </div></section>

      <section className={`${styles.section} ${styles.learningSection}`} id="academy" aria-labelledby="learning-title"><div className={styles.container}>
        {catalogPreviewEnabled ? <LearningCourseCatalog locale={locale} /> : null}
        <header className={styles.sectionHeading}><div><p className={styles.eyebrow}>{t("问思洲 · LEARNING SPACE", "ASKWISE ISLAND · LEARNING SPACE")}</p><h2 id="learning-title">{t("问思洲上的学堂与学习系统。", "A learning home and a system for reflection.")}</h2><p>{t("问思洲是鳌鱼所居之境；启明堂 Nova Hall 是问思洲上的学堂；问思 ASKWISE 是智能学习与反思系统。鳌鱼是唯一官方守护灵与成长伙伴。", "Askwise Island is Aoyu’s home. Nova Hall is the learning hall on Askwise Island. ASKWISE is the intelligent learning and reflection system. Aoyu is the sole official guardian and learning companion.")}</p></div></header>
        <div className={styles.productGrid}>
          <article className={styles.productCard} id="academy-booking" data-testid="nova-hall-product" data-product-entry="nova-hall"><div className={styles.productMark}><GraduationCap size={27} aria-hidden="true" /><span>{t("问思洲上的学堂", "THE LEARNING HALL")}</span></div><div><p className={styles.eyebrow}>NOVA HALL</p><h3 id="academy-title">{t("启明堂", "Nova Hall")}</h3><p>{t("沿用 Phoenix Core 会话进入已有学习空间；学生、教师及其他账号由现有权限校验。", "Use the existing Phoenix Core session. Student, teacher and other accounts remain subject to the current permission checks.")}</p><p className={styles.entryState}>{loginHref ? t("Core 登录链接已配置；角色工作区仍需授权验证。", "Core sign-in link is configured; role workspaces still require authorization verification.") : t("Core 登录尚未接通；本候选不会显示为已开放。", "Core sign-in is not connected; this candidate does not mark the service as open.")}</p>{loginHref ? <a className={styles.entryButton} href={loginHref} referrerPolicy="no-referrer" data-nova-hall-login>{t("进入启明堂", "Enter Nova Hall")}</a> : <button className={styles.entryButton} type="button" disabled data-testid="nova-hall-login-disabled">{t("入口待接通", "Access not connected")}</button>}</div></article>
          <article className={styles.productCard} id="askwise" data-testid="askwise-product"><div className={styles.productMark}><BrainCircuit size={27} aria-hidden="true" /><span>{t("智能学习与反思系统", "INTELLIGENT LEARNING & REFLECTION")}</span></div><div><p className={styles.eyebrow}>ASKWISE</p><h3>{t("问思", "ASKWISE")}</h3><p>{t("理解、练习、反馈与复盘，帮助学生建立自己的学习节奏。", "Understand, practise, receive feedback and reflect to build a steady learning rhythm.")}</p><ol className={styles.learningSteps}>{learningSteps.map(step => <li key={step[1]} data-testid="learning-step">{copy(step)}</li>)}</ol><p className={styles.entryState}>{t("ASKWISE 独立认证入口尚未接通；不创建第二套账户或绕过 Core 权限。", "ASKWISE’s authenticated application entry is not connected; no second account system or Core permission bypass is added.")}</p><button className={styles.entryButton} type="button" disabled data-testid="askwise-entry-disabled">{t("问思入口待接通", "ASKWISE access not connected")}</button></div></article>
        </div>
      </div></section>

      <section className={`${styles.section} ${styles.consultationSection}`} id="consultation" aria-labelledby="consultation-title"><div className={`${styles.container} ${styles.consultationGrid}`}><div><p className={styles.eyebrow}>{t("专业教育顾问", "EDUCATION ADVISERS")}</p><h2 id="consultation-title">{t("一起梳理下一步。", "Let’s clarify the next step.")}</h2><p>{t("可先准备学生阶段、目标地区与想了解的问题，再与教育顾问确认服务范围。", "Prepare the learner’s stage, target destinations and questions, then confirm the service scope with an education adviser.")}</p><p className={styles.consultationBoundary}><ShieldCheck aria-hidden="true" size={22} />{t("当前组件只生成本地咨询准备清单，不提交预约、不读取评估答案，也不创建客户或学生记录。", "This component prepares a local consultation checklist. It does not submit a booking, read assessment answers or create client or student records.")}</p><Button asChild className={styles.primaryButton}><Link href={`/${locale}/consultation/education`} data-testid="education-adviser-enquiry">{t("联系教育顾问", "Continue to education enquiry")}</Link></Button></div><EducationConsultation locale={locale} /></div></section>
    </main>
    <SiteFooter locale={locale} appearance="v3" consultationPath="/education#consultation" />
  </div>;
}
