# Phoenix Nova System Slimdown Execution Receipt

**Snapshot:** 2026-12-01 Asia/Shanghai  
**Authorization:** Founder-approved Option B and Pro recommendations; System Slimdown Execution V1.0  
**Engineering basis:** `PHOENIX_NOVA_SYSTEM_SLIMDOWN_MASTER_V1.zip`  
**Overall:** IN PROGRESS · release and production gates remain HOLD

## Inputs verified

- Archive present at `D:\\CODEX\\PhoenixNova\\_Artifacts\\PHOENIX_NOVA_SYSTEM_SLIMDOWN_MASTER_V1.zip` and fully extracted to the review directory.
- 35/35 files read: 15 master files and 20 evidence files. Manifest SHA-256 values matched; 18 JSON and 2 CSV files parsed without errors.
- Pro evidence includes 72 retirement entries, 17 product priorities and 685 SQL dispositions. These are source evidence; live execution state is overlaid in the retirement register.

## Live repository baseline

- Latest `main`: `6cc96bcbee365baa8ac1e1950349338003cb8b86`, the merge commit for #125. #125 was merged externally, not by this execution.
- Open PR count: 56 at final refresh on 2026-12-01.
- #74: `db779da55fbd236c3c93eda6523427616b893c13`, exact-head 13/13 Actions success.
- #122: `20caaaf93dacd72d37d8e3e98312a978ba6df17d`, exact-head 14/14 Actions success; remains Draft on preserved #74 base.
- #114: `43ecf9d873727e8a6e2bc898647cc2c25621141b`, based on refreshed main, mergeable=true. Exact-head Actions completed 11/11 successfully, including Health Compass V5 validation and Canonical 0037 public ID/read audit. Remains Draft.
- #126 remains the existing Draft documentation PR; this receipt and the source pack updates are added there; no new governance platform or PR is created by the docs update.

## Historical PR dispositions recorded

- Closed unmerged: #57, #58, #113, #120, #123, #124. Source refs retained.
- Still open: #60 unique Dashboard capability; #105 legacy-base security source; #114 current public-pages candidate; #118 pending #114 exact-head CI; #122 candidate.
- #118 path review: all eight source paths appear in #114 changed paths; four contents are identical and four are integrated in #114's merged versions. #118 is now closed unmerged after #114 exact-head CI passed 11/11; source head/branch retained.

## Security P0 and remaining gates

- #105 is based on old isolated BFF commit `c226d783370517853b89f9821b49e88994f0bba2`, not latest main; direct retarget/full-branch absorption is unsafe. Keep its original branch as evidence.
- Latest main's Academic Studio pool lacks cancellation-aware checkout/late-connection disposal and transport deadline propagation. The current safe scope requires a main-based isolated candidate adapting Web Request/Response and existing Cookie session contracts; do not transplant raw HTTPS/JWT code.
- Correlation nonce SQL stays unnumbered, isolated and default-off. Candidate must add abort-before/during checkout, late release(true), asynchronous client error/discard, deadline 504, late ticket non-redemption, clean next-request recovery and audit allow/deny nonce verification on disposable PG16/17, with formal migration ledger unchanged at 37.
- Status: `VERIFY_ON_V7`; no production execution or formal migration change.

## Cost, deletion and rollback evidence

- Runtime/service retirement count: 0 proven.
- Code deletion, duplicate-runtime elimination, dependency reduction, CI wall-time savings, cloud/runtime cost reduction: **UNVERIFIED**; no before/after instrumented measurement is supplied by this execution snapshot.
- Rollback: all closed PR source refs are retained; candidate branches remain unmerged; close the relevant Draft or revert the candidate-only commit through a reviewed PR. No production state changed.

## Hard boundaries

- No PR merged by this execution; #125 merge was external.
- No production change, deploy, DNS change, service shutdown, formal migration installation, release or real-family data use.
- #114/#122/#126 remain Draft; exact CI and review gates remain independent from production/release authorization.


## Final refresh

#118 is CLOSED / NOT MERGED based on #114 exact-head 11/11 success. Current open PR count is 56. #114 remains Draft and all release/production gates remain separate and HOLD.

## 第二阶段历史 PR 收敛执行｜2026-12-01

**审计基线：** Phoenix main `6cc96bcbee365baa8ac1e1950349338003cb8b86`（#125 merge commit；#125 branch HEAD `043bfbf88b31a04079ccf23f778c732beeee085e`）。Phoenix Meta #6 HEAD `21855ce8f19a4e5594c986f4e5d70571ce2fe8ab`。本轮 #126 仍是现有 Draft 证据 PR；本次只更新该 PR 分支的退役登记表和本回执，不创建 PR，不修改 main。

- 本轮实际关闭：**0**。主仓库现有 PR 退役建议明确要求 Founder 对关闭另行审批；#89/#91/#93 的历史评论是有条件候选，不构成关闭授权。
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

当前 main 中的 `database/canonical/forward-candidates/academic-studio/runtime/safe-context-pool.mjs` 仍使用不可取消的 `pool.connect()` Promise，未将请求取消/时限传入连接租约；没有迟到 checkout 的销毁处理，也没有 #105 的 request-nonce audit SQL。#105 HEAD `cf7fab9ab65d30124a632a275f7cf15b42faf8ca` 的三文件候选确实增加 AbortSignal/2.5 秒 deadline、取消与异常连接 discard、迟到连接 `release(true)`、迟到 ticket 不 redeem 及 nonce 审计关联；现有 22 个检查属于候选 SHA，且候选基于隔离旧 BFF base `c226d783370517853b89f9821b49e88994f0bba2`。结论：**保留 #105 作为 P0 安全来源；需在 main 基线上做隔离适配并逐故障验收后再决定整合/退役。** 不直接移植 HTTPS/JWT 测试壳，不编号/安装迁移。

### 商业首发影响

本轮仅读审 PR 并更新现有证据分支；未改业务代码、未关闭 PR、未合并、未迁移、未部署、未启用收款/CRM。高端留学 A+B 现金闭环未被本轮变更触及；#102 intake 与 #114 官网内容仍是 Draft/独立发布门禁，不可对外宣称已上线。本轮“56 → 32”目标未强制达成，现有开放数 56，不以关闭数量牺牲独有安全、产品能力或证据。

### Founder 待批

1. 对确属重复且已存档候选是否授权逐项关闭（至少明确 #89/#91/#93；其条件与可恢复证据均已写入登记表）。
2. #84 六屏静态稿是长期保留还是仅归档其视觉决策。
3. #41 的三文件 Canonical review/scan 治理差异应进入现行主干，还是作为正式延后项记录。
4. #117 已逐 blob 证明由 #74 承接；是否批准在保留原始 PR/来源的前提下关闭该历史规格 PR。
