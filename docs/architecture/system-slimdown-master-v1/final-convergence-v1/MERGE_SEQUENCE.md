# MERGE_SEQUENCE

日期：2026-12-03（Asia/Shanghai）。这是由固定 Git 组合与实际测试支持的审查顺序，不构成新增的 main 合并、生产部署、正式迁移或 Rulesets 修改授权。

## 1. 顺序与依赖

| 次序 | 既有候选 | 已有实证 | 合并审查前必须补齐 |
| --- | --- | --- | --- |
| 0 | #126 证据与历史归档 | 47 条初始来源矩阵；#25/#26/#92/#106/#111/#114/#130/#134 共 8 条 close-only 已执行，当前 39 条开放（34+5），8/8 来源分支保留 | 保存源 SHA、关闭回执与未完成运行门禁；不把归档或文档提交当产品通过，也不为数量目标关闭未承接来源 |
| 1 | #131 CI | 4ac/main 常规全量最终 48/48；700 的空矩阵 aggregate 失败保留；外部 c632 修复后，fbf0/docs-base 最终 6 PASS / 42 合法 N/A / 0 缺证，Hosted 与本地原合同各 93/93，独立边界 17/17。最后固定 Head `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073` 自身 run46961571762 已 48/48 PASS，17 个 fallback workflow 全部调用，called Website 来源被总门禁接受；52 checks 为 50 success / 2 skipped。Base 仍 docs-base、不是 main | 先选定最终实现并固定 main 合并 Base/Head；G-03 已知业务运行路径 + 未知路径混合去重、G-06 当前 same-run retry 与净收益继续补证。保留五 Required 和所有必要测试，不把隔离 probe 直接当 main 候选。[85ae 来源与终态][ci-fallback] |
| 2 | #132 Nova Hall | `12ea3b8d` 同本地 22540 树，已复用 #134；PG16/17、浏览器、恢复通过，精确 Head 的 13 workflows / 30 checks 全成功 | 与最终 CI/Family 版本组成候选时固定来源并验证受影响路径；获准真实教学入口、角色与 60 分钟试点验收仍待，工程绿灯不自动成为教学签收 |
| 3 | #122 Family / Student Hub | 固定 `917be2971c3d5252e876fc2ecf02ab3019bd3db1`；Hosted run46961529704 成功，PG16 job143750624115、PG17 job143750623392 各 build、4/4 unit、11/11 PG 组通过；同 SHA 冻结 34 checks 全部 success。review/approval/revocation、批准 PDF/XLSX、固定原件交付、项目/review 干净库恢复已实现并限定技术通过 | 保留上述技术范围与真实产品签收的区分；补真实 Family/微信入口、Core/组织/独立批准角色、具名同案业务签收及端侧呈现。与 #132/#128 的新组合另做增量检查，不能继承旧 ab5 组合结论；异机/密钥/全审计灾备仍是发布门禁 |
| 并行 | #121 官网商业内容 | `2335a79` / main，继承 6ea 的 #114 内容承接，保留 CRM 与唯一隐私正文；2 处 Contact 链接修复及相应本地回归通过，精确 Hosted 26 checks 全成功 | 内容/法律运营签收、线上 V32 独有能力映射、同版本咨询到唯一 CRM 实际接收；可与 B/C 业务接线并行 |
| 4 | #128 四境 | `02b92c23` 只修两 wrapper，依赖均 main 已有；41+19 项通过，与历史 ab5 组合 61 项通过；精确 Hosted 最终 26 checks 全成功 | 与选定 Family/教学版本重新固定组合范围，补浏览器与真实 Core/Gateway/同案授权。Catalog 首次恢复 UI 失败、attempt2 成功的原记录保留，间歇根因单独追踪，不另建后台 |
| 并行 | Phoenix Meta #6 | 原应用 f41 已复现；安全应用 tree45df 通过 17 项与 high/critical 为 0 的 audit，证据保存 c3298936 | 将候选应用制品与批准私有环境绑定；真实 STAFF/Founder/Canonical/CRM/Family 与 Goal 回执，依赖相同身份/授权权威，不以报告提交代替部署 |
| 最终 | 同版本联验与发布单 | 独立技术验收已推进；本轮仍无通过全部业务与发布门禁的统一制品 | 固定最终组合、真实产品签收、灾备/监控/回滚、准确发布范围与对应审批；审批不由本顺序新增或替代 |

## 2. 可并行工作与真正依赖

- **先固定 CI 候选来源与证据。** #131 当前仍是隔离 docs-base probe。恢复/选定 main 合并候选后，必须审查差异与适用门禁，85ae 的未知路径 FULL_FALLBACK 已有独立 48/48 终态，不能把它扩大为已通过业务混合路由、当前 retry 或后续 main 组合。
- **工程准备可以并行。** #132 教学、#122 Hub、#121 内容与 CRM 接收准备，以及 #128/Meta 的获准私有绑定准备，均可复用各自现有候选推进；无须等待其他团队具名业务签收才开始不受影响的验证。
- **四境与跨系统联验依赖同一权威和固定组合。** #128 的独立 wrapper 修复不以 #122 新代码为依赖，但真实运行同案验证要使用最终选择的 Family/教学版本及 Core/Canonical 权限来源；Meta 同样依赖这套身份、授予/撤销与业务对象映射。
- **最终发布是汇合点。** 合并审查证据、产品签收、实际环境、恢复与发布授权各自成立后，才形成统一发布单。净成本收益另有证据要求，不通过删必要测试取得。

## 3. 已解决的组合冲突与重复补丁

- #132 旧恢复 UI 与 #134 题目 UI 的一处真实冲突已修复并实跑；自动合并遗漏的 previousAttemptId 与旧 rubric 问题也已修复，#134 已完成承接并 close-only。继续使用 #132。
- #128 与历史 #122 的两条 residence wrapper add/add 冲突已通过同一 customerAuthConfig/Canonical 权限入口解决。独立 #128 修复保留 default-off、缺绑定、撤权和跨源拒绝；后续 917 组合仍须按新来源验证。
- 官网 #121 的旧树漂移已在 main 上三方迁入净增，保留旧 Head 和 main 父提交，Base 已为 main；避免覆盖已合 CRM 与唯一隐私来源。
- #122 的 c082@401 恢复补丁核心已被 917 承接：相同 29 表范围、恢复后真实 HTTP 的快照/review/XLSX/原件比较，以及错范围、替换旧快照和撤回拒绝已有 Hosted 证据。c082 保留为参考，不再写入现有候选；少数额外恢复后探针差异作为回归参考，不作为重叠补丁必须合入的理由。[917 承接审查][hub-final]

## 4. 固定组合树证据

| 组合或独立来源 | 结果 | 证明范围 |
| --- | --- | --- |
| Family 7b309 + 教学 22540 | commit `eff82a557ae762fca9711b0f4a736110072bef5d`，tree `4549fb0c2bc8890ce9b5dd53319f7e8184db4fc1` | 当时组合 PG16/17 教学、恢复、typecheck 通过；不继承为后续 Hub 全系统验收 |
| Family ab5 + 远端教学 12ea | tree `9825169f96e98fdb504130a4056e1839cd012062` | Git 无冲突；不是 917 组合证明，也未冒充完整产品运行 |
| Family ab5 + 两 wrapper 修复 244c | tree `c926199fd61e90504f020434c0e8bb7bc98d4f3e` | 与当时 build/TS/61 项通过的组合树完全相同；只证明该历史组合 |
| 当时 main + #114 净增 + #121 | tree `909e56c357e6424a3096b1783a916cbd580e6959` | 官网历史运行树通过；233 新修复及其 Hosted 证据另外保留，不混写为同一树 |
| 独立 Hub 917 | tree `43bcf84cd0eec7c463e11b54ddfc83bb14d0391a` | Hosted run46961529704 的 PG16/17 build、4 unit、11 PG 组；尚不是与 #132/#128 的最终组合 |
| CI docs-only fbf0 into c632 | merge `785bf128ceb7112f2c7d5f55104e9cf1b243a3b1` | 最终 6 PASS / 42 N/A / 0 缺证；这是隔离 docs-base 的真实 probe，不是 main 合并证明 |
| CI FULL_FALLBACK 85ae into c632 | merge `8291690b51a49ae756341fceff095995395d8404` | run46961571762 最终 48/48；未知路径加安全文档，17 个 fallback 实际调用，called Website 最终来源通过；不是已知业务 + 未知路径混合验收 |

## 5. 执行约束

每次已经获准的实际操作前重新读取远端 Head/Base；存在并行更新时先审 delta，使用 expected_sha，禁止强推覆盖。本轮报告冻结上述观察，不无限追 Head。新 SHA 不能直接继承旧 SHA 的整套 Hosted 绿灯；相同 tree 的本地证据也须注明测试来源、环境及范围。

#130 的两项触发增量由 #131 保留，三份原门禁已进入固定归档；#134 的功能、文档、原断言由 #132 保留。两者 close-only 已执行，来源分支/SHA 保全，真实运行责任继续记录。#9/#27 仍保留：917 新接口与技术测试不自动证明旧申请业务全量等价或原 1494235f 对象恢复。#127 传输取消/审计 nonce 独立安全候选继续保留，V7 实际部署 manifest 与等价性未验证，不整枝搬入旧 #105 BFF。

`CODE_MERGED`、`TECHNICAL_PASS`、`PRODUCT_ACCEPTED`、`RELEASE_READY`、`PRODUCTION_VERIFIED` 分开裁决。main 合并、生产发布、正式迁移、Rulesets 和历史分支删除继续遵循既有用户授权边界；本文件不新增这些权限。

[ci-final]: ../evidence/phase-a/fbf0-review/CI_FBF0_PLACEHOLDER_REVIEW.md
[ci-fallback]: ../evidence/phase-a/CI_85AE_FULL_FALLBACK_APPENDIX.md
[hub-final]: ../evidence/phase-c-hub/STUDENT_HUB_917_ABSORPTION_REVIEW.md
