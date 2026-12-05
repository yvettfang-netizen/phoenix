# Historical Evidence Index — Conditional PR Retirement

<!-- PHOENIX_NOVA_FINAL_CONVERGENCE_V1_CURRENT -->
## 当前权威：Final Convergence V1.0（2026-12-03）

本轮最新总记录：[FINAL_CONVERGENCE_REGISTER](final-convergence-v1/FINAL_CONVERGENCE_REGISTER.md)；[逐PR承接矩阵](final-convergence-v1/PR_ABSORPTION_MATRIX.csv)；[发布门禁](final-convergence-v1/PRODUCTION_RELEASE_GATE.md)。以下旧专项记录及旧“当前”字样保留其原日期语境，不覆盖本轮。

- main为51eccfdf5d19c2d75204b97f280c3a50f921726e；#74/#125已合main，#129只合#126。
- 初始42+5=47开放；#25/#26/#92/#106/#111/#114/#130/#134已close-only且NOT MERGED，实际34+5=39；源分支8/8保留。25条以内目标尚未达成。
- 既有#131/#132/#122/#121/#128/Meta#6已保存本轮修复和证据，无新PR。正常CI、局部测试、产品与生产状态按精确SHA分列，不继承旧绿灯。
- 本轮无PR合并、生产部署、正式数据库变更、Rulesets修改或历史分支删除。真实Core/Canonical业务接驳、产品签收和发布决定保持HOLD。
- 历史关闭固定审查见[RETIREMENT_EVIDENCE_INDEX](final-convergence-v1/RETIREMENT_EVIDENCE_INDEX.md)，第二批见[RETIREMENT_SECOND_PASS](final-convergence-v1/RETIREMENT_SECOND_PASS.md)；完整回执、来源分支和版本在证据包内保留。

<!-- END_PHOENIX_NOVA_FINAL_CONVERGENCE_V1_CURRENT -->

<!-- CRM_SINGLE_AUTHORITY_V1_CURRENT_START -->
## CRM Single Authority V1.0 — 当前专项记录

更新：2026-12-02T12:50:50+08:00。本节只更新 CRM 专项的当前证据，以下此前执行记录保留为历史；不同日期、版本的关闭数及 CI 不混用。

- 唯一 CRM 主候选为现有 **#74**，结果 SHA `e9bd41afc4e3720639a94245ea50c90abc8f5e3c`。Core 是唯一身份/权限权威，Canonical 是唯一正式数据权威；没有新增独立 CRM、客户库或员工登录体系。
- 现有 **#122** 结果 SHA `6e0860e66a422eb831765bbe9ce28022c4749d9a` 已承接该 #74；Family/Service 仍是下游独立发布阶段，摘要 v2 与 #74 v1 不能混配。
- 当前 main 保持 `6cc96bcbee365baa8ac1e1950349338003cb8b86`。main 的既有内容只被同步进候选以验证组合结果；本轮没有将 PR 合入 main、部署生产或修改正式 0001–0037。
- 本轮自动化状态：`EXACT_HEAD_SYNTHETIC_CI_PASS`；准确工作流/PG16/PG17、实际检出版本、失败修复及本地未执行项见专项 JSON 与门禁。真实 STAFF 业务角色、当前部署制品绑定、私有最终恢复及 Founder 发布批准仍 **HOLD**。
- 本 CRM 专项新建 PR **0**、关闭历史 PR **0**、数据库删除 **0**、运行服务停用 **0**、历史分支删除 **0**。此前历史关闭事实原样保留，不据此追加关闭。

当前权威专项文件：

1. [CRM_SINGLE_AUTHORITY.md](../crm-single-authority-v1/CRM_SINGLE_AUTHORITY.md)
2. [CRM_ABSORPTION_MATRIX.csv](../crm-single-authority-v1/CRM_ABSORPTION_MATRIX.csv)
3. [CRM_SOURCE_DIFF_EVIDENCE.json](../crm-single-authority-v1/CRM_SOURCE_DIFF_EVIDENCE.json)
4. [CRM_RETIREMENT_REGISTER.csv](../crm-single-authority-v1/CRM_RETIREMENT_REGISTER.csv)
5. [CRM_RELEASE_GATE.md](../crm-single-authority-v1/CRM_RELEASE_GATE.md)

SOURCE_ABSORBED、FUNCTIONAL_VERIFIED、SAFE_TO_CLOSE、RELEASE_READY、PHYSICALLY_RETIRED 分列；本节和专项文件优先于旧记录中不一致的 CRM 当前状态，其他领域历史决定不变。
<!-- CRM_SINGLE_AUTHORITY_V1_CURRENT_END -->

**Snapshot:** 2026-12-01 Asia/Shanghai  
**Target:** Phoenix `main` / merged #125, SHA `6cc96bcbee365baa8ac1e1950349338003cb8b86`  
**Evidence owner:** Codex  
**Purpose:** Preserve source identity, unique evidence, current dependency disposition and exact recovery refs for the historical candidates in this execution. Closing an old PR does not delete its branch, merge its changes, install SQL, pass product gates or authorize deployment.

## Preservation rule

Each immutable source ref below remains the authoritative original-file archive. The PR file list, diff, source commit graph, CI records and source artifacts are still retrievable from that SHA while its remote branch is retained. The #126 register and this index provide discoverable links and disposition. No remote branch was deleted or rewritten. A PR is closed only after its unique evidence and remaining responsibility have a current destination.

## Historical candidate index

| PR | Source SHA / branch | Unique historical evidence indexed | Current dependency / destination | Disposition |
|---|---|---|---|---|
| [#2](https://github.com/yvettfang-netizen/phoenix/pull/2) | `09cc6c8d79e1547dabd3ac7b254bdfc27c2fda02` / `codex/weekend-engineering-closeout-2026-08-29` | [E2E acceptance](https://github.com/yvettfang-netizen/phoenix/blob/09cc6c8d79e1547dabd3ac7b254bdfc27c2fda02/EDUCATION_COMPASS_E2E_ACCEPTANCE.md); [repo inventory](https://github.com/yvettfang-netizen/phoenix/blob/09cc6c8d79e1547dabd3ac7b254bdfc27c2fda02/PHOENIX_NOVA_REPO_INVENTORY_2026-08-29.md); legacy `server/scripts/migrate.js`, synthetic smoke and frozen-file checksum changes remain at source SHA. | Historical Education mock/E2E only. Do not revive the old migration executor or secondary store. Current Nova Hall handoff is in [acceptance register](NOVA_HALL_ACCEPTANCE_REGISTER.md); any old remote service retirement remains separately tracked with Jimson. | Closed unmerged after evidence and dependency index; branch retained. |
| [#5](https://github.com/yvettfang-netizen/phoenix/pull/5) | `38199a3ba38a12db82241e0ac8e4e02a57efc18f` / `codex/core-identity-gates-0-1-delivery` | Twelve original identity/Guardian/Consent/RBAC/RLS/audit and asset-recovery documents, including `GATE_0_1_DELIVERY_MANIFEST.sha256`, `GATE_0_1_VALIDATION.md`, `GATE_0_1_RECOVERY_NOTES.md`, and `FOUNDER_DECISION_LOG.md`; available from the immutable PR file list and branch. | Historical decisions only. Supersede with current main/#125 and Founder decisions when they differ. Live identity/Consent acceptance is NH-01/NH-02, not proven by this historical packet. | Closed unmerged after index; branch retained. |
| [#11](https://github.com/yvettfang-netizen/phoenix/pull/11) | `f3bd9ee9ba24c7b55170b2d67b70108ed8bfed38` / `codex/family-os-synthetic-contract-validation-20260906` | Eight source files under `Phoenix Family OS/phoenix-family-os-mvp/backend/contract-rehearsal/` and `docs/contracts/SYNTHETIC_REHEARSAL_*`; includes fixtures, adapter, runner, raw manifest and review. The “81 tests” is historical PR evidence, not a current exact-head CI claim. | Keep withdrawal, assignment, cross-family and idempotency cases as regressions in current Family/Academy work; never restore prior three-domain rules as current authority. #122/#125 plus NH-01/NH-02 own current acceptance. | Closed unmerged after evidence index; branch retained. |
| [#39](https://github.com/yvettfang-netizen/phoenix/pull/39) | **Current source:** `03f554d796368088a6926daf62e8333b5a0e7e39` / `codex/canonical-postmerge-p1-20261103`. **Historical CI source:** `04084adc589b2f38cb300906e1de39152b9331f9`. | Twenty files: post-merge authority reports, C1–C4 source/decision sheets, evidence manifest/source index, synthetic runner, governance bootstrap and Canonical docs. PR body binds run `41599519282` (8/8) to historical HEAD `04084adc…`, not current HEAD `03f554d…`. The stale attribution is corrected in the current #126 retirement register. | No executable 0036 migration is included. Keep current C1 source/version authority, C2 need corrections/linkage, C3 trusted-actor facts and C4 permission/retention/CI inventory in the #126 execution queue with explicit Codex/Jimson/Founder ownership. Current target ledger is 37, not historical 35. | Closed unmerged after correcting SHA attribution and routing C1–C4 gates; branch retained. |
| [#42](https://github.com/yvettfang-netizen/phoenix/pull/42) | `c9a5fcd47cce753ba2517c0c294ef65e2a122745` / `codex/page-canonical-integration-audit-20261103` | Fourteen documentation artifacts under `docs/database/page-integration-20261103/`: source/branch audit, runtime database inventory, Page-to-Canonical matrix, ASKWISE/Academy and four-Compass contracts, Family projection, synthetic E2E report and Founder gate. No runtime/API/SQL layer. | Use the Nova Hall register and existing Canonical runtime as current authority; preserve the source audit for provenance only. No duplicate Page identity or store. | Closed unmerged after index; branch retained. |
| [#80](https://github.com/yvettfang-netizen/phoenix/pull/80) | `ddd50acd2337d87eafb7d2fcceb4f06b607b338a` / `codex/enterprise-v31-db04-doc-ai-20261120` | One unique design report: `docs/database/enterprise-v31-db04-20261120/READINESS_AUDIT.md`; it reuses `docs.document_versions` and documents cross-project approval/consent/worker/AI gaps. No executable runtime or SQL. | The unresolved document/AI authorization gap is now explicit as NH-06, status BLOCKED. Close this duplicate design PR without treating that gate as passed. | Closed unmerged after responsibility was indexed in NH-06; branch retained. |
| [#81](https://github.com/yvettfang-netizen/phoenix/pull/81) | `a9407cc99f4c807360e75cea1a345f33e7301bad` / `codex/enterprise-v31-db05-learning-20261120` | One unique design report: `docs/database/enterprise-v31-db05-20261120/READINESS_AUDIT.md`; it distinguishes legacy ASKWISE SQLite/mock from Canonical learning and specifies source mapping, idempotency and review. No runtime SQL. | Current main has `ASKWISE_SQLITE_RETIREMENT.md`; main source tree no longer contains `db.ts`/SQLite implementation, and Education runtime refuses a standalone `DATABASE_URL`. Three inspected legacy app directories had no `askwise.db`; the retained mainline ASKWISE Aoyu ZIP archive inventory has only directory entries and no SQLite/database filenames. Physical/remote resource cleanup is **not** claimed complete: a separate Jimson retirement handoff reports old Education services/DB remain active, and full host/cloud inventory is outstanding. NH-05 owns the future Canonical handoff gates. No second DB restored. | Closed unmerged as historical design after source dependency check; branch retained. Remote physical resource status remains separately blocked. |
| [#83](https://github.com/yvettfang-netizen/phoenix/pull/83) | `3582c468823ede68b093aaab46ea352febac38df` / `codex/academic-studio-v21-p0-20261120` | 46 unique static/design artifacts: ERD/reuse matrix, Founder identity/shared-resource/assessment decisions, commercial HOLD, implementation work packages, migration impact and negative tests; six preview HTML pages; 12 desktop/mobile synthetic screenshots and browser evidence JSON. | Product/security requirements are carried into NH-01–NH-10. Screenshots remain design/regression evidence only and do not pass the real 0/8 business UAT. Original visual source remains available to Founder through the separate checklist. | Closed unmerged as a design candidate; branch retained. |
| [#85](https://github.com/yvettfang-netizen/phoenix/pull/85) | `5fa520abecfc5588151059b2f2e6d36a02735f2f` / `codex/academic-studio-p01-review-20261120` | Nineteen technical/security evidence files under `docs/architecture/academic-studio-v21-p0-20261120/`, including SHA sums, raw baseline/PG16/17/source logs, negative-test SQL, reviewer report and blocked non-production receipt. Its current PR head has no current check-run receipt; later records give the applicable PG16 isolated result separately. | Revocation, roles, identity, permission and deployment gates are mapped to NH-01/NH-02/NH-08/NH-09. #125/main carries the corrected membership guard; #92 remains isolated and gated. Do not treat an older SHA's CI or isolated result as current real-class acceptance. | Closed unmerged after evidence/gate mapping; branch retained. |
| [#87](https://github.com/yvettfang-netizen/phoenix/pull/87) | `9f6b5cfbd2d7dfdadff16492a62e2bac6feebf08` / `codex/academic-studio-s1-revocation-design-20261120` | One design document: `P0_1_S1_MEMBERSHIP_REVOCATION_FORWARD_DESIGN.md`, including the live family-membership revocation rationale and negative cases. | Current guard behavior is in #125/main; retain this source as design rationale. NH-01/NH-02 still require independently accepted current runtime checks. | Closed unmerged after mapping; branch retained. |

## Still open under this conditional authorization

| PR | Exact blocker |
|---|---|
| #76 | Keep open until visual archive and Founder decision; current source has no attached browser screenshot/visual approval and planner is `PLAN_ONLY_NOT_CONNECTED`. See `FOUNDER_VISUAL_DECISION_CHECKLIST.md`. |
| #84 | Keep open until visual archive and Founder decision; current PR contains one synthetic HTML preview and no screenshot/browser/build/accessibility/deploy receipt. Supporting #83 screenshot set is clearly labeled as #83 evidence, not misattributed to #84. |
| #94 | Historical candidate is closed after its SQL, source/tests and remaining B0 gates were transferred to NH-03/NH-08/NH-09. The gates remain BLOCKED; closure is not acceptance. |
| #95 | Historical candidate is closed after its model, source/tests and licensing/reviewer/publication gates were transferred to NH-04/NH-08/NH-09. The gates remain BLOCKED; closure is not acceptance. |

All other PRs previously closed (#89, #91, #93) remain closed and are not reprocessed.
