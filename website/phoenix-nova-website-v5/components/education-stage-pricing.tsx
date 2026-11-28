import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import type { Locale } from "./v5-site";
import styles from "./education-landing.module.css";

const Arrow = () => <ArrowUpRight aria-hidden="true" size={17} />;

export function EducationStagePricing({ locale, section }: { locale: Locale; section: string }) {
  const t = (cn: string, en: string) => locale === "zh" ? cn : en;
  const school = ["kindergarten", "primary-schools", "secondary-schools"].includes(section);
  if (!school && !["hong-kong-universities", "postgraduate", "signature", "doctoral", "application-fees"].includes(section)) return null;
  return <div className={`${styles.page} ${styles.stageDetailPricing}`} data-testid="education-stage-pricing">
    {section === "hong-kong-universities" && <>
        <section className={styles.gaokaoSection} aria-labelledby="gaokao-pricing-title" data-testid="gaokao-pricing">
          <div className={styles.gaokaoHero} id="education-package-gaokao-hk-undergraduate" data-testid="education-pricing-package">
            <div><p className={styles.gaokaoKicker}>{t("2027 本科多元升学 · 全国统一收费", "2027 undergraduate pathways · Nationwide standard fees")}</p>
              <h3 id="gaokao-pricing-title">{t("高考之后，不止一条升学路。", "More than one path after Gaokao.")}</h3>
              <p>{t("内地高考报读香港本科 · 香港启航计划 · 香港4所院校申请", "Mainland Gaokao to Hong Kong undergraduate study · Hong Kong Launch · 4 Hong Kong institutions")}</p>
              <a className={styles.gaokaoHeroAction} href={`/${locale}/education#consultation`}>{t("了解香港升学方案", "Explore Hong Kong admissions")}<Arrow /></a>
            </div>
            <div className={styles.gaokaoHeroPrice}><span>{t("人民币服务费", "Service fee in RMB")}</span><strong>{t("¥19,800", "RMB 19,800")}</strong><span>{t("起 · 4所院校", "From · 4 institutions")}</span></div>
          </div>
          <div className={styles.gaokaoChoices}>
            <article className={styles.gaokaoPlan} id="education-package-gaokao-dual" data-testid="gaokao-plan-b">
              <p className={styles.gaokaoLabel}>{t("PLAN B · 标准方案", "PLAN B · STANDARD")}</p>
              <h3>{t("双轨升学计划", "Dual Pathways")}</h3><p className={styles.pricingPrice}>{t("¥39,800", "RMB 39,800")}</p>
              <p className={styles.gaokaoCount}>{t("6所院校", "6 institutions")}</p>
              <ul className={styles.pricingFeatures}><li><Check size={16} aria-hidden="true" />{t("香港本科4所", "4 Hong Kong institutions")}</li><li><Check size={16} aria-hidden="true" />{t("内地综合评价招生2所", "2 mainland comprehensive-evaluation institutions")}</li></ul>
              <p>{t("兼顾香港与内地升学机会。", "Combine Hong Kong and mainland admissions pathways.")}</p>
              <a className={styles.pricingAction} href={`/${locale}/education#consultation`}>{t("了解双轨方案", "Explore dual pathways")}<Arrow /></a>
            </article>
            <article className={`${styles.gaokaoPlan} ${styles.gaokaoRecommended}`} id="education-package-gaokao-gba" data-testid="gaokao-plan-c">
              <p className={styles.gaokaoLabel}>{t("PLAN C · 重点推荐", "PLAN C · RECOMMENDED")}</p>
              <h3>{t("港澳菁英计划", "Hong Kong–Macao Elite")}</h3><p className={styles.pricingPrice}>{t("¥49,800", "RMB 49,800")}</p>
              <p className={styles.gaokaoCount}>{t("10所院校", "10 institutions")}</p>
              <ul className={styles.pricingFeatures}><li><Check size={16} aria-hidden="true" />{t("香港本科4所", "4 Hong Kong institutions")}</li><li><Check size={16} aria-hidden="true" />{t("澳门本科4所", "4 Macao institutions")}</li><li><Check size={16} aria-hidden="true" />{t("内地综合评价招生2所", "2 mainland comprehensive-evaluation institutions")}</li></ul>
              <p>{t("港澳与内地三轨并行。", "Three pathways across Hong Kong, Macao and mainland China.")}</p>
              <a className={styles.pricingAction} href={`/${locale}/education#consultation`}>{t("了解港澳菁英方案", "Explore the Elite plan")}<Arrow /></a>
            </article>
          </div>
          <article className={styles.gaokaoReference} id="education-package-gaokao-global" data-testid="gaokao-plan-d">
            <div><p className={styles.gaokaoLabel}>{t("本科 · 国际申请组合", "UNDERGRADUATE · INTERNATIONAL PACKAGE")}</p><h3>{t("全球菁英计划", "Global Elite")}</h3><p>{t("16所院校：香港4所、澳门4所、英国／美国／澳大利亚任选两国，每国4所；不含内地综评。", "16 institutions: 4 Hong Kong, 4 Macao, plus 4 each in any two of the UK, US and Australia; no mainland comprehensive evaluation.")}</p></div>
            <div className={styles.gaokaoReferencePrice}><span>{t("国际组合服务费", "International package fee")}</span><strong>{t("¥69,800", "RMB 69,800")}</strong></div>
          </article>
          <a className={styles.textLink} href={`/${locale}/education/signature#education-package-tailored`}>{t("本科名校定制及特殊招生路径 · ¥100,000起", "Undergraduate bespoke and alternative admissions routes · From RMB 100,000")}<Arrow /></a>
          <p className={styles.small}>{t("本科升学套餐实行全国统一服务收费，含升学定位、材料及文书指导、申请进度、面试及择校指导；按适用情况提供签证与入学指导。院校额度按学校计，具体专业数量与服务范围以书面合同为准。内地综评及各境外院校须先核对报考资格、申请时间及官方招生规则；不保证录取。", "Undergraduate packages have standard nationwide service fees and cover admissions planning, document and essay guidance, application tracking, interview and offer selection guidance, plus visa and enrolment guidance where applicable. Institution quotas are counted by institution; programme limits and deliverables are contracted in writing. Eligibility, deadlines and official admissions rules must be checked for every pathway. Admission is not guaranteed.")}</p>
          <Link prefetch={false} className={styles.textLink} href={`/${locale}/education/hong-kong-universities`}>{t("浏览香港高校资料", "Browse Hong Kong universities")}<Arrow /></Link>
        </section>
    </>}
    {section === "postgraduate" && <>
        <section className={styles.gaokaoSection} id="education-masters-pricing" aria-labelledby="masters-pricing-title" data-testid="masters-pricing">
          <div className={styles.gaokaoHero} id="education-package-masters-launch" data-testid="masters-plan-a">
            <div><p className={styles.gaokaoKicker}>{t("2027 硕士升学 · 全国统一收费", "2027 master's admissions · Nationwide standard fees")}</p>
              <h3 id="masters-pricing-title">{t("硕士启航计划", "Master's Launch")}</h3>
              <p>{t("本科双证 · 常规硕士申请 · 最多4所院校、8个专业申请项目", "Standard master's applications for eligible degree holders · up to 4 institutions and 8 programme applications")}</p>
              <div className={styles.mastersRefund} data-testid="masters-refund-a"><span>{t("未获合同约定录取，扣除8,000元服务费", "If no contract-agreed admission is obtained, RMB 8,000 is retained")}</span><b>{t("退还 ¥11,800", "Refund RMB 11,800")}</b></div>
              <a className={styles.gaokaoHeroAction} href={`/${locale}/education#consultation`}>{t("了解硕士申请方案", "Explore master's applications")}<Arrow /></a>
            </div>
            <div className={styles.gaokaoHeroPrice}><span>{t("人民币服务费", "Service fee in RMB")}</span><strong>{t("¥19,800", "RMB 19,800")}</strong><span>{t("4所院校 · 8个专业以内", "Up to 4 institutions · 8 programmes")}</span></div>
          </div>
          <div className={styles.gaokaoChoices}>
            <article className={`${styles.gaokaoPlan} ${styles.gaokaoRecommended}`} id="education-package-masters-standard" data-testid="masters-plan-b">
              <p className={styles.gaokaoLabel}>{t("PLAN B · 重点推荐", "PLAN B · RECOMMENDED")}</p>
              <h3>{t("硕士优才计划", "Master's Premium")}</h3><p className={styles.pricingPrice}>{t("¥39,800", "RMB 39,800")}</p>
              <p className={styles.gaokaoCount}>{t("最多6所院校、12个专业申请项目", "Up to 6 institutions and 12 programme applications")}</p>
              <ul className={styles.pricingFeatures}>{[["个性化院校与专业定位", "Tailored institution and programme shortlist"], ["多院校组合申请及定制文书", "Multi-institution applications and tailored documents"], ["专项面试指导与全程申请跟进", "Focused interview guidance and application tracking"], ["录取分析及入学指导", "Offer analysis and enrolment guidance"]].map(([cn,en])=><li key={en}><Check size={16} aria-hidden="true" />{t(cn,en)}</li>)}</ul>
              <div className={styles.mastersRefund} data-testid="masters-refund-b"><span>{t("未获合同约定录取，仅扣除3,000元服务费", "If no contract-agreed admission is obtained, only RMB 3,000 is retained")}</span><b>{t("退还 ¥36,800", "Refund RMB 36,800")}</b></div>
              <a className={styles.pricingAction} href={`/${locale}/education#consultation`}>{t("了解优才方案", "Explore the Premium plan")}<Arrow /></a>
            </article>
            <article className={styles.gaokaoPlan} id="education-package-masters-vip" data-testid="masters-plan-c">
              <p className={styles.gaokaoLabel}>{t("PLAN C · 高端进阶", "PLAN C · ELITE")}</p>
              <h3>{t("硕士菁英计划", "Master's Elite")}</h3><p className={styles.pricingPrice}>{t("¥80,000", "RMB 80,000")}</p>
              <p className={styles.gaokaoCount}>{t("高竞争力院校申请", "Competitive university applications")}</p>
              <ul className={styles.pricingFeatures}>{[["名校冲刺策略与深度背景规划", "Competitive admissions strategy and in-depth profile planning"], ["高阶申请文书定制", "Advanced tailored application documents"], ["强化面试辅导与资深顾问跟进", "Enhanced interview guidance and senior adviser follow-up"]].map(([cn,en])=><li key={en}><Check size={16} aria-hidden="true" />{t(cn,en)}</li>)}</ul>
              <div className={styles.mastersRefund} data-testid="masters-refund-c"><span>{t("未获合同约定录取", "If no contract-agreed admission is obtained")}</span><b>{t("服务费全额退还", "Full service-fee refund")}</b></div>
              <a className={styles.pricingAction} href={`/${locale}/education#consultation`}>{t("了解菁英方案", "Explore the Elite plan")}<Arrow /></a>
            </article>
          </div>
          <aside className={styles.mastersRiskNote} aria-label={t("凤启升学风险共担机制", "Phoenix Nova admissions risk-sharing")} data-testid="masters-risk-sharing"><h3>{t("凤启升学风险共担机制", "Phoenix Nova admissions risk-sharing")}</h3><p>{t("与家庭共同承担升学申请的不确定性。退款保障仅适用于符合书面合同条件且未获合同约定录取的硕士申请；目标院校、专业、申请周期、条件录取认定、双方配合义务及退款期限须在签约前明确。院校报名费等第三方费用不属于上述服务费退款。退款保障不等于保证录取。", "We share the uncertainty of admissions with families. Refund protection applies to master's applications meeting the written contract terms where no contract-agreed admission is obtained. Agree target institutions and programmes, cycle, treatment of conditional offers, cooperation obligations and refund timelines before signing. Third-party charges such as institutional application fees are outside these service-fee refunds. Refund protection is not a guarantee of admission.")}</p></aside>
          <a className={styles.textLink} href={`/${locale}/education/signature#education-package-tailored`}>{t("硕士名校定制及复杂背景申请 · ¥100,000起", "Master’s bespoke and complex applications · From RMB 100,000")}<Arrow /></a>
          <p className={styles.small}>{t("本科双证指毕业证及学位证；境外学历按院校认可的等效资格核验。高端套餐具体专业数量、背景规划范围、交付及退款条款以书面合同为准；实际科研、培训及第三方费用不默认包含。不保证录取。", "Eligibility is checked against each institution's requirements, including equivalent overseas qualifications. Programme counts, profile planning, deliverables and refunds for specialist plans are specified in writing. Research, training and third-party costs are not included by default. Admission is not guaranteed.")}</p>
          <Link prefetch={false} className={styles.textLink} href={`/${locale}/education/postgraduate`}>{t("浏览研究生与专业资料", "Browse postgraduate pathways")}<Arrow /></Link>
        </section>
    </>}
    {section === "signature" && <>
        <section className={styles.gaokaoSection} aria-label={t("本科与硕士名校定制服务", "Shared undergraduate and master's bespoke admissions")} data-testid="shared-signature-pricing">
          <article className={styles.gaokaoReference} id="education-package-tailored" data-testid="masters-plan-d">
            <div><p className={styles.gaokaoLabel}>{t("PLAN D · 本科与硕士共用高端定制", "PLAN D · SHARED UNDERGRADUATE & MASTER’S SIGNATURE")}</p><h3>{t("名校定制服务", "Bespoke Selective Admissions")}</h3><p>{t("本科与硕士全国统一10万元起。适用于顶尖名校、特殊招生路径、高难度跨专业、本科单证及其他复杂学历背景。仅限院校官方认可的申请途径；先核实资格，再制定个案方案及书面报价。不保证录取。", "Nationwide fees from RMB 100,000 for both undergraduate and master’s admissions. For highly selective universities, officially recognised alternative admissions routes, complex subject transitions and non-standard credentials. Eligibility is verified before a tailored written proposal; admission is not guaranteed.")}</p><div className={styles.mastersRefund} data-testid="masters-refund-d"><span>{t("仅硕士：未获合同约定录取且符合合同退款条件", "Master’s only: no contract-agreed admission and written refund conditions met")}</span><b>{t("服务费全额退还", "Full service-fee refund")}</b></div><p className={styles.small}>{t("本科定制退款条款另行书面约定。", "Undergraduate bespoke refund terms are agreed separately in writing.")}</p><a className={styles.textLink} href={`/${locale}/education#consultation`}>{t("了解名校定制服务", "Explore bespoke admissions")}<Arrow /></a></div>
            <div className={styles.gaokaoReferencePrice}><span>{t("专项服务参考价", "Indicative specialist fee")}</span><strong>{t("¥100,000起", "From RMB 100,000")}</strong></div>
          </article>
        </section>

    </>}
    {school && <section id="education-package-primary" data-testid="school-entry-pricing" className={styles.gaokaoSection}><div className={styles.gaokaoHero}><div><p className={styles.gaokaoKicker}>{t("全国统一收费", "Nationwide standard fees")}</p><h3>{t("成长启航计划", "School Admissions Launch")}</h3><p>{t("常规入学及插班申请，按学校类型、入学资格和家庭需求制定方案。其他档次的价格、学校额度及退款条件待进一步确认，以书面报价为准。", "Standard school entry and transfer guidance tailored to school type, eligibility and family needs. Further tier fees, quotas and refund conditions remain subject to confirmation and written quotation.")}</p><Link className={styles.gaokaoHeroAction} href={`/${locale}/education#consultation`}>{t("了解入学申请方案", "Explore school admissions")}<Arrow /></Link></div><div className={styles.gaokaoHeroPrice}><span>{t("人民币服务费", "Service fee in RMB")}</span><strong>{t("¥19,800", "RMB 19,800")}</strong><span>{t("起", "From")}</span></div></div></section>}
    {section === "doctoral" && <section className={styles.gaokaoSection} id="education-package-research" data-testid="doctoral-pricing"><article className={styles.gaokaoPlan}><h3>{t("博士 PhD／DBA 进阶规划", "PhD / DBA · Research pathways")}</h3><p className={styles.pricingPrice}>{t("评估后书面报价", "Written quote after assessment")}</p><p>{t("研究定位、学术背景与申请路径评估；导师沟通和材料支持按合同范围执行。", "Research positioning, academic profile and admissions review; supervisor outreach and material support as contracted.")}</p><Link className={styles.textLink} href={`/${locale}/education#consultation`}>{t("了解专项服务", "Explore specialist guidance")}<Arrow /></Link></article></section>}
    {section === "application-fees" && <>
        <section className={styles.feeJourney} id="education-application-fees" aria-labelledby="application-fees-title" data-testid="application-fee-journey">
          <h3 id="application-fees-title">{t("申请窗口 · 前期评估与正式服务", "Application journey · Assessment and admissions services")}</h3>
          <div className={styles.feeJourneyGrid}>
            {[
              ["01 · COMPASS", t("教育罗盘免费初步评估", "Free Compass assessment"), t("免费", "Free"), t("初步 Growth Snapshot，不是付费报告。", "Initial Growth Snapshot, not a paid report.")],
              ["02 · DISCOVERY", t("教育成长探索", "Education Growth Discovery"), t("¥39.9", "RMB 39.9"), t("独立数字化服务，不计入后续申请费。", "Independent digital service; not credited towards application services.")],
              ["03 · REVIEW", t("专业升学评估", "Professional Decision Review"), t("¥980", "RMB 980"), t("授权顾问交付；交付后7天内签约符合条件的申请服务，已付评估费可计入服务费。", "Delivered by an authorised adviser; the paid review fee may count towards an eligible service signed within seven days after delivery.")],
              ["04 · ADMISSIONS", t("正式升学申请服务", "Admissions services"), t("¥19,800起", "From RMB 19,800"), t("幼儿园至本科、硕士按对应阶段的已确认套餐及书面合同执行。", "For kindergarten through undergraduate and master’s admissions, see the applicable stage and confirmed written contract.")],
            ].map(([step,title,price,body])=><article key={step}><p className={styles.gaokaoLabel}>{step}</p><h4>{title}</h4><strong>{price}</strong><p>{body}</p></article>)}
          </div>
          <p className={styles.small}>{t("以上并非强制逐项购买。目标明确的家庭也可直接咨询套餐。本页为收费说明，不提供在线购买或支付；院校申请费等第三方费用另计。", "These are not mandatory sequential purchases. Families with clear goals may enquire about a package directly. This page explains fees and does not provide checkout or payment. Institutional application fees and other third-party costs are separate.")}</p>
          <a className={styles.textLink} href={`/${locale}/education#education-compass`}>{t("了解教育罗盘", "Explore Education Compass")}<Arrow /></a>
        </section>
        <div className={styles.pricingTerms} aria-label={t("服务收费规则", "Service pricing rules")} data-testid="education-pricing-terms">
          <article><h3>{t("标准服务范围", "Standard service scope")}</h3><p>{t("以1名学生、约定申请周期为单位。K–12服务范围按书面约定；硕士启航最多4所院校、8个专业申请项目，优才最多6所院校、12个专业申请项目；本科及硕士高端定制按书面约定，高考标准组合按本科页面院校额度计。具体专业及项目计数以合同为准。", "Standard applications cover one student and one agreed application cycle: K–12 scope is agreed in writing; up to 4 institutions and 8 programme applications for Master's Launch, or 6 institutions and 12 programme applications for Master's Premium; specialist undergraduate and master's scope is agreed in writing; standard Gaokao packages follow the quotas on the undergraduate page. The contract defines programme limits and counting rules.")}</p></article>
          <article><h3>{t("评估费用与抵扣", "Assessment fees and credits")}</h3><p>{t("¥39.9教育成长探索为独立服务费，不抵扣。¥980专业评估由授权教育顾问交付；交付后7天内签约符合条件的申请服务，已付评估费可计入后续服务费。", "The RMB 39.9 Education Growth Discovery fee is not credited. A RMB 980 professional review is delivered by an authorised adviser; if an eligible application service is signed within seven days after delivery, the paid review fee may be credited to that service.")}</p></article>
          <article><h3>{t("第三方费用", "Third-party costs")}</h3><p>{t("院校报名及注册费、考试、成绩寄送、翻译公证、签证、留位费、学费和住宿等通常另计；除非正式合同明确约定包含。", "School and university fees, examinations, score reports, translation, notarisation, visas, deposits, tuition and accommodation are generally separate unless the signed contract expressly includes them.")}</p></article>
        </div>
        <p className={styles.pricingDisclaimer}>{t("以上为公开参考服务费及套餐介绍，非自动生成的合同报价。具体院校／专业、申请数量、交付内容、付款与退款条件以书面方案和合同为准。院校申请费、考试费、学费、签证及其他第三方费用通常另计。Phoenix Nova 为独立升学规划服务机构，并非香港院校的官方招生代理；院校自主决定录取结果，本服务不保证录取。", "These are indicative service fees and package descriptions, not an automatically binding quotation. Programme choices, application counts, deliverables, payment and refund terms are defined in the written proposal and contract. University fees, examinations, tuition, visas and other third-party charges are generally separate. Phoenix Nova provides independent admissions guidance and is not an official admissions representative of Hong Kong universities. Institutions decide admissions; admission is not guaranteed.")}</p>

    </>}
    {section !== "application-fees" && <section className={styles.stageDetailTerms}><p>{t("以上为人民币服务费；具体申请资格、院校及专业额度、交付和退款条件以书面合同为准，第三方费用通常另计。不保证录取。", "Fees are in RMB. Eligibility, institution and programme quotas, deliverables and refund conditions are specified in writing. Third-party costs are generally separate. Admission is not guaranteed.")}</p><Link className={styles.textLink} href={`/${locale}/education/application-fees`}>{t("查看申请窗口收费与抵扣规则", "View assessment fees and credit rules")}<Arrow /></Link></section>}
  </div>;
}
