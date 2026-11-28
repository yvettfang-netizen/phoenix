import type { Locale } from "./v5-site";
import { PublicLegalLayout } from "./public-legal-layout";

const copy = {
  zh: {
    title: "网站服务条款",
    introduction: "欢迎访问 Phoenix Nova™ 凤启环球。本条款适用于本网站的浏览、公开内容、咨询准备及经明确开放的数字功能。请注意：本网站条款不是教育申请、身份服务、课程教学或其他付费专业服务的完整合同。",
    sections: [
      {
        id: "terms-operator",
        heading: "网站运营与条款适用",
        paragraphs: [
          "本网站以 Phoenix Nova™ 凤启环球品牌提供家庭成长、教育、身份、健康及财富等领域的公开信息与服务入口。网站内地运营主体为凤启环球信息科技（深圳）有限公司。香港总部、深圳运营、北京及潮州区域联络网络的介绍，不代表每一地点均为独立合同主体。",
          "访问或使用本网站时，您应遵守适用法律及本条款。若您不同意本条款，可停止使用非必要的交互功能；仅浏览公开信息不构成购买服务或授权处理不必要个人信息。涉及特定功能的单独规则，将在相应页面说明。"
        ]
      },
      {
        id: "terms-scope",
        heading: "网站信息与服务范围",
        paragraphs: [
          "网站内容包括品牌及专业服务介绍、教育与院校资讯、Phoenix Compass 等评估方向、学习支持、咨询准备和其他明确标注的功能。不同功能可能处于概念展示、候选预览、受控测试或正式开放阶段；仅以页面实际标明且经批准开放的功能为准。",
          "学校、大学、课程、签证、身份、医疗和金融政策可能变化。网站资料用于一般了解与初步规划，不能代替当期官方规定、学校决定或个别专业意见。除有明确、可核验的书面授权外，我们不宣称是任何院校、政府机构或专业监管机构的官方代表。"
        ]
      },
      {
        id: "terms-no-guarantee",
        heading: "专业信息与结果不保证",
        paragraphs: [
          "教育申请是否录取、学校派位、语言考试成绩、身份及签证审批、医疗结果、法律结论及投资回报，均由相应机构、专业人士或市场条件决定。网站的参考内容、评估结果、案例和服务描述不构成上述结果的保证。",
          "Phoenix Nova 不通过公开网页承诺所谓保录、必获身份、确定收益或医疗疗效。重要决定应依据最新官方资料、实际个案条件及适当的合资格专业人员意见。"
        ]
      },
      {
        id: "terms-consultation",
        heading: "咨询、联系及服务关系的成立",
        paragraphs: [
          "浏览套餐、点击咨询入口、发送邮件或完成初步评估，不会自动形成付费服务合同，也不代表已获分配顾问、预约名额或学校申请资格。现有公开咨询准备页面仅提供方向与清单；在正式接口获准开放前不会自动提交或创建客户记录。",
          "如双方决定开展服务，应以获授权人员确认的书面服务方案及正式合同为准，明确服务主体、学生或客户、项目范围、交付内容、申请周期、收费、付款、第三方费用、取消与退款条件及双方责任。",
          "请勿通过普通邮件或未获批准的页面发送护照、身份证、完整成绩单、医疗资料、保险文件或其他敏感资料。相关个人信息处理另受隐私政策和适用授权约束。"
        ]
      },
      {
        id: "terms-pricing",
        heading: "价格、付款、取消及退款",
        paragraphs: [
          "网站展示的收费、课时、套餐及服务说明属于公开参考信息；具体是否适用于您的背景、学校类别、申请项目及目标年度，须经评估并在书面合同中确认。网页展示不等于不可撤销的报价或自动订购。",
          "除书面合同明确包含外，院校报名费、考试费、签证费、学费、留位费、翻译公证及其他第三方费用通常另行承担。付款方式、支付时间、税费、服务变更、取消、未使用课时及退款规则，以双方适用的书面合同及法律规定为准；本条款不单独设定不可退款或无条件退款承诺。",
          "任何风险共担、结果相关收费、折扣、评估费用抵扣或特别承诺，须以经批准的具体产品规则及书面约定为准，不因网页宣传或顾问的未经授权表述自动成立。"
        ]
      },
      {
        id: "terms-accounts",
        heading: "账户、身份与授权",
        paragraphs: [
          "如凤启家序、学生端、家长端、顾问端或员工系统开放，您应提供真实、必要的信息并妥善保管登录凭据，不得共享、冒用或未经授权访问他人账户。",
          "未成年人使用相关功能须遵守适用的监护人同意及保护要求。家长、学生、教师、顾问和员工各自拥有独立的授权边界；支付费用、家庭关系或合作伙伴身份，不自动赋予访问其他成员全部资料的权利。",
          "我们可在法律允许及必要的范围内，对涉嫌未授权访问、欺诈或安全风险的账户采取合理保护措施，并在适当情况下通知相关用户。"
        ]
      },
      {
        id: "terms-ai",
        heading: "AI、评估与学习支持",
        paragraphs: [
          "Phoenix Compass、ASKWISE 及其他 AI 辅助功能可能提供信息整理、学习建议、初步方向或内容生成。相关输出可能存在不完整、过时或不准确之处，不是学校录取决定、医学诊断、法律意见、财务建议或专业资质证明。",
          "学生及用户须对提交的资料、学术诚信和最终决定负责。不得使用相关工具代考、抄袭、冒充他人、规避学校规则或提交未经核验的 AI 生成材料。正式专业评估由具备适当授权的人员按约定完成，不由 AI 自动替代。"
        ]
      },
      {
        id: "terms-conduct",
        heading: "使用规则与禁止行为",
        paragraphs: [
          "您应依法使用网站，不得上传或传播违法、侵权、诽谤、欺诈、骚扰、恶意代码或侵犯他人隐私的内容；不得利用网站冒充学校、政府部门、工作人员或其他用户。",
          "未经授权，不得攻击、探测、绕过权限、批量抓取非公开资料、干扰服务、滥用自动化接口或访问不属于您的家庭、学生及客户资料。合理的公开网页阅读、合法引用及依法享有的权利不受本条款不当限制。"
        ]
      },
      {
        id: "terms-ip",
        heading: "知识产权与合理使用",
        paragraphs: [
          "Phoenix Nova™ 品牌、网站设计、原创文字、图像、产品名称、软件和其他受保护内容的权利归相应权利人所有。未经授权，不得将其用于误导性商业宣传、冒充官方合作、再许可或大规模商业复制。",
          "您可在适用法律允许的范围内，为个人学习、比较和正常浏览合理使用公开内容，并保留必要来源说明。第三方学校、机构、出版物及商标仍归其权利人所有。"
        ]
      },
      {
        id: "terms-user-content",
        heading: "您提供的资料与内容",
        paragraphs: [
          "您应确保有权提供提交的资料，且信息在合理范围内真实、准确，不侵犯他人的知识产权、个人信息或保密义务。对于未成年人的资料，应取得适用的监护人授权。",
          "向获准开放的服务提交资料，不代表将其所有权转让给 Phoenix Nova。我们仅在完成约定服务、保障安全及履行法律义务所必要的范围内处理资料；任何额外公开展示、无关推广或模型训练须遵守适用授权与隐私政策。"
        ]
      },
      {
        id: "terms-thirdparties",
        heading: "外部链接、学校及合作机构",
        paragraphs: [
          "网站可能链接至大学、政府部门、第三方支付或其他专业服务机构的网站。外部网站有自己的内容、收费、隐私政策和使用规则，我们不因提供链接而控制其招生、审批或服务决定。",
          "城市合作伙伴、专业顾问或服务机构参与协作，并不自动构成与 Phoenix Nova 相同的法律主体、官方招生渠道或对客户的共同保证。具体合作、转介及责任分工以实际授权和书面文件为准。"
        ]
      },
      {
        id: "terms-availability",
        heading: "服务可用性、变更与责任",
        paragraphs: [
          "我们可能因维护、安全、合规、第三方系统或不可控制的因素调整、暂停或更新网站功能，并在合理可行时作适当通知。候选或预览功能不应被理解为已经具备正式交付能力。",
          "在适用法律允许的范围内，网站一般信息按现状提供，我们不对不受自身控制的第三方招生、审批或网络中断结果作无条件承诺。本条款不排除或限制依法不能排除的消费者权利、故意或重大过失责任及其他法定责任。"
        ]
      },
      {
        id: "terms-disputes",
        heading: "适用法律、争议与正式服务合同",
        paragraphs: [
          "本网站可能面向不同地区的用户。具体个人信息保护、消费者权益及其他强制性法律规范按其适用范围执行；本条款不预先排除任何依法享有的权利。",
          "如发生争议，请先通过公开联系邮箱说明问题，以便核实并协商解决。已签署的教育、身份、课程或其他专业服务合同，如依法有效地约定适用法律及争议解决方式，以该合同及强制性法律规定为准。网站本条款不擅自指定尚未获批准的专属法院或仲裁机构。"
        ]
      },
      {
        id: "terms-updates",
        heading: "条款更新与联系",
        paragraphs: [
          "我们可根据法律、网站功能或服务模式调整本条款，并按适用要求公告重大变化。涉及付费服务权利义务的变更，仍以双方适用的合同、必要的协商及法律规定为准；网站单方面更新不当然修改既有合同。",
          "网站运营主体：凤启环球信息科技（深圳）有限公司。品牌：Phoenix Nova™ 凤启环球。服务及条款咨询：nova@phoenixnova.com.cn。本候选文本的正式生效日须在法律与 Founder 审核、发布配置确认后另行确定。"
        ]
      }
    ]
  },
  en: {
    title: "Website Terms of Service",
    introduction: "Welcome to Phoenix Nova™. These terms apply to browsing our website, public content, consultation preparation and digital features expressly made available. They are not the complete contract for paid admissions, residency, teaching or other professional services.",
    sections: [
      {
        id: "terms-operator",
        heading: "Website operator and application",
        paragraphs: [
          "The Phoenix Nova™ website presents information and service entry points concerning family growth, education, identity, health and wealth. Its mainland operating entity is 凤启环球信息科技（深圳）有限公司. References to Hong Kong headquarters, Shenzhen operations and Beijing or Chaozhou regional liaison do not mean each location is a separate contracting entity.",
          "You must comply with applicable law and these terms when using the website. If you do not agree, you may refrain from using optional interactive features; viewing public information alone does not purchase a service or authorise unnecessary data processing. Additional feature-specific terms may apply where expressly shown."
        ]
      },
      {
        id: "terms-scope",
        heading: "Website content and service scope",
        paragraphs: [
          "The website may include brand and professional service information, education and university resources, Phoenix Compass directions, learning support, consultation preparation and other labelled features. Features may be concepts, candidate previews, controlled tests or approved live services. Availability is determined by their actual published status.",
          "School, university, course, visa, residency, healthcare and financial rules can change. Website content supports general understanding and preliminary planning; it does not replace current official rules, institutional decisions or individual professional advice. Unless expressly authorised and verifiable, we do not claim to represent a university, government body or professional regulator."
        ]
      },
      {
        id: "terms-no-guarantee",
        heading: "Professional information and no outcome guarantee",
        paragraphs: [
          "Admissions decisions, school allocation, examination scores, residency or visa approvals, medical outcomes, legal conclusions and investment returns depend on the relevant institutions, qualified professionals or market conditions. Website references, assessment outputs, case examples and service descriptions do not guarantee these results.",
          "Phoenix Nova does not promise guaranteed admission, guaranteed immigration status, assured investment returns or medical cures through public pages. Important decisions require current official information, the facts of the case and suitable professional advice."
        ]
      },
      {
        id: "terms-consultation",
        heading: "Enquiries and formation of a service relationship",
        paragraphs: [
          "Viewing a package, opening a consultation link, sending an email or completing an initial assessment does not automatically create a paid contract, adviser allocation, booking or eligibility for admission. The current public consultation preparation page offers guidance only; it does not submit or create client records until an approved intake service opens.",
          "If we agree to provide a service, the authorised written proposal and signed contract will identify the service provider, client or student, scope, deliverables, application cycle, fees, payments, third-party costs, cancellation and refund rules, and responsibilities.",
          "Do not send passports, identity documents, complete transcripts, medical or insurance records or other sensitive information by ordinary email or an unapproved page. Personal information is governed separately by the Privacy Policy and applicable authorisations."
        ]
      },
      {
        id: "terms-pricing",
        heading: "Pricing, payment, cancellation and refunds",
        paragraphs: [
          "Prices, teaching hours, packages and service descriptions shown on the website are reference information. Eligibility, school type, application choices and intake year must be assessed and confirmed in a written agreement. A displayed price is not by itself an irrevocable offer or an automatic order.",
          "Unless expressly included in a signed agreement, university application and registration fees, examinations, visas, tuition, deposits, translations, notarisation and other third-party charges are generally separate. Payment methods, timing, taxes, scope changes, cancellation, unused lessons and refunds are governed by the applicable written contract and law. These terms do not create a blanket non-refundable rule or unconditional refund promise.",
          "Any risk-sharing arrangement, outcome-linked fee, discount, assessment-fee credit or special commitment requires the approved product rules and express written terms. It does not arise automatically from promotional copy or an unauthorised verbal statement."
        ]
      },
      {
        id: "terms-accounts",
        heading: "Accounts, identity and authorisation",
        paragraphs: [
          "If Family OS, student, guardian, adviser or staff services are opened, users must provide accurate necessary information, protect their login credentials and refrain from sharing, impersonating or accessing another person's account without authorisation.",
          "Minor users are subject to applicable guardian consent and safeguarding requirements. Students, parents, teachers, advisers and staff have separate access boundaries. Paying fees, being a family member or acting as a partner does not automatically confer access to another person's full records.",
          "We may take reasonable protective action against unauthorised access, fraud or security threats to the extent permitted by law and notify affected users where appropriate."
        ]
      },
      {
        id: "terms-ai",
        heading: "AI, assessments and learning support",
        paragraphs: [
          "Phoenix Compass, ASKWISE and other AI-assisted features may help organise information, suggest learning directions or generate content. Outputs may be incomplete, outdated or inaccurate. They are not admissions decisions, medical diagnoses, legal advice, investment recommendations or professional credentials.",
          "Users remain responsible for information submitted, academic integrity and final decisions. Tools must not be used for cheating, plagiarism, impersonation, evasion of school rules or submission of unverified AI-generated material. Formal professional reviews are performed by appropriately authorised people under the agreed service scope, not automatically by AI."
        ]
      },
      {
        id: "terms-conduct",
        heading: "Acceptable use and prohibited conduct",
        paragraphs: [
          "You must use the website lawfully and must not upload or distribute illegal, infringing, defamatory, fraudulent, harassing or malicious content, or content that violates another person's privacy. You must not impersonate institutions, authorities, staff or other users.",
          "Without authorisation, you must not attack or probe systems, bypass access controls, scrape non-public information at scale, disrupt services, abuse automated endpoints or access another family's, student's or client's records. Lawful reading, legitimate quotation and rights provided by law are not improperly restricted by these terms."
        ]
      },
      {
        id: "terms-ip",
        heading: "Intellectual property and permitted use",
        paragraphs: [
          "Phoenix Nova™ branding, website design, original text, imagery, product names, software and other protected material belong to their respective rights holders. Unauthorised misleading commercial use, claims of official partnership, sublicensing or large-scale commercial reproduction are prohibited.",
          "You may reasonably use public content for personal learning, comparison and normal browsing as allowed by law, with appropriate attribution where relevant. Third-party institutional materials, publications and trademarks remain the property of their owners."
        ]
      },
      {
        id: "terms-user-content",
        heading: "Information and materials you provide",
        paragraphs: [
          "You must have the right to provide submitted material and ensure it is reasonably accurate and does not infringe intellectual property, privacy or confidentiality obligations. Applicable guardian authorisation is required for minors' information.",
          "Submitting information to an approved service does not transfer ownership of it to Phoenix Nova. We process it only as necessary for agreed services, security and legal duties. Public display, unrelated marketing or model training requires the applicable authorisation and compliance with the Privacy Policy."
        ]
      },
      {
        id: "terms-thirdparties",
        heading: "External links, schools and partners",
        paragraphs: [
          "The website may link to universities, government departments, payment providers or other professional organisations. External sites have their own content, fees, privacy notices and terms; providing a link does not mean we control their admissions, approvals or services.",
          "City partners, advisers and collaborating providers are not automatically the same legal entity as Phoenix Nova, an official admissions channel or a joint guarantor. Actual referrals, authorisation and responsibilities depend on the applicable written arrangements."
        ]
      },
      {
        id: "terms-availability",
        heading: "Availability, changes and liability",
        paragraphs: [
          "We may update, suspend or adjust website features for maintenance, security, compliance, third-party system issues or circumstances beyond our control, with reasonable notice where practicable. Candidate and preview features are not representations of live delivery capability.",
          "To the extent permitted by applicable law, general website information is provided as available and we do not make unconditional promises about third-party admissions, approvals or network interruptions. Nothing in these terms excludes mandatory consumer rights, liability for wilful misconduct or gross negligence, or other liability that cannot lawfully be excluded."
        ]
      },
      {
        id: "terms-disputes",
        heading: "Applicable law, disputes and service contracts",
        paragraphs: [
          "The website may be accessed from different jurisdictions. Mandatory rules on personal information, consumer rights and other matters apply according to their scope; these terms do not pre-emptively remove rights conferred by law.",
          "If a dispute arises, please contact us first with the relevant facts so we can review and seek resolution. Where a valid signed education, residency, teaching or other service contract specifies governing law or dispute resolution, that contract and mandatory legal rules apply. These website terms do not invent an unapproved exclusive court or arbitration forum."
        ]
      },
      {
        id: "terms-updates",
        heading: "Updates and contact",
        paragraphs: [
          "We may revise these terms to reflect legal requirements, website functionality or service changes, with notice of material changes as required. Changes to paid-service rights and obligations remain subject to the applicable agreement, required consultation and law; a website update does not automatically amend an existing contract.",
          "Website operating entity: 凤启环球信息科技（深圳）有限公司. Brand: Phoenix Nova™. Enquiries: nova@phoenixnova.com.cn. The effective date of this candidate text will be confirmed after legal and Founder review and publication approval."
        ]
      }
    ]
  }
} as const;

export function PublicTermsPage({ locale }: { locale: Locale }) {
  const content = copy[locale];
  return <PublicLegalLayout
    locale={locale}
    kind="terms"
    eyebrow="TERMS OF SERVICE"
    title={content.title}
    introduction={content.introduction}
    sections={content.sections}
  />;
}
