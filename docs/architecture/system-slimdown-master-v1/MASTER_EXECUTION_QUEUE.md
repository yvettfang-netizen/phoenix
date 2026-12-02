> 当前权威更新（2026-12-03）：执行以[Final Convergence总台账](final-convergence-v1/FINAL_CONVERGENCE_REGISTER.md)、[Jimson交接](final-convergence-v1/JIMSON_HANDOFF.md)和[发布门禁](final-convergence-v1/PRODUCTION_RELEASE_GATE.md)为准。以下旧时点任务/候选/待验证状态保留历史语境，不覆盖当前8条关闭、39开放及各精确SHA的最新证据。

# 唯一工程执行队列

日期：2026-12-01。以下是可执行建议，不是本轮已修改远端。把任务附着在现有候选/工程文档上；不再创建全系统大整合PR。两个不同目录任务可以并行，同一共享路径只设一个写入者。

| ID | 顺序/依赖 | 具体改动与目标 | 完成证据 | 执行者 |
| --- | --- | --- | --- | --- |
| SQ-01 | 首先，可并行只读 | 固定main/74/122/125/126、SitesV32/MetaV70/腾讯source和正在进行任务；把最新回执归到唯一状态表 | SHA/制品/环境/授权类别/回滚/owner一致；旧HOLD不再反复派工 | Luna/Codex |
| SQ-02 | 基线刷新后，先修教学安全 | 从 main `6cc96bc…` 建隔离候选，窄移植 #105 取消、deadline、late checkout、error/discard、审计nonce并接现行 academy-request 调用方；不改 #125 已合并来源 | 中断/失败不复用坏连接、不遗留context、可信nonce与audit相符；现有教学写入/幂等/冷恢复不倒退 | Luna；Pro审查 |
| SQ-03 | SQ-01后，74单写入者 | 113专用404/过期提示、旧queue/API契约与已实现canReveal收敛；保留staff-views组织隔离 | dispatcher无邮箱按钮、adviser有效范围读取、撤权/到期/跨组织拒绝和审计 | Luna |
| SQ-04 | 与03同一74共享文件负责人 | 114+118一次处理privacy/terms/about/contact及三Footer；121套餐另作单独内容决策，不整站覆盖 | 单一法律文本、真实保留参数、不误报执行；双语入口/旧anchor/移动端/品牌保持 | Luna/Founder产品验收 |
| SQ-05 | SQ-01后，122单写入者 | 从60保留Health中性卡/最小字段、明确本人或受托待办、显示租期；从120/125恢复遗漏规则/测试 | 每项能力映射+精确head测试，旧家庭隔离/撤权/清空断言保留 | Luna；Pro安全复核 |
| SQ-06 | 03/04被接受后，再同步 | 将74增量同步到122；125仅吸收明确共享增量，保留当前已完成教学 | 新head受影响PG/浏览器/规则回归；不得借旧SHA绿灯 | 对应候选唯一写入者 |
| SQ-07 | 01后可先准备 | 30/47/49三项具体关闭单；19历史证据PR分批源保全、决策索引，13替代PR映射与门禁转移 | 原SHA/内容/目标/剩余责任/恢复证据；Founder批准后才由后续阶段执行Close | Luna准备/Founder决定 |
| SQ-08 | 按当前可批准增量 | Jimson仅补真实员工/组织映射、实际合同/结算权威、环境访问与需要的增量验收；复用已有同SHA私有合成PASS | 区分受控合成与真实运营，环境/制品/角色/时间绑定 | Jimson+权限持有人 |
| SQ-09 | 最小业务链适用门禁过后 | 官网/咨询、CRM、Service/家序分发布面签收；收费/AI/高级教学保持独立 | 一条真实获准业务流程、产品签收、备份/恢复、独立发布批准 | Founder/运维/产品 |
| SQ-10 | 完整来源/消费者已明确 | 旧MVP/FamilyHub/ASKWISE原型/驾驶舱四个具体迁移或归档计划；D1用途核查 | 独有内容和数据承接、外链/重定向、无未迁消费者、可恢复 | Luna方案/Jimson资源 |
| SQ-11 | 真实负载基线后 | 复用UI/工具链/构建；对未变代码复用制品、按影响范围路由CI；保留required check契约 | 同样必要断言仍执行、重建时间/job秒前后比较、结果可追溯到同SHA | Luna |
| SQ-12 | 有实际首发消费者才排 | 77与PackageA组合forward；86受限用途/owner/RLS；否则暂缓 | 安装顺序、最小LOGIN、对象范围、撤权、恢复验收 | Core/DB负责人 |
| SQ-13 | 若原生Agent纳入本次范围 | Meta完整V70源归档、原生08接线、09版本绑定决策；已有合成原则批准不重复索取 | 原生运行与替代18/18分开，版本/证据/用途/期限，过期撤销拒绝 | Meta/Goal权限持有人 |

## 原始执行排序（已刷新）

SQ-01 基线刷新已完成；SQ-02 main-based isolated candidate 已完成并通过精确 HEAD CI（#127 `f9831bde…`, 7/7），下一步只等 V7 manifest 对照及适用范围签收。若125当前已有其他写入者，改做只读差异包和SQ-07准备，不覆盖其分支。SQ-03/04/05分别推进商业P0，均不依赖SQ-02。若只有一个执行资源且教学未在首发范围，先推进已批准的商业P0，教学保持关闭；不得让P1教学修复阻塞官网/CRM/基础家序。不要把所有队列一次塞成另一条全仓重构任务。

## PR退役动作的统一边界

RETIREMENT_READY表示技术证据具备；Founder 已批准 Option B 与 Pro 全部战略建议。按各项技术条件执行，不扩大为合并、生产或删除远端分支授权。ARCHIVE_EVIDENCE表示保存来源与决定后可归档，不等已经保全完毕。SUPERSEDED表示建议目标替代，不等目标已合并或获发布批准。ABSORB只取独有增量，DEFERRED冻结新增投入，BLOCKED列出精确依赖，不把所有未发布模块统称阻塞。

对于已接受的功能/证据承接，旧候选退出不需要等待整个产品上线。未完真实身份/课堂/支付/恢复门禁转到唯一目标和owner，不能随关闭消失。关闭PR不删分支；任何后续删除源必须先验证可恢复归档。

## 执行记录补充（2026-12-01，live GitHub snapshot）

- Founder 已批准 Option B 与 Pro 战略建议；本记录执行 V1.0 授权范围，不代表生产/发布授权。
- 最新 main：`6cc96bcbee365baa8ac1e1950349338003cb8b86`（#125 已由外部操作合并）。当前 OPEN PR 实测 56 条（67 条 Pro 基线 − #125 外部合并 1 条 − 11 条未合并关闭 + 新建 #127 Draft 1 条）。
- #30/#47/#49/#57/#58/#113/#117/#118/#120/#123/#124 已 CLOSED / NOT MERGED，源分支/HEAD 保留；#60 仍开放并保留未被 #122 替代的 Dashboard 能力。
- #74 精确 HEAD `db779da55fbd236c3c93eda6523427616b893c13` Actions 13/13 成功；#122 精确 HEAD `20caaaf93dacd72d37d8e3e98312a978ba6df17d` Actions 14/14 成功。#122 PR 正文已校正当前历史候选状态。
- #114 精确 HEAD `43ecf9d873727e8a6e2bc898647cc2c25621141b`，基于当前 main；精确 HEAD Actions 11/11 成功，PR 保持 Draft。#118 的 8 个变更路径均由 #114 承接（4个相同blob、4个合并版本）；#118 已 CLOSED / NOT MERGED，源 HEAD 保留。
- #105 原 PR/分支保持不变；main-based 候选已在 #127（`f9831bde7b1224a09c5aafbbcc2072d90d94b06d`）独立完成，7/7 exact-head Actions 通过；V7 manifest 对照仍 `VERIFY_ON_V7`。
- #125 merge 属于外部操作；本执行未合并 PR、未部署 production、未安装正式迁移、未改 DNS/服务配置。



## 最新执行快照（2026-12-01，实时核验）

- 最新 main：`6cc96bcbee365baa8ac1e1950349338003cb8b86`；当前 OPEN PR 为 56。Pro 基线 67 → 56：#125 外部合并1条；#30/#47/#49/#57/#58/#113/#117/#118/#120/#123/#124 共11条关闭未合并；另新增 #127 Draft 候选1条。历史来源 SHA/分支保留。
- #74 `db779da55fbd236c3c93eda6523427616b893c13`：13/13 Actions成功；#122 `20caaaf93dacd72d37d8e3e98312a978ba6df17d`：14/14；#114 `43ecf9d873727e8a6e2bc898647cc2c25621141b`：11/11，仍为 Draft；#118已关闭未合并。
- #117 `685aa35201a632428956c0738c6f9396708d7131` 已关闭未合并：唯一冻结规格文件 blob `ca965a43b3c32bdb40de1f37102b9cd9d0968edc` 与#74当前文件相同，精确源CI run `45622238973`成功，原分支保留。
- #126修订输入HEAD `5a8c54f8b0b01b460913605ff41396638ca9a320` 的CI run `46516975477`为8/8成功；当前文档HEAD与对应精确CI见既有PR #126 checks/body。#105/#127 的V7对照仍为 `VERIFY_ON_V7`。
- 本轮主干业务代码删除0、重复代码删除0、依赖声明减少0、运行服务停用0；成本/工时/流量节省 `UNVERIFIED`。四个旧入口的真实消费者/外链/D1写入仍 `UNVERIFIED`。
- 没有PR合并、生产/配置/DNS变更、正式迁移安装、发布、停服或分支删除。

### 下阶段已授权工程顺序

1. 在 V7 manifest 到手后对照 #127 main-based candidate；保持 `VERIFY_ON_V7`，未完成差异审阅前不合并/安装。
2. #60 保留为独立 Dashboard 候选；待Health最小字段、本人/受托待办、显示期限和PG/浏览器负向用例完整后再决定同步/收敛。
3. #114 保持 Draft；生产与Sites发布需另行独立签收。


## 2026-12-01｜Historical source and acceptance gate routing

### Canonical P1 C1–C4 — carried from PR #39

Source record: PR #39 current source `03f554d796368088a6926daf62e8333b5a0e7e39`, target main/#125 `6cc96bcbee365baa8ac1e1950349338003cb8b86`. The PR body’s 8/8 CI receipt (run `41599519282`) is for historical source `04084adc589b2f38cb300906e1de39152b9331f9`; it is not exact-head evidence for current #39. No executable 0036 migration is in #39. The historical baseline text that says 0001–0035 must not supersede the current 0001–0037 ledger.

| Gate | Required follow-up | Owner | Status |
|---|---|---|---|
| C1 source/version authority | Confirm the exact source catalog/runtime SHA and current authority for the relevant Education, Identity, Health and Wealth entries; store source links and content hashes. | Codex prepares; Jimson confirms deployed-source facts. | BLOCKED — V7/runtime source receipt pending. |
| C2 need coexistence/corrections/linkage | Confirm canonical need facts, provenance, correction/supersession behavior and linkage to the existing CRM/Service Project. | Codex maps; Sophia confirms teaching/business use; Jimson confirms runtime projection. | BLOCKED — current end-to-end mapping not accepted. |
| C3 trusted actor evidence | Record the server-trusted actor/session context and approval evidence for the proposed source/need writes; no client-supplied identity or inferred Founder approval. | Jimson supplies environment/auth evidence; Codex validates. | BLOCKED — deployed actor evidence pending. |
| C4 permissions/retention/CI inventory | Decide field-level purpose, consent, retention, access, audit and required CI inventory; keep sensitive Health data outside ordinary Family Timeline. | Founder approves policy; Jimson supplies runtime/retention facts; Codex maintains tests and evidence. | BLOCKED — Founder/runtime evidence not complete. |

The current tracker is this #126 execution queue; these statuses are not approvals. The old PR #39 is archived/closed under the conditional retirement authorization; C1–C4 remain open as current work with named owners. No migration or production action follows from this routing.
