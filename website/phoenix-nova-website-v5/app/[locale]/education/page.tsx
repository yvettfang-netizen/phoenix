import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EducationLanding } from "@/components/education-landing";
import { env } from "cloudflare:workers";
import { freeAssessmentPreviewEnabled } from "@/lib/free-education-assessment";
import { catalogPreviewEnabled } from "@/lib/canonical-learning-catalog";
import { educationAlternates } from "@/lib/education-publication";
import { novaHallLoginHref } from "@/lib/nova-hall-login";
import { studentApplicationHubEntryReady } from "@/lib/student-application-entry.mjs";

type Props = { params: Promise<{ locale: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") return {};
  const title = locale === "zh" ? "香港教育资源与全球升学规划" : "Hong Kong Education & Global Admissions Planning";
  const description = locale === "zh" ? "查找香港学校资源与院校官方招生入口，了解六类教育服务、Education Compass、启明堂 Nova Hall 与问思 ASKWISE 的开放状态。" : "Explore Hong Kong school resources and official university entry points, six education services, Education Compass, Nova Hall and ASKWISE access status.";
  return { title, description, alternates: educationAlternates(locale), robots: { index: false, follow: false, nocache: true }, openGraph: { title: `${title}｜Phoenix Nova™`, description, type: "website", siteName: "Phoenix Nova™", locale: locale === "zh" ? "zh_CN" : "en_GB", images: [{ url: "/images/education-v3/education-hero.png", alt: title }] }, twitter: { card: "summary_large_image", title, description, images: ["/images/education-v3/education-hero.png"] } };
}
export default async function EducationPage({ params }: Props) {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  const settings = env as unknown as Record<string, unknown>;
  const loginHref = novaHallLoginHref(locale, settings.NOVA_HALL_LOGIN_ORIGIN, (await headers()).get("x-phoenix-request-origin"));
  const studentApplicationHubHref = studentApplicationHubEntryReady(settings) ? `/${locale}/family-center/student-application` : null;
  return <EducationLanding locale={locale} loginHref={loginHref} studentApplicationHubHref={studentApplicationHubHref} freeAssessmentEnabled={freeAssessmentPreviewEnabled(settings)} catalogPreviewEnabled={catalogPreviewEnabled(settings, process.env.NODE_ENV)} />;
}
