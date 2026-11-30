import Image from "next/image";
import { AboutTrustSections, ContactSections } from "./about-trust";
import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { AdmissionsContent, AdmissionsShortcut, ApplicationIntake, FamilyHub } from "./customer-center";
import { compassItems } from "@/lib/family-demo";
import { HealthCompassEntry } from "./health-compass-entry";
import { healthPreviewEnabled } from "@/lib/health-compass-gate";
import { PatternMedallion } from "./pattern-medallion";
import { SiteEcosystemContent } from "./site-ecosystem-content";
import chromeStyles from "./site-chrome-v3.module.css";
import { HealthLocaleLink, HealthPartnerSectionLink } from "./health-locale-link";
import { localizedHref } from "@/lib/locale-navigation";
import { WEALTH_ORIGIN } from "@/lib/wealth-routing";

export const pageIds = [
  "compass",
  "lighthouse",
  "services",
  "insights",
  "oriental",
  "about",
  "contact",
  "family-center",
  "admissions",
  "application",
] as const;

export type PageId = "home" | (typeof pageIds)[number];
export type Locale = "zh" | "en";

const routeLabels = {
  health: ["健康", "Health"],
  home: ["首页", "Home"],
  education: ["教育", "Education"],
  identity: ["身份", "Identity"],
  wealth: ["财富", "Wealth"],
  compass: ["凤启罗盘", "Compass"],
  lighthouse: ["成长灯塔", "Growth Lighthouse"],
  services: ["专业服务", "Services"],
  insights: ["资讯洞察", "Insights"],
  oriental: ["凤启东方", "Phoenix Oriental"],
  about: ["关于我们", "About Us"],
  contact: ["联系我们", "Contact Us"],
  "family-center": ["凤启家序", "Family OS"],
  admissions: ["升学申请", "Admissions"],
  application: ["申请登记", "Application intake"],
} as const;

export const routeMetadata = {
  compass: { zh: "凤启罗盘", en: "Phoenix Compass" },
  lighthouse: { zh: "成长灯塔", en: "Growth Lighthouse" },
  services: { zh: "专业服务", en: "Professional Services" },
  insights: { zh: "凤启洞察", en: "Phoenix Insights" },
  oriental: { zh: "凤启东方", en: "Phoenix Oriental" },
  about: { zh: "关于凤启", en: "About Phoenix Nova" },
  contact: { zh: "联系我们", en: "Contact Phoenix Nova" },
  "family-center": { zh: "凤启家序", en: "Family OS" },
  admissions: { zh: "本科、硕士与博士升学申请", en: "Undergraduate, Master’s & Doctoral Admissions" },
  application: { zh: "升学申请登记预览", en: "Admissions Intake Preview" },
} as const;

const digitalWorldUrl = "https://fengqi-research-institute.yvettfang.chatgpt.site";

const primaryNavigation = [
  { id: "home", kind: "internal", page: "home" },
  { id: "education", kind: "internal", page: "education" },
  { id: "identity", kind: "internal", page: "identity" },
  { id: "wealth", kind: "anchor", hash: "wealth" },
  { id: "health", kind: "internal", page: "health" },
  { id: "about", kind: "internal", page: "about" },
  { id: "insights", kind: "internal", page: "insights" },
] as const;

const journeyData = [
  {
    no: "01",
    zh: "下一代成长",
    en: "Next Generation",
    zhDescription: "从学习方式、课程体系到升学与职业方向，陪孩子形成可持续的成长路径。",
    enDescription: "From learning and curricula to admissions and future direction, build a path that can keep evolving.",
    zhDetail: "DSE、A-Level、IB、国际学校、大学规划、ASKWISE、面试与职业方向",
    enDetail: "DSE, A-Level, IB, international schools, university planning, ASKWISE, interviews and career direction",
  },
  {
    no: "02",
    zh: "来港启程",
    en: "Hong Kong Pathway",
    zhDescription: "把身份路径、家庭落地与长期居住节点放在同一张行动地图上。",
    enDescription: "Bring identity pathways, family landing and long-term residence milestones into one action map.",
    zhDetail: "高才、优才、企业家、专才、受养人、续签、永居与落地协作",
    enDetail: "Talent, entrepreneur, professional and dependant pathways, renewal, residence and landing coordination",
  },
  {
    no: "03",
    zh: "家庭保障",
    en: "Family Protection",
    zhDescription: "从真实家庭情境出发，统筹健康支持、风险保障与关键文件。",
    enDescription: "Coordinate health support, protection needs and essential records around the family's real situation.",
    zhDetail: "医疗协作、危疾与长期保障、理赔资料与医生预约",
    enDetail: "Healthcare coordination, critical and long-term protection, claims records and appointments",
  },
  {
    no: "04",
    zh: "企业发展",
    en: "Business Growth",
    zhDescription: "让来港发展、企业运营与家庭安排不再彼此割裂。",
    enDescription: "Connect Hong Kong business development, operations and family arrangements as one coherent journey.",
    zhDetail: "公司设立、银行协调、周年事项、审计税务、雇员福利与企业文件",
    enDetail: "Company setup, banking coordination, annual matters, audit and tax, employee benefits and records",
  },
  {
    no: "05",
    zh: "全球规划",
    en: "Global Planning",
    zhDescription: "围绕家庭目标，协调身份、教育、医疗与迁居选择。",
    enDescription: "Coordinate identity, education, healthcare and relocation choices around the family's goals.",
    zhDetail: "香港、大湾区与全球生活路径的综合规划",
    enDetail: "Integrated planning across Hong Kong, the Greater Bay Area and global living pathways",
  },
  {
    no: "06",
    zh: "家族传承",
    en: "Family Legacy",
    zhDescription: "把财富保护、家庭共识与代际安排放进长期视野。",
    enDescription: "Place wealth protection, family alignment and intergenerational arrangements in a long-term view.",
    zhDetail: "财富保护、家族治理、代际安排与家办协同",
    enDetail: "Wealth protection, family governance, intergenerational planning and family-office coordination",
  },
] as const;

const insightData = [
  {
    zhTag: "家庭与未来",
    enTag: "Family & Future",
    zhTitle: "选择很多，为什么家庭仍然缺少方向？",
    enTitle: "Why do families still lack direction when options keep multiplying?",
    zhBody: "从真实家庭问题出发，理解教育、身份与长期成长之间的关系。",
    enBody: "Understand how education, identity and long-term growth connect through real family questions.",
  },
  {
    zhTag: "香港与选择",
    enTag: "Hong Kong & Choice",
    zhTitle: "香港不是单一目的地，而是一组家庭选择。",
    enTitle: "Hong Kong is not one destination, but a set of family choices.",
    zhBody: "把政策信息放回家庭目标、时间与执行条件中重新理解。",
    enBody: "Read policy information in the context of family goals, timing and real execution conditions.",
  },
  {
    zhTag: "连载小说",
    enTag: "Serial Fiction",
    zhTitle: "《维港之上》：用故事写尽现实没有说完的部分。",
    enTitle: "Above Victoria Harbour: the truths reality leaves unfinished, told through fiction.",
    zhBody: "关于关系、信任、家庭与财富选择的叙事入口；归入凤启洞察，不进入服务导航。",
    enBody: "A narrative lens on relationships, trust, family and wealth choices—part of Insights, never the service navigation.",
  },
  {
    zhTag: "AI 与家庭成长",
    enTag: "AI & Family Growth",
    zhTitle: "AI 可以提高效率，但方向仍需要人的判断。",
    enTitle: "AI can improve efficiency; direction still needs human judgement.",
    zhBody: "记录 Phoenix Nova™ 如何把知识、数据与顾问温度连接成长期系统。",
    enBody: "How Phoenix Nova™ connects knowledge, data and human care into a system built for continuity.",
  },
] as const;

function pick(locale: Locale, zh: string, en: string) {
  return locale === "zh" ? zh : en;
}

type SitePage = PageId | "health" | "health/family" | "identity" | "education" | "wealth";

function hrefFor(locale: Locale, page: SitePage) {
  return localizedHref(locale, page === "home" ? "" : `/${page}`);
}

function navigationHref(locale: Locale, item: (typeof primaryNavigation)[number]) {
  return item.id === "wealth" ? `${WEALTH_ORIGIN}/${locale}` : hrefFor(locale, item.page);
}

function navigationLabel(locale: Locale, item: (typeof primaryNavigation)[number]) {
  return routeLabels[item.id][locale === "zh" ? 0 : 1];
}

function navigationIsActive(page: SitePage, item: (typeof primaryNavigation)[number]) {
  return (page === "wealth" && item.id === "wealth") || ((page === "identity" || page === "education") && item.id === page) || (item.kind === "internal" && (page === item.page || (item.page === "health" && page === "health/family")));
}

function Arrow() {
  return <span aria-hidden="true">↗</span>;
}

function SectionIntro({
  index,
  eyebrow,
  title,
  body,
  inverse = false,
}: {
  index: string;
  eyebrow: string;
  title: string;
  body?: string;
  inverse?: boolean;
}) {
  return (
    <header className={`section-intro ${inverse ? "section-intro--inverse" : ""}`}>
      <div className="section-intro__meta"><span>{index}</span><i /><span>{eyebrow}</span></div>
      <h2>{title}</h2>
      {body ? <p>{body}</p> : null}
    </header>
  );
}

export function SiteHeader({ locale, page, inverse = false, appearance = "v3", localePath, localeHref: explicitLocaleHref, mainOrigin, localized = false, partnersHref = "#partners", brandLocale }: { locale: Locale; page: SitePage; inverse?: boolean; appearance?: "classic" | "v3"; localePath?: string; localeHref?: string; mainOrigin?: string; localized?: boolean; partnersHref?: string; brandLocale?: Locale }) {
  const otherLocale: Locale = locale === "zh" ? "en" : "zh";
  const navHref = (item: (typeof primaryNavigation)[number]) => {
    if (mainOrigin) return item.id === "wealth" ? `/${locale}` : `${mainOrigin}${hrefFor(locale, item.page)}`;
    return appearance === "v3" && (item.id === "identity" || item.id === "education") ? hrefFor(locale, item.id) : navigationHref(locale, item);
  };
  const localeHref = explicitLocaleHref ?? (localePath !== undefined ? `/${otherLocale}${localePath}` : hrefFor(otherLocale, page));
  const portalHref = `${mainOrigin ?? ""}/${locale}/account`;
  return (
    <header className={`site-header ${inverse ? "site-header--inverse" : ""}${appearance === "v3" ? ` ${chromeStyles.header}` : ""}`}>
      <div className="site-header__inner shell">
        <BrandMark
          compact
          inverse={inverse && appearance === "classic"}
          href={`${mainOrigin ?? ""}/${locale}`}
          label={pick(locale, localized || brandLocale === "zh" ? "凤启环球首页" : "Phoenix Nova 首页", "Phoenix Nova home")}
        />
        <nav className="desktop-nav" aria-label={pick(locale, "主导航", "Primary navigation")}>
          {primaryNavigation.map((item) => (
            <Link className={navigationIsActive(page, item) ? "is-active" : ""} aria-current={navigationIsActive(page, item) ? "page" : undefined} href={navHref(item)} key={item.id}>
              {navigationLabel(locale, item)}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          {localized ? <HealthLocaleLink className="locale-switch" href={localeHref} label={pick(locale, "切换至英文", "Switch to Chinese")}>
            {locale === "zh" ? "EN" : "中文"}
          </HealthLocaleLink> : <Link className="locale-switch" href={localeHref} aria-label={pick(locale, "切换至英文", "Switch to Chinese")}>
            {locale === "zh" ? "EN" : "中文"}
          </Link>}
          <Link className="portal-link" href={portalHref}>
            {routeLabels["family-center"][locale === "zh" ? 0 : 1]} <Arrow />
          </Link>
          {localized && <a className={chromeStyles.partnerLink} href={partnersHref}>{pick(locale, "合作伙伴", "Partners")}</a>}
          <details className="mobile-menu">
            <summary aria-label={pick(locale, "打开导航", "Open navigation")}><span /><span /></summary>
            <nav aria-label={pick(locale, "移动端导航", "Mobile navigation")}>
              {primaryNavigation.map((item, index) => (
                <Link className={navigationIsActive(page, item) ? "is-active" : ""} aria-current={navigationIsActive(page, item) ? "page" : undefined} href={navHref(item)} key={item.id}>
                  <span>{String(index + 1).padStart(2, "0")}</span>{navigationLabel(locale, item)}
                </Link>
              ))}
              <Link href={portalHref}>
                <span>08</span>{routeLabels["family-center"][locale === "zh" ? 0 : 1]}
              </Link>
              {localized && <HealthPartnerSectionLink href={partnersHref}><span>09</span>{pick(locale, "合作伙伴工作台 · 受控预览", "Partner workspace · Controlled preview")}</HealthPartnerSectionLink>}
              {localized ? <HealthLocaleLink className="mobile-locale" href={localeHref}>{locale === "zh" ? "English" : "中文"}</HealthLocaleLink> : <Link className="mobile-locale" href={localeHref}>{locale === "zh" ? "English" : "中文"}</Link>}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ locale, appearance = "v3", consultationPath = "/identity#consultation", localized = false, brandLocale, compact = false, mainOrigin, localeHref }: { locale: Locale; appearance?: "classic" | "v3"; consultationPath?: string; localized?: boolean; brandLocale?: Locale; compact?: boolean; mainOrigin?: string; localeHref?: string }) {
  if (appearance === "v3") return <footer className={`site-footer ${chromeStyles.footer}`}><SiteEcosystemContent locale={locale} consultationPath={consultationPath} localized={localized} brandLocale={brandLocale} compact={compact} mainOrigin={mainOrigin} localeHref={localeHref} /></footer>;
  return (
    <footer className="site-footer">
      <div className="shell site-footer__top">
        <div className="site-footer__brand">
          <BrandMark href={`/${locale}`} label={pick(locale, brandLocale === "zh" ? "凤启环球首页" : "Phoenix Nova 首页", "Phoenix Nova home")} />
          <p>For Every Beginning.</p>
          <span>{pick(locale, "每一次启程，都值得更好的未来。", "Every beginning deserves a better future.")}</span>
        </div>
        <nav aria-label={pick(locale, "页脚导航", "Footer navigation")}>
          {primaryNavigation.map((item) => (
            <Link href={navigationHref(locale, item)} key={item.id}>{navigationLabel(locale, item)}</Link>
          ))}
        </nav>
        <div className="site-footer__company">
          <small>{pick(locale, "公司主体", "Company")}</small>
          <strong>{pick(locale, "凤启环球信息科技（深圳）有限公司", "Phoenix Nova™")}</strong>
          <p>{pick(locale, "公开信息仅用于方向理解，不构成录取、身份、医疗、法律或收益保证。", "Public information supports understanding only and is not a guarantee of admission, immigration, medical, legal or financial outcomes.")}</p>
        </div>
      </div>
      <div className="shell site-footer__bottom">
        <span>© 2026 Phoenix Nova™</span>
        <nav aria-label={pick(locale, "网站法律信息", "Website legal information")} style={{ display: "flex", flexWrap: "wrap", gap: "12px 20px" }}>
          <Link href={`/${locale}/privacy`}>{pick(locale, "隐私政策", "Privacy Policy")}</Link>
          <Link href={`/${locale}/terms`}>{pick(locale, "服务条款", "Terms of Service")}</Link>
        </nav>
        <span>Phoenix Nova website V5 · Private Review</span>
      </div>
    </footer>
  );
}

function HomePage({ locale }: { locale: Locale }) {
  const heroPortals = [
    ["01", "找到方向", "Find direction", "Phoenix Compass™", "compass"],
    ["02", "形成蓝图", "Shape a blueprint", "Growth Lighthouse", "lighthouse"],
    ["03", "协同支持", "Coordinate support", "Professional Services", "services"],
    ["04", "长期同行", "Grow with continuity", "Family OS", "family-center"],
  ] as const;
  const journey = [
    ["01", "看见当下", "See the present", "Phoenix Compass™", "compass"],
    ["02", "理解选择", "Understand choices", "Growth Insight", "insights"],
    ["03", "形成蓝图", "Shape the blueprint", "Growth Blueprint", "lighthouse"],
    ["04", "长期同行", "Grow with continuity", "Family OS", "family-center"],
  ] as const;

  return (
    <>
      <section className="gateway-hero">
        <SiteHeader locale={locale} page="home" inverse />
        <div className="gateway-hero__main shell">
          <div className="gateway-hero__identity">
            <p className="candidate-tag">V5 CANDIDATE · PRIVATE REVIEW</p>
            <p className="eyebrow">Phoenix Nova™ · Global Family Growth Platform</p>
            <h1>{pick(locale, "一个入口，\n走进凤启世界。", "One gateway.\nEvery Phoenix Nova world.")}</h1>
            <p className="gateway-hero__lead">{pick(locale,
              "Phoenix Nova™ 把家庭成长罗盘、行动蓝图、专业服务、凤启家序与品牌内容汇聚在同一个门户，让每一次启程都有清晰入口。",
              "Phoenix Nova™ brings the family compass, action blueprint, professional support, Family OS and brand worlds into one clear portal for every beginning."
            )}</p>
            <div className="gateway-hero__actions">
              <Link className="button button--gold" href={hrefFor(locale, "admissions")}>{pick(locale, "了解升学申请", "Explore admissions")} <Arrow /></Link>
              <Link className="text-action" href={hrefFor(locale, "family-center")}>{pick(locale, "进入凤启家序预览", "Preview Family OS")} <Arrow /></Link>
            </div>
          </div>
          <div className="gateway-hero__visual" aria-label={pick(locale, "Phoenix Nova 官方凤凰罗盘", "Phoenix Nova official phoenix compass")}>
            <span className="gateway-hero__coordinate gateway-hero__coordinate--top">22.3193° N · 114.1694° E</span>
            <PatternMedallion variant="master" size="hero" />
            <div className="gateway-hero__mark"><Image src="/brand/official/v3/phoenix-nova-symbol-transparent.png" alt="" width={632} height={784} priority unoptimized /></div>
            <span className="gateway-hero__coordinate gateway-hero__coordinate--bottom">DIRECTION · GROWTH · CONTINUITY</span>
          </div>
        </div>
        <div className="gateway-hero__dock-frame">
          <nav className="gateway-hero__dock shell" aria-label={pick(locale, "首页快捷入口", "Homepage quick links")}>
            {heroPortals.map(([no, zh, en, product, destination]) => (
              <Link href={hrefFor(locale, destination)} key={no}>
                <span>{no}</span>
                <div><strong>{pick(locale, zh, en)}</strong><small>{product}</small></div>
                <Arrow />
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <HealthCompassEntry locale={locale} />
      <div className="shell" style={{ padding: "24px 0" }}><Link className="center-text-link" href={`/${locale}/health`}>{pick(locale, "Health｜了解全球健康与国际医疗协调服务", "Health | Explore global health and medical coordination")} <Arrow /></Link></div>
      <AdmissionsShortcut locale={locale} />
      <section className="portal-directory" id="portal-directory">
        <div className="shell portal-directory__heading">
          <SectionIntro
            index="01"
            eyebrow="Phoenix Nova Portal"
            title={pick(locale, "从这里，进入每一个凤启世界。", "Enter every Phoenix Nova world from here.")}
            body={pick(locale, "按家庭当下的问题、长期成长阶段或内容兴趣，选择最接近你的入口。", "Choose the doorway closest to your family's question, growth stage or curiosity.")}
          />
          <Link className="portal-directory__about" href={hrefFor(locale, "about")}>
            <span>{pick(locale, "了解平台全貌", "See the whole platform")}</span><Arrow />
          </Link>
        </div>

        <div className="shell portal-directory__grid">
          <Link className="portal-tile portal-tile--compass" href={hrefFor(locale, "compass")}>
            <Image src="/images/phoenix-compass-hero.png" alt="" fill sizes="(max-width: 980px) 100vw, 58vw" unoptimized />
            <span className="portal-tile__shade" />
            <span className="portal-tile__number">01 / DIRECTION</span>
            <div className="portal-tile__content">
              <small>Phoenix Compass™</small>
              <h2>{pick(locale, "凤启罗盘", "Phoenix Compass")}</h2>
              <p>{pick(locale, "从教育、身份、财富与健康四个方向，梳理当前问题。", "Explore your questions through Education, Identity, Wealth and Health.")}</p>
              <strong>{pick(locale, "进入罗盘", "Enter Compass")} <Arrow /></strong>
            </div>
          </Link>

          <Link className="portal-tile portal-tile--lighthouse portal-tile--light" href={hrefFor(locale, "lighthouse")}>
            <span className="portal-tile__number">02 / BLUEPRINT</span>
            <div className="portal-tile__content">
              <small>Growth Blueprint</small>
              <h2>{pick(locale, "成长灯塔", "Growth Lighthouse")}</h2>
              <p>{pick(locale, "把判断整理成能讨论、能排序、能行动的成长蓝图。", "Turn insight into a blueprint a family can discuss, sequence and act on.")}</p>
              <strong>{pick(locale, "查看蓝图路径", "Explore the blueprint")} <Arrow /></strong>
            </div>
          </Link>

          <Link className="portal-tile portal-tile--family portal-tile--navy" href={hrefFor(locale, "family-center")}>
            <span className="portal-tile__number">03 / CONTINUITY</span>
            <div className="portal-tile__content">
              <small>Family OS</small>
              <h2>{pick(locale, "凤启家序", "Family OS")}</h2>
              <p>{pick(locale, "管理证件节点、申请进度、学业报告与后续服务。", "Keep document milestones, applications, learning reports and services together.")}</p>
              <strong>{pick(locale, "预览凤启家序", "Preview Family OS")} <Arrow /></strong>
            </div>
          </Link>

          <Link className="portal-tile portal-tile--services portal-tile--light" href={hrefFor(locale, "services")}>
            <span className="portal-tile__number">04 / EXPERTISE</span>
            <div className="portal-tile__content">
              <small>Professional Services</small>
              <h2>{pick(locale, "专业服务", "Professional Services")}</h2>
              <p>{pick(locale, "六段家庭旅程，由五种专业能力协同支持。", "Six family journeys supported by five connected capabilities.")}</p>
              <strong>{pick(locale, "查看服务旅程", "View the journeys")} <Arrow /></strong>
            </div>
          </Link>

          <Link className="portal-tile portal-tile--insights portal-tile--ink" href={hrefFor(locale, "insights")}>
            <span className="portal-tile__number">05 / EDITORIAL</span>
            <div className="portal-tile__content">
              <small>Phoenix Insights</small>
              <h2>{pick(locale, "凤启洞察", "Phoenix Insights")}</h2>
              <p>{pick(locale, "阅读家庭、香港、AI 与《维港之上》。", "Read perspectives on family, Hong Kong, AI and Above Victoria Harbour.")}</p>
              <strong>{pick(locale, "进入洞察", "Enter Insights")} <Arrow /></strong>
            </div>
          </Link>

          <Link className="portal-tile portal-tile--oriental portal-tile--sand" href={hrefFor(locale, "oriental")}>
            <span className="portal-tile__number">06 / CULTURE</span>
            <div className="portal-tile__content">
              <small>Phoenix Oriental</small>
              <h2>{pick(locale, "凤启东方", "Phoenix Oriental")}</h2>
              <p>{pick(locale, "走入相对独立的东方文化衍生世界。", "Step into a distinct world of contemporary Eastern culture.")}</p>
              <strong>{pick(locale, "走近东方", "Approach the East")} <Arrow /></strong>
            </div>
          </Link>

          <a className="portal-tile portal-tile--digital" href={digitalWorldUrl} rel="noreferrer" target="_blank">
            <Image
              src="/images/fengqi-digital-immortals.png"
              alt={pick(locale, "数字凤启仙兽图：鹤潼引路、凤凰执中、九大仙灵共栖山海", "Phoenix Nova Digital World: the guide, phoenix and nine immortal guardians")}
              fill
              sizes="100vw"
              unoptimized
            />
            <span className="portal-tile__shade" />
            <span className="portal-tile__number">07 / PHOENIX NOVA DIGITAL WORLD</span>
            <div className="portal-tile__content">
              <small>{pick(locale, "仙兽图 · 东方启境", "Immortal Guardians · Eastern Realm")}</small>
              <h2>{pick(locale, "数字凤启", "Digital World")}</h2>
              <p>{pick(locale, "鹤潼引路，凤凰执中，九大仙灵各守其境。", "The guide leads, the phoenix holds the centre, and nine immortal guardians keep their realms.")}</p>
              <strong>{pick(locale, "进入仙兽图", "Enter the digital world")} <Arrow /></strong>
            </div>
          </a>
        </div>
      </section>

      <section className="system-map-section">
        <div className="shell system-map__heading">
          <SectionIntro
            index="02"
            eyebrow="One connected journey"
            inverse
            title={pick(locale, "门户各有入口，\n家庭成长始终沿着一条主线。", "Many doorways.\nOne connected family journey.")}
            body={pick(locale, "从看见当下到形成蓝图，再把重要结果带入凤启家序持续更新。", "See the present, shape a blueprint, then carry what matters into the Family OS for continuity.")}
          />
        </div>
        <ol className="shell system-map__rail">
          {journey.map(([number, zh, en, product, destination]) => (
            <li key={number}>
              <Link href={hrefFor(locale, destination)}>
                <span>{number}</span>
                <div><h3>{pick(locale, zh, en)}</h3><p>{product}</p></div>
                <Arrow />
              </Link>
            </li>
          ))}
        </ol>
        <div className="shell system-map__lower">
          <div className="system-map__journeys">
            <span>Six family journeys</span>
            <div>{journeyData.map((item) => <Link href={hrefFor(locale, "services")} key={item.no}><small>{item.no}</small>{pick(locale, item.zh, item.en)}</Link>)}</div>
          </div>
          <div className="system-map__continuity">
            <p>{pick(locale, "需要时进入专业支持，重要结果持续回到凤启家序。", "Professional support when needed; lasting outcomes return to the Family OS.")}</p>
            <Link className="button button--gold" href={hrefFor(locale, "family-center")}>{pick(locale, "查看凤启家序", "View Family OS")} <Arrow /></Link>
          </div>
        </div>
      </section>

      <section className="final-section">
        <div className="final-section__orbit" aria-hidden="true"><PatternMedallion variant="master" size="hero" /></div>
        <div className="shell final-section__content">
          <p>For Every Beginning.</p>
          <h2>{pick(locale, "选择最接近当下的入口，\n开始下一段旅程。", "Choose the doorway closest to now.\nBegin the next journey.")}</h2>
          <div className="final-section__actions">
            <Link className="button button--gold" href={hrefFor(locale, "compass")}>{pick(locale, "开始 Phoenix Compass™", "Begin Phoenix Compass™")} <Arrow /></Link>
            <a className="text-action" href={digitalWorldUrl} rel="noreferrer" target="_blank">{pick(locale, "进入数字凤启", "Enter Digital World")} <Arrow /></a>
          </div>
        </div>
      </section>
    </>
  );
}

function PageHero({ locale, page, eyebrow, title, lead, image }: { locale: Locale; page: PageId; eyebrow: string; title: string; lead: string; image?: "compass" | "oriental" }) {
  const inverse = image === "oriental";
  return (
    <section className={`page-hero ${inverse ? "page-hero--inverse" : ""} ${image ? `page-hero--${image}` : ""}`}>
      <SiteHeader locale={locale} page={page} inverse={inverse} />
      {image ? <div className="page-hero__image" aria-hidden="true"><Image src={image === "compass" ? "/images/phoenix-compass-hero.png" : "/images/phoenix-departure-hero.png"} alt="" fill sizes="100vw" priority unoptimized /></div> : null}
      <div className="shell page-hero__content">
        <p className="candidate-tag">V5 CANDIDATE</p>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{lead}</p>
      </div>
    </section>
  );
}

function CompassPage({ locale }: { locale: Locale }) {
  const healthEnabled = healthPreviewEnabled();
  return (
    <>
      <PageHero locale={locale} page="compass" eyebrow="Phoenix Compass™" image="compass" title={pick(locale, "先理解家庭，\n再判断方向。", "Understand the family.\nThen find direction.")} lead={pick(locale, "不是一次性答案，而是把问题放进真实家庭情境中重新看清。", "Not a one-off answer, but a clearer view of the question inside the family's real context.")} />
      <section className="editorial-section">
        <div className="shell editorial-heading"><SectionIntro index="01" eyebrow="Four compasses · One center" title={pick(locale, "四个方向，一个持续跟进的中心。", "Four perspectives. One place to follow through.")} body={pick(locale,"每类罗盘保留独立的专业判断，后续资料与服务规划在同一个凤启家序管理。","Each compass keeps its professional scope; subsequent records and services are planned within the same Family OS.")} /></div>
        <div className="shell compass-list">
          {compassItems.map((item, index) => (
            <article id={item.id} key={item.id}>
              <div className="compass-list__visual"><PatternMedallion variant={item.id} size="card" /></div>
              <span>0{index+1}</span><div><small>{item.en}</small><h2>{pick(locale, item.zh, item.en)}</h2><p>{pick(locale, item.description[0], item.description[1])}</p><div className="compass-entry-actions">{item.id === "health" && <Link className="center-text-link" href={`/${locale}/health`}>{pick(locale,"了解全球健康服务","Explore Global Health Services")} <Arrow /></Link>}<span className="center-pill">{item.id==="health"?pick(locale,healthEnabled?"健康安排 · 候选体验":"健康安排体验 · 尚未开放",healthEnabled?"Health arrangements · candidate":"Health arrangements preview · not open"):pick(locale,"正式测评入口待接通","Live assessment entry not connected")}</span>{item.id==="health"&&healthEnabled?<Link className="center-text-link" prefetch={false} data-testid="health-entry" href={`/${locale}/compass/health`}>{pick(locale,"进入健康罗盘候选体验","Try Health Compass")} <Arrow /></Link>:<Link className="center-text-link" href={hrefFor(locale,item.id==="education"?"admissions":"family-center")}>{pick(locale,item.id==="education"?"已有升学目标？查看申请登记":"查看凤启家序预览",item.id==="education"?"Have an admissions goal? View intake":"Preview Family OS")} <Arrow /></Link>}</div></div>
              <em>{pick(locale,"后续关联：","Planned destination: ")}{pick(locale,item.next[0],item.next[1])}<br/>{pick(locale,"测评结果尚未同步","Assessment results are not synced")}</em>
            </article>
          ))}
        </div>
      </section>
      <div className="shell compass-integration-note">{pick(locale,"四罗盘介绍与导航已统一，健康安排问卷已纳入受控候选体验。真实测评接驳、结果回传与账户关联尚未完成验收。身份筛选不代表获批，财富与健康内容不替代相应专业判断。","The four compass descriptions and navigation are unified, with the health-arrangements questionnaire included as a controlled candidate. Live assessment integration, result handoff and account linking are not accepted yet. Identity screening is not approval; wealth and health information does not replace professional judgement.")}</div>
      <AdmissionsShortcut locale={locale} />
      <section className="quiet-cta"><div className="shell"><p>Knowledge First.</p><h2>{pick(locale, "先得到一张清晰的成长快照。", "Begin with a clear growth snapshot.")}</h2><Link className="button button--navy" href={hrefFor(locale, "lighthouse")}>{pick(locale, "继续了解成长蓝图", "Continue to the Growth Blueprint")} <Arrow /></Link></div></section>
    </>
  );
}

function LighthousePage({ locale }: { locale: Locale }) {
  const steps = [
    ["01", "Growth Snapshot", "看见优势、约束与当前方向", "See strengths, constraints and the current direction"],
    ["02", "Pathway Fit", "理解路径与家庭条件是否匹配", "Understand whether a pathway fits the family's conditions"],
    ["03", "Action Blueprint", "把判断转化为有先后顺序的行动", "Turn judgement into sequenced action"],
    ["04", "Family Continuity", "把结果带入 Family OS 持续更新", "Carry the result into Family OS for continued updates"],
  ] as const;
  return (
    <>
      <PageHero locale={locale} page="lighthouse" eyebrow="Growth Blueprint" title={pick(locale, "方向被看见以后，\n下一步必须能够行动。", "Once direction is visible,\nthe next step must become actionable.")} lead={pick(locale, "成长灯塔承接 Compass 的判断，把分散信息整理成家庭可以理解、讨论与执行的行动蓝图。", "The Growth Lighthouse carries Compass insight forward, turning scattered information into a blueprint a family can understand, discuss and act on.")} />
      <section className="blueprint-section"><div className="shell blueprint-layout">
        <div className="blueprint-copy"><SectionIntro index="01" eyebrow="From insight to action" title={pick(locale, "一份报告的价值，\n在于改变下一步。", "A report matters only when it changes the next step.")} body={pick(locale, "V5 用“灯塔”表达方向与行动之间的连接，不新增产品线；正式产品仍是 Growth Blueprint。", "V5 uses the lighthouse as the narrative bridge between direction and action. It does not create a new product; the product remains Growth Blueprint.")} /></div>
        <ol className="blueprint-steps">{steps.map(([no,en,zhBody,enBody]) => <li key={no}><span>{no}</span><div><strong>{en}</strong><p>{pick(locale, zhBody, enBody)}</p></div></li>)}</ol>
      </div></section>
      <section className="dark-cta"><div className="shell"><p>Family OS</p><h2>{pick(locale, "蓝图不是终点，而是长期成长的第一版。", "The blueprint is not the end. It is the first version of a family's long-term growth map.")}</h2><Link className="button button--gold" href={hrefFor(locale, "family-center")}>{pick(locale, "进入凤启家序预览", "Preview the Family OS")} <Arrow /></Link></div></section>
    </>
  );
}

function ServicesPage({ locale }: { locale: Locale }) {
  return (
    <>
      <PageHero locale={locale} page="services" eyebrow="Professional Services" title={pick(locale, "从家庭旅程出发，\n让专业能力协同工作。", "Start with the family journey.\nLet expertise work together.")} lead={pick(locale, "V5 将“旅程”与“能力”分开表达：前台看见家庭正在经历什么，后台由教育、身份、财富、健康与全球生活能力共同支持。", "V5 separates journeys from capabilities: families see what they are living through, while Education, Identity, Wealth, Health and Global Living work together behind the experience.")} />
      <AdmissionsShortcut locale={locale} />
      <section className="services-section"><div className="shell services-list">
        {journeyData.map((item) => <article key={item.no}><span>{item.no}</span><div><small>{item.en}</small><h2>{pick(locale, item.zh, item.en)}</h2><p>{pick(locale, item.zhDescription, item.enDescription)}</p></div><em>{pick(locale, item.zhDetail, item.enDetail)}</em></article>)}
      </div></section>
      <section className="capabilities-section"><div className="shell capabilities-layout"><SectionIntro index="02" eyebrow="Shared capabilities" title={pick(locale, "五种能力，支持六段旅程。", "Five capabilities supporting six journeys.")} /><div>{["Education", "Identity", "Wealth", "Health", "Global Living"].map((item,index)=><span key={item}><b>0{index+1}</b>{item}</span>)}</div></div></section>
    </>
  );
}

function InsightsPage({ locale }: { locale: Locale }) {
  return (
    <>
      <PageHero locale={locale} page="insights" eyebrow="Phoenix Insights" title={pick(locale, "在行动之前，\n先把世界看清一点。", "Before acting,\nsee the world a little more clearly.")} lead={pick(locale, "凤启洞察以故事、真实问题与专业判断，连接家庭正在面对的变化。", "Phoenix Insights connects change to family life through stories, real questions and professional judgement.")} />
      <section className="insights-section"><div className="shell insight-grid">{insightData.map((item,index)=><article className={index===2?"is-featured":""} key={item.zhTag}><span>0{index+1} / {pick(locale,item.zhTag,item.enTag)}</span><h2>{pick(locale,item.zhTitle,item.enTitle)}</h2><p>{pick(locale,item.zhBody,item.enBody)}</p><em>{pick(locale,"内容栏目 · 候选占位","Editorial stream · Candidate placeholder")}</em></article>)}</div></section>
      <section className="editorial-note"><div className="shell"><strong>{pick(locale, "《维港之上》的位置已确定", "Above Victoria Harbour now has a defined place")}</strong><p>{pick(locale, "它属于“凤启洞察”的连载内容，不进入首页主产品链，也不直接变成财富服务广告；在相关章节后，以自然的知识延伸连接专业洞察。", "It belongs to the Insights editorial world—not the homepage product path and not a direct wealth-services advertisement. Relevant chapters can lead naturally into deeper professional insight.")}</p></div></section>
    </>
  );
}

function OrientalPage({ locale }: { locale: Locale }) {
  const collections = [["01","初羽","Beginning Feather"],["02","凤起","Phoenix Rising"],["03","山海","Mountains & Seas"],["04","锦羽","Brocade Feather"]] as const;
  return (
    <>
      <PageHero locale={locale} page="oriental" eyebrow="Phoenix Oriental" image="oriental" title={pick(locale, "东方，不只被看见。\n也可以被佩戴、触摸与珍藏。", "The East is not only seen.\nIt can be worn, touched and treasured.")} lead={pick(locale, "凤启东方是相对独立的文化衍生世界。它与 Phoenix Nova™ 相连，但不与教育、身份或家庭服务混写。", "Phoenix Oriental is a distinct world of contemporary cultural objects. It connects to Phoenix Nova™, but never mixes with education, identity or family services.")} />
      <section className="oriental-section"><div className="shell oriental-layout"><SectionIntro index="01" eyebrow="Contemporary Eastern objects" title={pick(locale, "把传统的精神，\n转译成今天愿意使用的作品。", "Translate enduring spirit\ninto objects people choose today.")} body={pick(locale, "本页只建立主站入口与世界观。完整作品、预约与非遗叙事，将在独立凤启东方网站展开。", "This page establishes only the main-site doorway and worldview. The complete collections, reservations and heritage narratives belong on the independent Phoenix Oriental site.")} /><div className="collection-index">{collections.map(([no,zh,en])=><div key={no}><span>{no}</span><h3>{pick(locale,zh,en)}</h3><p>{pick(locale,en,zh)}</p></div>)}</div></div></section>
    </>
  );
}

function AboutPage({ locale }: { locale: Locale }) {
  const wealthHref = `${WEALTH_ORIGIN}/${locale}`;
  const principles = [
    ["Knowledge First.", "先理解，再行动。", "Understand before acting.", "先厘清适用条件、资料来源和潜在风险，再讨论规划方向。", "Check eligibility, sources and potential risks before discussing a course of action."],
    ["AI for efficiency.", "让科技处理复杂，让人保留温度。", "Use technology to simplify complexity, with people at the centre.", "探索用数字工具整理知识、分析资料和协作。重要决策仍需要专业判断与人的参与。", "We explore digital tools for research, analysis and collaboration. Important decisions still require professional judgment and human involvement."],
    ["Continuity by design.", "让每一次服务，成为长期成长的一部分。", "Make each engagement part of long-term growth.", "把阶段性规划、重要节点和后续服务联系起来，持续关注家庭的长期目标。", "Connect plans, milestones and follow-up as the family’s needs evolve."],
  ] as const;
  return <>
    <PageHero locale={locale} page="about" eyebrow="ABOUT PHOENIX NOVA™ · GLOBAL FAMILY GROWTH PLATFORM" title={pick(locale, "以家庭为中心，连接更广阔的未来。", "Built Around Families. Connected to the World.")} lead={pick(locale, "凤启环球以家庭长期成长为核心，围绕教育、身份、健康与财富，帮助家庭理解复杂的选择，制定适合自身目标的规划，并协调相关专业服务。每一次启程，都值得更好的未来。", "Phoenix Nova is a global family growth platform. Across education, residency, health and wealth, we help families understand complex choices, make plans around their goals and coordinate professional support through different stages of life. For Every Beginning.")} />
    <AboutTrustSections locale={locale} wealthHref={wealthHref} principles={
      <section className="principles-section"><div className="shell">
        <SectionIntro index="03" eyebrow="WHY PHOENIX NOVA" title={pick(locale, "长期主义，需要一套不同的工作原则。", "Long-term thinking calls for a different way of working.")} />
        <div className="principles-grid">{principles.map(([title, cn, en, bodyCN, bodyEN]) => <article key={title}><h3>{title}</h3><p><strong>{pick(locale, cn, en)}</strong></p><p>{pick(locale, bodyCN, bodyEN)}</p></article>)}</div>
      </div></section>
    } />
  </>;
}

function ContactPage({ locale }: { locale: Locale }) {
  return <>
    <PageHero locale={locale} page="contact" eyebrow="CONTACT PHOENIX NOVA™" title={pick(locale, "每一次连接，\n都是新的开始。", "Every connection\nbegins a new chapter.")} lead={pick(locale, "无论是家庭规划、升学咨询还是专业合作，欢迎与凤启环球联系。", "For family planning, education enquiries or professional collaboration, we welcome your message.")} />
    <ContactSections locale={locale} wealthHref={`${WEALTH_ORIGIN}/${locale}`} />
  </>;
}

function FamilyCenterPage({ locale }: { locale: Locale }) {
  return (
    <div className="center-page"><SiteHeader locale={locale} page="family-center"/><FamilyHub locale={locale}/></div>
  );
}

export function V5Site({ locale, page }: { locale: Locale; page: PageId }) {
  const content = page === "home" ? <HomePage locale={locale} />
    : page === "compass" ? <CompassPage locale={locale} />
    : page === "lighthouse" ? <LighthousePage locale={locale} />
    : page === "services" ? <ServicesPage locale={locale} />
    : page === "insights" ? <InsightsPage locale={locale} />
    : page === "oriental" ? <OrientalPage locale={locale} />
    : page === "about" ? <AboutPage locale={locale} />
    : page === "contact" ? <ContactPage locale={locale} />
    : page === "admissions" ? <div className="center-page"><SiteHeader locale={locale} page={page}/><AdmissionsContent locale={locale}/></div>
    : page === "application" ? <div className="center-page"><SiteHeader locale={locale} page={page}/><ApplicationIntake locale={locale}/></div>
    : <FamilyCenterPage locale={locale} />;

  return <main lang={locale === "zh" ? "zh-Hans" : "en"}>{content}<SiteFooter locale={locale} /></main>;
}
