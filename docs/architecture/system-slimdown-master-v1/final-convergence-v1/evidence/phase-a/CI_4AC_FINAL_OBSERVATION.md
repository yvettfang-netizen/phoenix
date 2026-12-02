> 历史分阶段证据：本文件保留其各自注明的SHA/观察时间。后续保存、关闭及Hosted终态以本目录FINAL_CONVERGENCE_REGISTER、terminal-candidate-checks和专项终态附录为准，不迁移旧绿灯。

# PR #131 — 固定 Head 最终观察

**结论：G-03 / G-06 仍为 VALIDATION HOLD；实际净构建收益未证实。**

观察固定在 `4ac7618259237351d9d9c9c464608e49e1ec5f0d` / `main@51eccfdf5d19c2d75204b97f280c3a50f921726e`。当前 Head 快照记录于 **2026-12-03 03:46:22 Asia/Shanghai**。此后没有继续追踪动态 Head；本任务没有修改候选或矩阵。

## 源码与当前运行

`4ac7618` 在已保存修复 `c5179800` 之后前进 5 个提交、behind 0，保留原修复。新提交加入 Website 后备调用去重，并在 `4ac` 改为根据各 workflow 的 PR paths 仅调用缺少直接运行的后备消费者。它属于功能性调度变更，不能沿用较早的测试结论。

本次查询返回 17 个 `pull_request` workflow：9 success、3 in_progress、4 queued、1 pending。独立读取的 [Canonical run 46954087759](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087759) 为 queued，原有五项 Required checks 在已观察 jobs 中也全部 queued，尚无最终 aggregate 回执。跨端点观测不是原子快照。

## 已补上的 Hosted 实证

较早的 [946 probe / run 46952388610](https://github.com/yvettfang-netizen/phoenix/actions/runs/46952388610) 确实调用了全部 **17 个后备 workflow**。完整 49 jobs 为 **39 success / 9 cancelled / 1 failure**，不能写成 17 个消费者全部验收成功。

路由日志确认实际 checkout 为 `64d0497488acc08683a0c036d5078c1a9b2bf574`，即 Head `9464395ab62a524d4ec50ada609409d88e5868a7` 合入隔离 Base `a824d5d45bf7e7a5d5b77aa595c4b15740451a38`；该源码上的 90 项路由合约通过。API 中可变的嵌套 PR 信息如今指向 4ac/main，不能用它改写历史 Base。

调用的 Website Route、三站验证及 wrapper 都通过；[直接 Website run 46952388257](https://github.com/yvettfang-netizen/phoenix/actions/runs/46952388257) 只有 Route 成功，站点验证和 wrapper 为 skipped。这构成真实的 Website 避免重复执行证据。五项原 Required checks 在该旧 probe 也通过。

但 [aggregate job 143724862706](https://github.com/yvettfang-netizen/phoenix/actions/runs/46952388610/job/143724862706) **失败**：`CI_BLOCKED`、**0 PASSED / 48 MISSING_EVIDENCE**、`observed_workflows=[]`。没有将其归因于未经证实的业务缺陷，也没有把它简写为“全部通过后取消”。完整调度已证明，完整验收尚未通过。

## G-03 / G-06 仍缺的精确场景

| 门禁 | 已有证据 | 仍缺证据 |
|---|---|---|
| G-03：外层触发到实际调度 | 946 同一 Canonical run 实际调用全部 17 个后备 workflow | 新实现固定 Head/Base 的 unknown-only 全量完成；known+unknown 混合路径仅补齐缺失消费者且无重复；常规 CI/共享配置完整运行；上述各自最终 aggregate 和原五项 Required checks 通过 |
| G-06：Website 来源、合法 N/A、重跑语义 | 946 的实际 Website 单一路径执行；更早 b1ff 的 same-run retry/carry-forward 历史记录 | 真正 docs-only PR 的合法 N/A 与通过的 aggregate；新实现中 called Route/wrapper 来源被最终门禁接受 |

`cfacc1a99c5c547a139cb023ac70b541fda86e5e` 的精确 Head `pull_request` 查询返回 **0 runs**；probe 文档不能充当 docs-only 验收。G-06 本身不是成本门禁。

## 成本仍缺什么

需要相同源码、lock/config/environment/build-input 哈希与验收范围的旧新对照，计入 producer、制品上传下载恢复、Router、aggregate 等待、重跑和已分配的取消任务时间，扣除重复 carry-forward 记录，单列队列等待，并做有代表性的重复样本。只有必要测试完整通过后才可比较。

历史 363 秒 Website 差值是反事实毛机会；历史 23,689.52 分钟是执行时间基线；两者都不是本轮已实现净节省或账单成本。946 取消运行和 4ac 未终态运行也不能证明净收益。

机器可读明细：`CI_4AC_FINAL_OBSERVATION.json`。该文件只含公开仓库事实、精确 SHA、运行/任务 ID、所选日志事实和验收边界，不包含原始完整日志或私人数据。
