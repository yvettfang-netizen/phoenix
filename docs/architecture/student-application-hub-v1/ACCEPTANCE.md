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

## Acceptance coverage

| Area | State for this increment |
| --- | --- |
| Multipart, PDF/DOCX/JPG/PNG, field evidence, conflicting versions, configurable checklist | Covered by `server/tests/student-application-hub.test.ts`, including a real loopback multipart transfer above 512 KiB. PDF parsing uses an isolated child, no OCR or external AI. Image-only input needs human review. |
| Canonical storage, version and review persistence, snapshots, scoped upload/download | Integration pending. The loopback test does not expose a product route or persist student data. |
| PostgreSQL 16/17 Hub flow, distinct students/families, adult/guardian transitions, cross-org Advisor denial and recovery | Pending Hub-specific tests. Existing Workbench and Family projection CI covers existing contracts. |
| Family OS / native WeChat, staff workflow and version-bound PDF/XLSX export | Pending Hub integration and acceptance. |
| Current business approval and retirement | Pending. `RELEASE_READY = NO`. |
