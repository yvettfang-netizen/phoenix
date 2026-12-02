# #122 @ 917be297：恢复承接与 Hosted 验收补充

核查日期：2026-12-03（Asia/Shanghai）。本附录固定审查 `917be2971c3d5252e876fc2ecf02ab3019bd3db1`，不追踪后续 Head。

## 结论

**当前候选已实质承接原恢复补丁的核心目标，并增加了经 Hosted PG16/17 实测通过的批准版 PDF/XLSX 与项目原件交付。旧补丁 `c0826a6` 封存为参考，核心恢复部分标记 `SUPERSEDED_BY_917`，不再作为必须合入的并行候选。**

这修正的是早期 `e48` / `401` 截面的“项目恢复、批准版导出或项目原件交付待完成”状态。候选实现与相应技术测试现在已有证据；正式运行接线和具名业务验收仍须分别完成。[精确 Hosted run](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961529704)

## 冻结对象

| 对象 | 精确版本与处置 |
| --- | --- |
| 本次只读目标 | SHA `917be2971c3d5252e876fc2ecf02ab3019bd3db1`；tree `43bcf84cd0eec7c463e11b54ddfc83bb14d0391a` |
| 外部增量 | `401990297d3b3527e736a4327898f014903ba8ba` 后 2 个提交、15 个文件；917 的父提交为 `49b25d39b2ced0d35025e9f68bb043c26144b813` |
| 已测本地补丁 | commit `c0826a61972595a1b075bea64ab3e7e5e65753f8`；唯一 parent 为上述 401；tree `78da2df77cf5c9a6bf953b05e5c5a64468ea794f` |
| 原补丁完整性 | `project-review-recovery-401.patch` SHA-256：`0b55389442585fd6642e9705178b41c76dc0c79335f39eee476fa9fa1f754d3f`；工作树 clean |
| 写入状态 | 原补丁从未写到远端；本次仅保存证据，无代码修改、无本地重跑、无远端更改 |

原 `PROJECT_REVIEW_RECOVERY_401_MANIFEST.json`、`PROJECT_REVIEW_RECOVERY_401_HANDOFF.md`、补丁及两版 11 组 PASS 日志保持原样。其测试结论继续有效，但只证明 c082 对 401 的受控集成，不可套用到其他 SHA。

## Hosted 实际执行

[Run 46961529704](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961529704) 的 `head_sha` 为完整 917 SHA，结论 `success`。运行在北京时间 **2026-12-03 04:20:03** 完成更新。两份 job 原日志均已读取并保存。

| Job | 精确 checkout | 构建 / unit | 实际 PostgreSQL 断言组 |
| --- | --- | --- | --- |
| [PG16 / 143750624115](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961529704/job/143750624115) | 917 完整 SHA | server tsc 成功；4 / 4 unit，0 fail | 11 / 11 PASS |
| [PG17 / 143750623392](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961529704/job/143750623392) | 917 完整 SHA | server tsc 成功；4 / 4 unit，0 fail | 11 / 11 PASS |

两版均执行 portable PostgreSQL 包的 `hydrate-symlinks.js`，随后真实数据库启动、TLS、37 项正式迁移及候选测试通过。关键新增日志明确包含：

- clean encrypted project recovery：批准方案、原件字节、过期及撤回分享、组织范围恢复。
- approved PDF/XLSX delivery：固定版本材料原件、归档与内容隐私、范围、过期版本及撤回拒绝。
- project review：草稿/独立批准权限、不可变版本、过期及自批拒绝、家庭可见性和撤回。
- project snapshot：组织绑定、固定资料版本、材料替换失效、Consent 撤回。

以上是这项工作流的技术范围，不代表仓库其他 Required Checks 或真实业务全部通过。完整原日志是 `hosted-917-143750624115.log` 与 `hosted-917-143750623392.log`。

## 核心恢复承接对照

| 原补丁目的 | 917 的实际承接 | 结论 |
| --- | --- | --- |
| 项目、组织绑定、分享、review / approval 数据进入备份 | 两者的备份表集合完全一致：原 14 表加 15 个项目依赖表，共 29 表；917 保留自己的有效导入顺序 | 已承接 |
| 恢复后读同一固定 snapshot | `startHttp(backup)` 后，经真实 HTTP 用原 snapshot ID 读取并逐字段比较备份前 JSON | 已承接 |
| 恢复后批准方案保持 | 同组织 staff 读取完整 approved review 相等；家庭读取 XLSX worksheet 与备份前一致 | 已承接 |
| 恢复后原件与 digest/版本保持 | 经项目 material download 端点取得固定版本原件，字节完全一致 | 已承接并扩展到项目交付端点 |
| 恢复不打开错误范围或旧分享 | 错误组织导出、其他家庭下载、材料替换失效的快照、显式撤回快照均返回 403 | 核心已承接 |
| 原资料/材料恢复断言保留 | 独立原恢复仍检查原件、字段确认、材料替换/撤回、Consent 撤回及跨家庭拒绝 | 已保留 |

[恢复实现](https://github.com/yvettfang-netizen/phoenix/blob/917be2971c3d5252e876fc2ecf02ab3019bd3db1/database/canonical/verification/student-hub/project-restore-http-cases.mjs) 每次请求动态计算 `uri()`，因此恢复后的请求确实使用新 HTTP 实例。代码先执行恢复断言，最后才在 `finally` 返回 source 数据库；早期 e48 “项目断言只在 source 执行”的缺口已关闭。备份仍检查密文篡改拒绝、明文摘要、逐表导入数量，并确认 session context / pending ticket 未恢复。

**未逐项等价的仅是部分额外恢复后探针。** c082 还在恢复后重放 project share 的 POST 幂等、review 批准重放与旧 revision、错误 project/student ID，以及旧撤回 Consent 加 fresh grant 的不复活场景。917 的项目恢复 helper 没有逐项重做这些组合；相关源库权限和幂等断言仍存在。这些差异保留为回归参考，不构成再合入整份重叠补丁的理由。

## 现在存在且通过的交付能力

917 的候选 API 提供 snapshot 下的 `/review/exports/{reviewId}.pdf`、`.xlsx` 及 `/materials/{versionId}/download`。只交付当前批准的精确 review 或该快照固定的当前原件；文件生成/解密后，代码再次执行 Core / Canonical 权限与摘要/版本校验，再释放字节。

Hosted 实际验证 PDF 内容文本、XLSX ZIP / worksheet、批准内容与来源 URL、review/project/snapshot ID 和内容 SHA-256；拒绝草稿及旧批准版本导出，排除前版和内部私有字段；XLSX 不包含公式单元格或外部关系。项目下载实比 DOCX 原始字节，并验证跨组织/家庭、旧材料版本与撤回拒绝。这里没有额外注入“生成过程中并发撤回”的竞争测试，不将源码中的二次校验扩大解释为已完成此类竞态验收。

这证明当前统一 Hub 的版本化 review 与导出协议具备技术实现。旧 #9/#25/#26/#27 的完整业务闭环、原救援 SHA `1494235f` 的完整能力等价和退役资格，仍不能仅凭这份新增接口测试下结论。

## 保留的发布门禁

1. **正式运行接线与权限供应。** 检查到的实例化位于合成 HTTP harness；正式 Family OS / 原生微信接线、真实 Core staff 组织映射、项目及独立 approval assignment 的供应、可信 keyring 和部署存储仍需授权环境证据。
2. **具名业务验收。** 真实家庭、学生、顾问与独立批准人尚未完成可追溯验收；报告内容仍需实际业务批准。不能将合成 review 测试标为 PRODUCT_ACCEPTED。
3. **文件呈现与设备验收。** 当前检查 PDF 字节/文本和 XLSX 结构/内容；未做目标设备 PDF 字体及视觉分页、实际表格软件、原生微信下载体验验收。
4. **完整生产灾备。** 这是同一隔离 cluster 中的 scoped logical recovery。测试沿用运行进程的材料 keyring 与可信会话解析器，未证明异机恢复、密钥保管灾备、全量业务/访问审计数据恢复及生产 retention/purge 操作。

这些边界与当前 [ACCEPTANCE.md](https://github.com/yvettfang-netizen/phoenix/blob/917be2971c3d5252e876fc2ecf02ab3019bd3db1/docs/architecture/student-application-hub-v1/ACCEPTANCE.md) 的发布门禁相符。

| 统一阶段 | 本次可标记结果 |
| --- | --- |
| CODE_MERGED | 本附录不提供 main merge 证据；仅确认现有候选实现 |
| TECHNICAL_PASS | **PASS：精确 917、此 Hub Hosted 工作流的 PG16/17 + server build + 4 项 unit 范围** |
| PRODUCT_ACCEPTED | 未核实 |
| RELEASE_READY | NO |
| PRODUCTION_VERIFIED | 未核实 |

本次没有生产部署、正式数据库修改或真实学生数据处理。建议 root 将现有收敛台账中的旧“能力完全缺失”条目更新为“候选已实现并通过上述技术范围，继续真实接线及业务门禁”，并把 c082 留作已封存参考。

