import type { Locale } from "./v5-site";
import { PublicLegalLayout } from "./public-legal-layout";

const copy = {
  zh: {
    title: "隐私政策",
    introduction: "Phoenix Nova™ 凤启环球重视家庭、学生及客户的个人信息。本政策说明我们在公开网站、咨询准备及经授权的后续服务中，如何收集、使用、保护及处理个人信息，以及您可以如何行使相关权利。",
    sections: [
      {
        id: "privacy-controller",
        heading: "适用范围与个人信息处理主体",
        paragraphs: [
          "本政策适用于 Phoenix Nova™ 凤启环球公开网站及由网站明确连接的咨询准备功能。拟由凤启环球信息科技（深圳）有限公司作为本网站咨询个人信息的处理主体。Phoenix Nova™ 为品牌名称，并非当然独立于公司主体的个人信息处理者。",
          "网站所展示的香港总部、深圳运营及区域联络网络用于介绍服务布局，并不表示所有办公室、合作伙伴或关联机构均可访问您的资料。若您与其他法律主体单独订立服务合同，其个人信息处理安排应由相应主体另行说明。",
          "隐私联系邮箱：nova@phoenixnova.com.cn。您可通过此邮箱询问本政策、提出个人信息权利请求或报告安全问题；请勿在初次邮件中附上证件、病历或其他敏感资料。"
        ]
      },
      {
        id: "privacy-data",
        heading: "我们处理的信息类别",
        paragraphs: [
          "访问网站时，托管服务、网络安全组件及服务器可能处理为提供网页和保障安全所必需的技术信息，例如访问时间、请求路径、IP 地址、设备或浏览器信息、错误记录及必要的会话标识。实际日志项目及服务商以正式部署配置为准。",
          "当您主动通过获准开放的咨询入口提交请求时，可能提供联系邮箱、所选业务方向和联系同意。系统可同时记录页面语言、提交时间、请求编号、同意版本及用于防止重复提交的必要技术标识。仅浏览网页不会自动创建 CRM 客户或家庭档案。",
          "教育罗盘或其他评估功能如经批准开放，可能根据您主动填写的教育阶段、学习目标及相关情况生成初步参考结果；正式收集项目、处理目的和授权方式将在相应入口单独告知。登录后的凤启家序、学生、家长、顾问及员工系统亦适用其专门的授权和服务说明。"
        ]
      },
      {
        id: "privacy-purpose",
        heading: "处理目的及依据",
        paragraphs: [
          "我们仅为提供网站内容、维持网站运行与安全、回应您主动发出的咨询、安排获授权的员工跟进、履行已订立的服务合同，以及履行适用法律义务而处理必要信息。",
          "需要同意的处理活动将在收集前告知并取得适用的授权。拒绝非必要信息处理通常不妨碍浏览公开页面；但不提供回复咨询所必需的联系方式，可能使我们无法回应您的请求。",
          "我们不会仅因您浏览页面或完成初步评估，就推定您同意营销推送、将评估结果提供给第三方，或订立任何付费服务。"
        ]
      },
      {
        id: "privacy-consultation",
        heading: "咨询准备、CRM 与授权边界",
        paragraphs: [
          "当前公开咨询准备页面仅提供服务方向及安全联系指引；在正式接收接口获准开放前，它不会自动提交资料、创建客户、预约、合同或服务项目，也不会显示虚假的提交成功状态。",
          "正式咨询接收功能如获批准启用，我们将以相应页面的告知及授权为前提，将必要的咨询资料交由获授权人员按职责分配和跟进。未经授权，Compass 评估答案不会自动进入 CRM；CRM 也不应直接存放普通咨询所不需要的病历、保险文件、身份证件或完整家庭敏感档案。",
          "您可通过公开邮箱主动联系我们，但普通邮件不适合传送身份证、护照、完整成绩单、医疗记录、保险理赔文件或详细财务信息。确有必要时，我们将另行说明目的、授权范围及安全提交渠道。"
        ]
      },
      {
        id: "privacy-minors",
        heading: "未成年人及敏感个人信息",
        paragraphs: [
          "涉及儿童、未成年学生及家庭成员的资料时，我们遵循必要性、最小范围和适用的监护人授权要求。未成年人不应在缺少适当监护人参与的情况下自行提交证件、联系方式或其他敏感资料。",
          "健康信息、身份证件、行踪、财务状况及其他依法属于敏感个人信息的资料，只会在具有明确必要性、适用的单独告知及授权、安全措施和专门服务流程时处理；普通网站咨询不要求提交此类资料。",
          "成年学生的资料不因其家长支付服务费用而自动向家长开放；家长、教师、顾问和工作人员的访问应分别遵守身份、授权与撤回规则。"
        ]
      },
      {
        id: "privacy-sharing",
        heading: "内部访问、受托处理及第三方",
        paragraphs: [
          "个人信息仅在完成服务所需的范围内向获授权的员工或服务人员开放。城市合作伙伴、顾问及专家合作方不因合作关系自动取得客户档案、评估答案或敏感文件的访问权限。",
          "网站托管、邮件、网络安全、客户服务及必要技术支持供应商可能按合同和法律要求受托处理信息。我们会在正式启用前核对实际供应商、处理范围、所在地区及必要的安全约束，并在法律要求时作进一步告知或取得同意。",
          "我们不会将个人信息出售给广告商，也不会在缺少适用依据和授权时，将家庭资料用于不相关的商业推广或提供给其他公司。法律要求披露的情况按适用程序处理。"
        ]
      },
      {
        id: "privacy-crossborder",
        heading: "跨境处理及香港服务网络",
        paragraphs: [
          "Phoenix Nova 的服务可能涉及中国内地、香港及其他地区的学校、专业服务机构和技术供应商。香港总部或服务网络的展示，不等于您的资料已经跨境传输，也不代表可在不同公司之间无条件共享。",
          "若具体服务需要跨境提供或访问个人信息，我们将在实施前核对适用的个人信息出境、香港私隐及其他相关规则，告知必要的接收方、目的、信息类别和保障措施，并按法律要求履行评估、合同、认证或同意等程序。未经必要确认，不应自动传输敏感家庭档案。"
        ]
      },
      {
        id: "privacy-security",
        heading: "信息安全与访问控制",
        paragraphs: [
          "我们按实际系统部署采取与风险相适应的技术和管理措施，包括传输保护、必要的加密、按岗位授权、会话控制、访问审计、备份管理及安全事件处置。有关控制以已完成验收的生产配置为准，不以测试环境结果代替生产承诺。",
          "任何网络系统都无法保证绝对安全。如发生依法需要通知的个人信息安全事件，我们将按照适用法律采取处置、报告及通知措施。"
        ]
      },
      {
        id: "privacy-retention",
        heading: "保存期限、清理与备份",
        paragraphs: [
          "本网站咨询流程拟采用以下已确定的业务保留口径，并须在正式接收功能上线前完成系统配置及清理验收：未转为正式客户的咨询联系方式原则上自收到咨询起保留不超过180天；为安全与合规目的保留的脱敏审计元数据原则上为24个月；加密备份采取最长30天的滚动保留。",
          "咨询转为已签约服务后，相关服务记录、合同及依法需要保存的信息可能适用不同期限；届满后按必要性、合同及适用法律清理或匿名化。法定留存、争议处理和安全调查所必需的信息可能在相应范围内例外保留。",
          "当您撤回同意或提出经核验的删除请求，我们拟在15个工作日内完成适用的联系方式清理或给予处理说明；备份副本按已核验的滚动周期到期清理，并在恢复时防止已删除信息重新成为可访问资料。以上为正式发布前需验证的政策标准，并不表示尚未启用的接收系统已经执行这些操作。"
        ]
      },
      {
        id: "privacy-rights",
        heading: "您的查询、更正、删除与撤回权利",
        paragraphs: [
          "在适用法律允许的范围内，您可要求了解个人信息处理情况、查询或取得副本、更正不准确的信息、撤回适用的同意、限制或停止不必要的处理，以及请求删除个人信息。撤回同意不影响此前基于有效依据进行的处理。",
          "请发送请求至 nova@phoenixnova.com.cn，简述所涉及的服务、请求类型及便于核验的必要信息。为保护资料安全，我们可能通过适当方式核实身份；请勿直接发送完整身份证件。若请求涉及法定保留或他人权利，我们会说明处理结果及适用限制。",
          "如您认为处理不当，可继续向我们提出投诉，亦可依法向有管辖权的个人信息或私隐监管机构寻求帮助。"
        ]
      },
      {
        id: "privacy-cookies",
        heading: "Cookies、技术日志及统计",
        paragraphs: [
          "网站可能使用维持安全、会话和基础功能所需的技术标识。托管平台亦可能生成访问或错误日志。我们不会仅因浏览行为而自动读取您的 Compass 答案或建立客户营销档案。",
          "如后续启用非必要分析、广告追踪或第三方营销工具，我们将先核实实际供应商、所收集的信息、目的及法律要求，并在需要时提供告知、同意或退出选择。正式发布前应按实际网站配置核对本节，不得把未启用的功能描述为已经运行。"
        ]
      },
      {
        id: "privacy-ai",
        heading: "AI 工具与专业人员的职责",
        paragraphs: [
          "凤启罗盘、ASKWISE 及其他 AI 辅助功能旨在支持信息整理、学习与规划，不应仅凭自动生成内容作出录取、身份、医疗、法律或投资决定。需要专业判断的事项应交由获授权人员或相应合资格专业人士处理。",
          "我们不会将您在受控服务中提供的儿童、身份、健康或家庭敏感资料，未经适用授权直接用于公开模型训练、对外展示或不相关的推广。涉及外部 AI 处理服务时，应在实际启用前核验供应商和数据处理安排。"
        ]
      },
      {
        id: "privacy-updates",
        heading: "政策更新与联系我们",
        paragraphs: [
          "我们可能因服务、技术配置或法律要求的变化修订本政策。重大变化将按适用法律通过网站或其他适当方式通知；需要重新同意的事项会依法另行征求同意。正式生效日期及版本将在获得发布批准时确定。",
          "个人信息处理联系主体（拟定）：凤启环球信息科技（深圳）有限公司；隐私及咨询邮箱：nova@phoenixnova.com.cn。正式上线前仍须确认该邮箱可接收并处理个人信息权利请求，以及实际托管与跨境处理安排。"
        ]
      }
    ]
  },
  en: {
    title: "Privacy Policy",
    introduction: "Phoenix Nova™ respects the privacy of families, students and clients. This policy explains how personal information may be collected, used, protected and handled on our public website, during consultation preparation and in later authorised services, and how you may exercise your rights.",
    sections: [
      {
        id: "privacy-controller",
        heading: "Scope and responsible organisation",
        paragraphs: [
          "This policy covers the Phoenix Nova™ public website and consultation preparation features expressly linked from it. Fengqi Global Information Technology (Shenzhen) Co., Ltd. (凤启环球信息科技（深圳）有限公司) is the proposed personal information handler for website enquiries. Phoenix Nova™ is a brand, not automatically a separate legal controller.",
          "References to our Hong Kong headquarters, Shenzhen operations and regional network describe our service presence. They do not mean every office, partner or related entity can access your information. A separate contracting entity should provide its own relevant notice when applicable.",
          "Privacy contact: nova@phoenixnova.com.cn. You may use this mailbox to ask about this policy, exercise information rights or report security concerns. Do not attach identity documents, medical records or other sensitive files to an initial email."
        ]
      },
      {
        id: "privacy-data",
        heading: "Categories of information",
        paragraphs: [
          "When you visit the website, hosting and security systems may process technical information necessary to deliver and protect pages, such as request times and paths, IP addresses, device or browser information, error logs and essential session identifiers. The actual categories and providers depend on the verified production configuration.",
          "If an approved enquiry form is enabled and you voluntarily submit it, information may include your email address, selected service area and contact consent. The system may also record page language, submission time, request reference, consent version and limited anti-duplication signals. Browsing alone does not create a CRM client or family profile.",
          "If an approved Education Compass or other assessment becomes available, information you voluntarily provide about education stage, goals and relevant circumstances may be used to produce a preliminary snapshot. The actual fields, purpose and consent will be explained at that entry point. Signed-in Family OS, student, guardian, adviser and staff services may have additional dedicated notices and access rules."
        ]
      },
      {
        id: "privacy-purpose",
        heading: "Purposes and legal basis",
        paragraphs: [
          "We process information as necessary to provide website content, maintain service and security, respond to enquiries you initiate, arrange authorised follow-up, perform agreed services and comply with applicable legal obligations.",
          "Where consent is required, we will provide appropriate notice and seek it before the relevant processing. Declining optional processing should not prevent you from viewing public pages, although we may be unable to respond without essential contact details.",
          "Viewing a page or completing an initial assessment does not by itself constitute consent to marketing, third-party disclosure of assessment answers or a paid service contract."
        ]
      },
      {
        id: "privacy-consultation",
        heading: "Consultation preparation, CRM and consent",
        paragraphs: [
          "The current public consultation preparation page offers service choices and safe-contact guidance only. Until the approved intake endpoint is opened, it does not submit information or create a client, booking, contract or service project, and it does not display a fabricated success state.",
          "If the formal intake is approved, essential enquiry information will be routed to authorised staff according to the notice and consent shown at submission. Assessment answers are not automatically sent to CRM without authorisation. Ordinary CRM enquiries should not directly store unnecessary medical records, insurance files, identity documents or complete sensitive family profiles.",
          "You may contact us by public email, but ordinary email is not suitable for passports, identity documents, full transcripts, medical records, insurance claim files or detailed financial information. Where such information is necessary, we will explain the purpose, authorisation and secure submission method separately."
        ]
      },
      {
        id: "privacy-minors",
        heading: "Children and sensitive personal information",
        paragraphs: [
          "Information about children, minor students and family members is subject to data minimisation and applicable guardian consent requirements. Minors should not independently submit identity documents, direct contact details or other sensitive information without appropriate guardian involvement.",
          "Health information, identity documents, location, financial details and other legally sensitive personal information are processed only where necessary with appropriate notices, authorisations, safeguards and dedicated service workflows. Ordinary website enquiries do not require these materials.",
          "An adult student's information is not automatically disclosed to a parent merely because the parent pays for a service. Student, guardian, teacher, adviser and staff access must respect separate authorisation and withdrawal rules."
        ]
      },
      {
        id: "privacy-sharing",
        heading: "Staff access, processors and third parties",
        paragraphs: [
          "Access is limited to authorised personnel with a need to perform the service. City partners, advisers and expert partners do not automatically gain access to client records, assessment answers or sensitive documents merely by virtue of a partnership.",
          "Hosting, email, security, customer-service and technical-support providers may process information under applicable agreements and law. Before production use, we will verify the actual providers, scope, processing locations and safeguards, and provide further notice or seek consent where required.",
          "We do not sell personal information to advertisers or use sensitive family records for unrelated marketing or disclosure to other companies without a valid basis and authorisation. Legally required disclosures follow applicable procedures."
        ]
      },
      {
        id: "privacy-crossborder",
        heading: "Cross-border processing and Hong Kong services",
        paragraphs: [
          "Our services may involve mainland China, Hong Kong and other jurisdictions, including schools, professional firms and technology providers. Describing a Hong Kong headquarters or service network does not mean information has already been transferred across borders or can be freely shared between companies.",
          "Where a service requires cross-border disclosure or access, we will first review applicable mainland personal information transfer rules, Hong Kong privacy requirements and other relevant laws. We will explain the necessary recipients, purposes, information categories and safeguards and complete required assessments, agreements, certifications or consent processes. Sensitive family records should not be transferred without the required checks."
        ]
      },
      {
        id: "privacy-security",
        heading: "Security and access controls",
        paragraphs: [
          "We aim to apply safeguards proportionate to risk and actual deployment, including transport protection, appropriate encryption, role-based access, session controls, access auditing, backup management and incident response. Production claims depend on verified production controls; synthetic staging tests do not prove a live deployment.",
          "No network service can guarantee absolute security. If an incident triggers legal notification duties, we will take the required response, reporting and notification steps."
        ]
      },
      {
        id: "privacy-retention",
        heading: "Retention, deletion and backups",
        paragraphs: [
          "The intended retention policy for the website enquiry workflow, subject to production configuration and cleanup verification before launch, is: contact details for enquiries that do not become clients for no longer than 180 days from receipt; de-identified security audit metadata for approximately 24 months; and encrypted rolling backups for no longer than 30 days.",
          "Once an enquiry becomes a contracted service, relevant service records, agreements and legally required information may have different retention periods. Information will be deleted or anonymised when no longer necessary, subject to legal retention, dispute handling and security investigation exceptions.",
          "For a verified withdrawal or deletion request, our intended internal target is to remove applicable contact details or explain the outcome within 15 business days. Backup copies are cleared under the verified rolling cycle, with safeguards against making deleted information accessible after restoration. These standards require release validation and do not imply that a not-yet-open intake system already performs these actions."
        ]
      },
      {
        id: "privacy-rights",
        heading: "Access, correction, deletion and withdrawal",
        paragraphs: [
          "Subject to applicable law, you may ask about processing, request access or a copy, correct inaccurate information, withdraw applicable consent, restrict unnecessary processing or request deletion. Withdrawal does not invalidate processing lawfully carried out beforehand.",
          "Send a request to nova@phoenixnova.com.cn with the relevant service and type of request, and only the minimum information needed for verification. We may verify identity through an appropriate process; please do not email a full identity document. Where legal retention or others' rights affect a request, we will explain the applicable limits.",
          "You may raise a complaint with us or seek assistance from a competent privacy or personal information regulator where applicable."
        ]
      },
      {
        id: "privacy-cookies",
        heading: "Cookies, technical logs and analytics",
        paragraphs: [
          "Essential technical identifiers may be used for security, sessions and basic site functionality. Hosting services may also create access and error logs. Browsing alone does not automatically expose Compass answers or create a marketing profile.",
          "If optional analytics, advertising trackers or third-party marketing tools are later enabled, we will verify the providers, information categories, purposes and legal requirements, and offer notice, consent or opt-out choices as required. This section must be checked against the actual production configuration before release."
        ]
      },
      {
        id: "privacy-ai",
        heading: "AI tools and professional responsibility",
        paragraphs: [
          "Phoenix Compass, ASKWISE and other AI-assisted features support information organisation, learning and planning. Automated content alone should not determine admissions, residency, medical, legal or investment decisions; matters requiring professional judgment should be referred to authorised personnel or suitably qualified professionals.",
          "We will not use children's, identity, health or sensitive family information supplied in controlled services for public model training, public display or unrelated promotion without the applicable authorisation. External AI processors and data arrangements must be reviewed before activation."
        ]
      },
      {
        id: "privacy-updates",
        heading: "Changes and contact",
        paragraphs: [
          "We may update this policy to reflect changes in services, technical configuration or law. Material changes will be notified as required, and renewed consent sought where applicable. The effective date and approved version will be confirmed at formal publication.",
          "Proposed responsible organisation: 凤启环球信息科技（深圳）有限公司 (Fengqi Global Information Technology (Shenzhen) Co., Ltd.); privacy and enquiry mailbox: nova@phoenixnova.com.cn. The mailbox's ability to handle privacy rights requests, hosting arrangements and any cross-border processing remain subject to verification before launch."
        ]
      }
    ]
  }
} as const;

export function PublicPrivacyPage({ locale }: { locale: Locale }) {
  const content = copy[locale];
  return <PublicLegalLayout
    locale={locale}
    kind="privacy"
    eyebrow="PRIVACY POLICY"
    title={content.title}
    introduction={content.introduction}
    sections={content.sections}
  />;
}
