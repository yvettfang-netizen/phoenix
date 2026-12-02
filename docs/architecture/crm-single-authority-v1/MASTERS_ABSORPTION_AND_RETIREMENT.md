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


## Source review of the #122 destination

## Existing reusable capability

The #122 Service Project candidate provides a suitable authority foundation:

- 0038 defines service-project workbench settings, applications referencing existing education applications, material records referencing existing document versions, scoped assignments and task/message events. Its manifest marks it a development candidate that is not approved or active.
- 0039 adds a bounded customer summary projection over existing projects, assignments, tasks, and milestones. Its manifest marks it as a P1 development candidate, requires independent authorization review and Founder approval, and specifies schema version service-project-summary.v2.
- The workbench service resolves a server-side identity and calls Canonical guarded functions. This is a reusable path for service delivery and customer-scoped access.
- These candidates intentionally avoid creating new customer, family, contract, payment, or project masters. They do not make the existing employee identity implementation in #74 available on a live runtime by themselves.

## Source-verified coverage limits

The inspected 0038 SQL declares a workbench_materials relation keyed to existing document_versions and service_project_id. The visible schema records review status, submitter/reviewer, MIME type limited to text/plain or application/pdf, and review note. In the inspected material relation there is no seven-class admissions taxonomy, extraction/conflict/confirmation model, or explicit source-to-field provenance/version model.

The inspected workbench application relation references existing education.applications and tracks year, round, submission/outcome, interview, requirements, offer version, and deposit reference. That is an application/progress foundation. It does not establish parity with the legacy assisted report workflow.

The 0039 summary manifest deliberately excludes materials, deliverables, messages, commercial references, raw questionnaires, and document bodies from the homepage projection. It is a summary contract, not a material or report endpoint.

The reviewed files do not establish the full edit → independent review → approval → release → withdrawal lifecycle for Masters reports, nor approved-version PDF/XLSX export behavior. These capabilities remain required product work unless another existing approved implementation is identified and behaviorally verified.

No claim is made here that the entire #122 tree lacks such capability. This is a source-level conclusion about the reviewed files and their declared contracts. The remaining candidate files and runtime routes require targeted inspection during implementation.

## Implementation direction

1. Extend the existing Service Project and Canonical model with a typed admissions-material classification linked to an existing document version and project.
2. Preserve original attachment bytes through the existing document/object storage authority. Do not create a Masters attachment store. Add explicit owner/project/scope checks at upload, list, download, replace, withdraw, and restore boundaries.
3. Store extraction provenance and a versioned proposed field set. Conflicting source values must remain visible until a named authorized human confirms or rejects each candidate. Reject stale confirmations.
4. Add report versions and explicit reviewer/approver actions to the existing service delivery model. Bind release and PDF/XLSX output to the approved report version. Withdrawal or access revocation must invalidate prior links.
5. Use #74 only for CRM lead/client/opportunity/adviser assignment. Create or link the Service Project after the appropriate service/contract conditions. Do not duplicate CRM assignment state in a Masters database.
6. Keep employee identity and organization/role authorization in Core, with current principal and project scope enforced by Canonical. Use Family OS only for consent-scoped customer actions.
7. Keep all new schema as reviewed forward candidates until independently reviewed and approved. Do not modify formal migrations 0001–0037.

## Required focused regression groups

- PostgreSQL 16 and 17. Same organization and project permits intended adviser/customer access; cross-organization and unassigned-project access is denied and audited.
- CV-first and guided-intake paths converge on one authorized CRM client and one correctly linked service project, with duplicate/idempotency cases.
- Seven material types preserve original-byte SHA-256 and document version lineage. Unauthorized, stale, replaced, withdrawn, and cross-project downloads are denied.
- Extraction conflicts cover multiple source materials, each field decision, reject-source, manual correction, stale revision, and audit attribution.
- Adviser reassignment, role expiry, session revocation, customer consent withdrawal, and report withdrawal immediately remove access.
- Report edit/review/approval/release/export flows bind output hash to an approved immutable version; old URLs cannot retrieve withdrawn or revoked content.
- Backup and restore cover Canonical metadata and original attachment objects together and re-run access/withdrawal assertions.
- Mini Program package checks cover route boundaries and actual file upload/download on the authorized test build. Developer-tools and physical device results remain separate.
- Human adviser and business-owner walkthrough records the exact source/build, synthetic case IDs, actor roles, and outcomes.

## Gate decision

The #122 Service Project workbench is reusable foundation, not an accepted Masters feature-complete destination. The Masters capability work is **NOT FUNCTIONAL_VERIFIED**. Do not set #9, #25, #26, or #27 to SAFE_TO_CLOSE from this review. Continue using #129/#126 to track implementation and exact-version acceptance.