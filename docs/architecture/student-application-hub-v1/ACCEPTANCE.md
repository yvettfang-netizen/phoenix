# 学生申请资料中心 V1.0

This implementation increment is based on [Draft #122](https://github.com/yvettfang-netizen/phoenix/pull/122) at `ad48e3565839a390138101f4bcbc59ce569a42a0`, which contains `main@51eccfdf5d19c2d75204b97f280c3a50f921726e`. The original rescue candidate `1494235f` is separate. This code comes from verified remote assets and has its own evidence.

| Source | Verified source HEAD | Absorption / retirement state |
| --- | --- | --- |
| [#9](https://github.com/yvettfang-netizen/phoenix/pull/9) | `c03af7ceeee508d75ac5cd4c9d01b780b1e6ca83` | Multipart, file validation and bounded parser adapted in `server/src/student-application-hub`. Legacy schema, login, consultation lifecycle and report exports are outside this increment. KEEP OPEN. |
| [#25](https://github.com/yvettfang-netizen/phoenix/pull/25) | `e2c78186ccef2c441459eabc89276daadd771cd6` | Original-byte upload, retry and conflict UI are reference assets for Family OS client work. Device results cannot be carried forward. KEEP OPEN. |
| [#26](https://github.com/yvettfang-netizen/phoenix/pull/26) | `fee6c9eb47f3f6b63b331069247e3cb8d5eb88f6` | Legacy staff code login and role grants excluded. Core staff authorization and project/org scope are the target. KEEP OPEN. |
| [#27](https://github.com/yvettfang-netizen/phoenix/pull/27) | `89089831155df0b89d0835451dba5354cc628f78` | WeChat subpackage boundaries are packaging reference only. KEEP OPEN. |

## Canonical ownership and next binding

- Student identity comes from the existing `core.people` / `core.student_profiles` relationship. Family membership, guardian authority and consent use Core/Canonical. Adult self-authorization and guardian expiry must be verified through the actual identity/session path.
- Canonical `docs.documents` and `docs.document_versions` already own the immutable original digest, size, private object key and version. `docs.submission_manifests` and items already pin version/digest to an Education Application or Identity Case. They are not yet a general Service Project snapshot contract. Never copy a second student or silently repurpose Identity Case.
- `docs.can_read_document` and `service.project_subject_authorizations` address different checks. Require organization, project, student, family, consent, document class and exact grant checks before any staff read, no broad access via an ADVISOR label. Handle `IDENTITY_PROOF` as sensitive and require the existing identity-specific authorization. Health remains out of scope.
- The 0038 Forward Candidate's project-scoped Workbench only accepts small text/PDF objects under `mock/workbench/`. The 0039 v2 summary depends on 0038 and intentionally excludes materials. Neither forward candidate was changed or installed. Keep the existing title and homepage summary free of private material fields.
- Bind the new transport to an authorized Family OS student route only after Canonical policies and object storage are ready. The adapter takes byte input, validates/inspects once and returns a digest and review evidence. Persist the verified bytes and structured evidence under a Canonical version. Resolve conflicts explicitly with an expected revision and pin the grant/profile/document revisions when creating a project snapshot. Revalidate grants before download/export, including after restore. Wire the same workflow through native WeChat with its Core session.

## Canonical profile increment

The existing Family OS HTTP server can explicitly compose the Hub profile routes at `/v1/student-application-hub/students`. List results use existing `stu_…` public IDs. Each profile has one revision chain keyed by the existing Canonical student person ID. `GET` reads the current revision and `PUT` appends a revision with optimistic concurrency. The same draft supports resume-first and guided entry and keeps submitted education, scores, language, experiences, certificates and essays marked self-reported and unverified. Official education records remain authoritative in their existing tables.

The SQL candidate in `database/canonical/forward-candidates/student-application-hub/profile.sql` relies on formal migrations 0001–0037. It has no dependency on 0038 or 0039. A live bound Core Family session must have the existing Canonical Education consent and verified capacity and guardianship. Upon verified adulthood, the guardian no longer has access. The adult student can continue the same record after granting their own consent in the owning Family context. Switching to another Family context does not open the same chain. Staff access and sharing require the subsequent project-scoped grant integration.

To run the profile acceptance on either PostgreSQL major, build the Education server and run from the repository root:

```sh
node database/canonical/verification/student-hub/profile-http.mjs 16 /absolute/path/to/pg16/bin
node database/canonical/verification/student-hub/profile-http.mjs 17 /absolute/path/to/pg17/bin
```

The harness initializes a new localhost-only cluster and a randomly named Hub test database. It verifies trusted TLS plus hostname binding and refuses plaintext. It uses separate migration, app and ticket binder credentials, verified synthetic Core mappings and no real records. It applies only the formal inventory and this candidate to the disposable database, then cleans up. The existing Core authorization and execution-only roles are exercised; a named real-user login through the Family OS site or mini-program remains external acceptance.

## Acceptance coverage

The Family OS backend candidate now accepts multipart materials under `/v1/student-application-hub/students/{stu_id}/materials`. A resume-first user can initialize an empty Canonical draft before uploading. The document's category, digest, size, current version and retention window use the existing `docs.documents` and `docs.document_versions` authorities. A candidate private relation stores only AES-256-GCM ciphertext for the original, filename and parser evidence. The version and its private object commit in the same transaction. The trusted service supplies the active key and prior decryption keys by ID. A missing or incorrect key fails closed. A dedicated Education document grant is required in addition to Family Hub authorization. Identity proofs remain outside this Education storage scope.

The HTTP harness tests replacement and replay, authorized and denied downloads, and scoped encrypted logical backup. Canonical withdrawal stays available to the student or still-authorized guardian after read consent ends. Restore recreates the Canonical schema in a clean test database and imports profile/document records and their grant dependencies. It excludes live sessions and pending context tickets. It exercises the original bytes and the restored authorization state. This is a candidate recovery drill for the Hub data, separate from a full target-host database disaster recovery rehearsal. The production storage choice, key custody, retention/purge operation and release authorization remain open.

The Family API exposes GET and POST at the current material version's `/field-review` route. GET returns indexed evidence, page/paragraph location, competing values and the current draft revision. POST accepts explicit `USE_EVIDENCE`, `KEEP_CURRENT` or `NEEDS_HUMAN_REVIEW` decisions. Values come from the decrypted original's inspection; client-supplied replacement values are rejected. Applying evidence requires selecting a target row and explicitly acknowledging conflicts. Only supported education, score and language fields can enter the draft; the Core name remains unchanged. Confirmations pin the material version, evidence indices and the input and resulting profile revisions in an immutable review row, committed together with any resulting draft revision. A later draft edit makes the old decision superseded for the current revision; a replaced or withdrawn document cannot be consulted or reviewed through Family endpoints.

A family confirmation is evidence of the family's decision. It does not establish official verification or consultant approval. Image-only materials with no text candidates create a manual review request and leave the draft intact. The review candidate depends on the profile and material candidates; migrations 0001–0037 and candidates 0038/0039 are unchanged.

The Project candidate exposes POST `/v1/student-application-hub/students/{stu_id}/projects/{project_id}/snapshots` to explicitly share a selected current profile revision and material versions. It references the existing CRM-linked Canonical project and student profile, and pins the material digests and exact family consent IDs. Required idempotency keys prevent an ambiguous retry from creating another share. GET on the snapshot ID reads the original pinned profile revision. DELETE appends a revocation. Profile edits do not mutate the snapshot; they also do not automatically share new data. Replacement, expiry or withdrawal of a pinned material closes this snapshot's read gate. Ended project/subject/party, outdated family consent, or explicit revocation also closes it.

Staff access requires a current Core staff session carrying the contracting organization, a matching Canonical project-assignment organization binding, a current case assignment for this student, and the Education and applicable document consents. The candidate fails closed for ambiguous contracting organizations, wrong organization, wrong student/family, and non-Education projects. The organization binding extends existing project assignments; it does not grant session or employee identity and has no customer-facing write route. Synthetic tests provision it directly in the isolated database. Production provisioning and real staff account mapping require the authorized Core deployment.

| Area | State for this increment |
| --- | --- |
| Multipart, PDF/DOCX/JPG/PNG, field evidence, conflicting versions, configurable checklist | Covered by `server/tests/student-application-hub.test.ts`, including a real loopback multipart transfer above 512 KiB. PDF parsing uses an isolated child, no OCR or external AI. Image-only input needs human review. |
| Canonical profile listing and immutable revisions, two students per guardian, cross-family denial, adulthood and consent withdrawal | Tested by the dedicated real PostgreSQL HTTP harness above. Candidate composition only. |
| Canonical material storage, current-version download, replacement, withdrawal and consent revocation | Isolated material HTTP harness. |
| Field confirmation, conflicts and manual-review requests | Isolated HTTP harness covers source-bound revisions, stale decisions, identity isolation, manual handling of scans and append-only history. Staff review and project snapshots remain pending. |
| Encrypted backup and clean restore | Scoped Hub profile, material, confirmation, original bytes and grant state in the same isolated test cluster. Full target-host recovery and project snapshots remain pending. |
| Explicit project share, immutable snapshot, organization-bound staff access and revocation | Isolated project HTTP harness, using verified synthetic Core mappings. |
| Staff review, approved-version PDF/XLSX and retrieval of project-pinned original bytes | Pending implementation and acceptance. The current project snapshot exposes pinned profile data and material metadata. |
| Family OS / native WeChat, staff workflow and version-bound PDF/XLSX export | Pending Hub integration and acceptance. |
| Current business approval and retirement | Pending. `RELEASE_READY = NO`. |
