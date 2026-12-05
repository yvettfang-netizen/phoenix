# #131｜85ae 固定 FULL_FALLBACK 最终附录

**85ae 已取得未知路径触发的完整 fallback 终态：同一 Canonical run 调用全部 17 个 reusable workflow，最终 CI_PASS 48/48。called Website 的 Route、三个站点与 wrapper 来源同时被总门禁接受。**

本附录固定 `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073`，于北京时间 2026-12-03 04:33 左右只读核验。root 于 04:34 保存独立终态回执。没有追随后续 Head、修改候选、发起/重跑工作流或操作生产。

## 来源与真实运行

| 项目 | 固定证据 |
|---|---|
| Head / tree | `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073` / `977fd17194f47cc10d97f38b050c489c4082d7a9` |
| Base | `codex/ci-v2-docs-base-20261203`，SHA `c63293c2db803d0e4b3b959e45e335360f15e921`；不是 main |
| 实际 checkout | `8291690b51a49ae756341fceff095995395d8404`，85ae into c632 的临时 merge |
| [Canonical run 46961571762](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961571762) | pull_request，attempt 1，completed / success |
| [aggregate job 143760759378](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961571762/job/143760759378) | **48 PASSED，0 FAILED / CANCELLED / NOT_APPLICABLE / MISSING_EVIDENCE**；collector 与 evaluator problems 均为空 |
| 调度 | fallback required=true；17 个 reusable workflow 均实际调用；Canonical 49 个 job 全 success |
| 合同 | job143750783364，93/93 PASS、0 skipped |
| 同 Head 检查 | root 最终回执共 52 checks：50 success、2 skipped；比 04:30 的非终态快照晚 |
| called Website | Route、V5、East、Digital World、wrapper 五项均 PASSED，全部绑定该 merge / run46961571762 |

最终 JSON、完整日志与 root 独立回执分别为 [ci85-aggregate-final.json](ci85-aggregate-final.json)、[ci85-aggregate-143760759378.log](ci85-aggregate-143760759378.log)、[ci85-hosted-final-receipt.json](ci85-hosted-final-receipt.json)。aggregate artifact 为 `15651800476`，日志报告 zip SHA256 `c1b43499ecf24c24cf652ea4559868b59e633761a0d3be2e8ed1e50b7d4b0a3d`；未独立下载 zip。

## 实际输入不是凭 probe 标题推断

[固定 Base→Head 比较](https://github.com/yvettfang-netizen/phoenix/compare/c63293c2db803d0e4b3b959e45e335360f15e921...85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073) 为 ahead 3 / behind 0，merge-base 为 c632，仅改两条路径：

| 路径 | 原路由判断 |
|---|---|
| `docs/architecture/pr-consolidation-v1/ci-v2/evidence/fallback-dispatch-probe-20261203.md`，+2 | `unclassified-path`，触发 FULL_FALLBACK |
| `docs/handoff/ci-v2-docs-only-hosted-probe-20261203.md`，+4 | `allowlisted-non-runtime-documentation`，无业务模块 |

fbf0→85ae 仅第一个文档增加 2 行，实现没有变化。已核源码导出的 router blob 为 `e318e71aeeaa9983dd5b2453ceee9758f5ac7814`，SHA256 为 `37c7c85a31a475fe0559b0d0129a90fdaae0f8018c4b29c86e84cb3024fef4b9`；policy blob 为 `b804f2e4c3fe88e5fd60a9f5a0acbc285250e650`。逐文件来源在 [已有 source-manifest](fbf0-review/source-manifest.json)。

将上述真实路径与固定 Head/Base/merge/run/attempt 输入相同 router，进行一次只读的 plan 重建，得到：

- classification：`FULL_FALLBACK`，原因 `unclassified-path`。
- 17 个 fallback workflow 与三个 Website site 全部选择。
- routing digest：`df9527782fe860726317bd99b1b0cb46d53766d1f0da1c5362e29aafeea6b89a`，**与 Hosted aggregate 的 routing_digest 完全一致**。

这是未知路径驱动的全量 fallback，伴随一条安全文档；没有已知业务运行路径，因此不能把它标作 known-runtime + unknown 的混合调度验收。重建没有写文件、重跑合同套件或新建 Hosted run。完整机器可读输入和摘要见 [CI_85AE_FULL_FALLBACK_APPENDIX.json](CI_85AE_FULL_FALLBACK_APPENDIX.json)。

## 门禁更新及保留边界

- **已补齐：** G-03 未知路径全量 fallback 的实际终态；G-06 called Website 的来源被最终 aggregate 接受。
- **既有有效证据保留：** 4ac/main 常规全量 48/48；fbf0/c632 docs-only 6 PASS / 42 合法 N/A；原合同 93/93 与本地边界 17/17。
- **仍待：** 已知业务运行路径 + 未知路径混合调度的去重验收；当前实现的 same-run retry；相同输入、含路由/producer/制品/fallback 成本的净 runner/billed 收益。
- **候选定位：** 当前仍为 docs-base 隔离 probe；最终 main Base/Head 的选择与适用合并验证还须明确。此次不修改正式保护，不授予合并或发布权限。

700 的真实空矩阵失败、946 的取消与失败 aggregate 均保留历史结果；最新成功不重写过去。本次只增加固定范围的 TECHNICAL_PASS，不标记全 Phase A 完成、PRODUCT_ACCEPTED、RELEASE_READY 或 PRODUCTION_VERIFIED。

