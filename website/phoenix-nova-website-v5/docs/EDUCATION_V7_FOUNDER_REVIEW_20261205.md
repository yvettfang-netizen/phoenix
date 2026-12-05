# Education V7 founder review

**Status: Draft for visual and product acceptance. Production deployment is not authorized.**

## Candidate scope

- Base: latest `main` at `6a9f4562872bc93246352b11598d73aff3bd38d3`.
- Surface: Education inside the existing Phoenix Nova V5 website. No separate site, login system, permission model, account database, or migration is added.
- Layout order: Hong Kong hero; four Hong Kong education resource cards; six education services; Education Compass; Nova Hall and ASKWISE; adviser consultation; shared V5 footer.
- Master, undergraduate, school-entry, academic-development, bespoke, doctoral, and application-window prices appear on their related bilingual detail routes, not on the Education landing page. No checkout or automated contract quote is added.
- Existing programme catalogue remains 404 and is not promoted in navigation, metadata, or sitemap. Service detail routes retain `noindex`; candidate robots and sitemap gates remain closed.

## School data and fees

The school search continues to use the official EDB location dataset. The most recent recorded independent recheck is **2026-11-04**, not a fresh fetch in this redesign: `https://www.edb.gov.hk/attachment/en/student-parents/sch-info/sch-search/sch-location-info/SCH_LOC_EDB.json`; HTTP 200; `Last-Modified: 2026-10-02`; 3,496 source rows; 3,481 unique school-code/session keys; SHA-256 `6CE338319E4E09482CA2CD19DCFE909FFBD3203C6D6F299F2BA96E0402395709`. The dataset provenance retains source URL, retrieval date, record count and hash. The existing field map keeps source names, district, school stage, funding and safe official homepage separately. The source does not establish teaching language, curriculum, fees, legal form, non-profit status or application cycles; those remain unmodeled or pending. See `EDUCATION_PR38_SOURCE_RECHECK_20261104.md` and `lib/data/education-schools-official.json`.

The Eight UGC-funded university cards and profiles continue to use the official UGC directory and each institution's verified official entry links. The cards do not infer course, fee, eligibility, or intake facts from institution names.

The fee detail pages use the most recent explicit Founder decisions recorded in `EDUCATION_SERVICE_PRICING_FOUNDER_REVIEW_20261128.md` on branch `codex/education-service-pricing-review-20261128`, source tip `2335a79aff12b4bb55fe7fd312872c2d318fdec5`. These supersede older conflicting draft prices: master's ¥19,800/¥39,800/¥80,000/¥100,000+; undergraduate ¥19,800/¥39,800/¥49,800/¥69,800/¥100,000+; school entry from ¥19,800; academic transition ¥138,000/150 lessons, ¥258,000/300 lessons and ¥398,000/500 lessons; Discovery ¥39.9 and adviser Review ¥980; PhD/DBA quoted after assessment. Written service scope, refund conditions, eligibility and third-party costs remain subject to the cited decisions and signed terms; the site makes no admission or score guarantee. No checkout, payment or contract automation is exposed.

## Product-entry verification

- **Nova Hall:** the Education page uses the existing `novaHallLoginHref()` generator. It only renders a sign-in link for the configured official Core origin; the local candidate has no production Core session/provider. Teacher, student, and unauthorized identity redirects were not verifiable in this local environment and remain a required product acceptance check.
- **ASKWISE:** there is no confirmed Core-integrated login entry in this V5 website. The page labels the product and its learning-support relationship, but keeps its entry disabled and states that it is not connected. This does not satisfy a live ASKWISE handoff; do not describe it as open until its approved destination and authorization flow are verified.
- **Adviser consultation:** the page links to the existing `/consultation/education` privacy-noticed form. The landing adds no collection fields or CRM/API writes; the existing form collects service choice, email, and explicit consent.
- No new student data collection, order, CRM write, or product API connection is added.

## Validation record

Local results before remote CI:

- TypeScript: `npm run typecheck` — PASS, exit 0.
- Focused ESLint on changed page/component/test files — PASS, exit 0. The repository `npm run lint` wrapper could not start because Git Bash was denied by this Windows environment.
- Vinext production build: `node node_modules/vinext/dist/cli.js build` — PASS, exit 0. The normal Bash wrapper could not start in this Windows environment.
- Education source, model and publication tests — PASS, 6/6, exit 0.
- Education landing/Worker tests — NOT PASS locally: all six could not start Miniflare because Windows `workerd` terminated with access violation `0xc0000005` / stack overflow. This is a runtime startup failure before assertions; the suite remains required in Linux CI.
- Browser suite and screenshots — remote Linux CI PASS on current PR HEAD `665b1df1d9380a71122ef3ddc30bc8d0a0b0c7c2`: 14 checks passed across Chinese/English at 1440/768/390/320 px, including no horizontal overflow, locale navigation, six service routes, school cards, Compass state, adviser route, accessibility, footer, and no-JS. Knowledge browser checks: 148 passed; readiness browser checks: 75 passed; anonymous Education 8+4 scenarios passed at 390/1440 px.
- Current SHA CI V2: [Education run 47482160414](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160414), [Website run 47482160473](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160473), [Identity 47482160472](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160472), [Health 47482160436](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160436), [Family Service 47482160400](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160400), [Family Student 47482160404](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160404), [P0 Learning Catalog 47482160525](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160525), [Canonical 0037 47482160444](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160444), and [Canonical 0035 / FULL_FALLBACK 47482160529](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160529) all PASS. P0 Learning Catalog PG17 first returned upstream HTTP 503 despite prior-SHA success; only that failed PG17 job was rerun and it passed.
- [Screenshot and browser evidence artifact](https://github.com/yvettfang-netizen/phoenix/actions/runs/47482160414/artifacts/15916792362) includes full-page Chinese and English screenshots at 1440/768/390/320 px plus hero, Compass, footer, Knowledge, Readiness and browser-result evidence. Artifact expires 2026-12-19.
- The implementation and browser evidence correspond to `665b1df1d9380a71122ef3ddc30bc8d0a0b0c7c2`, based on latest `main` `6a9f4562872bc93246352b11598d73aff3bd38d3`. The final evidence-record update is documentation only; PR #145 remains Draft for Founder visual/product acceptance. The PR metadata contains the current branch HEAD and compare state.
- The Windows local Worker preview also hit the `workerd` startup boundary; remote Linux CI supplied the passing browser/Worker evidence above.

## Staging, release and rollback

- Before any Staging publication, Founder acceptance must cover the screenshots, bilingual copy, layout at 320/390/768/1440 px, fee detail pages, school-data claims, Core role destinations, and the ASKWISE entry gap.
- Keep candidate `noindex`; do not bind a formal domain, open robots/sitemap indexing, deploy production, or change DNS as part of this PR.
- No database or migration impact. No backups or migration plan are required because no database change is proposed.
- Before deployment, rollback is to leave/close this draft PR and retain the current V5 candidate. If a later authorized Staging publication occurs, restore the prior immutable Sites version and recheck `noindex`; no database rollback is required.
- Review/merge status: PR #145 is open as Draft; CI V2 passed. Founder visual/product acceptance remains pending. No independent review approval is claimed or required for this Founder preview package.
