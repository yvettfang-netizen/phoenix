import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import type { EducationCopy } from "@/lib/education-content";
import type { Locale } from "./v5-site";
import styles from "./education-landing.module.css";

const schoolStages = [
  {
    id: "kindergarten",
    name: ["幼儿园", "Kindergarten"],
    description: ["K1 入学及 K2/K3 插班，核对年龄和注册安排，准备亲子会面。", "K1 entry and K2/K3 transfers, with age and registration checks and preparation for parent–child meetings."],
  },
  {
    id: "primary",
    name: ["小学", "Primary"],
    description: ["官津小一派位、直资私立及国际学校申请，以及小学插班。", "Government and aided Primary One allocation, DSS, private and international school applications, and primary transfers."],
  },
  {
    id: "secondary",
    name: ["中学", "Secondary"],
    description: ["中一派位及插班、直资私立及国际学校申请，以及 DSE、IB、A-Level 等课程衔接。", "Secondary One allocation and transfers, DSS, private and international school applications, and transitions into programmes such as DSE, IB and A-Level."],
  },
] as const;

const schoolPlans = [
  {
    id: "a",
    name: ["成长启航", "School Admissions Launch"],
    price: ["¥19,800 起", "From RMB 19,800"],
    description: ["适合常规入学或单一路径申请。", "For straightforward entry through a single admissions route."],
    features: [
      ["入学资格、年级和时间核对", "Eligibility, entry year and timeline checks"],
      ["选校清单、材料复核与申请指引", "Shortlist, document review and application guidance"],
    ],
  },
  {
    id: "b",
    name: ["成长优才", "School Admissions Plus"],
    description: ["适合直资私立、目标明确的国际学校申请，或官津派位与自主招生并行。", "For DSS and private schools, clearly defined international school targets, or parallel allocation and school-based routes."],
    features: [
      ["逐校材料复核与入学准备建议", "School-specific document review and preparation advice"],
      ["申请、补件跟进及录取比较", "Application and document follow-up and offer comparison"],
    ],
  },
  {
    id: "c",
    name: ["成长菁英", "School Admissions Elite"],
    description: ["适合国际学校组合、多课程方向或较复杂插班。", "For applications across multiple international schools or curricula, or for complex transfers."],
    features: [
      ["资深顾问统筹选校与课程匹配", "Senior adviser support for school and curriculum selection"],
      ["入学测评准备、候补跟进及入学衔接", "Assessment preparation, waitlist follow-up and transition planning"],
    ],
  },
  {
    id: "d",
    name: ["名校定制", "Bespoke Selective School Admissions"],
    description: ["适合目标为香港俗称 Band 1 的中学或国际名校的家庭。", "For families targeting Hong Kong secondary schools commonly referred to as Band 1, or selective international schools."],
    features: [
      ["专属顾问逐校核对资格及学位空缺", "A dedicated adviser reviews eligibility and vacancies at each school"],
      ["定制申请策略、面试与测评准备及备选方案", "Tailored application strategy, interview and assessment preparation, and alternative options"],
    ],
  },
] as const satisfies readonly {
  id: string;
  name: EducationCopy;
  price?: EducationCopy;
  description: EducationCopy;
  features: readonly EducationCopy[];
}[];

export function EducationSchoolAdmissions({ locale }: { locale: Locale }) {
  const copy = (text: EducationCopy) => text[locale === "zh" ? 0 : 1];

  return (
    <section
      id="education-package-primary"
      className={styles.gaokaoSection}
      aria-label={copy(["香港幼儿园及中小学入学套餐", "Hong Kong kindergarten, primary and secondary admissions packages"])}
      data-testid="school-entry-pricing"
    >
      <p>{copy(["按孩子的入学年级、学校类型和申请时间，选择适合的方案。", "Choose a plan based on your child’s entry year, school type and admissions timeline."])}</p>
      <div className={styles.pricingTerms}>
        {schoolStages.map(stage => (
          <article key={stage.id} data-testid={`school-entry-stage-${stage.id}`}>
            <h3>{copy(stage.name)}</h3>
            <p>{copy(stage.description)}</p>
          </article>
        ))}
      </div>
      <div className={styles.gaokaoChoices}>
        {schoolPlans.map(plan => (
          <article key={plan.id} className={styles.gaokaoPlan} data-testid={`school-entry-plan-${plan.id}`}>
            <p className={styles.gaokaoLabel}>{`PLAN ${plan.id.toUpperCase()}`}</p>
            <h3>{copy(plan.name)}</h3>
            <p className={styles.pricingPrice}>
              {copy("price" in plan ? plan.price : ["评估后书面报价", "Written quote after assessment"])}
            </p>
            <p>{copy(plan.description)}</p>
            <ul className={styles.pricingFeatures}>
              {plan.features.map(feature => (
                <li key={feature[1]}><Check size={16} aria-hidden="true" />{copy(feature)}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <aside className={styles.mastersRiskNote} data-testid="school-entry-rules">
        <h3>{copy(["申请规则与服务费用", "Admissions routes and service fees"])}</h3>
        <p>{copy(["官津派位按教育局规则办理，派位志愿与自主招生申请额度分别计算。自主招生及插班按学校要求和学位空缺办理。", "Government and aided school allocation follows Education Bureau rules. Allocation preferences and school-based application quotas are counted separately. School-based admissions and transfers follow each school’s requirements and vacancies."])}</p>
        <p>{copy(["服务费按一名学生及约定入学周期计。报名费、校方测评费、留位费及学费等第三方费用另计。具体服务、付款与退款条件以书面方案和合同为准。派位与录取由教育局或学校按适用机制决定，本服务不保证录取。", "Advisory fees cover one student and one agreed intake cycle. School application, assessment, deposit and tuition fees are separate. The written proposal and contract set out the service scope, payment and refund terms. The Education Bureau or the school makes placement and admission decisions, as applicable. Admission is not guaranteed."])}</p>
      </aside>
      <Link className={styles.schoolAdmissionsAction} href={`/${locale}/education#consultation`}>
        {copy(["咨询孩子适用的入学方案", "Discuss the right plan for your child"])}
        <ArrowUpRight aria-hidden="true" size={17} />
      </Link>
    </section>
  );
}
