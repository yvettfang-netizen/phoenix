import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("bilingual public privacy and consultation routes are present and honest about intake state", async () => {
  const [privacy, consultation, prep, policy] = await Promise.all([
    read("app/[locale]/privacy/page.tsx"),
    read("app/[locale]/consultation/page.tsx"),
    read("components/consultation-preparation.tsx"),
    read("components/public-privacy-page.tsx"),
  ]);
  for (const source of [privacy, consultation]) {
    assert.match(source, /locale !== "zh" && locale !== "en"/);
    assert.match(source, /robots: \{ index: false, follow: false \}/);
  }
  assert.match(prep, /does not create a client/);
  assert.match(prep, /mailto:nova@phoenixnova.com.cn/);
  assert.match(prep, /href=\{`\/\$\{locale\}\/terms`\}/, "Consultation preparation must link Terms");
  assert.match(policy, /Assessment answers are not automatically sent to CRM/);
  assert.doesNotMatch(prep, /submission successful|提交成功/i);
});

test("legal pages and footer links are bilingual, substantive and remain noindex", async () => {
  const [privacyRoute, termsRoute, privacy, terms, layout, footer, footerCss] = await Promise.all([
    read("app/[locale]/privacy/page.tsx"),
    read("app/[locale]/terms/page.tsx"),
    read("components/public-privacy-page.tsx"),
    read("components/public-terms-page.tsx"),
    read("components/public-legal-layout.tsx"),
    read("components/site-ecosystem-content.tsx"),
    read("components/site-chrome-v3.module.css"),
  ]);
  for (const route of [privacyRoute, termsRoute]) {
    assert.match(route, /locale !== "zh" && locale !== "en"/);
    assert.match(route, /robots: \{ index: false, follow: false \}/);
  }
  assert.equal((privacy.match(/id: "privacy-/g) ?? []).length, 26, "Privacy must have 13 sections in both languages");
  assert.equal((terms.match(/id: "terms-/g) ?? []).length, 28, "Terms must have 14 sections in both languages");
  for (const phrase of ["180天", "24个月", "30天", "15个工作日", "180 days", "24 months", "30 days", "15 business days", "nova@phoenixnova.com.cn"]) {
    assert.ok(privacy.includes(phrase), "Privacy term missing: " + phrase);
  }
  assert.ok(privacy.includes("个人信息的处理主体为凤启环球信息科技（深圳）有限公司"), "Founder-approved Chinese controller must be fixed");
  assert.ok(privacy.includes("confirmed personal information handler"), "English policy must reflect the Founder-approved controller");
  assert.ok(privacy.includes("经确认的隐私及咨询联系邮箱：nova@phoenixnova.com.cn"), "Founder-approved contact mailbox must be fixed");
  assert.ok(privacy.includes("mailbox delivery") || privacy.includes("邮箱收件"), "Mailbox operations must still be verified before launch");
  assert.doesNotMatch(privacy, /拟由凤启环球信息科技（深圳）有限公司|Proposed responsible organisation/i, "Controller is no longer provisional");
  for (const phrase of ["收费", "退款", "未成年人", "AI", "知识产权", "Terms of Service", "refunds", "intellectual property"]) {
    assert.ok(terms.toLowerCase().includes(phrase.toLowerCase()), "Terms topic missing: " + phrase);
  }
  assert.match(layout, /localePath=\{"\/" \+ kind\}/);
  assert.match(layout, /localeHref=\{"\/" \+ otherLocale \+ "\/" \+ kind\}/);
  assert.match(footer, /localizedHref\(locale, "\/privacy"\)/);
  assert.match(footer, /localizedHref\(locale, "\/terms"\)/);
  assert.equal((footer.match(/<LegalFooterLinks locale=\{locale\}/g) ?? []).length, 2, "Both footer variants must show legal links");
  assert.match(footerCss, /\.legalLinks/);
  const classicFooter = await read("components/v5-site.tsx");
  assert.match(classicFooter, /href=\{`\/\$\{locale\}\/privacy`\}/, "Classic footer Privacy link missing");
  assert.match(classicFooter, /href=\{`\/\$\{locale\}\/terms`\}/, "Classic footer Terms link missing");
  assert.doesNotMatch(terms, /\[effective date\]|\[governing law\]|【[^】]+】/i);
  assert.doesNotMatch(privacy, /\[effective date\]|\[controller\]|【[^】]+】/i);
});
