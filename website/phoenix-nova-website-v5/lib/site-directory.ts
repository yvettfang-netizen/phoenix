import type { Locale } from "@/components/v5-site";

type Label = readonly [string, string];
export type DirectoryItem = { label: Label; path?: string; status?: Label };
export const directoryGroups: readonly { title: Label; items: readonly DirectoryItem[] }[] = [
  { title: ["规划与专业服务", "Planning & professional services"], items: [
    { label: ["凤启罗盘 Phoenix Compass", "Phoenix Compass"], path: "/compass" },
    { label: ["Education｜教育规划", "Education"], path: "/education" },
    { label: ["Identity｜全球身份规划", "Identity"], path: "/identity" },
    { label: ["财富规划", "Wealth planning"], path: "/wealth" },
    { label: ["Health｜健康与医疗", "Health"], path: "/health" },
  ] },
  { title: ["教育与学习平台", "Education & learning"], items: [
    { label: ["启明堂｜Nova Hall", "Nova Hall"], path: "/education#academy", status: ["产品介绍", "Product introduction"] },
    { label: ["ASKWISE｜问思", "ASKWISE"], path: "/education#askwise", status: ["产品介绍", "Product introduction"] },
    { label: ["启明堂约课", "Nova Hall booking"], path: "/education#academy-booking", status: ["能力预览", "Capability preview"] },
    { label: ["学员入口", "Student entry"] },
    { label: ["导师入口", "Tutor entry"] },
  ] },
  { title: ["家庭与会员服务", "Family & membership"], items: [
    { label: ["凤启家序", "Family OS"] },
    { label: ["进入凤启家序", "Enter Family OS"], path: "/account", status: ["受控账户入口", "Controlled account entry"] },
    { label: ["家庭档案", "Family profile"] },
    { label: ["家庭成长与服务进度", "Growth & service progress"] },
  ] },
  { title: ["凤启世界", "The Phoenix world"], items: [
    { label: ["凤启洞察", "Phoenix Insights"], path: "/insights" },
    { label: ["凤启东方", "Phoenix Oriental"], path: "/oriental" },
    { label: ["NOVA DIGITAL", "NOVA DIGITAL"] },
    { label: ["全球家庭成长", "Global family growth"], path: "" },
  ] },
  { title: ["关于凤启", "About Phoenix Nova"], items: [
    { label: ["品牌介绍", "Our brand"], path: "/about" },
    { label: ["企业文化", "Our principles"], path: "/about" },
    { label: ["全球合作", "Global collaboration"] },
    { label: ["联系我们", "Contact us"], path: "/contact" },
    { label: ["服务咨询", "Service enquiry"], path: "/consultation" },
    { label: ["咨询准备", "Enquiry preparation"], path: "/identity#consultation", status: ["咨询准备演示", "Preparation demo"] },
  ] },
];
export const directoryText = (label: Label, locale: Locale) => label[locale === "zh" ? 0 : 1];
