import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EducationLanding } from "@/components/education-landing";
import { env } from "cloudflare:workers";
import { freeAssessmentPreviewEnabled } from "@/lib/free-education-assessment";
import { catalogPreviewEnabled } from "@/lib/canonical-learning-catalog";
import { educationAlternates } from "@/lib/education-publication";
import { novaHallLoginHref } from "@/lib/nova-hall-login";

type Props = { params: Promise<{ locale: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") return {};
  const title = locale === "zh" ? "全球教育规划与智能学习" : "Global Education Planning & Intelligent Learning";
  const description = locale === "zh" ? "让每个孩子看见更大的世界。了解 Education Compass、全球升学规划、启明堂与 ASKWISE，连接课程、导师及家庭长期成长。" : "A world of opportunities. Explore Education Compass, global admissions, Nova Hall and ASKWISE for learning, tutor support and long-term family growth.";
  return { title, description, alternates: educationAlternates(locale), robots: { index: false, follow: false, nocache: true }, openGraph: { title: `${title}｜Phoenix Nova™`, description, type: "website", siteName: "Phoenix Nova™", locale: locale === "zh" ? "zh_CN" : "en_GB", images: [{ url: "/images/education-v3/education-hero.png", alt: title }] }, twitter: { card: "summary_large_image", title, description, images: ["/images/education-v3/education-hero.png"] } };
}
export default async function EducationPage({ params }: Props) {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  const settings = env as unknown as Record<string, unknown>;
  const loginHref = novaHallLoginHref(locale, settings.NOVA_HALL_LOGIN_ORIGIN, (await headers()).get("x-phoenix-request-origin"));
  return <EducationLanding locale={locale} loginHref={loginHref} freeAssessmentEnabled={freeAssessmentPreviewEnabled(settings)} catalogPreviewEnabled={catalogPreviewEnabled(settings, process.env.NODE_ENV)} />;
}
