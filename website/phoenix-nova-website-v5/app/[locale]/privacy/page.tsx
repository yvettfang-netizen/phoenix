import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { env } from "cloudflare:workers";
import { PublicPrivacyPage } from "@/components/public-privacy-page";
import { websitePrivacyPolicy } from "@/lib/website-privacy-policy.mjs";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "zh" ? "隐私政策" : "Privacy policy",
    robots: { index: false, follow: false },
  };
}

export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  const policy = await websitePrivacyPolicy(env as Record<string, unknown>);
  return <PublicPrivacyPage locale={locale} effectiveDate={policy?.effectiveDate} />;
}
