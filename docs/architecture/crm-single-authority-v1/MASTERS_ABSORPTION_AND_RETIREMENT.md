# Masters CRM Absorption and Retirement Register

Updated: 2026-12-02 (Asia/Shanghai)

## Authority and scope

- #74 is the sole Corporate OS CRM authority for leads, clients, opportunities, adviser assignment, and pre-contract follow-up.
- Core owns employee authentication, RBAC, organization binding, and revocation. Canonical is the durable business-data authority.
- Education and Service Project own specialist admissions workflow, application materials, reports, and delivery. Family OS exposes only consent-scoped submission, progress, and report access.
- This register records capability disposition. It does not claim operational acceptance, authorize deployment, close a PR, or retire a running system.

## Fixed evidence baseline

These are the source SHAs recorded in the existing #126 CRM_RETIREMENT_REGISTER.csv and related PR descriptions. They are historical review inputs, not independently verified live remote HEADs.

| Ref | Recorded source SHA | Evidence / note |
|---|---|---|
| main | 6cc96bcbee365baa8ac1e1950349338003cb8b86 | #126 current CRM baseline |
| #9 | c03af7ceeee508d75ac5cd4c9d01b780b1e6ca83 | #126 path matrix input. PR body also records accepted/tested candidate ebeaa1538eaf8c1476b1c63b6d7e77f6b42c4c44. Reconcile live HEAD before closure. |
| #25 | e2c78186ccef2c441459eabc89276daadd771cd6 | #126 path matrix input and source archive |
| #26 | fee6c9eb47f3f6b63b331069247e3cb8d5eb88f6 | #126 path matrix input |
| #27 | 89089831155df0b89d0835451dba5354cc628f78 | #126 path matrix input |
| #122 | 6e0860e66a422eb831765bbe9ce28022c4749d9a | #126 current downstream candidate; synthetic CI evidence only |
| #126 | bd21b895892fc51eadb66c3f376bfd996dc3083e | Existing governance packet baseline |

Before a close decision, refresh each PR's live head SHA, state, CI, and branch ref. #126's existing path/blob evidence remains authoritative for reviewed history and should not be repeated.

## Capability absorption matrix

| Legacy capability | Disposition | Destination / required acceptance |
|---|---|---|
| CV upload intake | Retain and adapt | Education/Service Project intake linked to #74 client and a scoped project. Verify file type/size, private storage, download authorization, replacement, and deletion/withdrawal behavior. |
| Guided intake without CV | Retain and adapt | Same intake and Canonical client/project record as CV path. Verify both paths converge without duplicate clients or lost idempotency. |
| Seven application-material classes and original attachments | Retain, parity unverified | Canonical-backed Service Project material records. Verify all seven classes, original-byte hashes, metadata/version links, object-level access, withdrawal, and restore. |
| Parsing and extracted fields | Retain only as assisted workflow | Education/Service Project. Verify provenance, parser output version, and no silent overwrite. No automatic school matching is implied. |
| Field conflicts and human confirmation | Retain | Versioned material review with explicit conflict resolution and stale-version rejection. |
| Adviser assignment and follow-up | Covered in authority; specialist linkage needs acceptance | #74 owns CRM assignment/follow-up. Service Project links the accepted CRM client and authorized adviser to the admissions project. No separate Masters role table. |
| Application status | Retain and adapt | Service Project owns admissions-stage status. CRM status remains lead/opportunity lifecycle and must not duplicate project stage. |
| Report edit, review, approval, release, withdrawal | Retain, parity unverified | Education/Service Project. Verify role separation, immutable report/version reference, approval audit, release access, withdrawal/revocation, and no old link access. |
| PDF/XLSX export | Retain, parity unverified | Existing professional report service. Verify exports reflect the approved version and are denied after access revocation or report withdrawal. |
| WeChat Mini Program subpackage and interactions | Retain and adapt | Existing Mini Program navigation/build. Port only the client-side workflow and regression behavior. Verify package boundaries and actual authorized test AppID/device flows. |
| Idempotency, revocation and historical regression cases | Retain as behavioral requirements | Port tests to current Canonical/Core/Service interfaces. Do not transplant legacy DB drivers, tables, or staff sessions. |
| Standalone Masters CRM | Retire after data/runtime review | No second customer database or runtime authority. |
| One-time staff login codes and Masters employee sessions | Retire | Core is the sole employee identity/session provider. |
| masters_staff, independent role grants and Founder bootstrap | Retire | Core RBAC with named organization and business-object scope. |
| Unscoped cross-organization access | Prohibited | Every access decision must bind principal, organization, client/project object, action, validity, and revocation state. |
| Independent Masters database/schema | Retire after data reconciliation | Canonical is the sole durable business-data authority. Preserve source and verified recovery material. |

## Acceptance plan and status

No Masters capability is marked FUNCTIONAL_VERIFIED by this register. The legacy #9 evidence records historical synthetic PostgreSQL/HTTP and encrypted isolated restore tests. #25/#27 record historical WeChat/device/package evidence. Those results are pinned to legacy SHAs and do not establish behavior on #74/#122 or current runtime.

Required evidence on the selected current integration candidate:

1. Pin current main, #74, #122, and legacy PR heads. Record source SHA, artifact digest, deployed runtime SHA, and configuration version.
2. Verify Core STAFF sign-in, named roles, organization/client/project scope, role separation, session revocation, and post-revocation denial.
3. Run PostgreSQL 16 and 17 regressions for both intake routes, all seven material classes, original attachment hash and private download, replacement/versioning, parsing conflicts and human confirmation, idempotency, assignment, and organization isolation.
4. Run report edit/review/approval/release/withdrawal with version-bound PDF/XLSX exports. Verify previous URLs and stale versions are denied after withdrawal or revocation.
5. Run actual authorized Mini Program build and interaction tests, then device flows on supported iOS and Android where available. Keep synthetic, developer-tools, and real-device evidence distinct.
6. Verify backup/restore for Canonical records and attachment objects together. Confirm restored permissions, report versions, withdrawals, audit history, and denied access.
7. Complete a human adviser/business-owner walkthrough using synthetic student data. Record tester, time, candidate SHA, build, redacted case/request IDs, and result.
8. Inventory old services, databases, scheduled jobs, object stores, DNS, credentials, consumers, external integrations, real-data locations, retention duties, and tested recovery owners.

## Retirement gates for #9, #25, #26, and #27

All four remain KEEP / NOT SAFE_TO_CLOSE until each selected professional capability has a destination and current-version functional acceptance, and the old data/runtime inventory and recovery evidence are complete.

- #9, #25: do not close until all retained intake, seven-class attachment, conflict, reporting/export, withdrawal, and Mini Program workflows have disposition and required destination tests.
- #26: never restore its independent one-time code, employee session, masters_staff authorization, or Founder bootstrap. Close only after Core-authenticated staff workflows and audit/revocation acceptance replace needed behavior, and its unique tests are mapped.
- #27: packaging has no independent CRM authority. Retire with #26 only after package behavior required by the product is accepted in the current Mini Program and the #26→#27 lineage and source recovery are preserved.
- PR closure is an archival action. It does not authorize branch deletion, database deletion, service shutdown, or data destruction.
- Physical retirement requires separate verified consumer-zero, data reconciliation, retention, backup/restore, rollback, and authorization evidence. Formal migrations 0001–0037 remain unchanged.

## Ownership and next evidence

- Codex / existing domain maintainer: capability mapping, integration, tests, exact-SHA evidence.
- Core and Canonical custodians: real STAFF identity, scoped authorization, session revocation, data bindings.
- Jimson / environment custodian: runtime inventory, artifact/config binding, private environment and restore evidence.
- Adviser/business owner: professional workflow and report acceptance.
- Founder: product disposition and final archival/release decisions.

Current blockers: live PR head refresh; Core STAFF runtime evidence; destination implementation and PG16/17 functional parity; real Mini Program/device evidence; source-to-runtime binding; old service/data/consumer and recovery inventory. CI success alone does not clear these gates.
