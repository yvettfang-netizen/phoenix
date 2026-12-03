# Student Application Hub capability takeover

The candidate belongs to Draft #122 and the existing Core, Canonical, Family OS, Corporate OS CRM and Service Project owners. This register describes the current source adaptation and the evidence needed for retirement. It records engineering coverage independently from target-host and named business acceptance.

## Sources

| Source PR | Source commit | Verified remote state |
| --- | --- | --- |
| #9 | `c03af7ceeee508d75ac5cd4c9d01b780b1e6ca83` | Open, unmerged |
| #25 | `e2c78186ccef2c441459eabc89276daadd771cd6` | Closed, unmerged |
| #26 | `fee6c9eb47f3f6b63b331069247e3cb8d5eb88f6` | Closed, unmerged |
| #27 | `89089831155df0b89d0835451dba5354cc628f78` | Open, unmerged |

These states were read from GitHub on 2026-12-03. This work did not close or merge a source PR. Recovery of `1494235f` remains a separate source-rescue task. The current candidate uses the available source commits above.

The source audit read all four available commits. The source anchors below describe selective adaptation, not a whole-PR merge or proof of complete behavioral equivalence.

| Source | Source anchors under `Phoenix Compass/education compass` | Adaptation decision |
| --- | --- | --- |
| #25 | `masters/materials/index.js` lines 590–725 and `index.wxml` lines 137–150; `services/masters.js` upload and parser-retry operations | Preserve the useful local-file retry, replacement, conflict and manual-review behavior in the unified Hub. Legacy local paths must not enter rendered page data, and retries must retain the original request key and session rather than inherit a different account. Dedicated parser retry remains a gap. |
| #26 | `server/src/masters/workbench-auth.ts` lines 12–17, 54–99 and 121–128 | Do not copy the separate one-time-code login, staff registry or role-grant UI. Core supplies the sole staff session, while Canonical organization, case and project assignments supply scope. Live staff provisioning and revocation still need target acceptance. |
| #27 | `app.json` lines 20–37, `masters/config/masters.js`, `masters/services/masters.js` and the seven `masters/*` pages | Adapt material/profile/project behavior into the existing Family OS Hub subpackage and shared API client. Do not retain the old consultation API or parallel workbench login. DevTools and real devices require separate evidence. |

## Capability and ownership

Paths below are relative to the repository root. The Hub server module is `Phoenix Compass/education compass/server/src/student-application-hub`.

| Source capability | Current owner and implementation | Engineering evidence | Remaining acceptance |
| --- | --- | --- | --- |
| #9 consultation fields and CV-first intake | Canonical profile revisions, Hub `profile-http.ts` and `profile-store.ts`, Family Web and native editors | Profile HTTP tests cover multiple records, concurrent revisions, history and adulthood | Business review of the declared fields across education stages |
| #9 independent material uploads | Canonical documents and versions, Hub `documents.ts`, `material-http.ts` and `material-store.ts` | Real multipart originals above 512 KiB, retries, replacement, independent originals, rejection and downloads | Approved host storage, key custody and retention operations |
| #9 PDF/DOCX/JPG/PNG validation and parsing | Hub `documents.ts` and isolated `document-parser.ts` | Unit and HTTP cases cover byte/type checks, active content, text evidence and image manual review | Actual device file selection and representative authorized document acceptance |
| #9 extraction confirmation and conflict handling | Hub `field-review.ts`, Canonical review candidate and Family editors | Evidence indices, locations, explicit conflicts, target rows, stale revision and append-only decisions | Named student or guardian review of supported fields and scans |
| #9 material completeness | Existing Service Project requirements and Hub `material-requirements.ts` | School-status requirements, configured additional categories and all live shared materials | Approved checklists for kindergarten, school, undergraduate, master, doctoral and overseas services |
| #9 adviser review and report | Project snapshot, material/field decisions, review and independent approval candidates | Real HTTP covers exact project scope, sources, author self-approval denial, approval revisions and correction requests | Named adviser and independent business approver |
| #9 report payload and assistance stages | Current project review stores a summary and sourced assessment entries | Exact approved revision is bound to the snapshot and exports | Full legacy report fields and assistance-stage mapping remain partially adapted |
| #9 consultation lifecycle, assignment and report jobs | Core identity and existing CRM/Service Project own the current workflow | Current snapshot/review/material decisions are exercised | Legacy consultation states, document-request queue and report-job retry lifecycle have no one-to-one migration in this candidate; business retirement remains pending |
| #9 PDF/XLSX delivery | Hub `project-review-exports.ts` and `project-delivery.ts` use the approved Canonical revision | Browser reads approved report and source, checks XLSX contents, downloads and revokes both exports | Target document viewers, device downloads and business sign-off |
| #9 application history | Formal Canonical Education application and status-event records | Family HTTP history omits unrelated student and staff data | Business review of application lifecycle display |
| #25 original-byte and upload conflict UX | Existing native and Web Hub clients call the same versioned API; native failed uploads retain the original picker file, request key and expected revision in memory | Native transport and page contracts cover lost-response replay, session fences, temporary-file expiry, permission failures and cleanup; real PostgreSQL tests cover API replay/conflicts | Actual interruption recovery and picker visibility lifecycle in WeChat Developer Tools and authorized iOS/Android flows remain unverified |
| #25 parser retry and manual fallback | Current Hub preserves exact-version extraction evidence and explicit manual review | Scanned/unreliable content remains manual; no fabricated OCR result | Dedicated authorized, bounded parser-retry operation and UI are not yet adapted |
| #26 staff login and permission controls | Existing Core STAFF session, organization binding and Corporate OS CRM gateway | Staff assertion and HTTP tests cover current session, project/organization mismatch and revoke | Real Core issuer, staff assignments and approved host binding |
| #27 mini-program packaging and client boundary | Existing Family OS home and Hub subpackage with the existing API client | Native contract and gated test-build validation preserve HTTPS and legal-domain checks | Authorized test AppID, login, legal domains and devices |
| Legacy isolated student/consultation storage | Canonical student person, family, document and Service Project references | One revision chain, multiple authorized students, immutable snapshot references, cross-family denial | Target schema provisioning and current consent evidence |
| Backup and restoration | Canonical encrypted originals and scoped encrypted backup harness | Clean isolated restore preserves project domains, report decisions, digests and authorization fences | Target-host ACL, static encryption, key recovery and full audit disaster recovery |

## Acceptance boundaries

### Parser retry gap

Legacy #25 `server/src/masters/document-operations.ts` updates extraction state and the consultation version. That operation cannot be copied onto immutable Canonical document versions. The Hub currently inspects the true original once before sealing it; `material-store.ts` validates and decrypts that same version on reads. Parser retry is therefore still **NOT_IMPLEMENTED**, independently of network upload retry.

The required adaptation is a bounded, authorized re-inspection of the stored current original with encrypted, append-only attempt evidence. It must preserve the original version/digest, bind the parser revision and attempt to later field review, replay the same idempotency key without a new attempt, reject mismatched replay, and recheck consent/current version before committing. Replacement, withdrawal or loss of authorization must deny it. New attempts must never silently change evidence indices already used by a family or staff decision or a shared project snapshot. Both the new evidence and its grant dependencies need the clean-restore tests. No client-supplied parsed fields or original bytes may enter this operation. Image-only and scanned input remains manual review without OCR or external AI.

Project requirements are configured per authorized Education Service Project. The candidate supplies shared profile and material capabilities for different education levels. Approved service-specific checklists and named users still require business acceptance.

The current source does not activate candidates 0038/0039 or modify formal migrations 0001–0037. Project discovery uses the formal Service Project records and the Hub's scoped candidate functions. A target installation needs its own approval.

The adviser report is manually written, reviewed and independently approved against a pinned snapshot. Automated school matching remains `NOT_IMPLEMENTED`.

Source PR retirement requires current-version business acceptance and capability coverage review. #9 and #27 remain open. The prior close-only states of #25 and #26 are recorded as history. `RELEASE_READY` remains unset.

The current exact SHA, Actions runs and archive digests are recorded in governance PR #126. See [acceptance](ACCEPTANCE.md) for the executable entry points and outstanding host, Core and native-device evidence.
