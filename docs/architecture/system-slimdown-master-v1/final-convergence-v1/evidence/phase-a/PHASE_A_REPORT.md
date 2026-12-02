> 历史分阶段证据：本文件保留其各自注明的SHA/观察时间。后续保存、关闭及Hosted终态以本目录FINAL_CONVERGENCE_REGISTER、terminal-candidate-checks和专项终态附录为准，不迁移旧绿灯。

# Phase A｜#131 实证核查与本地修复

## 结论

**后续同轮更新（以此段为最新远端事实）：** root 已通过用户授权的 GitHub 连接器将相同源码树安全保存到现有 #131。新远端 Head 为 `c5179800ffaa78479ea81bb395d949300b8ed12c`，单一 parent 为 `0ea1a80f004fc85c5f4db885f6d202674fb150b8`；tree `06a8b3fbf1e22a57deffaca80944095e36279a9d` 与本地已测 `23aa5888` 完全一致。写入使用 expected_sha 锁及 force=false。正常 Git 凭据缺失仍是环境事实，但不再阻塞远端保存；root 负责新 Head 的 Hosted 实际核查，API 保存本身不构成验收。下文旧远端状态和“未使用替代写入”描述均为保存前的时间点证据。

现有 #131 **仍为 OPEN / DRAFT，尚未合入 main**。本轮完成了可复现的本地修复，最终本地 Head 为 `23aa58880e3b823b90715f9f0a52687e6387e7e4`；89/89 合约测试通过。**Hosted 验收未完成，不能标记 G-03 / G-06 关闭，不能标记 RELEASE_READY。**

本环境的正常 Git push 缺少身份：`fatal: could not read Username for 'https://github.com': No such device or address`。已留下两个本地提交、补丁和带精确提交对象的 bundle。未使用替代 Git Data 写入，也未改 PR Base、合并、正式 Rulesets、正式迁移或生产环境。

## 远端基线

核验时间：2026-12-03 02:53 北京时间。

| 项目 | 证据 |
|---|---|
| PR | https://github.com/yvettfang-netizen/phoenix/pull/131 |
| Head | `0ea1a80f004fc85c5f4db885f6d202674fb150b8` |
| Base | `main@51eccfdf5d19c2d75204b97f280c3a50f921726e` |
| merge ref | `72e76a2212ea633860d86b43baf6afae5204dfa1` |
| 状态 | Open / Draft / merged=false；查询时 mergeable=true |
| 当前精确 Head 的 PR-event runs | 0；不得用前代 Head 的绿灯替代 |
| 源码等价关系 | 0ea1a80 比本地原检出 4e81fdc 多4次探针增删提交，但最终 Git tree 一致 |

原工作区 `/workspace/scratch/phoenix-ci-v2-resume` 始终只读；修复位于独立 worktree `/workspace/scratch/e0eb0a633109/work/ci`。

## 真实 Hosted 故障

[Canonical run 46930924647](https://github.com/yvettfang-netizen/phoenix/actions/runs/46930924647) 的源码 Head 是 `4e81fdcff6c0bd1cdda586204dbdc48ff0092f60`。44个 job 中34成功、10失败；16个业务 fallback workflow 实际被调用，但9个复用消费者失败，aggregate Gate 也失败。

[生产者 job 143640049846](https://github.com/yvettfang-netizen/phoenix/actions/runs/46930924647/job/143640049846) 上传 artifact ID 15632863537 成功；[消费者 job 143640564947](https://github.com/yvettfang-netizen/phoenix/actions/runs/46930924647/job/143640564947)随后却报告无法找到所给 ID。原始 artifact 列表显示同一 run 的6个 backend artifact 使用完全相同名称 `ci-v2-backend-46930924647-1`。同名制品与默认枚举的组合是此次修复针对的直接缺陷；没有把这些失败归因于 SQL 或业务断言，也没有删除任何相关测试。

Gate job 143644943409 在运行期间 PR Head 已移动之后得到 `observed_workflows=[]`、48项 MISSING_EVIDENCE。Collector 继续失败关闭；本轮没有放宽 Head、Base、run、attempt 或来源身份检查来把旧结果变绿。

## 已完成的代码修复

1. 将 Website 加入现有 Canonical fallback DAG，保留全部18个 workflow；fallback 目标从16个补齐为17个。
2. Website 可复用调用的无 checkout 汇总，仍仅从同一次调用的 Route 来源注释取得 SHA；缺失、错误来源或 workflow 身份混标均阻塞。
3. Backend artifact 名称和 manifest 增加消费 workflow 身份。同一 caller run 的6个 producer 使用独立名称，并拒绝跨 consumer restore；原 SHA、run、明确 producer attempt、摘要及环境核验继续保留。
4. 当共享配置路径已经触发全部独立 workflow 时，混入 unknown path 不再额外调度一次全量 fallback。纯未知路径、删除、改名及无法取得 diff 仍走完整 fallback。
5. 补齐 Academy 外层 paths 对本地化 Academy/Learning 页面、既有 Academy 与 Family Learning 组件、课程模板、学习 API 和测试的直接触发。此缺口由 Phase B/C 交叉核对发现：这些路径已被 Router 判入 Nova Hall，但原外层过滤可能不启动教学回归。

第4项减少的是可证明的重复调度条件，**不是已测净节省**。未知路径场景下独立 Website 与同 DAG Website 仍可能各跑一次，这是保守冗余；尚未给出净收益百分比。

## 验证

- 本地 Node **24.22.3**：完整四套合约 **89/89 PASS，0 failed / 0 skipped**，45,567.08ms。Hosted 固定 Node 22.13.0 尚未对本地新 Head 执行，不能混为同一环境验收。
- 新增回归覆盖完整48项同 run fallback、Website缺失/来源错误、workflow混标、同 run artifact命名隔离及跨consumer拒绝、混合共享路径避免双跑、Academy真实路径直接触发。
- 18份 workflow YAML解析、所有 `needs` 和本地 `uses` 目标存在性验证通过。
- 所有原业务 `run` 命令保留；main 的 `public-candidate-scan` 与四组合 `isolated-postgres` 原命令和矩阵逐字相同。正式门禁仍是 root 已核实的5条 Required Checks；没有 Ruleset 改动。
- 原 #130 的 family-learning.ts / worker/index.ts 两条教学依赖在远端 #131 已存在；仅能记为被 #131 候选吸收，不能记为已进入 main 或 #122。

## 交付与下一步

两个本地提交：

- `d825f3b7`：fallback artifact隔离、Website同run证据与防重复调度。
- `23aa58880e3b823b90715f9f0a52687e6387e7e4`：Academy本地化页面与教学依赖触发补漏。

精确补丁与提交对象：`phase-a-repairs.patch`、`phase-a-repairs.bundle`。恢复后仍应核对远端是否保持0ea1a80；若远端已移动，应重放并重新验证，不得强推覆盖。

运行阻塞统一交 Jimson：在已授权的正常 Git 身份环境中推送到**现有** `codex/ci-v2-build-efficiency`，然后完成真实 unknown-only fallback、docs-only N/A 和正常全量场景；为每次记录精确 Head/Base/merge、run、attempt、48项Gate结果及制品身份。真实净收益仍需要匹配输入的旧/新Hosted测量并扣除producer、压缩与传输成本。最终代码review、合并及任何正式规则切换继续分别审批。

| 阶段 | 本轮真实状态 |
|---|---|
| CODE_MERGED | 未成立 |
| TECHNICAL_PASS | 本地89项通过；完整Hosted技术验收阻塞 |
| PRODUCT_ACCEPTED | 未评估 |
| RELEASE_READY | HOLD |
| PRODUCTION_VERIFIED | 未评估 |
