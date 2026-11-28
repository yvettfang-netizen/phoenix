import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader, SiteFooter } from "@/components/v5-site";
import { EDUCATION_STAGE_DESCRIPTORS, UGC_FUNDED_INSTITUTIONS } from "@/lib/education-knowledge";
import { educationAlternates, safeJsonLd, EDUCATION_PROPOSED_ORIGIN } from "@/lib/education-publication";
import { educationUniversityProfiles } from "@/lib/education-university-profiles";
import styles from "@/components/education-knowledge.module.css";
import { EducationStagePricing } from "@/components/education-stage-pricing";
import { EducationServiceDetail } from "@/components/education-service-detail";

type Props = { params: Promise<{ locale: string; section: string }> };
const preparation: Record<string, readonly [string, string][]> = {
  kindergarten: [["先确认孩子的目标入学学年和年龄，再查阅该学年的幼稚园申请安排。K1、K2、K3 的学位和申请方式须分别向学校确认。", "Start with the intended school year and the child's age. Confirm K1, K2 and K3 places and application arrangements separately with the school."], ["参加幼稚园教育计划、办学性质、半日或全日安排是不同信息。比较学费时应同时核对学年、服务时段及另收费项目。", "Scheme participation, institution status and half-day or whole-day provision are separate facts. Compare the school year, session and additional charges alongside tuition."], ["准备学校要求的申请资料和面试问题清单；本公开入口不接收儿童证件或完整家庭资料。", "Prepare the documents and interview questions requested by the school. This public entry does not receive children's identity or complete family records."]],
  "primary-schools": [["先区分小一入学与其他年级插班，再核实学校类别和适用的申请渠道。不要把直资、私立或国际学校申请当作统一派位。", "Distinguish Primary One entry from transfer admission, then verify the school category and applicable route. Do not assume DSS, private or international applications use central allocation."], ["校网、授课语言、课程、费用和升中衔接应分别比较。学校性质本身不能代表课程体系或学生适合程度。", "Compare school net, instructional language, curriculum, fees and secondary transition separately. School status alone does not determine curriculum or learner fit."], ["向官方核实当年自行分配、统一派位及目标学校的时间安排。跨境家庭应先核实学生的入学资格。", "Check current-year discretionary places, central allocation and school-specific dates with official sources. Cross-border families should verify eligibility first."]],
  "secondary-schools": [["先明确中一入学或插班阶段，再比较 DSE、IB、A-Level 或 AP 等实际课程。不能从学校名称推断开设全部课程。", "Identify Secondary One entry or transfer stage before comparing actual DSE, IB, A-Level or AP provision. A school's name does not establish all curriculum offerings."], ["IB 的 PYP、MYP、DP、CP 以及 IGCSE、AS、A2 是需逐项核实的课程或阶段，不能相互替代。", "IB PYP, MYP, DP and CP, and IGCSE, AS and A2 require individual verification; they are not interchangeable."], ["Banding 相关概念应结合官方派位制度理解，不作为凤启自行生成的学校排名。比较选科、语言与大学申请要求时须使用当前资料。", "Understand banding within the official allocation framework, rather than treating it as a Phoenix school ranking. Use current sources when comparing subjects, languages and university requirements."]],
  "hong-kong-universities": [["香港高等教育不止八所教资会资助大学。资助类别、院校身份及个别课程认可应分别核实。", "Hong Kong higher education extends beyond eight UGC-funded universities. Verify funding category, institutional status and individual programme recognition separately."], ["申请前先区分本科、授课型研究生与研究型学位，再核实具体申请人类别、资格、学科与英语要求。", "Distinguish undergraduate, taught postgraduate and research degrees before checking applicant category, qualification, subject and English requirements."], ["以下仅为经官方名录核对的院校入口。学院、专业、学费及招生日期尚未完成逐字段审核，不构成完整院校档案。", "The entries below are checked against an official directory. Faculty, programme, tuition and deadline facts still require field-level review; these are not complete university profiles."]],
  subdegrees: [["副学士、高级文凭、本科高年级入学与 Top-up Degree 是不同概念；应分别核实颁授机构、资格及课程内容。", "Associate degrees, higher diplomas, senior-year admission and top-up degrees are different concepts. Verify awarding institution, qualification and curriculum separately."], ["衔接安排不是自动录取。需查阅目标院校及具体专业的学分、学术背景、语言和申请条件。", "Progression does not mean automatic admission. Check the target institution and programme for credits, academic background, language and application conditions."], ["比较学制、费用和衔接目标时，记录官方来源及申请学年；本候选暂不展示未核实的衔接项目。", "Record official sources and intake year when comparing duration, fees and progression destinations. This candidate does not display unverified articulation programmes."]],
  postgraduate: [["授课型硕士、研究型硕士及博士的学习安排与申请材料不同，应以具体项目的官方要求为准。", "Taught master's, research master's and doctoral degrees differ in study arrangements and application materials. Use the specific programme's official requirements."], ["学术背景、语言、费用、学制和截止日期须按项目及入学季分别核实。未公布 GPA 要求时，不自行生成分数线。", "Verify academic background, language, fees, duration and deadlines by programme and intake. Do not invent a GPA threshold when none is published."], ["招生日期必须标明所属申请季。已截止或未核实的项目不能显示为当前开放。", "Dates must identify the application cycle. Closed or unverified programmes must not appear open."]],
  global: [["从学生实际修读的课程和目标学位出发，再查阅目标大学认可的申请资格。", "Start with the student's actual curriculum and target degree, then check qualifications accepted by the destination university."], ["IB、A-Level、AP 与 DSE 不应与单一国家绝对绑定。是否接受及附加科目要求以目标大学当年的规定为准。", "Do not bind IB, A-Level, AP or DSE exclusively to one country. Acceptance and additional subject requirements depend on the university's current rules."], ["比较路径时同时考虑课程选择、语言准备、申请周期及家庭长期安排。国家展示不代表合作关系或录取保证。", "Compare curriculum, language preparation, application cycle and longer-term family arrangements. Destination coverage does not imply partnerships or admission guarantees."]],
  academy: [["凤启学苑｜启明堂提供课程及导师服务方向介绍；Education Compass 负责需求识别，ASKWISE 是独立学习支持产品。", "Phoenix Academy | Qiming Hall introduces course and tutor services. Education Compass identifies planning needs, while ASKWISE is a separate learning-support product."], ["课程、导师、排期及费用须正式确认。本候选不伪造课程可预约状态或学员、导师登录。", "Courses, tutors, schedules and fees require confirmation. This candidate does not simulate bookable availability or student and tutor sign-in."], ["学习记录未来须关联既有获授权成员及学生身份。未建立安全交接前，不在此收集作业、成绩单或创建独立学生档案。", "Future learning records must reference existing authorised member and student identities. Until secure handoff exists, this entry does not collect homework or transcripts or create separate learner profiles."]],
};
const servicePages: Record<string, { names: { zh: string; en: string }; descriptions: { zh: string; en: string } }> = {
  "hk-admissions": { names: { zh: "香港升学规划", en: "Hong Kong Admissions Planning" }, descriptions: { zh: "按教育阶段了解专业申请服务与收费方案。", en: "Explore professional admissions services and fees by education stage." } },
  "overseas-admissions": { names: { zh: "海外升学规划", en: "Overseas Admissions Planning" }, descriptions: { zh: "美国、英国、澳大利亚、加拿大升学规划。", en: "Education planning for the United States, United Kingdom, Australia and Canada." } },
  "academic-support": { names: { zh: "学术提升与课程辅导", en: "Academic Development & Tutoring" }, descriptions: { zh: "以专业导师和个性化学习计划支持持续学术成长。", en: "Sustained academic development through professional tutors and personalised learning plans." } },
  "research-collaboration": { names: { zh: "国际科研合作计划", en: "International Research Collaboration" }, descriptions: { zh: "真实科研、教授亲自指导、1V1定制化研究。", en: "Authentic research, direct professor guidance and individual research projects." } },
  signature: { names: { zh: "名校定制服务", en: "Bespoke selective admissions" }, descriptions: { zh: "本科与硕士共享高端定制，资格预审、一人一策。", en: "Shared bespoke undergraduate and master’s admissions, subject to eligibility." } },
  doctoral: { names: { zh: "博士及高阶学术规划", en: "Doctoral and advanced academic planning" }, descriptions: { zh: "PhD、DBA、研究方向及学术发展规划。", en: "PhD, DBA, research interests and academic development." } },
  "application-fees": { names: { zh: "申请窗口与收费规则", en: "Application journey and service fees" }, descriptions: { zh: "了解免费初评、数字化探索、专业顾问评估及正式申请收费。", en: "Understand free assessment, digital discovery, adviser review and admissions fees." } },
};
function servicePageFor(section: string) { return Object.hasOwn(servicePages, section) ? servicePages[section] : undefined; }
function stageFor(section: string) { return EDUCATION_STAGE_DESCRIPTORS.find(stage => stage.routes.en.endsWith(`/${section}`)); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, section } = await params;
  if (locale !== "zh" && locale !== "en") return {};
  const stage = stageFor(section) ?? servicePageFor(section); if (!stage) return {};
  return { title: stage.names[locale], description: stage.descriptions[locale], alternates: educationAlternates(locale, section), robots: { index: false, follow: false } };
}
export default async function EducationSection({ params }: Props) {
  const { locale, section } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  const stage = stageFor(section) ?? servicePageFor(section); if (!stage || (!Object.hasOwn(preparation, section) && !servicePageFor(section))) notFound();
  const zh = locale === "zh"; const t = (cn: string, en: string) => zh ? cn : en;
  const url = educationAlternates(locale, section).canonical;
  const graph = { "@context": "https://schema.org", "@graph": [
    { "@type": "Organization", "@id": `${EDUCATION_PROPOSED_ORIGIN}/#phoenix-nova`, name: "Phoenix Nova™" },
    { "@type": "WebPage", "@id": `${url}#page`, url, name: stage.names[locale], inLanguage: zh ? "zh-Hans" : "en", publisher: { "@id": `${EDUCATION_PROPOSED_ORIGIN}/#phoenix-nova` } },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: t("凤启教育", "Phoenix Education"), item: educationAlternates(locale).canonical }, { "@type": "ListItem", position: 2, name: stage.names[locale], item: url }] }
  ] };
  return <div className={styles.page} lang={zh ? "zh-Hans" : "en"}><SiteHeader locale={locale} page="education" appearance="v3" /><main className={styles.wrap}>
    <nav aria-label={t("面包屑", "Breadcrumb")}><Link href={`/${locale}/education`}>{t("凤启教育", "Phoenix Education")}</Link> / {stage.names[locale]}</nav>
    <header><p>{t("教育信息中心 · 候选预览", "Education information centre · Candidate preview")}</p><h1>{stage.names[locale]}</h1><p>{stage.descriptions[locale]}</p></header>
    {["signature", "application-fees"].includes(section) && <EducationStagePricing locale={locale} section={section} />}
    <EducationServiceDetail locale={locale} section={section} />
    {["kindergarten", "primary-schools", "secondary-schools"].includes(section) && <section>
      <h2>{t("了解专业升学服务", "Explore professional admissions services")}</h2>
      <Link href={`/${locale}/education/hk-admissions#education-package-primary`}>{t("查看幼儿园及中小学入学套餐", "View kindergarten and school admissions packages")} ↗</Link>
    </section>}
    {["hong-kong-universities", "postgraduate", "subdegrees", "doctoral"].includes(section) && <section>
      <h2>{t("了解专业升学服务", "Explore professional admissions services")}</h2>
      <Link href={`/${locale}/education/hk-admissions`}>{t("进入香港升学规划", "Explore Hong Kong admissions planning")} ↗</Link>
    </section>}
    {section === "global" && <section><Link href={`/${locale}/education/overseas-admissions`}>{t("了解海外升学服务", "Explore overseas admissions services")} ↗</Link></section>}
    {section === "doctoral" && <section><h2>{t("博士及研究方向", "Doctoral and research pathways")}</h2><p>{t("博士及 DBA 的申请资格、研究方向与导师要求须按院校及项目核实。", "Verify doctoral and DBA eligibility, research interests and supervision requirements by institution and programme.")}</p></section>}
    {Object.hasOwn(preparation, section) && <section><h2>{t("先了解路径，再核实适用条件。", "Understand the pathway, then verify the conditions.")}</h2>{preparation[section].map((pair, i) => <article key={i}><h3>{t(`规划准备 0${i + 1}`, `Planning step 0${i + 1}`)}</h3><p>{pair[zh ? 0 : 1]}</p></article>)}</section>}
    {section === "hong-kong-universities" && <section><h2>{t("八所教资会资助大学 · 官方入口", "Eight UGC-funded universities · Official entries")}</h2><div className={styles.grid}>{UGC_FUNDED_INSTITUTIONS.map(university => <article key={university.entityId}><h3>{university.names[locale]}</h3><Link href={`/${locale}/education/universities/${educationUniversityProfiles.find(profile => profile.entityId === university.entityId)?.slug}`}>{t("查看独立资料页", "View university profile")} ↗</Link><p>{t("教资会资助大学；完整院校档案待审核。", "UGC-funded university; complete profile awaits review.")}</p><a href={university.officialHomepage!} rel="noopener noreferrer">{t("大学官方网站", "Official university website")} ↗</a></article>)}</div></section>}
    <section><h2>{t("官方核实与下一步", "Official verification and next steps")}</h2><p>{t("院校、课程、入学资格、费用和日期应向官方逐项确认。本页不构成录取承诺。", "Verify institutions, curricula, eligibility, fees and dates with official sources. This page does not promise admission.")}</p><ul><li><a href="https://www.edb.gov.hk/en/student-parents/sch-info/sch-search/index.html">{t("教育局学校资料及检索", "Education Bureau school information and search")}</a></li><li><a href="https://www.ugc.edu.hk/eng/ugc/site/fund_inst.html">{t("教资会资助大学名录", "UGC-funded university directory")}</a></li></ul><Link href={`/${locale}/education#education-compass`}>{t("了解教育罗盘 · 暂未开放", "Explore Education Compass · Not open yet")}</Link><p><Link href={`/${locale}/education#consultation`}>{t("独立准备教育咨询", "Prepare an education consultation independently")}</Link></p></section>
  </main><SiteFooter locale={locale} appearance="v3" consultationPath="/education#consultation" /><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }} /></div>;
}
