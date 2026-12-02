import Link from "next/link";
import type { Locale } from "./v5-site";

export function PublicLegalLinks({ locale, mainOrigin = "" }: { locale: Locale; mainOrigin?: string }) {
  return <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "1rem" }}>
    <Link prefetch={false} href={`${mainOrigin}/${locale}/privacy`}>{locale === "zh" ? "隐私政策" : "Privacy Policy"}</Link>
    <Link prefetch={false} href={`${mainOrigin}/${locale}/terms`}>{locale === "zh" ? "服务条款" : "Terms of Service"}</Link>
  </span>;
}
