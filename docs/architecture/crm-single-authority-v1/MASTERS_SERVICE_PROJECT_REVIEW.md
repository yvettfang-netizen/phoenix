# Masters Capability Review Against #122

Review date: 2026-12-02 (Asia/Shanghai)
Reviewed candidate: #122 at 6e0860e66a422eb831765bbe9ce28022c4749d9a
Related CRM authority: #74 at e9bd41afc4e3720639a94245ea50c90abc8f5e3
Review type: read-only source and manifest inspection. No runtime or business acceptance was performed.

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