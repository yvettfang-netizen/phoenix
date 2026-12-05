# 运行与维护成本基线

## Pro 原始审计基线（执行前快照）

下表是交付包的源基线，不代表当前实时数量；当前状态见文末最新执行快照。

口径固定于本轮SHA。源码、控制面、CI回执和实机负载分开；本地审查容器不代表腾讯生产。

| 指标 | 本轮值 | 口径/限制 |
| --- | --- | --- |
| 主仓库开放PR | 67（59 Draft/8非Draft） | Pro 源包/执行前快照；本轮刷新为56 OPEN |
| 主仓库关闭历史 | 52（42 merged/10未merge） | 元数据盘点，不代表逐条全部测试复跑 |
| 远端分支 | 122 | 主仓库branches两页；活跃分支数仍UNVERIFIED |
| Meta开放PR | 5，均Draft | 2–6；Canonical私库不可读 |
| main文件 | 2017 blobs/2605 tree entries | 包含资产/文档/代码，不能当代码行或服务数 |
| 应用包manifest | main10；122为11 | 增量models/package.json无依赖；不是生产应用数 |
| 直接+开发依赖声明 | 189次、54不同名称 | 跨10实际manifest，重复声明不等实际安装体积；两个双lock目录 |
| npm lock解析包记录 | 见package_inventory.json | 多平台可选包和跨包重复存在；教育根lock只有root记录，不能当运行依赖0 |
| 精确重复源码 | 87组、162额外副本、493504字节 | main选定881个非tests/docs/scripts代码文件；总5533487字节；8.92%为精确重复字节率，非系统整体语义重复率 |
| root CI workflows | main 12、#74 14、#122 15 | nested workflow文件不等仓库根活跃workflow |
| 74 CI | 30/30 success；4027 job-sec；645秒观察跨度 | 同head一次已完成check-run的started→completed之和；排队、重试和计费未计 |
| 122 CI | 32/32 success；4569 job-sec；498秒观察跨度 | 76.15 job-min但并行墙钟8.30分钟；不可当76分钟用户等待 |
| 125 CI | 34/34 success | 现有check-runs，不是本轮重跑 |
| 126 CI | 8/8 success | docs候选也运行PG/网站等检查；旧正文状态过时 |
| main精确SHA checks | 0返回 | 最近文档squash head；不能写失败，也不能说main全量CI已绿 |
| 当前可见Site | 14 | 6主品牌、3原型/工具、5关联品牌为建议分组；非14进程 |
| Site最新保存成功发布 | 13/14 | 旧MVP最新保存11，已查成功发布10 |
| D1 schema已查 | 7站中3绑定、17用户表 | V5身份4、ASKWISE9、朱雀4；未读行/写流量 |
| 正式SQL | 37文件；93业务table名称+1账本 | 静态DDL，非线上表/内存统计 |
| V5 route handlers | 122中29个route.ts，其中19在app/api | catch-all会展开多个路由；不是全系统API数，也不证明已启用 |

计算方法：同blob按Git SHA分组，重复字节=每组除一份外大小之和；CI秒数=Σ(completed_at−started_at)，跨度=max(end)−min(start)。可复算输入在evidence。不要把合法标准组件拷贝一概认作可删除业务代码。

## 待测指标、方法和负责人

| 指标 | 当前状态 | 最小只读测量 | 责任人 |
| --- | --- | --- | --- |
| 生产/预发进程、端口、容器、部署 | UNVERIFIED | 已授权主机的systemd/PM2/容器/监听清单，逐项绑定SHA/消费者；不导出环境变量秘密 | Jimson/运维 |
| 实际活跃分支/独立应用/API总量 | UNVERIFIED | 122个远端分支结合当前owner/任务状态确认活跃；路由清单与Nginx、Worker、BFF实际绑定去重，区分停用/预览/生产 | 工程负责人/运维 |
| CPU/RSS/连接池/磁盘 | UNVERIFIED | 同负载窗口的平均/p95/峰值；DB仅元数据聚合，连接按服务role/应用名 | 运维/DB负责人 |
| 请求量/延迟/错误率/页面速度 | UNVERIFIED | 已批准日志/监控聚合，匿名页面合成测试；按路由、时间、设备定义口径 | 运维/产品QA |
| DB实际数量、表/存储、活跃连接 | UNVERIFIED | 各环境只读schema与系统目录、角色/表大小；不读客户表正文 | DB负责人 |
| D1读写/消费者/记录类型 | UNVERIFIED | 当前部署源码+绑定与聚合遥测，明确原型/缓存/业务事实 | Sites/Cloudflare负责人 |
| 构建耗时/CI月总量 | 部分已知 | 固定制品与同配置缓存状态，统计至少一个完整变更周期；不要拿单job推月账单 | Codex/工程负责人 |
| 每月维护工时 | UNVERIFIED | 现有任务记录按改动/回归/部署/排障/重复确认计时，统一人小时 | Founder/Jimson/运营 |
| 云/存储/CI/模型费用 | UNVERIFIED | 账单分资源和环境、保留周期，按实际可取消项计算 | 账单持有人 |
| 收入与客户需求 | UNVERIFIED | 已批准经营聚合：真实线索、转化、交付量、收入；不由代码成熟度推断 | Founder/运营 |

## 前后比较公式

运行费用变化=相同计费周期和业务量下的(基线资源实际费用−收敛后实际费用)，扣除新增共享容量、存储和迁移一次成本。维护变化=同类发布/改动的基线人小时−收敛后人小时。CI变化使用job秒、重复构建次数和失败重试率，同时报告端到端等待。数据库连接减少需按业务流量和池配置归一。

三年总成本模型：TCO36=一次迁移与验证成本+未来36个月逐月的云资源、存储/恢复、CI/模型/许可和实际维护人小时成本之和。A/B/C须使用相同业务量、保留周期和服务等级假设；增长情况另列情景。当前账单、人力单价和工时未取得，三方案评分只表达工程判断，不输出货币估算。

原设计的67→30→12→6是治理参考，不是本轮配额。已验证并完成11条历史PR未合并关闭；#125由外部合并，#127为新增Draft候选。其他候选仍按独有能力、恢复证据和发布门禁逐项处理；四个旧入口均未在生产停用。尚没有真实CPU/金额/工时下降结果。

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

### 实际变化与未测指标

- 队列：67 → 56（11个关闭未合并、1个外部合并、1个新建的#127候选）；PR数量变化不等于主干代码删除。
- 主干删除：本执行0个代码文件、0个重复副本、0个依赖声明；运行时/入口停用0。
- CI运行数可按SHA验证，但没有同范围前后总job-sec、排队时长和账单；节省仍为 `UNVERIFIED`。

## V1.1 measured CI snapshot — 2026-12-01 Asia/Shanghai

This is a live candidate-CI measurement, not a production load or billing report. For each exact-head run set below, every returned job SHA matched the stated commit and all jobs completed successfully. Job seconds are the sum of each job's `completed_at - started_at`; elapsed span is first job start to last job completion across the run set. Parallelism means the two measures are not interchangeable.

| Candidate | Exact HEAD | Workflows / jobs | Job runtime | Elapsed span | Result |
| --- | --- | ---: | ---: | ---: | --- |
| #74 Education & CRM | `db779da55fbd236c3c93eda6523427616b893c13` | 13 / 30 | 4,111 job-sec (68.52 job-min) | 534 sec (8.90 min) | 30/30 success |
| #122 Family OS | `20caaaf93dacd72d37d8e3e98312a978ba6df17d` | 14 / 32 | 4,759 job-sec (79.32 job-min) | 697 sec (11.62 min) | 32/32 success |
| #114 public/legal pages | `43ecf9d873727e8a6e2bc898647cc2c25621141b` | 11 / 26 | 3,792 job-sec (63.20 job-min) | 487 sec (8.12 min) | 26/26 success |
| #127 isolated security candidate | `f9831bde7b1224a09c5aafbbcc2072d90d94b06d` | 7 / 20 | 1,961 job-sec (32.68 job-min) | 462 sec (7.70 min) | 20/20 success |

Sources: [#74 checks](https://github.com/yvettfang-netizen/phoenix/pull/74/checks), [#122 checks](https://github.com/yvettfang-netizen/phoenix/pull/122/checks), [#114 checks](https://github.com/yvettfang-netizen/phoenix/pull/114/checks), [#127 checks](https://github.com/yvettfang-netizen/phoenix/pull/127/checks). Prior Pro snapshot recorded #74 at 4,027 job-sec / 645-sec span and #122 at 4,569 job-sec / 498-sec span. These are different run sets and runner/cache conditions are not controlled; the refreshed measurements do not establish CI savings. They are not a monthly CI total or a monetary cost.

| Requested runtime measure | V1.1 result |
| --- | --- |
| Actual production/pre-production service count | UNVERIFIED |
| CPU, memory/RSS, disk and DB connections/resources | UNVERIFIED |
| Tencent Cloud charges by resource and billing period | UNVERIFIED |
| Weekly human maintenance hours | UNVERIFIED |
| Build/CI time | Partially measured above; monthly total, queue time, retries and billed minutes UNVERIFIED |

The existing Notion handoff now has a sanitized request for Jimson's V7 manifest and cost receipt: [2026-12-01 Jimson handoff](https://app.notion.com/p/428c31ee15bb810c92c2ea371b52366c). Until a timestamped real-environment reply arrives, the V7/runtime/cost values above remain unverified; CI is not an environment acceptance substitute.

