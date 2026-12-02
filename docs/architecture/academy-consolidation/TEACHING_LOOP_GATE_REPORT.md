# 启明堂 × ASKWISE 教学试点验收

Draft PR [#125](https://github.com/yvettfang-netizen/phoenix/pull/125) · `RELEASE HOLD`

2026-12-01 最终回归修复从 `6f651737f0c612b2b5118d5bcb2643714aefeb29` 开始。功能候选 `64790927138946787cea28db39a6152f7f6f979f` 的全列 GitHub CI 已通过，包括本节所列教学 PG16/17 工作流。后续若仅修改文档，文档更新 HEAD 的完整 CI 仍需重新确认；不得将前一 HEAD 的检查结果虚报为后一 HEAD 的 PASS。

本报告适用于现有整合分支的教学增量。基线 `4bdf471956af43696fd9ef53e3c08c9dcacfed0d` 的 32 项 GitHub 检查是历史证据。教学增量的 SHA、各项结果和截图以 [当前 PR 检查](https://github.com/yvettfang-netizen/phoenix/pull/125/checks) 的同一提交记录为准。

## 合成试点

Sophia 和 Coco 是测试角色。Year 8 Admissions Preparation 每周 4 节 90 分钟课堂，独立练习 30 分钟，评估目标日为 2027-01-11。试点文件包含原创英语阅读、口语、写作、数学比例与单位，以及四类推理练习。推理练习只产生完成记录和教师观察，不出具官方 CAT4 标准分。

本轮实际受验链路为：教师设置时段和排课 → 同一名册内的学生查看日历和取得会议链接 → 教师保存并审核题目版本、按名册发布 → 学生读取题面、独立提交 → ASKWISE 按已审核的比例与单位规则生成明确标记的建议 → 教师保存和发布正式反馈 → 家序向获授权的监护人返回已发布摘要。覆盖独立的数据库连接角色、跨学生拒绝、版本冲突、重复提交回放、撤权和不返回原始答案或内部建议。合成会话由测试工具提供，数据库查询、授权函数、HTTP 处理和数据落盘实际执行。

腾讯会议链接按已限制的 HTTPS 域名接收。本轮所用链接属于合成场景。入课授权测试验证链接发放与时间窗口，实际腾讯会议接通和在线出勤待独立验收。

## 浏览器与恢复验收

教师从授权名册选择一对一班级及学生，并经网站请求处理器创建 90 分钟课堂。学生从本人的课表打开入课授权，测试核对返回网址，保留实际会议为独立验收。浏览器另以合成账号发布原创数值题、提交作答、生成 ASKWISE 建议、发布人工反馈，并从监护人界面读取已发布摘要。恢复断言覆盖浏览器写入的作答及发布记录。

该原创题故意以错误单位提交。教师在工作区看到复练建议，监护人只看到教师已发布的摘要。两种工作区均有桌面及移动截图，移动端断言以 390 像素视口检查横向溢出。

学生刷新后从 Canonical 读取自己作业的最新作答引用。打开重试时，前端随作答发送此前记录的引用。服务端在同一作业锁内校验该引用与当前记录，对重复发送的同一请求返回原作答，对来自旧页面的新请求返回冲突。学生列表只返回自己的最新作答引用，作答正文仍由原授权边界保护。

本地作答恢复验证以 #125 的功能树 `043bfbf88b31a04079ccf23f778c732beeee085e` 为基线。PG16.16 和 PG17.12 均执行并通过 `verify-online-teaching.mjs` 与 `academic-studio-assignments/verify-native.mjs`。PG17 同时执行浏览器刷新和恢复测试。网站 TypeScript 与改动组件的 ESLint 均通过。本地作答恢复补丁的结果与已合入 #125 的 GitHub 检查分别记录。

作答修复随后应用到主分支基线 `51eccfdf5d19c2d75204b97f280c3a50f921726e`，并按该基线锁文件重新安装依赖。PG16.16 和 PG17.12 的教学流程、作业授权、Package A 身份与撤权回归，以及归档恢复在本地审核分支通过，PG17 重新生成五张浏览器截图。网站 TypeScript、改动组件的 ESLint 和 `vinext build` 通过。受控身份及腾讯会议验收仍待外部环境。

同一审核分支通过家序、家序学习、服务摘要和 Identity Journey 的 50 项定向测试。家序学习栏浏览器用例验证了双语名称、手机端学生本人视图、教师已发布摘要、未登录和无授权拒绝、服务恢复与撤权后下一次请求清空数据。该浏览器测试使用合成会话。

Windows 的完整家序页面复跑停在 Workers 启动。仓库锁定的 `workerd 2026-11-01` 在 Vite Dev 与仅返回 HTTP 204 的独立 Miniflare Worker 中都因 `0xc0000005` 退出。独立 Worker 未加载项目业务代码、账号或数据库。当前候选的完整页面需在可运行 Workers 的隔离环境重验。#125 合并前的全量 CI 对应 `043bfbf88b31a04079ccf23f778c732beeee085e`。

该流程访问真实的 HTTP 请求处理、Core 访问上下文和隔离 Canonical 数据。合成会话签发由测试夹具提供。缺少或过期的会话经网站请求处理器拒绝。真实受控 Core 登录、Identity Journey 持久化和腾讯会议仍是合并门禁。

## Gate 与负责人

| Gate | 当前候选证据 | 未通过事项和负责人 |
| --- | --- | --- |
| A 身份与权限 | Package A 在隔离 PG16/17 验证角色作用域、实时撤权及连接池清理。网站接回时间线、通知、资料和委托的现有 handlers，保留私有 Provider 门控。 | BLOCKED。Core 身份负责人需接入受控登录、会话签发和撤销。Family OS 负责人需执行同一版本全量页面回归。Identity Journey 负责人需接入时间线数据、提醒调度与投递回执、委托持久化。 |
| B 排课 | 延用 B0 的冲突约束。新增教师可用时间、90 分钟一对一线上排课、师生日历、入课、改期、取消和出勤。PG16 与 PG17 分别执行验收。 | BLOCKED。Academic Studio 负责人需在受控环境验证腾讯会议真实可达性、师生实会和出勤。 |
| C 作业 | Canonical 保存版本、分派、原作答、提示、独立重试、ASKWISE 建议、正式评阅和发布事件。历史题型继续使用 Hint 0–5。冷恢复核对首轮及重试，HTTP 测试验证已授权的两名学生相互隔离。教师可从授权名册选人，并从待反馈队列读取每份作业的最新提交。家序依据实时监护授权返回正式摘要。 | BLOCKED。ASKWISE 负责人需用批准的身份 Provider 执行教师端与学生端 UAT。数值题使用审核过的规则，其余新增题型由教师复核。没有 LLM 语义批改证据。 |
| D Coco Year 8 | 合成比例题从排课接口贯通到家长摘要。浏览器证据使用真实页面组件和隔离 Canonical 数据。 | BLOCKED。教学负责人需在真实 Core 非生产会话下执行整节课并观察学习表现。其它训练方向当前是原创练习样例。 |
| E 安全与回滚 | 在拥有的 loopback 集群练习冷备、将应用切回前置副本、恢复带新增学生作答、教师发布及建议记录的候选副本。正式迁移账本全程 37。 | BLOCKED。数据库负责人需确认经批准环境中的备份权限、独立保全、切回演练和恢复目标。变更窗口、记录前移和恢复审批由 Founder 决定。 |

## 验证入口

- Node `24.19.0`。隔离 PG `16.16` 和 `17.12`。
- Academy 组合、HTTP 和冷恢复：`node database/canonical/verification/academic-studio/verify-online-teaching.mjs 16`，再以 `17` 执行。设置 `ACADEMY_NATIVE_PG_BIN` 为匹配的 PostgreSQL 二进制目录。脚本自行创建 loopback 集群，不接受已有数据目录。
- Core 授权：`node database/canonical/verification/academic-studio/package-a-authorization.mjs 16`，再以 `17` 执行。
- ASKWISE 工程：`npm test`、`npm run typecheck`。网站：`npm run typecheck`、`npm run lint`、`npm run build`；Family Learning、授权和 Identity 定向回归见现有测试路径。
- PostgreSQL、教学 HTTP 和浏览器截图归档见 GitHub 检查 **Academy online teaching pilot**。浏览器的绑定是合成环境，截图保留此证据范围。
- 教师工作区从 `GET /api/academy/teacher/workspace` 读取最多 100 条授权名册及最多 100 条待反馈作答。作答正文须经单独的授权详情请求取得。接口排除无授课关系和已撤权的班级，拒绝学生和家长请求。当前试点按上限展示，后续扩大名册前需验证分页需求。
- 精确功能 HEAD `64790927138946787cea28db39a6152f7f6f979f` 上，`Academy online teaching pilot` PG16/17、Family Service P1 PG16/17、Canonical 0037 家序浏览器回归、网站 Build/回归、Education、Health 等全部检查均为 SUCCESS。Client C 测试在其授权项目上准备了待办节点，验证 Assistant 只读取授权内容并拒绝其他家庭项目。P1 页面截图及逐版本工件见 [Family Service P1 run](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484942053)；V3 家序与 Canonical 0036/0037 回归见 [scoped read audit](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484941933)；教学界面截图见 [Academy teaching pilot](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484941590)。此处均是隔离合成环境的证据，不是实际 Core/Provider 接线验收。

本轮候选预期由同一 PG16/17 job 分别运行 `academic-studio-online/acceptance.mjs <16|17>`、`academic-studio-assignments/verify-native.mjs <16|17>`、HTTP 与冷恢复测试。PR 更新后检查项未完成前，这些只表示工作流配置，不表示测试已通过。

本机（2026-12-01，修复候选工作树）已执行：网站 `npm run typecheck` PASS；直接调用本地 ESLint CLI PASS（0 errors、2 warnings）；直接调用 `vinext.cmd build` PASS。`npm run lint/build` 的 bash wrapper 在此 Windows sandbox 因 Git Bash `NtCreateDirectoryObject` 权限错误无法启动，故以同一项目 ESLint/Vinext CLI 直接验证；此结果不能替代 Linux CI。五个相关 `.mjs` 均通过 `node --check`，`git diff --check` PASS。PR #125 最新修复 SHA 的 GitHub CI 与浏览器截图待该 SHA 生成后核验。

精确 Head `347a853b2cb4dd5c218d23514a835040a68f4943` 首轮 PG16/17 HTTP 流程失败在排课初始化：为加强双学生隔离而把两个 enrolment 放进同一 1:1 线上教学班，导致排课 API 正确返回冲突。夹具已调整为两名学生各自在独立班级，之后再验证彼此不能读取或提交对方作业；线上排课班级仍只有原单名学生。修订后将再次推送同一 PR 并重新检查完整 CI。

精确 Head `6c3ec8c2043dc3710eee6a59f05dabff23d41e49` 的 PG16/17 流程在第二学生作业发布时正确拒绝了缺少教师授权的家庭（403）。最新 Head `37e5fb3fc4a425a4b9d23aaf816316cac381acb2` 改为分别为第二家庭建立监护关系和教师名册，并为第二学生提供独立授权；PG16/17 教学工作流现已通过。该结果仍是隔离合成验证，不代表已接通真实 Core/Provider。

该最新 Head 的全站检查还暴露三条已失配的 Family OS V3 断言：服务区域容器、旧 `fc-priority` 类名，以及把证件节点断言放在默认总览首屏。候选将把这些断言改为对应的 V3 七入口导航、Identity 子页入口及安全的未接通状态，并由浏览器检查六个身份子页。最新 Head 全量 CI 尚未完成，不把局部通过视为候选整体 PASS。

网站工作区使用现有开发环境门控 `FAMILY_P1_ENABLED`、`ACADEMY_PILOT_ENABLED` 和 `CANONICAL_CUSTOMER_AUTH_ENABLED`。受控验收环境应为同源 loopback 设置 `CUSTOMER_AUTH_ORIGIN`，由 Core 身份负责人提供 `CANONICAL_CUSTOMER_AUTH_PROVIDER`。应用负责人再绑定 `ACADEMY_PILOT_PROVIDER` 和 `FAMILY_LEARNING_PROVIDER`，每次请求依据当前 Core 会话重新解析 Principal。Identity Journey 的时间线、通知和委托另有按用途隔离的 Provider。当前页面仅在这些条件通过时开放。

## 备份、保全与降级

验收使用两份不同阶段的副本。带新增记录的候选数据库先停止写入并生成冷备，恢复到独立位置校验作答、提示、建议和发布记录。随后用试点前的副本演练应用回退，再恢复带记录的候选副本并核对记录仍然存在。正式迁移账本在两种副本中均保持原指纹。

隔离演练将冷备打包为 `tar.gz` 并解包到新的数据目录，使用同一 PostgreSQL 大版本启动。恢复前后比较作业分派、原始作答、提示、建议、正式评语和发布记录的内容 SHA-256，并确认 Canonical 临时会话上下文为空。该物理归档供同版本恢复，跨大版本迁移仍需独立演练。归档由隔离脚本生成，保存在工作树忽略目录。

需要在受控环境回滚时，先停止试点写入和入课凭据发放，再保全包含全部新增记录的一致副本。旧版本从批准的前置副本恢复，试点页面保持关闭。候选副本按现有数据访问规则保管。恢复试点前，先在隔离环境演练可审计的增量迁移；不得把恢复的旧副本与带新增记录的候选副本混写。此验收仅适用于隔离冷恢复，正式环境的前移脚本、保留期限、RPO/RTO 和停写窗口仍待批准。

作答恢复版本的前端、API 和未编号 SQL 候选需按同一版本验收。回退时保持作业写入关闭，保留回退前已接受的作答。从候选副本前移时，按现有作业、题库版本、作答和发布主键逐项核对；目标环境确认一致后再恢复写入。

## 旧 PR

保留现有 [退役建议](PR_CLOSURE_RECOMMENDATIONS.md)。#89、#91 和 #93 仅在 #125 的单一替代实现完成全部相应门禁后提交 Founder 决定。#106、#111、#120、#122 仍需组合功能与权限证明。本轮可执行关闭清单为空。
