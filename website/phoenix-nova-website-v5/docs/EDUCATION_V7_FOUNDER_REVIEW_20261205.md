# Education V7 founder review

**Status: Draft for visual and product acceptance. Production deployment is not authorized.**

## Candidate scope

- Base: latest `main` at `6a9f4562872bc93246352b11598d73aff3bd38d3`.
- Surface: Education inside the existing Phoenix Nova V5 website. No separate site, login system, permission model, account database, or migration is added.
- Layout order: Hong Kong hero; four resource categories (Hong Kong universities, Macao universities, Hong Kong schools, overseas universities); six education services; Education Compass; Askwise Island official map and three product entries; adviser consultation; shared V5 footer.
- Master, undergraduate, school-entry, academic-development, bespoke, doctoral, and application-window prices appear on their related bilingual detail routes, not on the Education landing page. No checkout or automated contract quote is added.
- Existing programme catalogue remains 404 and is not promoted in navigation, metadata, or sitemap. Service detail routes retain `noindex`; candidate robots and sitemap gates remain closed.
- The full route/status inventory is in `EDUCATION_V71_ROUTE_REGISTER.md`. Faculty and Department entity types are now part of the model; no Faculty, Department, Programme or AdmissionCycle records are seeded or exposed as open pages without verified official sources.

## School data and fees

The school search continues to use the official EDB location dataset. The most recent recorded independent recheck is **2026-11-04**, not a fresh fetch in this redesign: `https://www.edb.gov.hk/attachment/en/student-parents/sch-info/sch-search/sch-location-info/SCH_LOC_EDB.json`; HTTP 200; `Last-Modified: 2026-10-02`; 3,496 source rows; 3,481 unique school-code/session keys; SHA-256 `6CE338319E4E09482CA2CD19DCFE909FFBD3203C6D6F299F2BA96E0402395709`. The dataset provenance retains source URL, retrieval date, record count and hash. The existing field map keeps source names, district, school stage, funding and safe official homepage separately. The source does not establish teaching language, curriculum, fees, legal form, non-profit status or application cycles; those remain unmodeled or pending. See `EDUCATION_PR38_SOURCE_RECHECK_20261104.md` and `lib/data/education-schools-official.json`.

The Eight UGC-funded university cards and profiles continue to use the official UGC directory and each institution's verified official entry links. The cards do not infer course, fee, eligibility, or intake facts from institution names.

The fee detail pages use the most recent explicit Founder decisions recorded in `EDUCATION_SERVICE_PRICING_FOUNDER_REVIEW_20261128.md` on branch `codex/education-service-pricing-review-20261128`, source tip `2335a79aff12b4bb55fe7fd312872c2d318fdec5`. These supersede older conflicting draft prices: master's ¥19,800/¥39,800/¥80,000/¥100,000+; undergraduate ¥19,800/¥39,800/¥49,800/¥69,800/¥100,000+; school entry from ¥19,800; academic transition ¥138,000/150 lessons, ¥258,000/300 lessons and ¥398,000/500 lessons; Discovery ¥39.9 and adviser Review ¥980; PhD/DBA quoted after assessment. Written service scope, refund conditions, eligibility and third-party costs remain subject to the cited decisions and signed terms; the site makes no admission or score guarantee. No checkout, payment or contract automation is exposed.

## Product-entry verification

- **Nova Beacon / Student Application Hub:** external brand is “启明塔 · NOVA BEACON”. It reuses the bilingual #122 routes and implementation. PR #122 is open/Draft and absent from latest `main`; therefore this candidate keeps “开启升学之旅 →” disabled and labels the entry pending. The link requires the #122 private runtime, Family/Canonical flags and a separate entry enable flag; #121 adds no profile, upload, review or account code. The #122 page itself gates sign-in, authorization and private APIs.
- **Nova Hall:** the Education page uses the existing `novaHallLoginHref()` generator. It only renders a sign-in link for the configured official Core origin; the local candidate has no production Core session/provider. Teacher, student, and unauthorized identity redirects were not verifiable in this local environment and remain a required product acceptance check.
- **ASKWISE Gate:** there is no confirmed Core-integrated login entry in this V5 website. The page labels the product and its learning-support relationship, but keeps “开启问思之旅 →” disabled and states that it is not connected. Do not describe it as open until its approved destination and authorization flow are verified.
- Three matched champagne-gold SVG building icons sit below the supplied official Askwise Island map: lighthouse (Nova Beacon), learning hall (Nova Hall), and wisdom gate (ASKWISE). The exact image asset is recorded in `EDUCATION_V71_ROUTE_REGISTER.md`; it is displayed intact without editing its composition.
- **Adviser consultation:** the page links to the existing `/consultation/education` privacy-noticed form. The landing adds no collection fields or CRM/API writes; the existing form collects service choice, email, and explicit consent.
- No new student data collection, order, CRM write, or product API connection is added.

## Validation record

The working tree is based on latest `main` `6a9f4562872bc93246352b11598d73aff3bd38d3` and PR #121. The live PR #121 head before this three-entry amendment is `2152c252ae5632162da49e311ea910f1de45e3df`; the current map and three-entry changes are still local and have no remote CI result yet.

- TypeScript: `npm run typecheck` — PASS, exit 0 on the current local changes.
- Focused ESLint on changed page/component/test files — PASS, exit 0. The repository `npm run lint` wrapper could not start because Git Bash was denied by this Windows environment.
- Vinext production build: `node_modules/.bin/vinext.cmd build` — PASS, exit 0 on the current local changes. Build output contained existing non-fatal Vinext/Vite optimize-import and source-map warnings.
- Education knowledge, school-source, security and search tests — PASS, 12/12, exit 0.
- Nova Beacon feature-gate unit test — PASS, 1/1, exit 0; absent or unsafe runtime flags keep the link closed.
- Education landing/Worker tests — NOT PASS locally: all 7 tests could not start Miniflare because Windows `workerd` terminated with access violation `0xc0000005` / stack overflow. This is a runtime startup failure before assertions.
- Browser suite and updated route rendering — NOT RUN locally: the production Worker preview is unavailable for the same Windows `workerd` startup failure. The exact new PR #121 head must receive the applicable CI V2 Education/Website route.
- Full-page screenshots of this three-entry candidate are pending the exact-head remote Linux browser run. Prior screenshots from SHA `2152c252...` do not include the three new buildings and are not Founder evidence for this amendment.

## Staging, release and rollback

- Before any Staging publication, Founder acceptance must cover exact-head screenshots of the three product buildings and entries, bilingual copy, layout at 320/390/768/1440 px, fee detail pages, school-data claims, Core role destinations, #122's pending entry state, and the ASKWISE entry gap.
- Keep candidate `noindex`; do not bind a formal domain, open robots/sitemap indexing, deploy production, or change DNS as part of this PR.
- No database or migration impact. No backups or migration plan are required because no database change is proposed.
- Before deployment, rollback is to leave/close this draft PR and retain the current V5 candidate. If a later authorized Staging publication occurs, restore the prior immutable Sites version and recheck `noindex`; no database rollback is required.
- Review/merge status: this work continues the existing PR #121. It remains unmerged and requires fresh CI V2 and review on the updated head. PR #145 remains open until route/content transfer is verified; this note does not close it. Founder visual/product acceptance remains pending.
