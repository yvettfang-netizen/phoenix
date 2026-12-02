import Link from "next/link";
import type { Locale } from "./v5-site";
import styles from "./site-chrome-v3.module.css";

export function PublicLegalLinks({ locale, mainOrigin = "" }: { locale: Locale; mainOrigin?: string }) {
  return <nav className={styles.legalLinks} aria-label={locale === "zh" ? "网站法律信息" : "Website legal information"}>
    <Link prefetch={false} href={`${mainOrigin}/${locale}/privacy`}>{locale === "zh" ? "隐私政策" : "Privacy Policy"}</Link>
    <Link prefetch={false} href={`${mainOrigin}/${locale}/terms`}>{locale === "zh" ? "服务条款" : "Terms of Service"}</Link>
  </nav>;
}
