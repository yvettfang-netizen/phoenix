# JIMSON_HANDOFF

日期：2026-12-03（Asia/Shanghai）。真实环境事项已提交现有 Jimson 工作台、教学门禁及四境 Phase A 页面，并同步统一上线验收页。公开交付只保留脱敏证据；真实身份、账户和运行配置在获准的私有环境及工作台回填，不提交到公网。

## 1. 第一优先：唯一私有环境、固定构建和真实试点

请 Jimson 先交付同一个获准私有环境的 source → build → artifact → runtime 来源、TLS、Core session、org/subject/role、Canonical 连接和回滚版本。明确唯一操作窗口及运行构建，再由 Sophia 完成 Coco 六年级 **60 分钟**课程的实际教学验收。当前线上 V32 与本轮候选不同，不能用 #74 已合并或旧部署成功代替新构建的真实接驳。

| 任务 | 已有基础 | 本次需要的运行回执 |
| --- | --- | --- |
| 环境与本人身份 | 既有 Core / Canonical 权威及角色拒绝测试 | 教师、学生、监护人独立身份；来源固定的 app/binder、Provider、密钥引用、组织和授权映射；会话建立、到期与撤销。真实学生资料只在明确授权环境使用。 |
| Coco 60 分钟课程 | #132 已承接 #134 的 60/90 分钟安排和两份 Lesson09，恢复与反馈技术回归通过 | 教师排课、教案发布、学生练习、刷新/冲突恢复、ASKWISE 建议、教师人工审核反馈、监护人最小已发布摘要；Sophia 具名签收。会议/录音附件服务仍按实际可用接口验收。 |
| 统一学生申请资料与交付 | #122 固定 917 已有资料、加密材料、版本/撤回、字段确认、项目快照、独立 review 批准、PDF/XLSX 和项目原件交付 | Jimson 供应同一环境中的真实家庭、项目组织、顾问与独立批准人及其 assignment；验证 Family OS / 原生微信端到端操作、文件呈现和授权/撤回。Family 字段确认仍为 UNVERIFIED，不等于顾问批准。 |
| CRM / Service / 四境接驳 | main 唯一 Corporate OS CRM；既有 Service Project、Family 和四境候选 | 官网咨询、分配和顾问跟进进入唯一 CRM，再沿同一项目交付；验证 PEAK `/nova` 与 NEXUS `/realms/qinglong/corporate-os` 的 gateway/upstream、会话与组织隔离，不新建平行后台。 |
| 目标环境恢复与回滚 | Hub 隔离恢复已覆盖固定快照、批准方案、原件和权限 | 实际目标环境的备份、异机恢复、密钥恢复、权限及审计、RPO/RTO、已知回滚制品和健康检查。不要重复把已通过的 scoped Hub 恢复列为“未做”。 |

现有 Academy Pilot 仅允许 loopback；新 Student Hub 的已测实例由隔离 HTTP harness compose。真实入口、Core resolver、批准的 Provider 与部署 composition 仍须接入。配置名称齐全不能代替 live session 和真实业务回执。

## 2. 固定候选与已经通过的证据

以下来自北京时间 **04:30** 的[最终冻结核查](sandbox:/workspace/scratch/e0eb0a633109/evidence/final-frozen-candidate-evidence.json)，不自动继承到后续 Head。

| 候选 | 精确 SHA | 已有结果及需保留的限制 |
| --- | --- | --- |
| #132 教学 | `12ea3b8df11023f4550f12c4bcfe1bfd3e16726c` | 13 个 Hosted 工作流、30 个 checks 全部 success；真实课程和具名角色验收仍待。 |
| #122 Family / Hub | `917be2971c3d5252e876fc2ecf02ab3019bd3db1` | 精确 Head 34 个 checks 全部 success；Hub [run 46961529704](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961529704) 两版 PG16/17 各 11 组 PASS，server build 与各 4 项 unit 通过。 |
| #121 官网 | `2335a79aff12b4bb55fe7fd312872c2d318fdec5` | 26 个 checks 全部 success；Contact 预取修复已保存，最新内容/法律版本和真实咨询接收仍需运营回执。 |
| #128 四境 | `02b92c23a6aeb424a66e0ef01ea47ac3c0e702fa` | 26 个 checks 全部 success；Catalog attempt 2 成功，首次恢复 UI 间歇性失败的根因尚未证实，继续保留该记录。 |
| Meta #6 | `c3298936018ef4fb40d9cf760d81b1c7a8226a25` | 可复现应用修复及证据已保存；该 GitHub 证据提交不等于应用部署，真实绑定仍待。 |

917 的恢复表集合包含原 14 表和 15 个项目依赖表。恢复后经实际 HTTP 验证相同快照、批准 review、XLSX 内容、原件字节，以及跨组织/跨家庭、旧材料快照和显式撤回快照拒绝。原本地 `c0826a61972595a1b075bea64ab3e7e5e65753f8` 补丁保持封存，标记 **REFERENCE_ONLY；核心恢复已被 917 承接**，不再派发并行合入任务。[完整承接附录](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-c-hub/STUDENT_HUB_917_ABSORPTION_REVIEW.md)

## 3. CI 剩余工作与管理员证据

#131 的正常全量来源 `4ac7618259237351d9d9c9c464608e49e1ec5f0d` / main 已有 48/48 PASS。700 docs probe 的 aggregate failure 保留。固定 `fbf0a643dda56b33d94d643d619cd02336db8f7b` / docs-base 已实现 **6 PASS、42 合法 N/A、0 缺失**，原五 Required 通过；93 项合同在 Hosted/本地通过，额外 17 项边界探针在本地通过。合法 N/A 不表示减少必要测试。[固定 fbf0 证据](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-a/fbf0-review/CI_FBF0_PLACEHOLDER_REVIEW.md)

北京时间 **04:33**，同一 #131 Head `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073` 的最终回执已完成：52 个 checks 为 **50 success、2 skipped**；[Canonical run 46961571762 / aggregate 143760759378](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961571762/job/143760759378) 为 **CI_PASS 48/48**。unknown-path + safe-doc 驱动 FULL_FALLBACK，同一 run 的 17 个 fallback 调用与 called Website 5 项全部 success，unknown 全量与 called 来源缺口已关闭。实际 merge 为 `8291690b51a49ae756341fceff095995395d8404`，Base 为 `c63293c2db803d0e4b3b959e45e335360f15e921` / `codex/ci-v2-docs-base-20261203`，仍非 main。本次只补齐同来源终态，没有追新 Head。[最终运行回执](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-a/ci85-hosted-final-receipt.json)

下一验证窗口应固定唯一 writer 和 Head/Base，完成 **known 业务路径 + unknown 的混合去重、同来源 retry**，并对相同输入统计 runner / billed 净成本，含路由、artifact 和 fallback 开销；最终合并审查还须固定 main Base。保存 run/attempt、制品身份、48 项 Gate 与原五 Required。请在私有工作台补全有效保护、rulesets、Actions/Environment、merge queue 的只读证据；不公开 Secrets 或 Token，也不修改正式规则。

## 4. 历史责任与保留来源

#25/#26/#92/#106/#111/#114/#130/#134 已实际 close-only 关闭。两仓从 47 降到 **39 条开放（Phoenix 34 + Meta 5）**，距不超过 25 条还差 **14 条**；八条来源分支及 SHA 再读 **8/8 保留**。数量目标不替代能力承接证据。

- #92、#130、#134 的真实教学与发布责任继续留在 #125/#132、CI 主候选及统一教学门禁。
- #106/#111 的家庭身份、本人任务、跨家庭/到期/撤权/清屏与运行责任由 #122 和统一台账承接。
- #25/#26 的完整后继是 #27；#9/#27 继续保留旧资料、顾问及导出来源。当前新 Hub 已实现的功能不证明旧源全量承接，不恢复独立 Masters CRM。
- #114 的独有网站能力及历史审阅由 #121 承接；政策生效版本及实际隐私处理/收件仍待回执。

## 5. 原始候选只读救援

目标 commit `1494235f539ffe75bad301b5e00d181691b616b1`，parent `6e0860e66a422eb831765bbe9ce28022c4749d9a`，tree `01a2009eec0c0ad0813f0ef5dd45a28f054c5412`。

两个 Phoenix 对象库、已知原路径/工程备份、两个远端及相关交付的已核范围未找回，状态仍为 **NOT_RECOVERED_IN_CHECKED_SCOPE**。请在 V7 原工程、授权磁盘和备份只读查找，找到后保全原对象、核三项 SHA，导出并 verify bundle / digest。不得运行 gc/prune/clean/reset 或重新 commit 冒充原 SHA。917 的新工程进展不是原 149 已找回的证明。

## 6. 回执与执行边界

回执：任务 ID｜UTC 及北京时间｜实际环境｜完整 SHA/tree/build/artifact/deployed ID｜合成或真实角色｜步骤与状态码｜PASS/FAIL/BLOCKED/NOT_RUN｜脱敏审计/恢复链接｜剩余问题｜下一负责人。

Jimson 负责环境、权限和运行证据；Codex 负责实现与自动化复核；Sophia 负责实际教学验收，其他业务操作者签收其流程。Founder 只对尚待决定的合同/交付范围和准确版本发布作决定。四档 19,800 / 39,800 / 49,800 / 69,800 已于 11 月 28 日批准，不重复询价。生产部署、正式迁移、Rulesets、PR 合并等仍按具体操作的有效授权执行；本交接不扩大授权。
