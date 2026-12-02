# 最终验收标准

<!-- PHOENIX_NOVA_FINAL_CONVERGENCE_V1_CURRENT -->
## 当前权威：Final Convergence V1.0（2026-12-03）

本轮最新总记录：[FINAL_CONVERGENCE_REGISTER](final-convergence-v1/FINAL_CONVERGENCE_REGISTER.md)；[逐PR承接矩阵](final-convergence-v1/PR_ABSORPTION_MATRIX.csv)；[发布门禁](final-convergence-v1/PRODUCTION_RELEASE_GATE.md)。以下旧专项记录及旧“当前”字样保留其原日期语境，不覆盖本轮。

- main为51eccfdf5d19c2d75204b97f280c3a50f921726e；#74/#125已合main，#129只合#126。
- 初始42+5=47开放；#25/#26/#92/#106/#111/#114/#130/#134已close-only且NOT MERGED，实际34+5=39；源分支8/8保留。25条以内目标尚未达成。
- 既有#131/#132/#122/#121/#128/Meta#6已保存本轮修复和证据，无新PR。正常CI、局部测试、产品与生产状态按精确SHA分列，不继承旧绿灯。
- 本轮无PR合并、生产部署、正式数据库变更、Rulesets修改或历史分支删除。真实Core/Canonical业务接驳、产品签收和发布决定保持HOLD。
- 历史关闭固定审查见[RETIREMENT_EVIDENCE_INDEX](final-convergence-v1/RETIREMENT_EVIDENCE_INDEX.md)，第二批见[RETIREMENT_SECOND_PASS](final-convergence-v1/RETIREMENT_SECOND_PASS.md)；完整回执、来源分支和版本在证据包内保留。

<!-- END_PHOENIX_NOVA_FINAL_CONVERGENCE_V1_CURRENT -->

<!-- CRM_SINGLE_AUTHORITY_V1_CURRENT_START -->
## CRM Single Authority V1.0 — 当前专项记录

更新：2026-12-02T12:50:50+08:00。本节只更新 CRM 专项的当前证据，以下此前执行记录保留为历史；不同日期、版本的关闭数及 CI 不混用。

- 唯一 CRM 主候选为现有 **#74**，结果 SHA `e9bd41afc4e3720639a94245ea50c90abc8f5e3c`。Core 是唯一身份/权限权威，Canonical 是唯一正式数据权威；没有新增独立 CRM、客户库或员工登录体系。
- 现有 **#122** 结果 SHA `6e0860e66a422eb831765bbe9ce28022c4749d9a` 已承接该 #74；Family/Service 仍是下游独立发布阶段，摘要 v2 与 #74 v1 不能混配。
- 当前 main 保持 `6cc96bcbee365baa8ac1e1950349338003cb8b86`。main 的既有内容只被同步进候选以验证组合结果；本轮没有将 PR 合入 main、部署生产或修改正式 0001–0037。
- 本轮自动化状态：`EXACT_HEAD_SYNTHETIC_CI_PASS`；准确工作流/PG16/PG17、实际检出版本、失败修复及本地未执行项见专项 JSON 与门禁。真实 STAFF 业务角色、当前部署制品绑定、私有最终恢复及 Founder 发布批准仍 **HOLD**。
- 本 CRM 专项新建 PR **0**、关闭历史 PR **0**、数据库删除 **0**、运行服务停用 **0**、历史分支删除 **0**。此前历史关闭事实原样保留，不据此追加关闭。

当前权威专项文件：

1. [CRM_SINGLE_AUTHORITY.md](../crm-single-authority-v1/CRM_SINGLE_AUTHORITY.md)
2. [CRM_ABSORPTION_MATRIX.csv](../crm-single-authority-v1/CRM_ABSORPTION_MATRIX.csv)
3. [CRM_SOURCE_DIFF_EVIDENCE.json](../crm-single-authority-v1/CRM_SOURCE_DIFF_EVIDENCE.json)
4. [CRM_RETIREMENT_REGISTER.csv](../crm-single-authority-v1/CRM_RETIREMENT_REGISTER.csv)
5. [CRM_RELEASE_GATE.md](../crm-single-authority-v1/CRM_RELEASE_GATE.md)

SOURCE_ABSORBED、FUNCTIONAL_VERIFIED、SAFE_TO_CLOSE、RELEASE_READY、PHYSICALLY_RETIRED 分列；本节和专项文件优先于旧记录中不一致的 CRM 当前状态，其他领域历史决定不变。
<!-- CRM_SINGLE_AUTHORITY_V1_CURRENT_END -->

## 门禁分层

| 层级 | 完成定义 | 不要求的无关前置 |
| --- | --- | --- |
| 研究交付 | 可访问范围完整盘点、证据/建议/未知分开、72行逐PR记录、15文件齐全 | 不需生产权限或重新测试所有历史实现 |
| 历史PR退役 | 精确源可恢复、独有功能/证据被接受或明确冻结、剩余门禁有目标/owner、具体关闭授权 | 不需所有真实支付/课堂/生产全部上线 |
| 代码整合 | 精确head、最小增量、源/接口冲突解决、必要组合回归、代码审查、批准merge | 不自动获得DB安装/生产发布权限 |
| 产品签收 | 当前发布范围由具名使用者验证正确页面/任务语义/角色体验 | 不把全九灵或高级领域都设共同前置 |
| 私有/生产发布 | 明确源/制品/配置、真实身份和对象权限、实际合同/数据权威、备份/恢复、批准变更与回滚 | 不用旧SHA的绿灯代替当前版本 |

## 必须保持的安全与数据验收

1. 正式37份迁移字节不变；候选只在forward目录，批准编号/顺序独立。
2. 真实最小LOGIN验证RLS、Consent/Assent、组织/家庭/学生/教师/Agent对象隔离；可信issuer/context和nonce审计；页面成员身份不等数据库授权。
3. 每次受保护读写重验有效授权，跨家庭/跨组织/未分派/到期/撤权拒绝；可见内容按批准租期清空，不宣称已发送字节可远程擦除。
4. 105取消、late checkout、连接错误、超时、坏连接discard、上下文清理和审计关联进入125当前调用方；保护已有写入幂等与不确定结果处理。
5. 60的Health最小字段/待办语义/显示租期，以及120末端规则有明确目标实现和针对性断言。
6. 77若需装，与Package A组合约束已在真实隔离PG16/17验证；86若需装，非superuser SECURITY DEFINER/FORCE RLS owner/ACL已验证。没有消费者就不把它们设强制前置。
7. 教学原始作答、题版本、提示/重试、规则/AI建议、教师正式发布和家长摘要分权限保存；正式结果许可/Consent按适用功能验。
8. 回滚保留新审计/新学习记录/提醒首读；不以删数据库回滚代码。运行服务或数据库资源的物理退役，必须先有消费者切换和替代监控的实际回执。

## 产品/运行验收

- 公共页面：当前正确V32/腾讯来源承接，双语privacy/terms/about/contact、三Footer、旧anchor、320/390与桌面显示，无首页/品牌回退。
- 免费教育：冻结8+4规则与匿名结果；存储/联系/CRM/学生参与分同意；旧付费23题/退款与新免费流不互相授权。
- 员工CRM：Dispatcher/Adviser同案链，联系方式即时重验/审计、跨组织拒绝；真实SSO与合成会话单列。
- 服务交付：真实批准合同/结算→同一项目开通→家序任务/文件/进展→反馈；可人工审核，但来源必须权威。
- Meta：授权只读投影与有权人工决定；原生Agent08及版本绑定09只有纳入范围才另验；替代18/18不冒充原生。

## 减负验收

按已完成事实计：不再维护重复当前源；旧PR已关闭数/证据完整；旧入口消费者已承接；必要CI不减而重复构建下降；实际进程/资源/费用/工时在同口径前后比较。没有测量的指标保持UNVERIFIED，不能以67→30作为唯一成功。

## 本轮状态

本轮完成基线刷新、11条历史PR未合并关闭及现有 #126 证据台账更新；没有合并PR、删除分支、写正式DB、改生产配置、停服务、发布或向团队发送消息。#74/#122/#114/#125 exact-head Actions 均核为成功；#126审计输入HEAD 5a8c54f的run 46516975477为8/8成功。#127 main-based isolated candidate 的 exact-head checks 已通过；V7 manifest 对照、私有 Canonical/腾讯、完整 Sites 运行源及真实产品验收仍未验证。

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

### 当前未通过项

- #105/#127 的 V7 manifest 对照及产品范围确认；#127 exact-head failure-path/PG16/17 测试已通过。
- #60 Dashboard独有能力的使用语义/安全/浏览器验收。
- 真实身份、组织/对象绑定、合同/结算权威、备份恢复、Sites和腾讯实机验收。
- 四个旧入口的真实消费者迁移与监控替代回执。
