# Phoenix Nova System Slimdown Execution Receipt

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
**Authorization:** Founder-approved Option B and Pro recommendations; System Slimdown Execution V1.0  
**Engineering basis:** `PHOENIX_NOVA_SYSTEM_SLIMDOWN_MASTER_V1.zip`  
**Overall:** IN PROGRESS · release and production gates remain HOLD

## Inputs verified

- Archive present at `D:\\CODEX\\PhoenixNova\\_Artifacts\\PHOENIX_NOVA_SYSTEM_SLIMDOWN_MASTER_V1.zip` and fully extracted to the review directory.
- 35/35 files read: 15 master files and 20 evidence files. Manifest SHA-256 values matched; 18 JSON and 2 CSV files parsed without errors. Archive SHA-256: `8C669CBFD79827524FF7FBA2DCE61AD3FF085DB88DA5E56F2526CDD922C83DA6`.
- Pro evidence includes 72 retirement entries, 17 product priorities and 685 SQL dispositions. These are source evidence; live execution state is overlaid in the retirement register.

## Live repository baseline

- Latest `main`: `6cc96bcbee365baa8ac1e1950349338003cb8b86`, the merge commit for #125. #125 was merged externally, not by this execution.
- Pro 源包记录的 OPEN PR 基线为 67；刷新后为 56（#125 外部合并 1 条、11 条关闭未合并，另有新建的 #127 隔离候选保持 Draft）。
- #74: `db779da55fbd236c3c93eda6523427616b893c13`, exact-head 13/13 Actions success.
- #122: `20caaaf93dacd72d37d8e3e98312a978ba6df17d`, exact-head 14/14 Actions success; remains Draft on preserved #74 base.
- #114: `43ecf9d873727e8a6e2bc898647cc2c25621141b`, based on refreshed main, mergeable=true. Exact-head Actions completed 11/11 successfully, including Health Compass V5 validation and Canonical 0037 public ID/read audit. Remains Draft.
- #126 remains the existing Draft documentation PR; at audit input HEAD `5a8c54f8b0b01b460913605ff41396638ca9a320`, exact CI run `46516975477` passed 8/8. Exact checks for the current docs head are tracked on the existing PR #126 checks/body.

## 累计历史 PR 处置

Pro 源包 OPEN PR 基线为 67；当前为 56：#125 外部合并 1 条、11 条 CLOSED / NOT MERGED，另新增 #127 main-based isolated candidate。11 条来源 SHA/分支均保留；未删除远端 ref。

| PR | 保留的源 HEAD | 技术承接/处置 |
| --- | --- | --- |
| #30 | `a84ec8f2d570f55edd7f24369e794e0650db3c2a` | main；27/27资产路径同 blob；历史Logo源保留 |
| #47 | `6ff02a17926024ddd10c6906391e03aae96984aa` | main / public-ID历史证据；保留准确SQL、测试和审计材料 |
| #49 | `b93a0ae3247d391f892e7350bb8d435d37731a77` | main / 受控身份证据索引；原报告和来源保留 |
| #57 | `fb2f49cdc55ba57ec43e5c08ab561ee7bbe0f683` | #60；#60仍保留未被#122替代的Dashboard差异 |
| #58 | `a0123c7f39292274962b72b73c06828b85770599` | #60；恢复演练源和报告保留，剩余HOLD仍转目标 |
| #113 | `177e64ca2026a881b95f2076b835ecdc47c8616b` | #74/#122组织与对象范围Staff Views；源分支保留 |
| #117 | `685aa35201a632428956c0738c6f9396708d7131` | #74；唯一冻结规格与当前 blob ca965a43b3c32bdb40de1f37102b9cd9d0968edc 完全相同；run 45622238973成功 |
| #118 | `8e691bc50d4d8a413f2b5150164e25270cc6d7a1` | #114；8个路径覆盖（4相同、4合并版本）；11/11 exact-head成功 |
| #120 | `e5d60b7c3a47e36e8827be60db349ca6e1fc4c34` | #122；保留原身份旅程与源分支 |
| #123 | `6cd2e84f7bd3f0feb5b077c43f659063de573612` | #122；5/5路径已承接，候选request-ID SQL未进main |
| #124 | `7f8b5234b8c18e502d31fe183e008a569c725cbf` | #122；8/8路径blob已承接，仍为候选而非生产发布 |

技术承接只表示该历史候选已有已接受的承接点或作为历史证据归档，不表示目标候选已合并、产品已验收、发布获批或生产能力已启用。#60、#105、#114、#122、#126仍保持打开/草稿；#60的Dashboard与#122相比仍缺18个路径且5个路径内容不同，故不关闭#60。

## Security P0 and remaining gates

- #105 仍基于旧隔离 BFF `c226d783370517853b89f9821b49e88994f0bba2`；原 PR/分支未改动。已另开 main-based #127（head `f9831bde7b1224a09c5aafbbcc2072d90d94b06d`，base main `6cc96bc…`），避免整分支 retarget。
- Latest main's Academic Studio pool lacks cancellation-aware checkout/late-connection disposal and transport deadline propagation. The current safe scope requires a main-based isolated candidate adapting Web Request/Response and existing Cookie session contracts; do not transplant raw HTTPS/JWT code.
- Correlation nonce SQL stays unnumbered, isolated and default-off. Candidate must add abort-before/during checkout, late release(true), asynchronous client error/discard, deadline 504, late ticket non-redemption, clean next-request recovery and audit allow/deny nonce verification on disposable PG16/17, with formal migration ledger unchanged at 37.
- V7 manifest 尚未提供：`VERIFY_ON_V7`。独立候选 #127 精确 HEAD `f9831bde7b1224a09c5aafbbcc2072d90d94b06d` 的 7/7 workflows、20/20 jobs 成功。P0.1 run `46522180045` 在隔离 PG16/17 对实际候选审计 SQL 完成 nonce allow/deny，formal ledger=37，candidate default-off；Canonical 0037 run `46522180206` 的 PG16/17 jobs 也通过。只代表合成隔离测试；未合并、未安装正式迁移、未改生产。

## Cost, deletion and rollback evidence

- Runtime/service retirement count: 0; the old MVP, FamilyHub, ASKWISE Chinese prototype and legacy cockpit have not been retired. Their live consumers, D1 bindings and write traffic are **UNVERIFIED**.
- Main-code files deleted by this slimdown execution: 0; duplicate-code copies deleted: 0; dependency declarations removed: 0. Runtime, CI wall-time, cloud and maintenance-cost savings remain **UNVERIFIED** because no same-scope before/after measurement exists.
- Rollback: all closed PR source refs are retained; candidate branches remain unmerged; close the relevant Draft or revert the candidate-only commit through a reviewed PR. No production state changed.

## Hard boundaries

- No PR merged by this execution; #125 merge was external. Eleven historical PRs were closed without merge; their source refs remain recoverable.
- No production change, deploy, DNS change, service shutdown, formal migration installation, release or real-family data use.
- #114/#122/#126 remain Draft; exact CI and review gates remain independent from production/release authorization.


## Final refresh

Current main is `6cc96bcbee365baa8ac1e1950349338003cb8b86`; current OPEN PR count is 56 (67 source baseline −1 external merge −11 close-only +1 new #127 Draft). #114 HEAD `43ecf9d873727e8a6e2bc898647cc2c25621141b` remains Draft with 11/11 exact-head Actions success; #118 is CLOSED / NOT MERGED. #117 is CLOSED / NOT MERGED after exact blob parity with #74 and run `45622238973` success. #126 audit-input HEAD `5a8c54f8b0b01b460913605ff41396638ca9a320` had 8/8 Actions success (run `46516975477`); use the current #126 PR checks/body for the exact head created by this update.

## 第二阶段历史 PR 收敛执行｜2026-12-01

**审计基线：** Phoenix main `6cc96bcbee365baa8ac1e1950349338003cb8b86`（#125 merge commit；#125 branch HEAD `043bfbf88b31a04079ccf23f778c732beeee085e`）。Phoenix Meta #6 HEAD `21855ce8f19a4e5594c986f4e5d70571ce2fe8ab`。本轮 #126 仍是现有 Draft 证据 PR；本次只更新该 PR 分支的退役登记表和本回执，不创建 PR，不修改 main。

- 第二阶段历史 PR 审计子轮实际关闭：**0**（仅指该子轮）。主仓库现有 PR 退役建议明确要求 Founder 对关闭另行审批；#89/#91/#93 的历史评论是有条件候选，不构成关闭授权。
- 本轮指定的主仓库候选中，**32 条仍开放**；#118 在本轮开始前已 CLOSED / NOT MERGED，按要求排除、不重复处理。另有 #126 作为既有证据 PR 保持开放。主仓库全量开放数为 **56**，Meta 为 **5**。
- 退役登记表已刷新 38 行的 Source SHA、Target SHA、能力/独有增量、安全及产品门禁、恢复路径、审批状态。本轮无远端分支删除，所有候选源 SHA 和恢复材料继续保留。
- #74 当前 head 为 `db779da55fbd236c3c93eda6523427616b893c13`；#122 当前 head 为 `20caaaf93dacd72d37d8e3e98312a978ba6df17d`（PR 正文仍引用旧 `ec3eb247…`）。#74 13/13、#122 14/14、#114 11/11 exact-head Actions 成功；这只证明相应自动化，不代表产品/发布批准。#121 当前 head 的 CI 未验证。
- #117 的冻结 Free Assessment 规格文件与 #74 当前候选的 Git blob 完全一致（`ca965a43b3c32bdb40de1f37102b9cd9d0968edc`）；保留其原 PR 和决策来源，尚无单独关闭授权。
- #118 的八个路径已在 #114 中承接（四个相同、四个合并版本）；#118 已于此前关闭，故不执行任何状态变更。
- Family OS：#60 仍有 #122/main 缺少的 Dashboard 能力，并保留 #57/#58 恢复证据；#66 有独有私有工作台身份/授权/审计能力；#106、#111、#119 与 #122 的路径或内容仍有差异，全部保留。
- Education / CRM / 官网：#102 仍有 intake/Consent/限流/员工队列能力，#116 有组织范围员工授权能力；#114 是双语 Privacy/Terms 与准备页的当前 Draft 来源；#121 保留已批准套餐和定价内容。CRM 实际启用、隐私生效日期、员工 SSO、Sites 发布及生产验收均未因此解锁。
- 启明堂：#89/#91/#93 仅列为有条件的 superseded 候选；#92 本身继续 HOLD；#94 排课和 #95 六类评估虽有 SQL 被 #125/main 原样承接，产品交付、权限、许可/发布等独立门禁仍未满足。#81/#83/#85/#87 为需保全的设计/安全证据；#84 是尚未验收的静态视觉稿；#41 仍有 CODEOWNERS/workflow/README 三文件治理差异。
- Meta：#2 文档归档、#3 视觉资产、#4 治理与原图、#5 patch-only 七灵候选均有 #6 未证明承接的独有增量；#6 仍为 integration Draft，跨系统闭环、私有工作台绑定与 Founder 授权未完成。#2–#5 全部保持开放。

### #105 独立安全结论（P0）

当前 main 中的 `database/canonical/forward-candidates/academic-studio/runtime/safe-context-pool.mjs` 仍是未收敛状态；修复只在 #127 main-based 候选中，main 本身未修改。#105 HEAD `cf7fab9ab65d30124a632a275f7cf15b42faf8ca` 是旧隔离 BFF 基线上的 P0 来源，原 PR/分支保持不变；候选改动没有迁入旧基线。安全适配在 #127 HEAD `f9831bde7b1224a09c5aafbbcc2072d90d94b06d`，精确 HEAD 7/7 workflows、20/20 jobs 成功。run `46522180045` 的 PG16/PG17 对真实候选 SQL 验证 request nonce allow/deny，正式账本仍 37 且候选 SQL default-off；abort、deadline、late lease、error discard 负向矩阵通过。V7 manifest 尚缺，仍 `VERIFY_ON_V7`；因此 #127 维持 Draft，不合并、不编号/安装迁移。

### 商业首发影响

第二阶段审计子轮只读审 PR 并更新现有证据分支；该子轮未改业务代码、未关闭PR、未合并、未迁移、未部署、未启用收款/CRM。累计状态见本回执最终刷新。高端留学 A+B 现金闭环未被本轮变更触及；#102 intake 与 #114 官网内容仍是 Draft/独立发布门禁，不可对外宣称已上线。本轮“56 → 32”目标未强制达成，现有开放数 56，不以关闭数量牺牲独有安全、产品能力或证据。

### 剩余具体门禁

- Founder 已正式批准 Option B 与 Pro 的全部战略建议；本回执不再重复请求整体战略批准。各候选仍须满足自己的 exact-head、安全、产品签收与发布门禁。
- #84 六屏静态视觉稿和 #41 三文件 Canonical review/scan 治理差异仍需决定后续归档/承接方式；两项不阻塞 #105 安全候选。
- 真实 UAT 范围、生产发布、收费/AI/教学启用与服务/数据库退役仍保持独立授权门禁，本轮未执行。

### Jimson 最小后续动作

1. 在具备授权后提供生产/预发只读运行清单：服务、运行 SHA/制品、配置版本、消费者、监控和回滚点；不提供密钥。
2. 核验正式员工/组织映射及实际合同/订单/结算权威来源，标明权限持有人。
3. 旧MVP、FamilyHub、ASKWISE原型和驾驶舱先交付消费者/外链/数据保留证据；在此之前不得停服、删除D1或更改路由。

本轮未向 Jimson 发送消息；以上为现有交接文档中的待办，不是已取得的现场回执。

## V1.1 execution snapshot — 2026-12-01 Asia/Shanghai

**Authorization:** System Slimdown Execution V1.1. This addendum supersedes the V1.0 live counts below where they conflict; historical source snapshots remain preserved.

### Current GitHub state

- Live `main`: `6cc96bcbee365baa8ac1e1950349338003cb8b86` (#125 merge). The combined commit-status endpoint returned no status records; this is not a CI PASS.
- The repository's complete Open PR list is **56**. #125 is externally merged; the earlier 11 close-only candidates remain closed unmerged with source refs preserved. #117 and #118 were already closed and were not reprocessed in this turn.
- #74 is Open/Draft at `db779da55fbd236c3c93eda6523427616b893c13`, exact-head 13 workflows / 30 jobs successful. The PR API still reports base snapshot `1fe08a212f633c2419fced0861d2d5c4bf26e1fd`, while the live `main` ref is `6cc96bc...`; recompare against current `main` before any future merge/release review.
- #122 is Open/Draft at `20caaaf93dacd72d37d8e3e98312a978ba6df17d`, exact-head 14 workflows / 32 jobs successful. Its PR base snapshot is `aabf55a200c53d36b4928eef3f933c0f2273849d`, while the live #74 branch head is `db779da...`; keep source-tree binding in the release manifest.
- #114 remains Open/Draft at `43ecf9d873727e8a6e2bc898647cc2c25621141b`, 11 workflows / 26 jobs successful; it remains a distinct public/legal-content candidate.
- #127 remains Open/Draft at `f9831bde7b1224a09c5aafbbcc2072d90d94b06d`, 7 workflows / 20 jobs successful; its state is still `VERIFY_ON_V7`. #105 remains open and unchanged. These are candidate/CI facts only.
- Existing #126 head before this V1.1 documentation update was `d07792079e4465742f0d7a913e6da03e204a8589`; its prior exact-head CI run `46524215734` was successful (8/8 jobs). The new documentation commit requires its own exact-head check readback.

### A+B commercial release preparation

- The local Commercial Release Gate archive SHA-256 is `848B16A2E838EC9CDD77D641EF7F600E7DF7B6C54AA7B0877C1FC5B5AF1B7C77`. Its ZIP has 15 entries; all 14 non-manifest files match the embedded size/SHA-256 manifest. The reviewed pack contains five master documents, nine evidence files and the manifest.
- The gate continues to recommend A+B first: the correct existing Sites V32 source (`3befb040…`) and Tencent artifact/rollback references (`ec657e0a…` / `62097c9d…`) must remain separately bound; the current Tencent host/runtime was not directly verified. #74 is the CRM/intake and staff-workbench candidate; #122 remains a separate Family OS candidate and its private-runtime checks do not inherit from old SHAs.
- Gate state is unchanged: G01 `BLOCKED`; G02–G05 `UNVERIFIED`; G06 `PENDING_PRODUCT`; G07 `FOUNDER DECISION REQUIRED`. A+B is `HOLD / NOT READY FOR GO`. Option B is strategic approval, not a concrete production release decision.
- A+B preparation does not depend on closing every historical PR. Real employee SSO/principal/organization mapping, installed DB objects/ACL/RLS, privacy execution, backup/restore, named-operator rehearsal and the exact artifact/environment binding remain outstanding. Contracts, orders, payment and Service Project stay a separate C gate until its own acceptance.
- A sanitized request for the V7 manifest and runtime-cost evidence was posted as a comment on the existing Jimson handoff page: [2026-12-01 Jimson handoff](https://app.notion.com/p/428c31ee15bb810c92c2ea371b52366c). The request asks for actual runtime SHAs/digests, service inventory, DB/runtime/identity facts and the requested cost measures; no secrets or customer data were requested. No V7 manifest or real-cost receipt has been received in this snapshot.

### Historical review and execution boundary

- Read-only review of the remaining historical candidates found no new item meeting the full close-only criteria. No PR state was changed in this V1.1 turn; security candidates and unique commercial/product evidence remain open.
- No business-code changes, merge, release, production/configuration/DNS change, formal migration installation, physical service retirement or source-branch deletion was performed. Local checkout changes were left untouched.



## Founder Conditional Retirement Authorization V1.0 — execution receipt

**Snapshot:** 2026-12-01 Asia/Shanghai. Founder authorized conditional close-only action for the specified 17 historical PRs. The existing retirement register is the record of each source/target SHA, disposition, evidence and blocker.

- **Actually closed, not merged:** #89, #91, #93. Current main/#125 is `6cc96bcbee365baa8ac1e1950349338003cb8b86`. The unified Package A S1/A0 and A1 grant behavior is represented there; original branches and source SHAs remain available. No migration was installed.
- **Still open from authorized scope:** #2, #5, #11, #39, #42, #80, #81, #83, #85, #87, #76, #84, #94, #95. The register records the per-PR blocking condition. This includes the unverified old SQLite/mock writer dependency (#81), unique/unresolved Academic Studio policy/security design (#83), stale source-reference/evidence repair (#39), unverified visual artifacts (#76/#84), and untransferred delivery/assessment gates (#94/#95).
- Searches of GitHub and connected Notion found no Nova Hall unified acceptance ledger. The #94/#95 gates were therefore not represented as transferred; they remain open.
- Phoenix open PR count is **53** (current verified count after closing three from 56). Phoenix Meta remains **5**. #126 remains Open/Draft and is the existing documentation/evidence PR. No new governance PR was created.
- #117/#118 were already closed and #125 already merged; none was reprocessed. #127 remains Draft / `VERIFY_ON_V7`; V7 manifest and independent safety acceptance remain pending.
- No main merge, remote branch deletion, migration install, production deployment, service shutdown, database deletion, or production release occurred. #74/#122 and the high-end study cash path were untouched.


## RETIREMENT BLOCKER RESOLUTION — execution receipt

**Snapshot:** 2026-12-01 Asia/Shanghai. Founder conditional close-only authorization remains the governing authority.

### Actually closed in this stage

#2, #5, #11, #39, #42, #80, #81, #83, #85, #87, #94 and #95 were closed **without merge**. Together with the previously closed #89/#91/#93, 15 of the 17 authorized candidates are now closed. #76 and #84 remain open pending Founder visual-archive decisions. Latest close states were read back from GitHub; all 12 original branches still point at their exact recorded Source SHA. No branch was deleted.

### Blocker resolutions and remaining gates

- Added [NOVA_HALL_ACCEPTANCE_REGISTER.md](NOVA_HALL_ACCEPTANCE_REGISTER.md) to this existing #126 governance directory. It assigns remaining #94/#95 product, permission, assessment licensing, classroom, migration/restore, UAT and release obligations to Sophia, Jimson, Codex and Founder. Those gates remain BLOCKED/HOLD; moving them did not pass them.
- Added [HISTORICAL_EVIDENCE_INDEX.md](HISTORICAL_EVIDENCE_INDEX.md), covering original source refs, files/evidence, current owners and recoverability for #2/#5/#11/#39/#42/#80/#81/#83/#85/#87. No historical source branch or migration was rewritten.
- Corrected #39 evidence attribution: current Source HEAD `03f554d796368088a6926daf62e8333b5a0e7e39`; 8/8 run `41599519282` belongs to earlier SHA `04084adc589b2f38cb300906e1de39152b9331f9`. Current formal migration baseline is 0001–0037. C1–C4 are assigned with owners in the existing execution queue and remain BLOCKED.
- Current mainline removed the ASKWISE SQLite implementation; current Academic runtime rejects standalone Education `DATABASE_URL`. Three inspected legacy app directories had no `askwise.db`. This does not prove full remote/cloud physical cleanup. A separate Jimson retirement record still lists legacy Education PostgreSQL/API service retirement as blocked. No second DB was restored and no physical resource was deleted.
- Added [FOUNDER_VISUAL_DECISION_CHECKLIST.md](FOUNDER_VISUAL_DECISION_CHECKLIST.md) with original #76/#84 source links and the 12 synthetic #83 screenshot links. #76/#84 themselves have no attached browser screenshots or visual approvals; both remain Open/Draft until Founder records a visual archive decision.
- Current Phoenix Open PR count: **41**; Phoenix Meta: **5**. #126 remains Open/Draft. #127 remains Draft / `VERIFY_ON_V7`; V7 manifest and independent safety acceptance are still pending.

No main merge, formal migration install, deployment, service shutdown, database deletion, or remote branch deletion occurred. #74/#122, employee actual login and commercial launch were not changed. No test was run in this documentation/retirement turn.

## V1.1 live audit — commercial A+B and runtime security — 2026-12-01 Asia/Shanghai

### Current anchors and evidence level

- `main` is still `6cc96bcbee365baa8ac1e1950349338003cb8b86`; comparing the live `main` ref with that SHA returned `identical`. The full Open PR search after the conditional close-only work returned **41**. Fifteen of the 17 authorized historical candidates are CLOSED / NOT MERGED (#2/#5/#11/#39/#42/#80/#81/#83/#85/#87/#89/#91/#93/#94/#95); #76 and #84 remain OPEN / Draft. Source branches/SHAs are retained. No PR state was changed by this V1.1 refresh.
- #126 remains the existing OPEN / Draft evidence PR. Before this receipt update its current head was `514af09dcb6c0784c2648367373705b509297579`; its exact-head CI was in progress. The new documentation commit must complete its own exact-head checks before any PASS is recorded.

### Goal 02 — independent A+B release preparation

- #74: Open / Draft, live head `db779da55fbd236c3c93eda6523427616b893c13`, 13 workflows / 30 jobs successful. It diverges from current main (86 commits ahead / 5 behind, merge base `1fe08a212f633c2419fced0861d2d5c4bf26e1fd`).
- #122: Open / Draft, live head `20caaaf93dacd72d37d8e3e98312a978ba6df17d`, 14 workflows / 32 jobs successful. It is based on the older Education branch SHA `aabf55a200c53d36b4928eef3f933c0f2273849d`; compared with current #74 it is 127 commits ahead / 2 behind.
- #74 and #122 share six changed paths: the consultation workflow, `staff-workbench.mjs`, `verify-local.mjs`, `verify-staff-views.mjs`, website `rendered-html.test.mjs`, and website `worker/index.ts`. The two candidates differ in the consultation validator, Family worker scheduling and Family OS regression assertions. Five more website paths overlap with current main at different blobs: the education route, education landing component, site-directory component, site-directory library and rendered-HTML tests. Candidates retain the free-assessment feature flag and older Phoenix Academy / Qiming Hall copy; main has newer Nova Hall / Family OS V3 content.
- Result: individual green CI does not cover the selected combined tree against current main. Keep #74 as the independent CRM/intake baseline and #122 as the separate Family OS candidate; freeze each source manifest and run the missing combined-current-head regression before any merge or release review. Do not blindly copy the five website files.
- COMMERCIAL RELEASE MASTER GATE remains **HOLD / NOT READY FOR GO**: G01 source/artifact binding BLOCKED; G02–G05 UNVERIFIED; G06 product rehearsal pending; G07 requires a specific Founder release decision. Real employee IdP/session and organization mapping, case-bound consultation → assignment → adviser follow-up/revocation/audit, installed DB ACL/RLS, privacy execution, restore, named-operator rehearsal and exact artifact/environment binding remain unverified. Contract/order/payment and Service Project commercial activation remain separately gated; no actual login or cash path was enabled.

### Goal 01 — #127 / #105 carryover review

- #127 is Open / Draft at `f9831bde7b1224a09c5aafbbcc2072d90d94b06d`, based on current main. Exact CI: 7 workflows / 20 jobs successful. Isolated PG16/17 checks passed for request nonce allow/deny, default-off guard, cancellation/deadline, late lease discard and binder non-redemption.
- Independent source review found only **partial code carryover** from #105: #127 reuses the safe pool and request-nonce SQL, but it does not carry #105's HTTPS/JWT BFF adapter or change the current Academy route/provider wiring. Its tests use disposable databases, synthetic data and stub transport. No V7 connection, live BFF acceptance or independent human security signature was found. Keep #127 `VERIFY_ON_V7` and keep #105 Open / Draft at `cf7fab9ab65d30124a632a275f7cf15b42faf8ca`; #105's live BFF capability is not proven superseded.
- Main and merged #125 head `043bfbf88b31a04079ccf23f778c732beeee085e` have identical blobs for the Package A candidate `001_identity_context.sql` and its `package-a-authorization.mjs` / `package-a-smoke.mjs` tests. #125 had 15/15 workflows successful. #92 remains a different Open / Draft candidate; its matching SQL and authorization-test blobs differ from current main/#125. Candidate source and isolated CI do not establish shared DB installation or production authorization.

### Goals 03–04 — remaining history and cost evidence

- #117/#118 were already closed and #125 already merged; they were not reprocessed. The 12 latest close-only decisions have their individual evidence and recovery refs in the existing #126 register/index. These closures do not report deletion savings or physical service retirement.
- No current V7 runtime manifest or sanitized operating-cost receipt was independently verified. The latest readable Jimson task page still said “待接单 / 待回执”; the Notion comments endpoint returned `upgrade_required`, so later replies cannot be checked through this connector. The local `V7.workspaces.json` remains an older template explicitly marked UNVERIFIED.
- Actual runtime service count; CPU, memory and disk; DB connections/resource use; Tencent Cloud bill and billing period; and weekly manual-maintenance hours all remain **UNVERIFIED**. GitHub Actions job-seconds are CI measurements only and do not establish operating-cost savings.

### Boundaries

No business code, PR merge, release, production/configuration/DNS change, formal migration install, service shutdown, database deletion, remote source-branch deletion or local working-tree change occurred in this audit. #126 remains the only slimdown evidence PR.


## V1.1 verified refresh — 2026-12-01 Asia/Shanghai

This refresh was checked against live GitHub, the existing Jimson handoff, and local archives. It supersedes older count/head snapshots above only where they differ.

### Evidence refreshed

- The supplied Pro archive exists at the authorized path. SHA-256: `8C669CBFD79827524FF7FBA2DCE61AD3FF085DB88DA5E56F2526CDD922C83DA6`. It contains 35 safe entries: 15 master files and 20 evidence files. All 35 were read; all 18 JSON files parsed, and the embedded manifest matches all 34 other entries (0 mismatch / missing / extra).
- Live `main` is `6cc96bcbee365baa8ac1e1950349338003cb8b86`; the current Open PR search returns 41.
- #74 is Open/Draft at `db779da55fbd236c3c93eda6523427616b893c13`; exact-head Actions: 13 workflows / 30 jobs successful.
- #122 is Open/Draft at `20caaaf93dacd72d37d8e3e98312a978ba6df17d`; exact-head Actions: 14 workflows / 32 jobs successful. Its base is the older #74 SHA `aabf55a200c53d36b4928eef3f933c0f2273849d`; individual green CI does not prove a current-main combined release tree.
- #127 is Open/Draft at `f9831bde7b1224a09c5aafbbcc2072d90d94b06d`; exact-head Actions remain 7 workflows / 20 jobs successful, but runtime compatibility is still `VERIFY_ON_V7`. #105 remains Open/Draft and unchanged at `cf7fab9ab65d30124a632a275f7cf15b42faf8ca`, based on its legacy isolated BFF base `c226d783370517853b89f9821b49e88994f0bba2`.
- Before this receipt update, #126 was at `b9cf74e960785f734469f774d6b13f2f924f6bf3`; exact-head Actions run `46556706411` completed 8/8 jobs successfully.
- Historical review confirms 15/17 authorized candidates closed unmerged; #76 and #84 remain Open/Draft for Founder visual/archive decisions. #117/#118 were not reprocessed; all source refs remain. No additional candidate was closed in this refresh.

### A+B release preparation and blockers

- Keep the independent launch scope to Education consultation intake, Dispatcher assignment, Adviser contact and first follow-up. C contracts/payment/Service Project, D teaching and E native-agent execution remain separately gated.
- #74 and #122 are separate candidate trees, not a combined current-main release candidate. Shared consultation/worker/test paths differ, and five website paths also differ from live main. Preserve the exact candidate sources and run the missing combined-tree regression before any merge or release decision.
- Commercial Release Master Gate remains `HOLD / NOT READY FOR GO`: G01 source/artifact binding `BLOCKED`; G02–G05 `UNVERIFIED`; G06 product rehearsal `PENDING_PRODUCT`; G07 requires a concrete Founder decision for the exact release.
- The existing 2026-12-01 Jimson handoff discussion contains one sanitized request comment (2026-12-01 01:19 UTC) and no reply. The locally available `Phoenix-V7-FounderPC-V1.0.zip` is a 2026-09-12 evidence-collection kit with explicitly unverified/historical path templates, not a current V7 runtime manifest; do not use it to clear `VERIFY_ON_V7`.
- Current V7 runtime manifest and every requested operating-cost measure remain `UNVERIFIED`: live service count; CPU/RAM/disk; DB connections/resource use; Tencent bill and billing period; build/CI elapsed time; weekly manual-maintenance hours. CI job-seconds are not cloud-runtime cost evidence.

### Execution boundary

This refresh changed only this receipt on the existing Draft #126 branch. No business code, PR state, merge, production release/configuration/DNS, formal migration, service shutdown, database deletion, or remote source-branch deletion occurred. The local dirty/behind checkout was left untouched.


## A+B exact source-tree blob audit — 2026-12-01

Read-only blob checks used the live refs `main=6cc96bcbee365baa8ac1e1950349338003cb8b86`, `#74=db779da55fbd236c3c93eda6523427616b893c13`, and `#122=20caaaf93dacd72d37d8e3e98312a978ba6df17d`. The four shared consultation files below are absent from current main (GitHub Contents API 404). The other six website paths exist in all three trees but have different blobs as shown.

| Path | main | #74 | #122 |
| --- | --- | --- | --- |
| `.github/workflows/website-consultation-candidate.yml` | absent | `5e394fde2513d9eb836bd4ce331c7e4ee8bc3f28` | `37835de4807cba4051313e319f815043be931e2e` |
| `database/canonical/forward-candidates/website-consultation/staff-workbench.mjs` | absent | `8345e403d409515d48d7e02ec2f9661ea8c3b397` | `8345e403d409515d48d7e02ec2f9661ea8c3b397` |
| `database/canonical/forward-candidates/website-consultation/verify-local.mjs` | absent | `d21f1d1b2e7f916c4b6083cb1a94bf98eb52a4fd` | `6ca76ef10d9d63d87186db7ddb5885b876bbb6fb` |
| `database/canonical/forward-candidates/website-consultation/verify-staff-views.mjs` | absent | `7dee296a366d7c8e14371ae1a771371f8650c5d0` | `7dee296a366d7c8e14371ae1a771371f8650c5d0` |
| `website/phoenix-nova-website-v5/tests/rendered-html.test.mjs` | `c81f41a4ae1dbda307b7673469fa104eb4dc9a2f` | `2d7c53a161026cfd2a753e3427ce299f16d33c6e` | `eb8de892f7dd4e399373f169209b9aeb7ec602f7` |
| `website/phoenix-nova-website-v5/worker/index.ts` | `eb8d1bc57655af02679f8b9c8561c4a0b83391fa` | `c6dd38a1cf540ba81489d35955d82470838b02db` | `b4fa373dd00f29140a1171d2cbaee645638c55b0` |
| `website/phoenix-nova-website-v5/app/[locale]/education/page.tsx` | `669f9e27c20d9fc0e8af1aa6612d13e55553e6b1` | `75b85cc9bb6efa6d155f55b9d6ea4ed17b841be5` | `75b85cc9bb6efa6d155f55b9d6ea4ed17b841be5` |
| `website/phoenix-nova-website-v5/components/education-landing.tsx` | `13d1d640ac504f68fafc94b8e7438b829ff94cf1` | `bb7aef2345273047efee9c38496e49bd1f0f1d4d` | `bb7aef2345273047efee9c38496e49bd1f0f1d4d` |
| `website/phoenix-nova-website-v5/components/site-directory.tsx` | `48ca22b38cafb6b393997175b6e04a15f85b1e5c` | `2c1f0ac28f9514aed7f92e1966d836eb3979669b` | `2c1f0ac28f9514aed7f92e1966d836eb3979669b` |
| `website/phoenix-nova-website-v5/lib/site-directory.ts` | `8b7a6cdb012cde425118bbca500f456a925bc90a` | `aec9df804f0e84c8e45f024135127c316c53701e` | `aec9df804f0e84c8e45f024135127c316c53701e` |

This establishes an exact integration input, not a merge recommendation. #122's review base remains the older #74 tree `aabf55a200c53d36b4928eef3f933c0f2273849d`; an A+B combined candidate must explicitly resolve these path versions, preserve the selected current brand/site-directory behavior, and rerun the impacted regression on the final combined tree. No code path was changed by this audit.


## V1.1 four-week GitHub Actions elapsed-time baseline — 2026-12-01

### Measurement window and coverage

- UTC window: `2026-11-03T02:21:21Z` through `2026-12-01T02:21:21Z` (28 days).
- GitHub's broad Actions query returned `total_count=2500`, while pages after the first 10 were empty. To avoid that result cap, the window was divided into 31 non-overlapping daily/six-hour ranges; 2026-11-28 was split into four six-hour ranges.
- All range-reported pages were fetched. The intervals returned 5,237 records and 5,237 unique workflow-run IDs (0 duplicate IDs); every interval's fetched count matched its reported count.
- All 5,237 runs were completed at collection time: 3,774 success, 330 failure, 1,133 cancelled. Events: 5,236 pull_request and 1 workflow_dispatch. Twenty-seven records reported `run_attempt=2`; this inventory records the returned attempt snapshot and does not separately reconstruct earlier attempt durations.

### Run-level elapsed time

The measure below is each completed workflow run's `updated_at - run_started_at`; workflow runs overlap and some contain parallel jobs.

| Window | Runs | Summed workflow wall time |
| --- | ---: | ---: |
| 2026-11-03 02:21Z – 2026-11-10 02:21Z | 697 | 160,276 seconds |
| 2026-11-10 02:21Z – 2026-11-17 02:21Z | 191 | 42,270 seconds |
| 2026-11-17 02:21Z – 2026-11-24 02:21Z | 1,410 | 227,119 seconds |
| 2026-11-24 02:21Z – 2026-12-01 02:21Z | 2,939 | 643,110 seconds |
| **Total** | **5,237** | **1,072,775 seconds / 297.99 summed run-hours** |

Per-run elapsed median: 143 seconds; p90: 460 seconds; mean: 204.8 seconds. This is a repository-wide Actions control-plane observation, not job-seconds, billable runner minutes, end-to-end human wait, local build duration, or a Tencent Cloud runtime measure. Parallel workflow overlap means summed run-hours are not wall-clock elapsed for a single release.

### Remaining cost evidence

Actual production/staging service count, CPU/RAM/disk, DB connections/storage/resource use, Tencent charges and billing period, weekly manual-maintenance hours, and comparable before/after savings remain `UNVERIFIED`. GitHub Actions data does not close these gaps.


## V1.1 live historical-candidate recheck — 2026-12-01

- Using the existing #126 `PR_RETIREMENT_REGISTER.csv` (73 rows; 20 Phoenix entries currently `OPEN/OPEN_DRAFT`) and live GitHub PR metadata, the remaining open Phoenix Draft candidates were rechecked. Current repository open PR count remains 41.
- No additional candidate meets both (a) complete current-source absorption with retained evidence/recovery and no unique product/security/document gate, and (b) explicit close authorization.
- The 15/17 previously authorized candidates remain closed unmerged. #76 and #84 are the only two still open from that set; the Founder receipt leaves both pending a visual/archive decision, so no close action is taken.
- Reviewed open candidates retain distinct items or gates, including #41 review/scan governance, #60/#63/#66 Family OS/private-workbench deltas, #8/#92/#105 security or identity/Consent work, #102/#116 consultation and staff authorization, #114 legal/policy effective-date and execution, #119 lineage, and #121 pricing/capacity checks. Current PR-specific heads and blockers are preserved in the existing retirement register.
- #117/#118 were not reprocessed. All source branches and recovery refs remain; no PR state, branch, migration, production resource or local worktree was changed by this review.
