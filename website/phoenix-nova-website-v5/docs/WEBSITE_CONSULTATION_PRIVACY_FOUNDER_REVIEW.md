# Website privacy single source and CRM publication gate

Status: candidate only; not published or production approved. This record replaces the earlier duplicated publication paragraphs in this file. Historical text remains recoverable from PR #74 input SHA `db779da55fbd236c3c93eda6523427616b893c13`.

## Source of the reviewed text

- One bilingual privacy body: `lib/website-privacy-content.mjs`.
- Imported without legal rewording from PR #114, SHA `43ecf9d873727e8a6e2bc898647cc2c25621141b`, `components/public-privacy-page.tsx` (13 sections in each language).
- `components/public-privacy-page.tsx` renders that same object for both draft and approved display. The intake gate hashes the same complete title, introduction, headings and paragraphs. There is no independent environment-provided publication body.
- Website Terms retain the #114 source in `components/public-terms-page.tsx` and remain a review draft. They do not authorise paid services or establish service contracts.
- The legal layout, bilingual terms routes and legal links are integrated; unrelated #114 About/Contact page changes are outside this absorption and #114 must not be automatically closed.

## Default-off publication contract

The following conditions must all hold before the existing consultation form and receiver gateway are usable:

1. `WEBSITE_CONSULTATION_ENABLED=true`, existing separate receiver origin/token and source configuration are valid.
2. Founder publication approval is explicitly recorded in `WEBSITE_PRIVACY_APPROVED=true`.
3. `WEBSITE_PRIVACY_VERSION=website-consultation.v1` matches the existing consent schema.
4. `WEBSITE_PRIVACY_CONTENT_SHA256` equals the SHA-256 of UTF-8 `JSON.stringify(websitePrivacyContent)`. The gate recomputes the digest at runtime and also checks the source manifest. Changing either language without renewed content approval fails closed.
5. `WEBSITE_PRIVACY_LAUNCH_DATE` is a valid calendar date that is no later than the current Asia/Shanghai date. The date must be the actual approved publication date; the review date is not an effective date.
6. Legacy `WEBSITE_PRIVACY_POLICY_ZH` and `WEBSITE_PRIVACY_POLICY_EN` bindings are removed. Their presence fails closed; they can no longer replace the source text.
7. Privacy links are exactly the configured public origin plus `/zh/privacy` and `/en/privacy`, without query, fragment or alternate routes.

Without all approvals, `/zh/privacy` and `/en/privacy` remain readable, marked draft and noindex. The form stays in preparation mode and POST returns 503 without contacting the receiver. Default-off gating remains independent from legal page availability.

## Release evidence still required

Founder approval of the complete bilingual text, legal review, the actual launch date, confirmed processing locations and providers, real mailbox delivery, verified retention and backup expiry, deletion replay after recovery, real staff authentication and authorisation are separate gates. No flag is enabled by this code change. Synthetic fixtures use an explicit test approval only in isolated environments; they do not approve production. Existing Canonical migrations 0001–0037 and the intake payload/schema remain unchanged.

A release must record the candidate SHA, this content digest, approval record, effective date and deployment configuration together. The CRM record currently retains `consentVersion=website-consultation.v1`; the release evidence must retain the exact content digest corresponding to that version. Any later policy revision requires reviewing consent-version compatibility and renewed approval, not silently changing the meaning of existing receipts.
