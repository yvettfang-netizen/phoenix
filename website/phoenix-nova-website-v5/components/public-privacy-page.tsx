import type { Locale } from "./v5-site";
import { PublicLegalLayout } from "./public-legal-layout";
import { websitePrivacyContent, websitePrivacyContentSha256 } from "@/lib/website-privacy-content.mjs";

export function PublicPrivacyPage({ locale, effectiveDate }: { locale: Locale; effectiveDate?: string }) {
  const content = websitePrivacyContent[locale];
  return <PublicLegalLayout
    locale={locale}
    kind="privacy"
    eyebrow="PRIVACY POLICY"
    title={content.title}
    introduction={content.introduction}
    sections={content.sections}
    contentSha256={websitePrivacyContentSha256}
    effectiveDate={effectiveDate}
  />;
}
