import Link from "next/link";
import type { Locale } from "@/components/v5-site";
import styles from "./education-service-pricing.module.css";

type Package = { name: readonly [string, string]; price: string; scope: readonly [string, string]; note?: readonly [string, string] };
const packages: Record<string, { title: readonly [string, string]; rows: readonly Package[]; note: readonly [string, string] }> = {
  postgraduate: {
    title: ["硕士申请服务套餐", "Master’s admissions packages"],
    rows: [
      { name: ["A 启航", "A Launch"], price: "¥19,800", scope: ["最多 4 所院校、8 个专业申请项目。", "Up to 4 institutions and 8 programme applications."], note: ["符合书面退款条件且未获合同约定录取：扣除 ¥8,000，退还 ¥11,800。", "If written refund terms apply and no contract-agreed admission is obtained, ¥8,000 is retained and ¥11,800 refunded."] },
      { name: ["B 优才 · 重点推荐", "B Premium · Recommended"], price: "¥39,800", scope: ["最多 6 所院校、12 个专业申请项目。", "Up to 6 institutions and 12 programme applications."], note: ["符合书面退款条件且未获合同约定录取：扣除 ¥3,000，退还 ¥36,800。", "If written refund terms apply and no contract-agreed admission is obtained, ¥3,000 is retained and ¥36,800 refunded."] },
      { name: ["C 菁英", "C Elite"], price: "¥80,000", scope: ["适用于高竞争力院校；申请范围依书面约定。", "For highly competitive institutions; application scope is agreed in writing."], note: ["符合合同条件时，硕士服务费全额退还。", "Full master’s service-fee refund when written contract terms are met."] },
      { name: ["D 名校定制", "D Bespoke Selective"], price: "¥100,000 起", scope: ["须先核实资格；具体申请范围与报价以书面约定为准。", "Eligibility is checked first; application scope and quotation are agreed in writing."], note: ["符合合同条件时，硕士服务费全额退还。", "Full master’s service-fee refund when written contract terms are met."] },
    ],
    note: ["退款只适用于签约前明确的目标院校、申请周期、录取认定及合同条件；不构成录取保证。院校申请费等第三方费用另计。", "Refunds apply only under written terms agreed before signing, including target institutions, application cycle and admission definitions. This is not an admissions guarantee. University application and other third-party fees are separate."],
  },
  undergraduate: {
    title: ["本科升学服务套餐", "Undergraduate admissions packages"],
    rows: [
      { name: ["A 香港启航", "A Hong Kong Launch"], price: "¥19,800", scope: ["香港 4 所院校。", "4 Hong Kong institutions."] },
      { name: ["B 双轨升学", "B Dual Pathways"], price: "¥39,800", scope: ["香港 4 所院校 + 内地综合评价招生 2 所。", "4 Hong Kong institutions + 2 mainland comprehensive-evaluation institutions."] },
      { name: ["C 港澳菁英 · 重点推荐", "C Hong Kong–Macao Elite · Recommended"], price: "¥49,800", scope: ["香港 4 所 + 澳门 4 所 + 内地综合评价招生 2 所。", "4 Hong Kong + 4 Macao + 2 mainland comprehensive-evaluation institutions."] },
      { name: ["国际申请组合", "International admissions package"], price: "¥69,800", scope: ["香港 4 所、澳门 4 所；英国／美国／澳大利亚任选两国，每国 4 所；不含内地综合评价招生。", "4 Hong Kong and 4 Macao institutions, plus 4 each in any two of the UK, US and Australia; excludes mainland comprehensive evaluation."] },
      { name: ["名校定制", "Bespoke selective admissions"], price: "¥100,000 起", scope: ["资格预审后就特殊招生路径或复杂背景提供书面方案。", "A written proposal for eligible alternative admissions routes or complex backgrounds after screening."] },
    ],
    note: ["申请资格、专业数量及合同范围须逐校核实；定制服务不保证录取，本科退款条件以另行书面约定为准。第三方费用另计。", "Check eligibility and programme quotas with each institution. Bespoke services do not guarantee admission; undergraduate refund terms require a separate written agreement. Third-party fees are separate."],
  },
  kindergarten: {
    title: ["幼儿园入学服务", "Kindergarten admissions service"],
    rows: [{ name: ["入学规划服务", "Admissions planning service"], price: "¥19,800 起", scope: ["按一名学生及一个约定入学周期评估；其他方案评估后书面报价。", "For one student and one agreed admissions cycle; other packages are quoted in writing after assessment."] }],
    note: ["学校类别、年龄、年级、服务范围与申请周期以书面方案和合同确认为准。报名、测评、留位及学费等第三方费用另计。幼儿园录取由学校决定，本服务不保证录取。", "Confirm school category, age, entry year, service scope and cycle in writing. School application, assessment, deposit and tuition fees are separate. Schools make admissions decisions; admission is not guaranteed."],
  },
  "primary-schools": {
    title: ["小学入学与插班服务", "Primary admissions and transfer service"],
    rows: [{ name: ["入学规划服务", "Admissions planning service"], price: "¥19,800 起", scope: ["按一名学生及一个约定入学周期评估；其他方案评估后书面报价。", "For one student and one agreed admissions cycle; other packages are quoted in writing after assessment."] }],
    note: ["官津派位遵循教育局规则；直资、私立、国际学校及插班按学校各自办法办理。报名及校方测评等第三方费用另计，不承诺派位或录取。", "Government and aided allocation follows Education Bureau rules. DSS, private, international and transfer applications follow each school’s process. Application and school assessment fees are separate; placement or admission is not guaranteed."],
  },
  "secondary-schools": {
    title: ["中学入学与插班服务", "Secondary admissions and transfer service"],
    rows: [{ name: ["入学规划服务", "Admissions planning service"], price: "¥19,800 起", scope: ["按一名学生及一个约定入学周期评估；其他方案评估后书面报价。", "For one student and one agreed admissions cycle; other packages are quoted in writing after assessment."] }],
    note: ["派位按教育局适用机制办理；直资、私立、国际学校及插班按学校各自办法办理。课程、年级及学位须逐校核实，不承诺派位或录取。", "Placement follows applicable Education Bureau procedures; DSS, private, international and transfer applications follow each school’s process. Verify curricula, entry year and vacancies individually. No placement or admission is guaranteed."],
  },
  academic: {
    title: ["副学士／高级文凭本科衔接培养", "Associate degree / higher diploma degree pathways"],
    rows: [
      { name: ["本科启航班", "Undergraduate Launch"], price: "¥138,000", scope: ["150 节 / 一年：100 节学术辅导 + 50 节 IELTS 一对一；含一年 GPA 管理及书面约定范围内的本科衔接申请。", "150 lessons / 1 year: 100 academic tutoring + 50 one-to-one IELTS lessons; includes one year of GPA support and degree-pathway applications within the written scope."] },
      { name: ["本科菁英班", "Undergraduate Elite"], price: "¥258,000", scope: ["300 节 / 两年：220 节学术辅导 + 80 节 IELTS 一对一；目标及入学资格须经首次评估。", "300 lessons / 2 years: 220 academic tutoring + 80 one-to-one IELTS lessons; targets and eligibility are assessed first." ] },
      { name: ["香港八大冲刺班", "Hong Kong UGC University Preparation"], price: "¥398,000", scope: ["500 节 / 两年：300 节学术辅导 + 200 节 IELTS 一对一；先评估适用资格，再书面确定申请目标。", "500 lessons / 2 years: 300 academic tutoring + 200 one-to-one IELTS lessons; assess eligibility and agree application targets in writing first."] },
    ],
    note: ["GPA、IELTS 与分数段仅为培养目标或产品客群参考，不是院校录取门槛。课时长度、导师、有效期、交付及退款按合同核定；不承诺成绩或录取。", "GPA, IELTS and score bands are learning targets or audience guidance, not institutional admission thresholds. Lesson length, tutors, validity, delivery and refunds are set by contract; grades and admission are not guaranteed."],
  },
  signature: {
    title: ["名校定制与复杂背景申请", "Bespoke selective admissions"],
    rows: [{ name: ["本科及硕士共用名校定制", "Shared undergraduate and master’s bespoke admissions"], price: "¥100,000 起", scope: ["须先核实资格，再制定个案书面方案；只使用院校官方认可的申请途径。", "Verify eligibility, then prepare a tailored written proposal using only institution-recognised application routes."] }],
    note: ["本科退款条件另行书面约定；硕士退款只按签约前明确的合同条件执行。第三方费用另计，不提供保录承诺。", "Undergraduate refund terms require a separate written agreement. Master’s refunds follow conditions agreed before signing. Third-party costs are separate; no admission is guaranteed."],
  },
  doctoral: {
    title: ["博士 PhD／DBA 专项规划", "PhD / DBA specialist planning"],
    rows: [{ name: ["评估后个案方案", "Written proposal after assessment"], price: "评估后书面报价", scope: ["根据研究方向、申请类型与约定交付核实适用范围。", "Confirm scope based on research area, application type and agreed deliverables."] }],
    note: ["具体教授、研究课题及合作须逐项确认；不代写论文、不挂名，不保证发表、推荐信或录取。", "Professor, topic and collaboration require individual confirmation. No ghostwriting or honorary authorship; publication, references and admission are not guaranteed."],
  },
  "application-fees": {
    title: ["申请窗口与前期评估", "Application planning and assessment"],
    rows: [
      { name: ["Education Compass 初步快照", "Education Compass snapshot"], price: "免费", scope: ["仅在现有获准预览开关开启时提供。", "Available only when the existing approved preview flag is enabled."] },
      { name: ["教育成长探索 Discovery", "Education Growth Discovery"], price: "¥39.9", scope: ["独立数字服务费，不抵扣后续申请服务费。", "A separate digital service fee; it is not credited to later admissions services."] },
      { name: ["专业升学评估 Review", "Professional Admissions Review"], price: "¥980", scope: ["由授权顾问交付；交付后 7 天内签约符合条件的申请服务，可计入后续服务费。", "Delivered by an authorised adviser; may be credited to an eligible admissions service signed within 7 days of delivery."] },
    ],
    note: ["以上不是强制逐项购买。本页只作收费说明，不提供下单或支付。", "These are not mandatory sequential purchases. This page explains fees and does not offer checkout or payment."],
  },
};

const related: Record<string, readonly { href: string; text: readonly [string, string] }[]> = {
  postgraduate: [
    { href: "application-fees", text: ["查看申请窗口收费与规则", "View application-window fees and terms"] },
    { href: "signature", text: ["查看名校定制服务", "View bespoke admissions"] },
    { href: "doctoral", text: ["查看博士 PhD／DBA 服务", "View PhD / DBA services"] },
  ],
  undergraduate: [
    { href: "application-fees", text: ["查看申请窗口收费与规则", "View application-window fees and terms"] },
    { href: "signature", text: ["查看名校定制服务", "View bespoke admissions"] },
  ],
  academic: [{ href: "application-fees", text: ["查看申请窗口收费与规则", "View application-window fees and terms"] }],
};

export function EducationServicePricing({ locale, section }: { locale: Locale; section: string }) {
  const data = packages[section];
  if (!data) return null;
  const zh = locale === "zh";
  const copy = (pair: readonly [string, string]) => pair[zh ? 0 : 1];
  return <section className={styles.pricing} id="education-approved-packages" data-testid={`education-pricing-${section}`}>
    <header><p className={styles.eyebrow}>{zh ? "服务套餐与参考收费" : "SERVICE PACKAGES & INDICATIVE FEES"}</p><h2>{copy(data.title)}</h2><p>{zh ? "以下为既有已确认的公开参考收费。费用说明页不提供在线下单、支付或自动合同报价。" : "These are existing approved indicative fees. This information page does not offer checkout, payment or automated quotations."}</p></header>
    <div className={styles.grid}>{data.rows.map((item, index) => <article className={styles.card} key={`${item.name[0]}-${index}`}><h3>{copy(item.name)}</h3><p className={styles.price}>{item.price}</p><p>{copy(item.scope)}</p>{item.note && <p className={styles.packageNote}>{copy(item.note)}</p>}</article>)}</div>
    <p className={styles.disclaimer}>{copy(data.note)}</p>
    {related[section]?.map(link => <p className={styles.more} key={link.href}><Link href={`/${locale}/education/${link.href}`}>{copy(link.text)}</Link></p>)}
  </section>;
}
