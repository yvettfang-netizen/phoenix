# #130 close-only 资格审查与固定源索引

**结论：#130 可以成为 close-only 归档候选；先将本目录持久化到既有 #126 的固定证据索引，再执行关闭。未持久化前保持 open。** 不需要把此历史候选并入 main；原分支及来源 SHA 保留。

来源：`03c4ec32ce1b9d6e5c719f3e799c7003803247b3`，parent `6e0860e66a422eb831765bbe9ce28022c4749d9a`，原 Base ref `codex/family-os-v3-ui`，原提交时间 2026-12-02T14:37:06+08:00。与 parent 的差异严格为四文件、16 行新增：工作流 +2，三份文档 +4/+6/+4。

## 四文件逐项结论

| 文件 | 来源独有内容 | 承接与边界 |
|---|---|---|
| academy-online-teaching-pilot.yml | Family Learning 与共享 Worker 两条 PR paths | #131@4ac 原文保留。六个原 run 步骤含 if/env/workdir、PG16/17 matrix/制品digest、runner、timeout、contents:read 全部相同。不能声称 #122 已吸收，也不是 ancestry 合并。 |
| FOUNDER_MERGE_GATE.md | 2026-12-02 的 #122@6e0860e 浏览器覆盖、教学 CI 缺口及 HOLD 决策 | 完整原字节保存；旧日期/旧SHA不升级为当前通过。真实Core/Family/Identity/回滚/审批条件继续由统一门禁负责。 |
| INTEGRATION_TEST_REPORT.md | 同一旧 Head 的双语视口/P1/Family 撤权证据与尚缺 Academy 回执 | 原记录、包括失败、限制及旧链接完整保存；两路径功能由 #131 承接，历史测试仍只对当时版本成立。 |
| TEACHING_LOOP_GATE_REPORT.md | Family 与 Academy 证据区分，Gate A–E 及负责人 | 原文完整保存，精确责任逐项转入下表。旧90分钟合成安排不代替现行60分钟真实试点；旧“关闭清单为空”等陈述仅属历史。 |

## 功能与测试证据

唯一执行增量为：

- `website/phoenix-nova-website-v5/lib/family-learning.ts`
- `website/phoenix-nova-website-v5/worker/index.ts`

两项都保留在 #131 实现 `4ac7618259237351d9d9c9c464608e49e1ec5f0d`。`7004361` 与其仅相差一份文档，故保持同一工作流实现；其 Base 为隔离 docs 分支，不能写成当前 main 合并候选。

[Academy run 46954087130](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087130) 的不可变 head 为 4ac，PG16 [143723327165](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087130/job/143723327165) 和 PG17 [143723328051](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087130/job/143723328051) 均成功。HTTP/冷恢复、排课/作业授权原步骤实际执行通过；PG16 ASKWISE 与 PG17 浏览器及截图步骤也分别成功，另一矩阵项的设计性跳过保留。

4ac/main 的 [Canonical aggregate](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087759/job/143733401996) 是 CI_PASS、48/48，fallback=false。本次没有专门运行“只改其中一条路径”的新事件，也未新增测试；两条触发规则为精确源码事实，实际教学验收是原工作流在该实现上的全量事件结果。

**G-03/G-06、管理员规则证据和净收益继续归 #131；#130 是否可归档与这些门禁是否最终关闭分开判断。**

## 未完成责任保留

| 固定索引 ID | 必须继续完成的义务 | 现有责任/权威门禁 |
|---|---|---|
| 130-H1 | Founder gate and Gate A: Core identity, session issue/revoke, same-version Family runtime and deploy-level permission equivalence | Jimson/Core and Family OS owner；#132 / #122；REMAINING_BLOCKERS B-01；JIMSON_HANDOFF section 2 items 1-2；PRODUCTION_RELEASE_GATE sections 2-3；FOUNDER_DECISION_QUEUE F-02 |
| 130-H2 | Gate A: Identity Journey timeline persistence, reminder scheduling and real delivery receipts, delegated authorization persistence | Identity Journey / Family OS owner with Jimson environment provision；#122；PRODUCTION_RELEASE_GATE section 3 same-environment role/session/business-flow requirements；REMAINING_BLOCKERS R-01；This index retains the exact Identity subtasks as a #126 historical handoff attachment |
| 130-H3 | Gate B: teacher scheduling, real meeting reachability, teacher/student meeting and attendance | Teaching operations / Academic Studio owner; Jimson environment support；#132；REMAINING_BLOCKERS B-01；JIMSON_HANDOFF section 2 item 2；FOUNDER_DECISION_QUEUE F-02 |
| 130-H4 | Gate C: approved identity Provider, independent learner assignment, teacher UAT, reviewed ASKWISE suggestions, human-reviewed official feedback and authorized guardian summary | Teaching acceptance owner and ASKWISE/Academy owner；#132；REMAINING_BLOCKERS B-01 and B-02；JIMSON_HANDOFF section 2 item 2；PRODUCTION_RELEASE_GATE PRODUCT_ACCEPTED |
| 130-H5 | Gate D: an entire lesson observed with authorized actual roles and learning-outcome acceptance | Teaching acceptance owner, with Jimson/Core for authorized environment；#132；JIMSON_HANDOFF section 2 item 2: current 60-minute pilot；REMAINING_BLOCKERS B-01；FOUNDER_DECISION_QUEUE F-02 |
| 130-H6 | Gate E: authorized backups, independent preservation, switchback, restored new answers/feedback/suggestions, recovery goals, stop-write window and data-forward migration decision | Database/runtime owner and Jimson; Founder approves change window/data handling/release scope；#132 / #122；JIMSON_HANDOFF section 2 item 5；PRODUCTION_RELEASE_GATE section 3 backup/restore/RPO/RTO/rollback；REMAINING_BLOCKERS R-01；FOUNDER_DECISION_QUEUE F-06 |
| 130-H7 | CI trigger completeness, exact-Head Hosted evidence and unchanged required tests | Current CI candidate owner/Jimson; engineering reviewer；#131；REMAINING_BLOCKERS A-01 and A-02；JIMSON_HANDOFF section 1；CI_700_DOCS_ONLY_APPENDIX |
| 130-H8 | Separate decisions for merge, historical retirement, shared DB migration, real learner data and production | Founder and authorized environment owners；#126 governance / #131 / #132 / #122；FOUNDER_DECISION_QUEUE F-01 F-02 F-06；PRODUCTION_RELEASE_GATE five-stage definitions；REMAINING_BLOCKERS R-01 |

这些条目不是已通过记录。特别保留 Identity 的时间线、提醒投递、委托持久化；真实会议/出勤与完整课堂；教师人工审核及受限的建议能力；带新增记录的独立恢复、RPO/RTO、停写与前移审批。完整三份原文仍可逐条复核，不能用概括性“已有CI”冲销运行阻塞。

## 原字节档案

所有副本均来自固定 source Git blob，未增加 front matter、替换姓名、改日期或修订状态。原文中明确标为合成的测试角色标签按历史保留；未发现真实学生资料、私人联系方式、凭据、私有工作台或报价正文。索引与复制操作不授予真实资料使用、正式迁移或生产权限。

| 副本 | Bytes | Git blob | SHA256 |
|---|---:|---|---|
| [FOUNDER_MERGE_GATE.md](original-docs/FOUNDER_MERGE_GATE.md) | 2599 | `ee6fc495af11f0389a1092b48e59e1e5751b366f` | `9766bfc2896760322cb53e47b71cbe0f9ec704299ad74fd523a03fa782223fb1` |
| [INTEGRATION_TEST_REPORT.md](original-docs/INTEGRATION_TEST_REPORT.md) | 6442 | `ad602aca493b3919b9ad0215e25506607b5cfebe` | `d82a8fc8fcf04c76bc07469cb3c0a527f2998ae99763c83f59017eb6bcb4cabd` |
| [TEACHING_LOOP_GATE_REPORT.md](original-docs/TEACHING_LOOP_GATE_REPORT.md) | 11753 | `58d7764c447ffd9616775b3ed0969c830a6634ad` | `38967dcfba27c93ebf8c94523b138cb2c4e044fb2098e4a9aa76b0c6794db2c9` |

本目录另保留 `source-four-file-delta.patch`、`hosted-acceptance.json` 和机器可读 `PR130_RETIREMENT_INDEX.json`。未修改源文件、矩阵或候选；未远端写入、关闭 PR、删除分支或合并。

关闭执行前由根任务确认：上述档案/索引已进入既有 #126 的持久证据链；#131、#132、#122 及统一 Jimson/发布门禁仍保留这些责任。若该条件未完成，#130 保持 open。
