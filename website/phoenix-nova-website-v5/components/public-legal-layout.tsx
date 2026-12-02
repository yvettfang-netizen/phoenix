import Link from "next/link";
import { SiteFooter, SiteHeader, type Locale } from "./v5-site";
import styles from "./public-legal.module.css";

export type LegalSection = {
  id: string;
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
};

export function PublicLegalLayout({
  locale,
  kind,
  eyebrow,
  title,
  introduction,
  sections,
  contentSha256,
  effectiveDate,
}: {
  locale: Locale;
  kind: "privacy" | "terms";
  eyebrow: string;
  title: string;
  introduction: string;
  sections: readonly LegalSection[];
  contentSha256?: string;
  effectiveDate?: string;
}) {
  const zh = locale === "zh";
  const otherLocale = zh ? "en" : "zh";
  return (
    <main className="center-page" lang={zh ? "zh-Hans" : "en"}>
      <SiteHeader locale={locale} page="home" localePath={"/" + kind} />
      <article className={styles.document} aria-labelledby="legal-title"
        data-privacy-content-sha256={contentSha256} data-publication-state={effectiveDate ? "approved" : "draft"}>
        <div className={"shell " + styles.container}>
          <header className={styles.intro}>
            <p className={styles.eyebrow}>{eyebrow}</p>
            <h1 id="legal-title">{title}</h1>
            <p className={styles.lead}>{introduction}</p>
            <p className={styles.version}>
              {effectiveDate
                ? (zh ? "版本 V1.0 · 生效日期：" : "Version 1.0 · Effective date: ") + effectiveDate
                : zh
                ? "版本 V1.0 · 2026年11月29日审阅稿 · 生效日期以正式批准发布时公告为准"
                : "Version 1.0 · Review draft dated 29 November 2026 · Effective date to be confirmed on approved publication"}
            </p>
            {!effectiveDate && <p className={styles.notice}>
              {zh
                ? "当前为网站候选审阅文本。正式上线前仍须核对处理主体、技术部署、第三方服务商与适用法律，并完成法律及 Founder 审核。"
                : "This is a candidate website text for review. The controller, live configuration, service providers and applicable laws must be verified, followed by legal and Founder approval before publication."}
            </p>}
          </header>
          <div className={styles.body}>
            <nav className={styles.toc} aria-label={zh ? "本页目录" : "On this page"}>
              <h2>{zh ? "本页目录" : "Contents"}</h2>
              <ol>
                {sections.map((section, i) => (
                  <li key={section.id}>
                    <a href={"#" + section.id}>
                      <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className={styles.sections}>
              {sections.map((section, i) => (
                <section className={styles.section} id={section.id} key={section.id} aria-labelledby={section.id + "-title"}>
                  <p className={styles.sectionNumber}>{String(i + 1).padStart(2, "0")}</p>
                  <h2 id={section.id + "-title"}>{section.heading}</h2>
                  {section.paragraphs.map((paragraph, j) => <p key={j}>{paragraph}</p>)}
                  {section.bullets && <ul>{section.bullets.map((bullet, j) => <li key={j}>{bullet}</li>)}</ul>}
                </section>
              ))}
            </div>
          </div>
          <nav className={styles.related} aria-label={zh ? "法律及联络页面" : "Legal and contact pages"}>
            <Link href={"/" + locale + "/privacy"} aria-current={kind === "privacy" ? "page" : undefined}>
              {zh ? "隐私政策" : "Privacy Policy"}
            </Link>
            <Link href={"/" + locale + "/terms"} aria-current={kind === "terms" ? "page" : undefined}>
              {zh ? "服务条款" : "Terms of Service"}
            </Link>
            <Link href={"/" + locale + "/consultation"}>{zh ? "咨询准备" : "Consultation"}</Link>
            <a href="mailto:nova@phoenixnova.com.cn">nova@phoenixnova.com.cn</a>
          </nav>
        </div>
      </article>
      <SiteFooter locale={locale} localeHref={"/" + otherLocale + "/" + kind} />
    </main>
  );
}
