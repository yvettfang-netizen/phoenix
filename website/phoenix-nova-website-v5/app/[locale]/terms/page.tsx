import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicTermsPage } from "@/components/public-terms-page";
import type { Locale } from "@/components/v5-site";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") return {};
  return {
    title: locale === "zh" ? "网站服务条款｜Phoenix Nova 凤启环球" : "Website Terms of Service | Phoenix Nova",
    description: locale === "zh"
      ? "阅读 Phoenix Nova 凤启环球网站服务条款，了解网站使用、AI 辅助、教育及专业服务、收费合同、知识产权与责任边界。"
      : "Read the Phoenix Nova website terms covering website use, AI assistance, professional services, fees and contracts, intellectual property and responsibilities.",
    robots: { index: false, follow: false },
  };
}

export default async function TermsPage({ params }: Props) {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  return <PublicTermsPage locale={locale as Locale} />;
}
