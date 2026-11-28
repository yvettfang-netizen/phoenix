import Link from "next/link";
import type { Locale } from "./v5-site";
import { EducationStagePricing } from "./education-stage-pricing";
import styles from "./education-landing.module.css";

export function EducationServiceDetail({ locale, section }: { locale: Locale; section: string }) {
  const t = (cn: string, en: string) => locale === "zh" ? cn : en;
  const consultation = `/${locale}/education#consultation`;
  if (section === "hk-admissions") return <div className={`${styles.page} ${styles.stageDetailPricing}`} data-testid="hk-admissions-service">
    <h2>{t("香港幼儿园及中小学入学申请", "Hong Kong kindergarten and school admissions")}</h2><EducationStagePricing locale={locale} section="kindergarten" />
    <h2>{t("本科多元升学套餐", "Undergraduate pathways")}</h2><EducationStagePricing locale={locale} section="hong-kong-universities" />
    <h2>{t("硕士升学与风险共担", "Master’s admissions & refund protection")}</h2><EducationStagePricing locale={locale} section="postgraduate" />
    <h2>{t("博士及高阶学术规划", "Doctoral and advanced academic planning")}</h2><EducationStagePricing locale={locale} section="doctoral" />
    <section className={styles.gaokaoReference}><div><h3>{t("名校定制服务", "Bespoke selective admissions")}</h3><p>{t("本科及硕士共享高端定制，资格预审后制定书面方案。", "Shared bespoke undergraduate and master’s admissions, subject to eligibility and a written proposal.")}</p><Link href={`/${locale}/education/signature`}>{t("查看名校定制详情", "Explore bespoke admissions")} ↗</Link></div><div className={styles.gaokaoReferencePrice}><strong>{t("¥100,000起", "From RMB 100,000")}</strong></div></section>
  </div>;
  if (section === "overseas-admissions") return <div className={`${styles.page} ${styles.stageDetailPricing}`} data-testid="overseas-admissions-service"><h2>{t("四大升学目的地", "Four education destinations")}</h2><div className={styles.gaokaoChoices}>{[
    ["美国","United States","高中、本科及研究生升学规划","High school, undergraduate and postgraduate planning"],
    ["英国","United Kingdom","寄宿中学、A-Level、本科及硕士升学","Boarding schools, A-Level, undergraduate and master’s planning"],
    ["澳大利亚","Australia","高中、大学及研究生升学规划","High school, university and postgraduate planning"],
    ["加拿大","Canada","高中、大学及教育衔接规划","High school, university and education transitions"],
  ].map(([cn,en,cnBody,enBody])=><article key={en} className={styles.gaokaoPlan}><h3>{t(cn,en)}</h3><p>{t(cnBody,enBody)}</p><Link href={consultation}>{t("咨询升学方案","Discuss admissions options")} ↗</Link></article>)}</div><section data-testid="canada-school-partners"><h2>{t("加拿大合作高中", "Canadian high school partnerships")}</h2><p>{t("合作高中介绍将按实际确认的学校资料、课程、入学条件及合作范围发布。目前具体院校名单及合作项目待核实，暂不展示未经确认的学校名称或合作资质。", "Partner school profiles will be published using confirmed institutional information, curricula, admissions requirements and partnership scope. Specific school names and arrangements await verification.")}</p><Link href={consultation}>{t("了解加拿大高中升学规划", "Discuss Canadian high school pathways")} ↗</Link></section></div>;
  if (section === "academic-support") return <div className={`${styles.page} ${styles.stageDetailPricing}`} data-testid="academic-support-service"><h2>{t("年度学术成长计划", "Academic Development Plans")}</h2><div className={styles.academicPackageGrid}>{[
    {id:"100",cn:"学术启航",en:"Academic Launch",lessons:100,price:"98,000",years:1},
    {id:"200",cn:"学术菁英",en:"Academic Elite",lessons:200,price:"198,000",years:1},
    {id:"480",cn:"学术领航",en:"Academic Leadership",lessons:480,price:"398,000",years:2},
  ].map(plan=><article key={plan.id} data-testid={`academic-package-${plan.id}`} className={`${styles.gaokaoPlan} ${plan.id==="200"?styles.gaokaoRecommended:""}`}><p className={styles.gaokaoLabel}>ACADEMIC {plan.id}</p><h3>{t(plan.cn,plan.en)}</h3><strong>{t(`${plan.lessons}节`,`${plan.lessons} lessons`)}</strong><p>{t(plan.years===1?"一年学习周期":"两年学习周期",plan.years===1?"One-year study period":"Two-year study period")}</p><p className={styles.pricingPrice}>{t(`¥${plan.price}`,`RMB ${plan.price}`)}</p>{plan.id === "200" && <ul className={styles.pricingFeatures} data-testid="academic-200-ielts"><li>{t("含80节雅思一对一辅导（一年学习周期内）", "Includes 80 one-to-one IELTS lessons within the one-year study period")}</li><li>{t("另120节个性化学术提升与课程辅导，共200节。", "120 further personalised academic development and tutoring lessons, 200 lessons in total.")}</li></ul>}{plan.id === "480" && <ul className={styles.pricingFeatures} data-testid="academic-480-ielts"><li>{t("含200节雅思一对一辅导（两年学习周期内）", "Includes 200 one-to-one IELTS lessons within the two-year study period")}</li><li>{t("另280节个性化学术提升与课程辅导，共480节。", "280 further personalised academic development and tutoring lessons, 480 lessons in total.")}</li></ul>}<Link className={styles.pricingAction} href={consultation}>{t("了解课程方案","Discuss the learning plan")} ↗</Link></article>)}</div><p>{t("服务围绕学生实际学习需求、专业导师及个性化学习规划安排。每节时长、授课形式、导师配置、课时有效期、请假及退款规则在书面合同中明确；不承诺提分或考试结果。", "Services are planned around learning needs, tutors and an individual learning plan. Lesson duration, format, tutor allocation, validity, cancellations and refunds are defined in writing; no grade or examination result is guaranteed.")}</p><Link href={`/${locale}/education#academy`}>{t("了解启明堂课程与导师", "Explore Qiming Hall courses and tutors")} ↗</Link></div>;
  if (section === "research-collaboration") return <div className={`${styles.page} ${styles.stageDetailPricing}`} data-testid="research-collaboration-service"><h2>{t("从知识学习，走向真实的学术研究。", "From knowledge to authentic academic research.")}</h2><div className={styles.gaokaoChoices}>{[
    ["教授全程亲自指导","Direct professor guidance throughout","由已确认参与项目的教授承担约定研究指导职责。","A confirmed participating professor personally provides the agreed research supervision."],
    ["真实科研合作","Authentic research collaboration","围绕真实问题开展研究设计、文献研读与研究实践。","Study authentic research questions through literature review, design and research practice."],
    ["1V1定制化科研","One-to-one tailored research","根据学生背景、研究兴趣与能力匹配课题及指导方案。","Match topics and supervision to each learner’s background, interests and abilities."],
    ["研究过程与成果","Research process and outcomes","记录真实参与与贡献，形成研究过程记录及适合的学术表达。","Document actual participation and contribution, research progress and suitable academic communication."],
  ].map(([cn,en,cnBody,enBody])=><article key={en} className={styles.gaokaoPlan}><h3>{t(cn,en)}</h3><p>{t(cnBody,enBody)}</p></article>)}</div><p>{t("具体教授、课题、指导频次、时间及费用须在合作与资格核实后书面确认。不提供论文代写、挂名署名或虚假研究经历；不保证论文发表、推荐信或录取。", "Professor, topic, frequency, duration and fees require verification and a written agreement. No ghostwriting, honorary authorship or fabricated experience; publication, recommendation letters and admission are not guaranteed.")}</p><Link href={consultation}>{t("咨询1V1科研方案", "Discuss an individual research plan")} ↗</Link></div>;
  return null;
}
