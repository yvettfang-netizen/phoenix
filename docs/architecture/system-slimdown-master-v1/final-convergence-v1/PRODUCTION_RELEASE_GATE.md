# PRODUCTION_RELEASE_GATE

日期：2026-12-03（Asia/Shanghai）。当前总门禁：**HOLD**。本轮已取得多项精确候选的技术通过，尚无完成真实产品验收并获准发布的统一生产制品。

## 1. 当前实际线上与候选

| 对象 | 实际已读版本 | 本轮候选及当前判定 |
| --- | --- | --- |
| V5 现网站 | V32 source `3befb0402c6d3723cf6caec7c1996c9e3878703c`；deployment `appgdep_6b0d49b255088191be94bf053364c9ca` succeeded，2026-11-30 | #121 及获准 Family/教学/四境组合须按最终 Head/Base/tree 形成制品。线上源没有 main 新版咨询接收/隐私链；新候选未部署，PRODUCTION_VERIFIED 未成立。 |
| Meta 现网站 | V70 source `67be784e8a50a57c85f350ef1fca52592fdcab5d`；deployment `appgdep_6af729dc10f4819190addb4a4040bed6` succeeded，2026-11-13 | 修复应用 tree `45df8391ea61fa3052e206c30341df1e771c15ab`；#6 仅保存可复现补丁/证据。现网未更新，真实绑定与产品门禁仍 HOLD。 |
| 既有观澜台资产源 | V9 source `775acaf8ca20ac665f32d2212e85bf1dcf71f711` | 原图 hash 与候选一致；复用获准原图和既有工作台，不据此认定 Core 已接通。 |
| Canonical | 正式迁移基线 0001–0037 | Hub/教学/Service forward candidates 仅在隔离数据库测试，未在生产安装；正式账本和实际 ACL/RLS 仍须同环境只读回执。 |

下一步先由 Jimson 交付**一个获准私有环境及其准确源码/构建/制品/运行来源**，完成真实 Core 角色及接口绑定，Sophia 在该构建验收 Coco 60 分钟试点。真实身份和学生资料不提交公网。

## 2. 五层门禁

| 阶段 | 必须观察到的事实 | 当前状态 |
| --- | --- | --- |
| CODE_MERGED | 精确目标分支的 merge SHA/parents/tree，且未回退权威模块 | 基础 #74/#125 成立；本轮候选未合 main。历史 close-only 不是代码合并。 |
| TECHNICAL_PASS | 固定源码/树、适用 Hosted、构建、权限负例与恢复，区分合成/本地/运行环境 | 下表列出的精确候选范围已通过；不把新 Head、未测组合或其他门禁借用为通过。 |
| PRODUCT_ACCEPTED | 同一构建、获准真实角色和设备完成业务流程，具名签收 | 未取得完整签收；合成账号及字节/接口断言不能代替。 |
| RELEASE_READY | 适用门禁通过，固定制品/范围/窗口/监控/回滚，得到具体发布决定 | **HOLD**。 |
| PRODUCTION_VERIFIED | 经授权发布后，从目标渠道回读 source/build/artifact/runtime，完成业务、负例、监控与回滚验证 | 本轮未发布，未成立。 |

## 3. 已成立的精确技术范围

业务候选固定于北京时间 **04:30** 的[候选核查](sandbox:/workspace/scratch/e0eb0a633109/evidence/final-frozen-candidate-evidence.json)；#131 同一 85ae 来源另以如下 **04:33** 最终回执补齐，不继续追 Head。

| 候选 / 来源 | 已有结论 | 仍不能据此认定 |
| --- | --- | --- |
| #132 `12ea3b8df11023f4550f12c4bcfe1bfd3e16726c` | 13 个 Hosted 工作流、30 checks 全 success；60/90 分钟、Lesson09、作答恢复、教师审核及监护人摘要已技术验证 | 真实教师/学生/监护人、Provider、完整教案/附件服务及 Sophia 真实课程签收。 |
| #122 `917be2971c3d5252e876fc2ecf02ab3019bd3db1` | 34 checks 全 success；Hub PG16/17 各 11 组真实 HTTP/PG PASS，server build、各 4 项 unit 通过。项目 review/独立批准、版本绑定 PDF/XLSX、项目原件交付和 scoped 项目恢复已实现并实测。 | 正式 composition、真实 Core 组织/角色供应、Family OS/原生微信端侧、具名报告签发、文件视觉与设备验证、密钥/异机全量恢复。 |
| #121 `2335a79aff12b4bb55fe7fd312872c2d318fdec5` | 26 checks 全 success；Contact 预取修复已保存 | 当前运营内容/法律执行、同构建真实咨询进入唯一 CRM。 |
| #128 `02b92c23a6aeb424a66e0ef01ea47ac3c0e702fa` | 26 checks 全 success，Catalog attempt 2 成功 | 首次恢复 UI 间歇性失败根因尚未证实；新组合与真实 Core/Gateway/同案授权仍须实际验证。 |
| #131 正常全量 `4ac7618259237351d9d9c9c464608e49e1ec5f0d` / main | 最终 aggregate 48/48 PASS | 此历史运行证明常规路径；后续 unknown 全量与 called 来源由 85ae 的独立证据记录。 |
| #131 docs probe `fbf0a643dda56b33d94d643d619cd02336db8f7b` / docs-base | 最终 6 PASS、42 合法 N/A、0 缺失；原五 Required 通过；93 项合同 Hosted/本地通过，17 项边界探针本地通过 | 不是 main 合并候选的完整最终验收；合法 N/A 不是取消必要测试，也不是净成本下降证据。 |

#131 固定 Head `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073` 的 **04:33** 最终回执为 **52 checks：50 success、2 skipped**；[Canonical run 46961571762 / aggregate 143760759378](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961571762/job/143760759378) 为 **CI_PASS 48/48**。unknown-path + safe-doc 驱动 FULL_FALLBACK，同一 run 的 17 个 fallback 调用和 called Website 5 项全部 success，unknown 全量与 called 来源缺口已关闭。实际 merge `8291690b51a49ae756341fceff095995395d8404` / Base `c63293c2db803d0e4b3b959e45e335360f15e921` 属于 `codex/ci-v2-docs-base-20261203`，仍非 main。700 aggregate failure 继续留档；剩余是 **known 业务路径 + unknown 混合去重、同来源 retry、相同输入含全部开销的净成本，以及最终 main Base**。[85ae 最终聚合](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-a/ci85-aggregate-final.json)；[fbf0 固定附录](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-a/fbf0-review/CI_FBF0_PLACEHOLDER_REVIEW.md)

### Hub 恢复证据的准确边界

[917 原始证据与承接附录](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-c-hub/STUDENT_HUB_917_ABSORPTION_REVIEW.md)确认：29 表 scoped 备份恢复后，经实际 HTTP 比较同一快照、完整批准 review、XLSX 内容及原件字节，并拒绝错误组织/家庭、被替换材料的旧快照和显式撤回快照。原 c082 补丁已封存为 **REFERENCE_ONLY；核心恢复被 917 承接**，不再列为待合修复。

这份证据没有覆盖另一目标主机、密钥保管恢复或全量业务/访问审计数据库。PDF/XLSX 的当前检查是字节、结构、内容与权限，不包括目标设备字体、视觉分页或真实微信操作。当前新增功能也不证明旧 #9/#27 和原 149 候选已全量承接。

## 4. 发布前的一份完整运行记录

必须绑定同一环境和准确版本：

- Git Head/Base/merge/tree、工具/锁文件和配置引用；build ID、制品 SHA-256、部署 ID、运行版本和时间。
- Core/IdP issuer/JWKS 的非秘密引用、session 校验/撤销、subject/org/role 映射，项目及独立 approval assignment 的实际供应。
- PEAK/NEXUS 固定路径 gateway/upstream 与权限边界；导航 flag 不等于授权。
- 数据库版本/集群标识、37 项正式账本、app/binder 隔离、ACL/RLS；候选安装须按具体范围的有效授权执行。
- 官网咨询 → 唯一 CRM → 顾问/Service Project，以及适用 Family/学生/教师/监护人的同案流程和拒绝/撤权回执。
- 实际目标环境备份、异机及密钥恢复、恢复后权限和审计、实测 RPO/RTO；已知回滚源码/制品/配置、恢复点、负责人及健康检查。
- 内容/隐私版本 hash、生效日、真实接收和保留/删除流程；具名产品签收及准确范围的发布决定。

四档 19,800 / 39,800 / 49,800 / 69,800 已于 11 月 28 日批准。剩余套餐合同、交付/延期/退款、K12 字段和准确发布版本按既有批准继续收口，不重复申请价格决定。

## 5. 状态与操作边界

本轮八条 PR 已 close-only：#25/#26/#92/#106/#111/#114/#130/#134；两仓 **39 open = 34 + 5**，距不超过 25 条还差 14 条，来源分支 **8/8 保留**。这一治理进展不改变生产门禁；不能为数量目标关闭未承接来源。

合成账号、旧 V32/V70、preflight 配置形状、Git 无冲突、Family UNVERIFIED 字段确认、API 分支保存或历史 PR 关闭，分别不能替代真实身份、新制品、live session、运行验收、独立顾问批准、main 合并或能力完成。也不应把已通过的固定 Hosted 记录重新写成“尚未出现”。

本轮无生产部署、正式数据库变更、Rulesets 修改或分支删除；没有为降低成本减少必要测试。Meta 剩余 4 项 moderate 开发链问题已留档，未宣称零漏洞。
