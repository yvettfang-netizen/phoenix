# FOUNDER_DECISION_QUEUE

日期：2026-12-03（Asia/Shanghai）。只保留尚待明确的具体人员、合同、内容与准确版本决定；已批准的总体战略和四档价格继续执行，不重复请求批准。

**先完成的一项工作：Jimson 交付唯一获准私有环境及其 source/build/artifact/runtime，供应真实角色和必要权限；Sophia 在同一构建完成 Coco 六年级 60 分钟教学试点。** 真实身份和学生资料留在授权环境，不提交公网。当前可继续执行获准工程工作，生产决定在审阅包具体后提交。

## 当前待决事项

| ID | 具体待决事项 | 已有可审阅结果 | 只需补齐的证据 / 决定 |
| --- | --- | --- | --- |
| F-01 | 分批 main 合并的准确来源与范围 | 冻结 #132 `12ea3b8df11023f4550f12c4bcfe1bfd3e16726c` 30 checks、#121 `2335a79aff12b4bb55fe7fd312872c2d318fdec5` 26、#128 `02b92c23a6aeb424a66e0ef01ea47ac3c0e702fa` 26、#122 `917be2971c3d5252e876fc2ecf02ab3019bd3db1` 34，全部 success | 按 MERGE_SEQUENCE 准备最终 Head/Base/tree、组合证据、风险及回滚后，决定具体批次。#131 固定 `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073` 已完成 52 checks：50 success / 2 skipped，aggregate 48/48 PASS；Base 仍为 docs-base 非 main，最终 main Base 及剩余专项证据须纳入合并审阅包。 |
| F-02 | 首批真实试点的具名角色和获准数据范围 | 60 分钟教学 runbook、Family/CRM/Service 同案流程、身份/拒绝/撤权技术证据具备 | Jimson 提交固定私有环境、教师/学生/监护人身份及数据授权范围，Sophia 签收真实教学。只决定尚无有效授权的具体人员/数据事项，不重复批准合成测试和既有修复。 |
| F-03 | 首批学生申请项目的实际顾问、独立批准人与报告签发范围 | 917 已实现项目快照、组织范围、人工 review、独立批准、当前批准版 PDF/XLSX、项目原件交付与 scoped 项目恢复；PG16/17 各 11 组通过。c082 恢复补丁为 REFERENCE_ONLY，核心已被 917 承接 | 确定本次业务项目、实际顾问和独立批准人、可信组织/assignment 供应及报告内容责任；在真实端侧签收。Family 字段确认仍 UNVERIFIED；当前技术通过不等于真实报告已批准，也不证明旧 #9/#27 全量承接。 |
| F-04 | 首发套餐剩余合同字段与交付版本 | **2026-11-28 已批准四档 19,800 / 39,800 / 49,800 / 69,800**；代码按该决定保留，本轮未改价 | 补齐课时分钟数、交付/缺课延期、退出退款、合同范围、K12 未定字段和统一版本引用；不重新询价，不用旧内部底价覆盖对客决定。 |
| F-05 | 统一隐私/条款准确发布版本及实际执行 | main 唯一隐私正文中英 13 节与原 #114 对象核等；SHA-256 `9b764455a997eb37933ae187e702ad17f16d4e6006348986e3d631c003aa70cd`；批准/版本/hash 校验保留 | 对应生效日、实际邮箱/隐私请求、托管/第三方安排、保留/删除与备份执行回执。只对这份准确版本及未定条目作决定，历史审阅不自动成为新批准。 |
| F-06 | 准确生产制品的发布范围与窗口 | 当前 V5 V32、Meta V70 和新候选来源已区分，多项固定技术门禁已过 | 真实运行、产品签收、文件端侧/视觉验收、密钥与异机恢复、监控和回滚齐备后，提交完整 SHA/Base/tree/artifact 与剩余风险的具体 GO / 有条件 GO 包；当前 RELEASE_READY 仍 HOLD。 |
| F-07 | 仍有独立价值的视觉/扩展及历史来源的业务范围 | #76/#84、部分 Health/Identity/Meta 来源保留独有能力；八条已完成承接者已 close-only，34 + 5 = 39 open，距目标还差 14 | 仅在存量业务范围确需取舍时决定保留或历史归档。#9/#27 与原 149 救援继续保留，不能因当前 Hub 新功能已实现就认定旧源全量承接，不能为数量目标关闭未完成承接的 PR。 |

固定候选证据见[最终冻结核查](sandbox:/workspace/scratch/e0eb0a633109/evidence/final-frozen-candidate-evidence.json)；Hub 新能力与恢复边界见[917 承接附录](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-c-hub/STUDENT_HUB_917_ABSORPTION_REVIEW.md)。#128 Catalog attempt 2 已成功，首次间歇性失败根因未证仍留档。

## 已有决定与工程事实

- 存量优先、统一权威、真实验收继续执行；复用唯一 CRM / Family / Service / Meta 能力，不重建 Masters CRM 或平行后台。
- 四档价格沿用 [11 月 28 日批准记载](https://github.com/yvettfang-netizen/phoenix/pull/121#issuecomment-7236355236)。课时、退款、合同与 K12 的未定内容单独收口。
- #131 正常 4ac/main 已 48/48 PASS；700 aggregate failure 保留。固定 fbf0/docs-base 已 6 PASS、42 合法 N/A、0 缺失，93 合同和本地 17 边界探针通过。04:33 的同一 85ae 来源已补齐 [Canonical 46961571762 / aggregate 143760759378](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961571762/job/143760759378) **48/48 PASS**：unknown-path + safe-doc 全量触发，同一 run 的 17 个 fallback 调用和 called Website 5 项全部 success；实际 merge `8291690b51a49ae756341fceff095995395d8404` / Base `c63293c2db803d0e4b3b959e45e335360f15e921`。unknown 全量与 called 来源缺口已关闭；只剩 known 业务路径 + unknown 混合去重、同来源 retry、真实净成本和最终 main Base。这些验证继续按既有授权推进。[最终回执](sandbox:/workspace/scratch/e0eb0a633109/evidence/phase-a/ci85-hosted-final-receipt.json)
- #25/#26/#92/#106/#111/#114/#130/#134 已实际 close-only，8/8 来源分支和 SHA 保留。close-only 与 main 合并、生产发布分别记录。
- 原 `1494235f539ffe75bad301b5e00d181691b616b1` 在当前已查范围未找回。继续只读救援，不宣告永久丢失，也不以新实现冒充原 SHA。
- 本轮没有新增生产部署、正式数据库、Rulesets 或分支删除授权；已获准工程和合成验证持续执行。涉及未授权操作时，以准确对象、风险和已备齐证据提出对应决定，不使用笼统重复审批。

最终审批绑定完整 SHA、Base、tree、制品、适用范围、测试/产品回执、剩余风险和回滚负责人；不签“最新版”，不将历史 Sites 成功移用于新候选。
