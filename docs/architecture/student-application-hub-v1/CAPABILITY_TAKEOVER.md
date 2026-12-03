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

The current local source audit could read #9. For #25, #26 and #27, this round verified the remote commit and PR state and reviewed the current implementation. Their historical source-level equivalence remains unverified in this checkout.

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
| #25 original-byte and upload conflict UX | Existing native and Web Hub clients call the same versioned API | Native contract and real PostgreSQL upload/replay/conflict cases | WeChat Developer Tools and authorized iOS/Android flows |
| #26 staff login and permission controls | Existing Core STAFF session, organization binding and Corporate OS CRM gateway | Staff assertion and HTTP tests cover current session, project/organization mismatch and revoke | Real Core issuer, staff assignments and approved host binding |
| #27 mini-program packaging and client boundary | Existing Family OS home and Hub subpackage with the existing API client | Native contract and gated test-build validation preserve HTTPS and legal-domain checks | Authorized test AppID, login, legal domains and devices |
| Legacy isolated student/consultation storage | Canonical student person, family, document and Service Project references | One revision chain, multiple authorized students, immutable snapshot references, cross-family denial | Target schema provisioning and current consent evidence |
| Backup and restoration | Canonical encrypted originals and scoped encrypted backup harness | Clean isolated restore preserves project domains, report decisions, digests and authorization fences | Target-host ACL, static encryption, key recovery and full audit disaster recovery |

## Acceptance boundaries

Project requirements are configured per authorized Education Service Project. The candidate supplies shared profile and material capabilities for different education levels. Approved service-specific checklists and named users still require business acceptance.

The current source does not activate candidates 0038/0039 or modify formal migrations 0001–0037. Project discovery uses the formal Service Project records and the Hub's scoped candidate functions. A target installation needs its own approval.

The adviser report is manually written, reviewed and independently approved against a pinned snapshot. Automated school matching remains `NOT_IMPLEMENTED`.

Source PR retirement requires current-version business acceptance and capability coverage review. #9 and #27 remain open. The prior close-only states of #25 and #26 are recorded as history. `RELEASE_READY` remains unset.

The current exact SHA, Actions runs and archive digests are recorded in governance PR #126. See [acceptance](ACCEPTANCE.md) for the executable entry points and outstanding host, Core and native-device evidence.
