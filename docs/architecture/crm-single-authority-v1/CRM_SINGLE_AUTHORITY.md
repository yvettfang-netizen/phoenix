# Phoenix CRM Single Authority V1.0

更新：2026-12-02T12:50:49+08:00（Asia/Shanghai）。本文件是现有 **PR #126** 的 CRM 专项治理记录，优先于同 PR 中较早、相冲突的 CRM 快照；旧快照保留为历史证据。

## 1. 已确定的唯一工程

**Corporate OS CRM 的唯一业务实现是 Phoenix PR #74，分支 `codex/education-canonical-boot-20261118`，本轮结果 SHA `e9bd41afc4e3720639a94245ea50c90abc8f5e3c`。** 这是 Founder 已指定的唯一主候选，尚不是已合并、已部署、已发布的正式运行版本。当前 main 固定为 `6cc96bcbee365baa8ac1e1950349338003cb8b86`；本轮没有合并 main。

| 层次 | 唯一职责及边界 |
| --- | --- |
| Phoenix Core | 身份、Principal/Session、组织及权限权威；浏览器角色或 Meta 页面成员身份不能替代它 |
| Canonical Database | 唯一正式业务数据权威；0001–0037 的 37 个 blob 与当前 main 完全相同 |
| Corporate OS CRM / #74 | 线索接收、客户核验与转换、商机、顾问分配/联系/跟进、去重及审计；复用 `crm.*` |
| Family OS / #122 | 家庭档案及客户侧服务体验，通过既有权限读取；不另建 CRM |
| Service Project | 在既有合同、家庭、项目、Consent 权限成立后交付服务；收集授权契约不等于已签客户合同 |
| Meta / 经纬殿、观澜台 | 统一入口、获授权的经营展示与决策；不复制客户库、登录、权限或 CRM 业务引擎 |

正式入口实现已经存在：`database/canonical/forward-candidates/website-consultation/staff-http.mjs` → `/internal/website-consultations/workbench`，以及 Dispatcher/Adviser、联系、分派、跟进和去重接口。API 将已验证 issuer/subject 交给 Canonical SQL 判断实时范围；Founder 聚合维持 `403 FOUNDER_SCOPE_UNCONFIRMED`，不会因 Founder 标题自动放权。

## 2. 固定 SHA 与本轮结果

审计开始快照：`2026-12-02T03:46:56.621Z`；下表保留输入与结果，避免用新的检查结果覆盖旧源码版本。

| PR | 输入 SHA | 结果/保留 SHA | 观察到的状态 |
| --- | --- | --- | --- |
| #74 | `db779da55fbd236c3c93eda6523427616b893c13` | `e9bd41afc4e3720639a94245ea50c90abc8f5e3c` | open / Draft |
| #102 | `bb2201a0f7b2bdcc2312ddbdde61a64f045da39f` | `bb2201a0f7b2bdcc2312ddbdde61a64f045da39f` | open / Draft |
| #113 | `177e64ca2026a881b95f2076b835ecdc47c8616b` | `177e64ca2026a881b95f2076b835ecdc47c8616b` | closed / Draft |
| #114 | `43ecf9d873727e8a6e2bc898647cc2c25621141b` | `43ecf9d873727e8a6e2bc898647cc2c25621141b` | open / Draft |
| #116 | `3ae183fdc0dab0d26863a2ee7bf09fa801e81e51` | `3ae183fdc0dab0d26863a2ee7bf09fa801e81e51` | open / Draft |
| #119 | `fd0e1090253a1e2e36f156e7b0e6085cd165ad6d` | `fd0e1090253a1e2e36f156e7b0e6085cd165ad6d` | open / Draft |
| #122 | `20caaaf93dacd72d37d8e3e98312a978ba6df17d` | `6e0860e66a422eb831765bbe9ce28022c4749d9a` | open / Draft |
| #126 | `715d3b96ec5fceebe7c37272caabddb8bb06c6e4` | `715d3b96ec5fceebe7c37272caabddb8bb06c6e4` | open / Draft |

#126 表中保留的是审计输入 SHA；新文件的目标版本在 CSV/JSON 标为 `SELF:CONTAINING_COMMIT`，明确指包含本文件的治理提交，不把旧输入 SHA 当作新文件的实际归属。文件不能递归写入自身最终 commit SHA；最终文档 commit 由 PR #126 的真实 HEAD、正文和不可变提交链接绑定。所有远端 ref 更新都使用 expected-SHA lease。完整树、blob 和后续提交记录见 JSON。

## 3. 吸收关系：提交、源码、行为分别判断

| 来源 → 目标 | 最终逐路径相同 / 演进 / 缺失 | 结论 |
| --- | ---: | --- |
| #102 → #74 | 25 / 24 / 0 | Git 祖先；全部源路径保留，接收与会话职责未丢失，组织/去重/转换/恢复控制得到加强 |
| #116 → #74 | 23 / 17 / 0 | Git 祖先；初始 #74 中 CRM SQL/API 与 #116 相同，仅工作台提示和测试增量；本轮未修改这些业务 SQL/API |
| #113 → #74 | 0 / 3 / 0 | 非 Git 祖先；三文件由更强的 canReveal、组织与对象范围实现语义替代，旧 can_read_contact 模型不恢复 |
| #119 → #122 | 2 / 5 / 0 | Git 祖先，全部 7 路径保留；Family/Service 测试继续下游验收；纯 CRM 同案转换/Deal 测试另外选择性保留于 #74 |
| #114 → #74 | 4 / 17 / 1 | 选择性吸收法律正文和接驳；整 PR 仍 PARTIAL，不自动关闭 |

初始 #74→#122 为 127 ahead / 2 behind。缺少的 `dafd523…`、`db779da…` 两个 commit 对应 `staff-workbench.mjs` 和 `verify-staff-views.mjs`，在两棵树里本来就是相同 blob；没有为了补提交历史重复重写功能。本轮以 #74 为源进行结构同步，并保留 #122 的下游差异和独立发布阶段；精确 merge parent、冲突及所选文件在 JSON 中记录。

完整初始树核查：#74 的 2,117 个 blob 路径全部在 #122 中，34 个共享路径不同，#122 增加 130 路径。原 `website-consultation/` 的 28 个共享文件中 27 个相同，仅 acceptance harness 不同；接收库和两个 intake API 也一致。最终数据由 JSON 的 `full_tree_comparisons` 重新计算，不将旧计数冒充新树。

## 4. 已实施的最小修复

1. **唯一隐私正文。** 从 #114@`43ecf9d873727e8a6e2bc898647cc2c25621141b` 提取完整双语对象至 `website/phoenix-nova-website-v5/lib/website-privacy-content.mjs`，逐字符核对相同。正文 SHA-256 为 `9b764455a997eb37933ae187e702ad17f16d4e6006348986e3d631c003aa70cd`。页面与接收使用同一对象；运行时重新计算内容摘要，再核对批准摘要、明确 Founder 批准、版本和生效日。旧环境正文存在即拒绝，不能成为第二文本来源。仅接受同源 `/zh/privacy`、`/en/privacy`；Terms 仍单独审阅。未配置批准不启用咨询。
2. **#113 行为回归。** 新 `verify-contact-visibility.mjs` 在真实合成 PG 记录上改变有效期，通过实际 staff handler 返回 404，验证打开页面中的旧按钮被拒、无邮箱泄漏、无成功读取审计、提示正确及恢复后重新按次审计。同时验证完成首次跟进后有效分配仍可读取。
3. **#119 纯 CRM 链回归。** 将同一请求→线索→分派→已审计联系→跟进完成→独立核验客户→managed Deal 的测试放回 #74；错误 lead、重复 Deal、身份/家庭不匹配、撤权、原子回滚等负例保留。原 10 个 denied、2 个 rejects、8 个取消流程断言未减少。Family Service 链继续在 #122，不把它变成 #74 商业首发前置。
4. **下游协议漂移。** #122 摘要的 self/child 待办计数、2 秒展示期限及更窄 Health 投影与 #74 v1 不兼容。现 #122 成套使用 `service-project-summary.v2`；#74 保留 v1。候选 SQL/manifest、validator、前端类型及测试同时绑定，混配明确拒绝，不能拿一个发布面的前端配另一个发布面的服务。0039 仍是未批准安装的 forward candidate，未进入正式账本。
5. **旧工程与配置说明纠正。** #74 的角色说明明确唯一主候选；旧 Family 框架中要求保留 masters_* 运行契约的句子改为历史资产记录，避免误恢复第二客户库或员工登录。保留历史恢复来源，不删除历史分支。
6. **下游任务授权。** 0038 forward candidate 的 TASK_STATUS 曾把普通 SPECIALIST / COORDINATOR 的 writer 权限当成管理权限。本轮仅将任务范围例外限于当前 PROJECT_MANAGER / PROJECT_OWNER；普通员工仅推进本人 CLIENT 任务，不能改他人任务、STAFF 任务或取消。真实 API/SQL 回归验证拒绝审计增长且任务、revision、业务事件均不变；fixture 通过合法初始角色种子覆盖两个非管理角色和两个管理角色，未改任何正式迁移。
7. **当前 main 的候选兼容。** main 新增的五个既有提交含 #125 的 Family Learning 工作流步骤；旧 #74 检出树没有对应测试模块。本轮将当前 main 的既有内容同步进候选分支、验证组合树，未更新 main ref，未跳过该测试。法律链接显式关闭预取，继续满足 Health 演示表单不自动发起网络请求的原有断言。

CI 的依赖审计曾在本轮初始提交检出 ws / cross-spawn 风险，修复过程、具体版本、audit 结果及其对最终 SHA 的绑定见发布门禁与 JSON；没有关闭审计或用旧绿灯代替新检查。

## 5. 历史重复实现的解释与处置

**旧 Masters #9/#25/#26/#27：不是已吸收。** #9 最新 head 是 `c03af7ceeee508d75ac5cd4c9d01b780b1e6ca83`。#15/#24 已合入 #9，2/2 与 3/3 文件相同，但不等于进入 #74。#25/#26/#27 实际为 open non-Draft，与正文“Draft”不符。本轮不改其状态。

#26 的独立 one-time-code/session/mastersStaff、首位 Founder bootstrap 和跨组织未绑定的列表访问不能迁回。#9 独有的七类材料、解析冲突确认、顾问复核/Founder 发布报告、PDF/XLSX、WeChat 真机流程等保留为待处置产品资产；当前 CRM 队列没有被写成这些能力的等效替代。每个文件的保留目标、缺项原因、责任岗位、关闭条件和恢复 repo/ref/SHA 均在 CSV。

**#59 是下游 Service Project。** 在初始 #74 中 46 个源 blob 相同、14 个演进、0 缺失，14 项已逐条读 diff；D1 身份被 Canonical verifier/audit 替换，部分旧桥接单元断言改变，现有 P1 安全回归仍需按最终 SHA 验证。#62 的私有部署包后来被 #64 精确回退，#65 再整合授权/撤权/审计修复。#62 是祖先也不意味着包仍在；不恢复已回退的 ops/service-project-staging 或 0040 候选。

**#76/#77 与 Wealth mock。** #76 是默认关闭的 Corporate 预览和 PLAN_ONLY 生命周期规划器，未接业务持久化；#77 是 Core 工作区授权候选，需同唯一身份权威协调。Wealth MockCRMAdapter 仅被测试引用，是内存 fixture，不作为客户数据权威。已有 #68/#88 代码退役删除保留，Canonical-only 检查通过；不能据此认定远端旧服务已物理停用。

## 6. Meta 实际接驳情况

可读的 Meta #6@`21855ce8f19a4e5594c986f4e5d70571ce2fe8ab` 是 V70 补丁和文档载体。`app/world-ui/enterprise.tsx` 的 CorporateSummary 仍显示“待接入”，没有 CRM fetch、业务写入、私有工作台跳转或 Core 会话交换。#51 是默认关闭、GET-only 的旧投影适配补丁；Meta #4/#5 不在 #6 祖先链，不能把同名 UI 当作已吸收。

现查 Meta 保存版本 V70 源为 `67be784e8a50a57c85f350ef1fca52592fdcab5d`；Sites 源获取接口返回本 Work 会话凭据交付 403，完整运行源码尚不可读。已审 Git 候选未发现第二套 CRM 存储/CRUD 引擎，但不能认证不可读线上源没有重复逻辑。观澜台浏览器草稿也不是 Canonical 经营事实；不得把本地记录或示例统计用于真实决策。

私人运行回执必须绑定本轮结果 SHA。已读取两条受限记录的正常评论及四份附件（HTTP 200）：历史 Meta→#74 私有同源入口已有 PASS；构建来源明确只绑定旧 `aabf55a200c53d36b4928eef3f933c0f2273849d`，不能证明本轮版本已运行。Jimson 本人 OPS 登录已有 PASS，业务入口仍正确拒绝；此前合成 Dispatcher/Adviser 会话和临时授权已清理，具名业务角色仍未验收。当前缺口是既有 Core STAFF 回调、会话读取/撤回及组织/业务角色映射，不把个人 SSH 公钥收集继续列为主阻塞。既有 #115 回执保留，不要求无理由重复旧场景；JSON `private_runtime` 只含脱敏结论和附件摘要，不复制凭据、私有端口或会话值。

## 7. 五类状态与验收结论

| 状态 | 本任务中的严格含义 | 当前结论 |
| --- | --- | --- |
| SOURCE_ABSORBED | 指定源码/需求已有明确目标，含后续删除/回退/语义覆盖检查 | #102/#116 成立；#113 为更强语义替代；#119 在 #122 且纯 CRM 测试在 #74；Masters/整 #114 等仍不完整 |
| FUNCTIONAL_VERIFIED | 有明确环境、版本、角色和场景的运行证据 | 本地和 CI 合成范围见发布门禁；真实员工/跨系统范围仍未完成 |
| SAFE_TO_CLOSE | 独有资产有归属、剩余门槛有人承接、恢复来源可用且具关闭批准 | 所有当前 open 历史 PR 保持 KEEP/HOLD；本轮关闭 0 |
| RELEASE_READY | 精确 SHA 检查、真实身份、部署/备份/回滚、产品及 Founder 最终批准齐备 | **NO / HOLD** |
| PHYSICALLY_RETIRED | 对具体服务/库有消费者、数据、恢复和批准关停回执 | **未执行；旧运行状态 UNVERIFIED** |

本轮最终自动化记录状态：`EXACT_HEAD_SYNTHETIC_CI_PASS`。详细 PASS/FAIL/BLOCKED/NOT RUN 与恢复边界见 [CRM_RELEASE_GATE.md](CRM_RELEASE_GATE.md)。不存在未分类的已审 CRM 候选；未读运行源码、未实测身份和未处置的历史产品能力仍明确登记，不能被表述为全系统已经统一上线。

## 8. Founder 审阅包与保全

- [CRM_ABSORPTION_MATRIX.csv](CRM_ABSORPTION_MATRIX.csv)：1615 条逐路径映射，含源/目标 blob、差异原因、责任岗位、关闭条件和不可变恢复链接。
- [CRM_SOURCE_DIFF_EVIDENCE.json](CRM_SOURCE_DIFF_EVIDENCE.json)：固定 refs、Git 图、完整差异、正式迁移清单、源码/测试/运行证据及限制。
- [CRM_RETIREMENT_REGISTER.csv](CRM_RETIREMENT_REGISTER.csv)：29 个相关 PR 的独立五类状态，保留历史关闭事实但不执行新的关闭。
- [CRM_RELEASE_GATE.md](CRM_RELEASE_GATE.md)：最终验收所缺的具体输入和允许的下一步。

本轮只更新现有候选和既有 #126；新建审计 PR 0、main 合并 0、生产部署 0、正式迁移修改 0、数据库删除 0、服务关停 0、历史分支删除 0。可通过保留的输入 SHA 和本轮独立候选提交作评审回退；代码回退不自动回滚任何运行数据库。
