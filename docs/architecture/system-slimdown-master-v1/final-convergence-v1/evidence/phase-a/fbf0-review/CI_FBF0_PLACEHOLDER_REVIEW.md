# #131｜fbf0 空矩阵修复复核与最终 Hosted 附录

**结论：外部提交 c632 已修复 700 暴露的真实问题；本次固定在 fbf0 的 docs-only Hosted 总门禁实际通过。本代理没有重复改候选或写远端。**

观察日期为北京时间 **2026-12-03**。运行状态快照为 UTC 2026-12-02 20:20:00，完整 aggregate JSON 取证至 20:23:45。之后不继续追随外部 Head。这里更新此前 700 与 4ac 的历史观察，不抹去它们的实际失败或中间状态。

## 固定来源

| 项目 | 已核事实 |
|---|---|
| PR Head | `fbf0a643dda56b33d94d643d619cd02336db8f7b` |
| Base ref | `codex/ci-v2-docs-base-20261203` |
| Base SHA | `c63293c2db803d0e4b3b959e45e335360f15e921` |
| Hosted 实际 checkout | `785bf128ceb7112f2c7d5f55104e9cf1b243a3b1`，fbf0 合入 c632 的临时 merge |
| 当前用途 | 隔离的 docs-only probe；当前 Base 不是 main |
| 修复归属 | 外部已有 c632；700→fbf0 ahead 3 / behind 0，随后两次提交仅改 probe 文档 |

700 的 [Canonical run 46957415670](https://github.com/yvettfang-netizen/phoenix/actions/runs/46957415670) 曾真实失败：`collector:unmapped-job:website-pr-checks.yml::matrix.site`。该失败原件保留在 `../docs700-aggregate-failure.json`。不能用其 Website 子任务绿色代替总门禁通过。

c632 只在 collector 新增对 GitHub 空矩阵占位任务的严格识别（+12/-2），并新增 33 行真实问题回归。完整既有补丁保存在 `existing-c632-placeholder-fix.patch`；这是对外部已有变更的审查副本，不是本次待推送的修复。

## 实际 Hosted 结果

| 证据 | 结果 |
|---|---|
| [Canonical run 46960740480](https://github.com/yvettfang-netizen/phoenix/actions/runs/46960740480) | completed / success |
| [aggregate job 143749635006](https://github.com/yvettfang-netizen/phoenix/actions/runs/46960740480/job/143749635006) | **CI_PASS：6 PASSED，42 NOT_APPLICABLE，0 FAILED / CANCELLED / MISSING_EVIDENCE** |
| collector 与 evaluator | problems 均为空，fallback required=false |
| [Website run 46960740202](https://github.com/yvettfang-netizen/phoenix/actions/runs/46960740202) | Route 成功、wrapper 成功、`matrix.site` 合法 skipped |
| [合同 job 143748520864](https://github.com/yvettfang-netizen/phoenix/actions/runs/46960740480/job/143748520864) | Hosted Node v22.13.0，**93/93 通过，0 skipped** |
| 原五项 Required Checks | public scan 与 PG16/17 fresh/upgrade 均在上述实际 merge 上成功 |

Canonical 的完整 27 个 job 状态保留在 `hosted-source-summary.json`：9 个原验证 job 成功、17 个 fallback wrapper 合法跳过、1 个 aggregate 成功。42 个 N/A 是固定 policy 中的非适用检查数量，不是取消了 42 个必要测试；本次仍实际运行原五项 Required Checks。

aggregate 工件 ID 为 `15649342355`，zip digest 为 `da5388c85bdc3f8b291bfbf3d2cf5c938444f13de99c95a410dfe802a5a9188b`。合同工件 ID 为 `15649820095`，zip digest 为 `8bcb8d0382d6259842a2857f87671b4c5b519522c851aea24d21ff24af8c0d9a`。这些 ID 与 digest 来自真实 Hosted 日志；未独立下载 zip。完整公开安全的 aggregate JSON 已另存，支持回看每项来源、适用性和结论。

## 修复没有扩大跳过范围

collector 只对 `website-pr-checks.yml` 中名字为 `validate` 或 `matrix.site` 的占位任务执行例外，而且必须同时满足：

- 独立路由得出 Website site 矩阵为空，或既有明确 fallback 模式使直接入口休眠，由 Canonical 的 called jobs 承担实际验证。
- 任务已 completed，且结论确为 skipped。
- 实际 check run 身份匹配任务 ID、名称、GitHub Actions app 15368、Head、状态、结论及所属 run。

Route 的 checkout 来源、同一 run 的 wrapper 来源、必要的 Canonical control 和适用的 called consumers 继续接受原有验证。未知任务、非空的普通直接路由、failed/cancelled/queued/success 占位任务及错误身份仍阻断。

## 本地独立复核

在独立目录 `/workspace/scratch/e0eb0a633109/work/ci-fbf0-review` 执行；没有修改原工作区。该目录是 **29 个 .github 文件加 5 个未变 backend .ci 文件的经 blob OID 核实源码导出**，不是完整仓库或冒称原 SHA 的新 commit。逐文件来源与 SHA256 见 `source-manifest.json`。

- 与 Hosted workflow 相同的合同命令，在本地 Node v24.22.3 上 **93/93 PASS，0 skipped**，原日志为 `full-workflow-contracts.tap`。
- 独立边界探针 **17/17 PASS**：1 个真实结构的正向场景通过；16 个负向场景均按预期阻断。包含失败、取消、排队、冒充成功、未知任务、非空直接矩阵、错误 app/Head/job/run/结论、缺失或错误 Route SHA、失败 Route、缺失 Canonical control，以及篡改空矩阵。
- `ci-placeholder-safety-probe.mjs` 与 `placeholder-safety-results.json` 保留了可复核输入构造及逐场景结果。所有 probe 仅本地合成，不声称额外 Hosted 负例运行。

复核命令：

```bash
node --test .github/scripts/ci-v2-router.test.mjs .github/scripts/ci-v2-gate.test.mjs .github/scripts/ci-v2-aggregate-gate.test.mjs \
  'Phoenix Compass/education compass/server/.ci/artifact.test.mjs'

node /workspace/scratch/e0eb0a633109/evidence/phase-a/fbf0-review/ci-placeholder-safety-probe.mjs \
  /workspace/scratch/e0eb0a633109/work/ci-fbf0-review
```

## G-03 / G-06 与剩余门禁

| 项目 | 当前精确结论 |
|---|---|
| G-06 docs-only 合法 N/A | **已在固定 fbf0/c632 来源实际通过最终 aggregate**，700 缺失的空矩阵接受回执已补齐 |
| G-06 called Website / retry 的其余来源 | 本 probe 没有重新执行 called fallback 或 same-run retry；历史 retry 记录仍按原 SHA 归档，不能改写成 fbf0 新运行 |
| G-03 常规完整路径 | 历史 **4ac/main 最终 48/48 PASS** 已成立；`../ci4ac-aggregate-final.json` 是最终证据 |
| G-03 unknown-only、known+unknown 混合 | **仍 HOLD**：需固定实现的实际完整 fallback/混合运行、无重复消费者且最终 aggregate 通过。946 曾调起 17 个 workflow，但取消与 aggregate 失败不能代替这一验收 |
| Required Checks 等效性 | 本次原五项全部成功，candidate gate 继续 shadow；没有修改正式 Rulesets 或替换保护检查 |
| 实际净构建收益 | **未证实**：尚无相同输入的前后 runner/billed 用量比较，需计入路由、artifact、fallback 额外成本；docs-only 少选 job 不是净成本结论 |

本附录只把 `TECHNICAL_PASS` 标在上述已验证范围；不标记全 Phase A 完成，不标记 PRODUCT_ACCEPTED、RELEASE_READY 或 PRODUCTION_VERIFIED。未合并 main，未部署，未改权限与生产数据库。

## 证据入口

机器可读总索引：`CI_FBF0_PLACEHOLDER_REVIEW.json`。其摘要与 digest 引用以下文件：

- `fbf0-docs-aggregate-final.json`：完整最终 48 项检查裁决。
- `hosted-source-summary.json`：来源、提交链、全部已观测 job 与合同关键日志。
- `source-manifest.json`：本地导出的逐文件 blob/SHA256。
- `full-workflow-contracts.tap`、`placeholder-safety-results.json`：本地实际结果。
- `existing-c632-placeholder-fix.patch`：已存在于远端候选的精确修复。

当前审查已冻结于 fbf0，不继续追随随后外部更新。#130 的原文归档与 close-only 资格另见 `../pr130-retirement/PR130_RETIREMENT_INDEX.md`；其承接结论与本附录未完成的 G-03/成本责任分开记录。

