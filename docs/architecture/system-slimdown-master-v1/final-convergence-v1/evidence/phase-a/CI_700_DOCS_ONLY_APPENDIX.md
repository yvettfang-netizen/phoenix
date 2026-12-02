> 历史阶段快照：本附录记700尚未终结的观察。随后总聚合真实失败，见[原失败](docs700-aggregate-failure.json)；外部c632修复后fbf0的docs-only最终6PASS/42合法N/A/0缺证，见[fbf0](fbf0-review/CI_FBF0_PLACEHOLDER_REVIEW.md)。固定85ae的unknown全量17fallback最终48/48也已通过，见[85ae](CI_85AE_FULL_FALLBACK_APPENDIX.md)。旧中间状态不作当前状态。

# PR #131 — 4ac 终态与 700 docs-only 附录

**4ac/main 已取得最终 CI_PASS 48/48。700 的 docs-only Website 空矩阵子场景实际通过；跨工作流总门禁在本次观察时仍 pending，G-06 尚不能整项关闭。**

观察时间：2026-12-03T03:59:26.538+08:00。只核查本次固定 probe，没有修改候选、矩阵或旧观察文件。

## 1. 4ac 的最终结果覆盖旧未终态快照

精确 Head `4ac7618259237351d9d9c9c464608e49e1ec5f0d` / Base `main@51eccfdf5d19c2d75204b97f280c3a50f921726e` 已完成。原先 `CI_4AC_FINAL_OBSERVATION.json` 的 queued/pending 描述仅为历史，不再作为最新状态。

[Canonical run 46954087759 / gate 143733401996](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087759/job/143733401996) 的最终 JSON 为：

- 实际 tested merge SHA：`dfebb580ff33b01aa6563c92c023841f50fbd489`。
- **CI_PASS：48 PASSED，FAILED / CANCELLED / NOT_APPLICABLE / MISSING_EVIDENCE 均为 0。**
- 18 个 observed workflows，collector problems 为空；root 的最终快照另确认 18 runs 全成功、66 checks = 49 success + 17 skipped。
- `fallback_scheduling.required=false`：证明常规全配置直接触发通过，不能据此关闭未知路径后备调度验收。
- product acceptance 未评估、human gate 待定、release_ready=false。

来源为已保存 `ci4ac-aggregate-final.json`，SHA256：`37a510ea08bdddaa6e119263bf220a23e3a8970fbf58337fd9830520a374d7fd`。

## 2. 当前 PR 已是隔离 docs 比较

本次实际读取 PR #131：OPEN / DRAFT / 未合并。

| 项目 | 精确值 |
|---|---|
| Head | `70043618c5ef5cc737ba578a80e2fad5095ebe9e` |
| Base ref | `codex/ci-v2-docs-base-20261203` |
| Base SHA | `4ac7618259237351d9d9c9c464608e49e1ec5f0d` |
| 实际 merge checkout | `0e9054752cce41e1912344120efdd20b8300fff6` |

与 Base 比较 ahead 2 / behind 0，只修改 `docs/handoff/ci-v2-docs-only-hosted-probe-20261203.md`，+6/-0。CI 实现未发生新变化。**这个最新 Head 当前不是以 main 为 Base 的合并候选。**

## 3. docs-only Website 实证

[Website run 46957415179](https://github.com/yvettfang-netizen/phoenix/actions/runs/46957415179) 已成功。Route job `143736195636` 的 checkout 日志确认上述 700/4ac merge；汇总 job `143737622835` 的实际环境与输出为：

```text
ROUTE_RESULT: success
VALIDATE_RESULT: skipped
WEBSITE_MATRIX: {"site":[]}
WEBSITE_MATRIX_MODE: active
Website routed checks passed for 0 selected site(s).
```

实际三项 jobs 为 Route success、Website routed checks success、matrix.site skipped。这是已运行的 docs-only 空矩阵与合法跳过证据，不能再写“docs-only 只有文档、尚无 Hosted 实证”。

但 [Canonical run 46957415670](https://github.com/yvettfang-netizen/phoenix/actions/runs/46957415670) 在本次观察时为 pending，jobs 查询为空，没有最终 aggregate JSON。**Website 子场景通过不等于整项 G-06 已通过**：尚需总门禁对合法 NOT_APPLICABLE 及适用检查的最终接受回执。

## 4. 保留的门禁

- **G-03：VALIDATION HOLD。** 常规全配置 4ac 已通过；946 曾实际调起 17 个后备 workflow，但取消/aggregate 失败不能替代新实现 unknown-only 与混合路径完整通过。
- **G-06：部分 Hosted 验收，等待 aggregate。** 700 已补齐 Website docs-only 行为；只缺的最终回执必须真实取得，不能用 4ac 全量场景的 48/48 替代。
- **净成本仍未证实。** 没有新增同输入旧新对照，不把成功跳过或作业减少当净收益。
- CODE_MERGED=false；PRODUCT_ACCEPTED / PRODUCTION_VERIFIED 未评估；RELEASE_READY=false。恢复 main 候选后，还需按届时精确 Head/Base 评估。

机器明细见同名 JSON；旧观察保留，阶段状态以本附录已核实的后续事实为准。

