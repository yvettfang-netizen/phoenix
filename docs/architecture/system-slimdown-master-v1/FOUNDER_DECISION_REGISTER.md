# Founder 决策登记

Founder 已正式批准 Option B 与 Pro 提出的全部战略建议。本登记只保留尚未满足的产品、技术与发布门禁；不重复询问整体战略，也不把战略批准扩大为生产或发布授权。

| ID | 需决定的具体事项 | 推荐 | 影响与证据 | 是否阻塞当前准备工作 |
| --- | --- | --- | --- | --- |
| F01 | 接受B的分阶段收敛及“3应用+1数据库”目标预算吗 | 接受，允许有证据的隔离例外 | 不搬目录/不重写，先修承接；私有运行源仍待核 | 不阻塞只读/差异准备 |
| F02 | 首发闭环包含哪些真实服务 | 官网、免费咨询/CRM、已批准合同/项目、基础家序；教学按真实客户范围另选 | 收入/客户量UNVERIFIED；不能由PR成熟度替代业务需求 | 决定真实UAT范围 |
| F03 | 暂停哪些新增投入 | 全球身份35、高级Health56、无消费者的82/86扩张、大规模原生Agent；保全成果 | 现在没有可证收入/客户理由把它们列共同前置 | 不阻塞现有修复 |
| F04 | 四个旧入口是否按条件归档 | 旧MVP、FamilyHub、ASKWISE中文原型、独立驾驶舱承接后归档/重定向 | 内容/数据/外链/消费者/恢复均需具体证据；不得直接删D1 | 不阻塞方案准备 |
| F05 | Wealth/东方及关联品牌的独立分发价值 | 核心能力共享；法人/品牌/渠道确有独立价值时保留前端 | 智富、KAIDE等不自动并入Phoenix客户权限 | 仅阻塞相关站点实际关停 |
| F06 | 首批具体PR关闭单 | 已按获批战略建议完成 #30/#47/#49 的 CLOSED / NOT MERGED 收敛；源 SHA/分支保留 | #30 27/27路径同blob；#47 12/13同blob且1路径只在main追加；#49 5/5同blob | 已完成；其他候选逐项按证据门禁处理 |
| F07 | 家序“我的待办”与受托子女待办、已显示资料撤回期限 | 明确两类标签/DTO与获批显示租期，先保持敏感字段最小化 | 60 principal vs122 subject；2秒 vs60秒不能称等价；每次服务端重验继续保留 | 决定SQ-05产品接受标准 |
| F08 | 真实上线批准和范围 | 每发布面单独签收；保留默认关闭的未批准收费/AI/教学 | 30/32/34CI与私有合成PASS不等生产批准；现有74gate仍HOLD | 最终生产动作前必需 |

产品定价/退款/隐私保留参数如果进入本次首发，应沿用最新批准记录核对，现有资料冲突则列具体字段决策，不在减负任务中编新价格。无需把全公司未来政策重新审一遍。

## 已知、假设与未知

- VERIFIED FACT：本轮源树、Git图、CI元数据、Sites发布及D1结构；已核回执的适用范围。
- APPROVED STRATEGY：Founder 已批准 B、目标单元、优先级、PR分类和四入口条件归档建议；本轮按门禁关闭已吸收历史PR。
- ASSUMPTION：当前商业优先是香港升学/咨询/服务交付，来自用户任务；收入与真实需求仍需运营验证。
- UNVERIFIED：私库/腾讯实机/活跃写入/账单、真实客户量及全部人工验收。
- FOUNDER DECISION REQUIRED：仅剩具体产品验收/真实UAT范围及生产、发布、收费/AI/教学启用决定；已批准战略不重复索取。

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

### 决策边界

Founder战略批准已记录；不重复索要。真实UAT、产品验收、生产发布、收费/AI/教学启用仍是分离的具体门禁。本轮不触发这些动作。


## Conditional retirement authorization V1.0 execution — 2026-12-01 Asia/Shanghai

Founder authorized conditional close-only retirement for the 17 PRs listed in the Founder decision. This authorization supersedes earlier entries stating that per-PR closure approval was absent, only where each close gate passed. No merge/install/release or remote branch deletion is authorized.

- Closed unmerged: #89, #91, #93. Their Package A S1/A0 and A1 grant capabilities are represented by current main/#125 at `6cc96bcbee365baa8ac1e1950349338003cb8b86`; source SHAs, branches and candidate evidence remain recoverable. No SQL was installed and no PR was merged.
- Kept open: #2, #5, #11, #39, #42, #80, #81, #83, #85, #87, #76, #84, #94, #95. Reasons are recorded in the current #126 retirement register: evidence/index or exact-SHA repair still needed; unresolved source/deployment dependency; unique policy/safety/design dependency; unverified visual evidence; or product/release gates without an accepted Nova Hall ledger location and accountable owner.
- No Nova Hall unified acceptance ledger was found in the connected Notion workspace or repository. #94/#95 therefore remain open; their pending product gates were not marked transferred.
- Main remains `6cc96bcbee365baa8ac1e1950349338003cb8b86`. Phoenix open PR count after the three closes: 53. #126 remains open Draft. #117/#118/#125 were already closed/merged and were not reprocessed.
- #127 remains Draft / `VERIFY_ON_V7`; V7 manifest and independent safety acceptance remain absent. #74/#122 and the high-end study cash path were not changed.


## Retirement blocker resolution — 2026-12-01 Asia/Shanghai

This addendum supersedes the earlier conditional-retirement execution note where it listed the following candidates as still open.

- Closed unmerged under Founder Conditional Retirement Authorization V1.0: #2, #5, #11, #39, #42, #80, #81, #83, #85, #87, #94, #95. Every original source branch was read back after closure at its recorded source SHA; no remote branch was deleted.
- #94/#95 outstanding product, permission, licensing, classroom, migration, restore and release gates are assigned in [NOVA_HALL_ACCEPTANCE_REGISTER.md](NOVA_HALL_ACCEPTANCE_REGISTER.md). Their status remains BLOCKED/HOLD; PR closure is not acceptance.
- #39 SHA attribution is corrected: current PR HEAD `03f554d796368088a6926daf62e8333b5a0e7e39`; its cited 8/8 CI run `41599519282` was for historical HEAD `04084adc589b2f38cb300906e1de39152b9331f9`. C1–C4 remain BLOCKED with named owners in the existing #126 execution queue. Current migration baseline is 0001–0037.
- #81 code review found no SQLite store in current ASKWISE mainline; standalone Education `DATABASE_URL` is rejected by current runtime. Three inspected legacy app directories had no `askwise.db`. Full remote/cloud inventory and legacy Education PostgreSQL/API physical retirement remain separate, incomplete Jimson work; no second business DB was restored.
- #76 and #84 remain Open/Draft pending Founder visual-archive decision. Source and #83 screenshot links are in [FOUNDER_VISUAL_DECISION_CHECKLIST.md](FOUNDER_VISUAL_DECISION_CHECKLIST.md). #76/#84 did not include their own browser screenshots; #83 screenshots are not misattributed to them.
- #89/#91/#93 remain closed from the prior execution. #117/#118/#125 were not reprocessed. Phoenix Open PR count is 41; Meta remains 5. #126 remains Open/Draft. Main remains `6cc96bcbee365baa8ac1e1950349338003cb8b86`. #127 remains `VERIFY_ON_V7`.
- No merge to main, migration installation, production deployment, service shutdown, database deletion or remote branch deletion occurred. #74/#122, actual employee login and commercial launch remain independent priorities.
