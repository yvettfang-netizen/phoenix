import {
  websitePrivacyContent, websitePrivacyContentSha256, websitePrivacyConsentVersion,
} from "./website-privacy-content.mjs";

/** @param {Record<string, unknown>} env */
export async function websitePrivacyPolicy(env, today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" })) {
  if (env.WEBSITE_PRIVACY_APPROVED !== "true" ||
      env.WEBSITE_PRIVACY_VERSION !== websitePrivacyConsentVersion ||
      env.WEBSITE_PRIVACY_CONTENT_SHA256 !== websitePrivacyContentSha256) return null;
  // Legacy environment text must be removed: it must never override the reviewed source.
  if (env.WEBSITE_PRIVACY_POLICY_ZH !== undefined || env.WEBSITE_PRIVACY_POLICY_EN !== undefined) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(websitePrivacyContent)));
  const actualSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (actualSha256 !== websitePrivacyContentSha256) return null;
  const date = env.WEBSITE_PRIVACY_LAUNCH_DATE;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return null;
  const parsed = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return null;
  return { content: websitePrivacyContent, contentSha256: websitePrivacyContentSha256,
    consentVersion: websitePrivacyConsentVersion, effectiveDate: date };
}
