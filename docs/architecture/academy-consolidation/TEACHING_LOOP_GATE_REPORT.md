# 启明堂 × ASKWISE 教学试点验收

Draft PR [#125](https://github.com/yvettfang-netizen/phoenix/pull/125) · `RELEASE HOLD`

2026-12-01 最终回归修复从 `6f651737f0c612b2b5118d5bcb2643714aefeb29` 开始。功能候选 `64790927138946787cea28db39a6152f7f6f979f` 的全列 GitHub CI 已通过，包括本节所列教学 PG16/17 工作流。后续若仅修改文档，文档更新 HEAD 的完整 CI 仍需重新确认；不得将前一 HEAD 的检查结果虚报为后一 HEAD 的 PASS。

本报告适用于现有整合分支的教学增量。基线 `4bdf471956af43696fd9ef53e3c08c9dcacfed0d` 的 32 项 GitHub 检查是历史证据。教学增量的 SHA、各项结果和截图以 [当前 PR 检查](https://github.com/yvettfang-netizen/phoenix/pull/125/checks) 的同一提交记录为准。

## 合成试点

教师和学生均使用通用合成角色。Year 8 Admissions Preparation 每周 4 节 90 分钟课堂，独立练习 30 分钟，评估目标日为 2027-01-11。试点文件包含原创英语阅读、口语、写作、数学比例与单位，以及四类推理练习。推理练习只产生完成记录和教师观察，不出具官方 CAT4 标准分。

本轮实际受验链路为：教师设置时段和排课 → 同一名册内的学生查看日历和取得会议链接 → 教师保存并审核题目版本、按名册发布 → 学生读取题面、独立提交 → ASKWISE 按已审核的比例与单位规则生成明确标记的建议 → 教师保存和发布正式反馈 → 家序向获授权的监护人返回已发布摘要。覆盖独立的数据库连接角色、跨学生拒绝、版本冲突、重复提交回放、撤权和不返回原始答案或内部建议。合成会话由测试工具提供，数据库查询、授权函数、HTTP 处理和数据落盘实际执行。

腾讯会议链接按已限制的 HTTPS 域名接收。本轮所用链接属于合成场景。入课授权测试验证链接发放与时间窗口，实际腾讯会议接通和在线出勤待独立验收。

## 浏览器与恢复验收

教师从授权名册选择一对一班级及学生，并经网站请求处理器创建 90 分钟课堂。学生从本人的课表打开入课授权，测试核对返回网址，保留实际会议为独立验收。浏览器另以合成账号发布原创数值题、提交作答、生成 ASKWISE 建议、发布人工反馈，并从监护人界面读取已发布摘要。恢复断言覆盖浏览器写入的作答及发布记录。

该原创题故意以错误单位提交。教师在工作区看到复练建议，监护人只看到教师已发布的摘要。两种工作区均有桌面及移动截图，移动端断言以 390 像素视口检查横向溢出。

学生刷新后从 Canonical 读取自己作业的最新作答引用。打开重试时，前端随文本、录音或图片作答发送此前记录的引用。服务端在同一作业锁内校验该引用与当前记录，对重复发送的同一请求返回原作答，对来自旧页面的新请求返回冲突。学生列表只返回自己的最新作答引用，作答正文仍由原授权边界保护。

Year 8 扩展验收沿用现有合成阅读、写作、言语、数量、非言语和空间推理题。通过 Canonical 验证教师分派、完整题面、线上作答、幂等重放、教师正式反馈、家序投影、撤权及冷恢复。阅读、写作和图形推理另在 Chrome 390 像素视口验证提交及刷新恢复。推理练习采用教师观察，未产生标准分。Academy 教学工作流覆盖工作区组件、模板、页面以及家序学习界面的改动。

本地作答恢复验证以 #125 的功能树 `043bfbf88b31a04079ccf23f778c732beeee085e` 为基线。PG16.16 和 PG17.12 均执行并通过 `verify-online-teaching.mjs` 与 `academic-studio-assignments/verify-native.mjs`。PG17 同时执行浏览器刷新和恢复测试。网站 TypeScript 与改动组件的 ESLint 均通过。本地作答恢复补丁的结果与已合入 #125 的 GitHub 检查分别记录。

作答修复随后应用到主分支基线 `51eccfdf5d19c2d75204b97f280c3a50f921726e`，并按该基线锁文件重新安装依赖。PG16.16 和 PG17.12 的教学流程、作业授权、Package A 身份与撤权回归，以及归档恢复在本地审核分支通过，PG17 重新生成五张浏览器截图。网站 TypeScript、改动组件的 ESLint 和 `vinext build` 通过。受控身份及腾讯会议验收仍待外部环境。

同一审核分支通过家序、家序学习、服务摘要和 Identity Journey 的 50 项定向测试。家序学习栏浏览器用例验证了双语名称、手机端学生本人视图、教师已发布摘要、未登录和无授权拒绝、服务恢复与撤权后下一次请求清空数据。该浏览器测试使用合成会话。

Windows 的完整家序页面复跑停在 Workers 启动。仓库锁定的 `workerd 2026-11-01` 在 Vite Dev 与仅返回 HTTP 204 的独立 Miniflare Worker 中都因 `0xc0000005` 退出。独立 Worker 未加载项目业务代码、账号或数据库。当前候选的完整页面需在可运行 Workers 的隔离环境重验。#125 合并前的全量 CI 对应 `043bfbf88b31a04079ccf23f778c732beeee085e`。

原生 PostgreSQL 可直接运行家序读取审计和 Broker HTTP 回归。安装现有服务端依赖并完成构建后，将 `FAMILY_NATIVE_PG_BIN` 指向本机匹配的 PostgreSQL 二进制目录，再运行 `node database/canonical/verification/v0037/native-read-audit.mjs 16` 或 `17`。验证沿用 Hosted 的 0037 测试数据和断言，覆盖独立登入权限、审计记录、双家庭隔离、响应前撤权以及冷恢复后再次认证。原有 Hosted 的容器、完整 Worker 和浏览器门禁继续执行既有工作流。

Family Service P1 的既有接口与浏览器套件支持本机回归。设置 `P1_NATIVE_PG_BIN` 指向对应 PostgreSQL 二进制目录，从仓库根目录用 `node --import ./website/phoenix-nova-website-v5/tests/register-typescript.mjs` 运行 `database/canonical/verification/p1/acceptance.mjs` 或 `browser.mjs`，并传入 `16` 或 `17`。后者沿用锁定的 `PLAYWRIGHT_MODULE`，可通过 `P1_CHROMIUM` 指定已安装的 Chrome。原生入口创建新合成集群，报告标记数据库后端。默认 Hosted 容器入口保持原有流程。

该流程访问真实的 HTTP 请求处理、Core 访问上下文和隔离 Canonical 数据。合成会话签发由测试夹具提供。缺少或过期的会话经网站请求处理器拒绝。真实受控 Core 登录、Identity Journey 持久化和腾讯会议仍是合并门禁。

## Gate 与负责人

| Gate | 当前候选证据 | 未通过事项和负责人 |
| --- | --- | --- |
| A 身份与权限 | Package A 在隔离 PG16/17 验证角色作用域、实时撤权及连接池清理。网站接回时间线、通知、资料和委托的现有 handlers，保留私有 Provider 门控。 | BLOCKED。Core 身份负责人需接入受控登录、会话签发和撤销。Family OS 负责人需执行同一版本全量页面回归。Identity Journey 负责人需接入时间线数据、提醒调度与投递回执、委托持久化。 |
| B 排课 | 延用 B0 的冲突约束。新增教师可用时间、90 分钟一对一线上排课、师生日历、入课、改期、取消和出勤。PG16 与 PG17 分别执行验收。 | BLOCKED。Academic Studio 负责人需在受控环境验证腾讯会议真实可达性、师生实会和出勤。 |
| C 作业 | Canonical 保存版本、分派、原作答、提示、独立重试、ASKWISE 建议、正式评阅和发布事件。历史题型继续使用 Hint 0–5。冷恢复核对首轮及重试，HTTP 测试验证已授权的两名学生相互隔离。教师可从授权名册选人，并从待反馈队列读取每份作业的最新提交。家序依据实时监护授权返回正式摘要。 | BLOCKED。ASKWISE 负责人需用批准的身份 Provider 执行教师端与学生端 UAT。数值题使用审核过的规则，其余新增题型由教师复核。没有 LLM 语义批改证据。 |
| D Year 8 教学 | 合成比例题从排课接口贯通到家长摘要。Lesson 09 复用 60 分钟课堂与 30 分钟课后模板。Year 8 的阅读、写作及四种原创推理样题通过同一分派、作答和审核链。 | BLOCKED。教学负责人需在真实 Core 非生产会话下执行整节课并观察学习表现。 |
| E 安全与回滚 | 在拥有的 loopback 集群练习冷备、将应用切回前置副本、恢复带新增学生作答、教师发布及建议记录的候选副本。正式迁移账本全程 37。 | BLOCKED。数据库负责人需确认经批准环境中的备份权限、独立保全、切回演练和恢复目标。变更窗口、记录前移和恢复审批由 Founder 决定。 |

## 验证入口

- Node `24.19.0`。隔离 PG `16.16` 和 `17.12`。
- Academy 组合、HTTP 和冷恢复：`node database/canonical/verification/academic-studio/verify-online-teaching.mjs 16`，再以 `17` 执行。设置 `ACADEMY_NATIVE_PG_BIN` 为匹配的 PostgreSQL 二进制目录。可用 `ACADEMY_NATIVE_PG_SCRATCH` 指定存放测试集群及备份的绝对父目录。脚本在其中创建新的 loopback 集群。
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

### Lesson 09 教师教案接驳

私有开发宿主可在启动时调用 `database/canonical/forward-candidates/academic-studio/runtime/academy-teaching-bindings.mjs` 的 `createPrivateAcademyTeachingBindings`。参数包括 `mode: 'development'`、与 Core 会话配置相同的 loopback `origin`、现有 Core `auth`、`appPool`、`binderPool`、`resolveBoundSession`、`resolveLesson09TeacherGuide` 和 `mediaStore`。Core 解析器用已验明的客户和会话引用解析当前授权身份。媒体存储须提供 `get`、`put` 和 `discard`。可另传 `suggestFeedback` 启用 ASKWISE 教学建议。

启动时通过两条连接读取 PostgreSQL 系统目录，核验应用和票据签发使用独立的低权限角色，以及连接同一 Canonical 数据库。检查覆盖已启用路由直接依赖的函数及执行权限，包括排课、出勤、作业、媒体、报告与家序。缺失函数或执行权限时，启动错误 `ACADEMY_RUNTIME_CANONICAL_FEATURES_MISSING` 的 `cause.app` 和 `cause.binder` 列出受影响的函数签名。仅在配置 ASKWISE 建议绑定时，应用连接才需具备建议和提示函数权限。初始化会拒绝具备票据签发与应用业务交叉权限、可直读作答表或拥有额外角色的连接。此检查只读系统目录。宿主将返回的服务端绑定交给现有 Academy 和 Family Learning 请求处理器。两个路由继续校验运行环境、当前会话及每次请求权限。绑定值含服务器函数与连接池，须由宿主在进程内配置。

Jimson 需在获批的私有开发宿主接入 Core 会话、Canonical 连接、批准的教案与对象存储，然后复跑教师、学生和监护人的访问及撤权检查。打开家序页面进行验收时，宿主还需提供其现有桥接设置 `SERVICE_WORKBENCH_ENABLED=true` 和 `CUSTOMER_CANONICAL_BRIDGE_ENABLED=true`，并确保 `FAMILY_P1_UI_REVIEW` 未开启。ASKWISE 未配置时，建议接口返回 `ASKWISE_FEEDBACK_UNAVAILABLE`，已授权的教学工作区和已发布的家序摘要仍可读取。

合成验收关闭 ASKWISE 建议绑定后，通过原有 HTTP 接口创建课次、登记出勤、提交并审核发布课后卡，再检查家序在同一课次上显示出勤和已发布摘要。出勤时点由一次性数据库夹具推进，教师和审核员仍通过 Canonical 权限检查。排课 API 省略课时按 60 分钟创建，显式 90 分钟仍可使用。

在受控环境下，Jimson 将审核过的脱敏教案加载到服务端私有绑定。现有 Academy Provider 支持 `resolveLesson09TeacherGuide({classId,courseVersionId})`，以 Canonical 授权名册确认的班级和课程版本读取指定教案。解析器仅收班级和课程版本。读取前后都验证当前名册授权，并在响应前重新检查 Core 会话。无绑定、材料格式错误或读取失败时返回教案不可用。原 `lesson09TeacherGuide` 参数仍支持为整个隔离 Provider 提供单份教案。

教案格式为 `title`、`lessonMinutes: 60`、`homeworkMinutes: 30` 和 `sections: [{heading, body}]`。教师 API 仅返回这组显示字段。受控部署可从已审核的私有制品预载内容，学生模板、Git 和浏览器公开构建只使用各自的数据。`verify-online-teaching.mjs` 可通过 `ACADEMY_LESSON09_GUIDE_FILE` 读取本机脱敏制品做隔离验收。Hosted 与无参数的合成运行使用测试文本。只应共享不含私有教师制品的截图。

联调时用合成教师与名册核对四个结果：获授权教师能读取教案，学生及家长访问同一地址返回 403，撤销授课授权后原会话返回 403，缺少私有绑定时获授权教师收到 503。生产变更继续遵循 RELEASE HOLD。

### Lesson 09 今日课程与分段练习

学生工作区从已有的授权课表读取课程名称和时间，按课次所在时区显示今日课程。课表仍通过现有 Core 会话、名册及授课授权筛选。会议链接只在学生选择课次并通过既有入课核验后提供。

选择已有 Lesson 09 模板时，教师可随题目版本保存面向学生的学习目标和分段练习。课堂练习共 60 分钟，课后练习共 30 分钟。分段正文取自该版本已公开的完整练习单。学生可逐段查看或切回完整练习单，切换模式时保留当前页面的作答。教学步骤和时间属于页面指引，出勤和学习完成沿用现有记录流程。教师编辑题干并另存版本时，新版本默认使用完整练习单，原分段归属其对应的发布版本。没有分段计划的题目使用完整练习单。

### Lesson 09 学生正式反馈

隔离 Canonical 先安装 `askwise-student-feedback.sql`，再启用 Academy Provider 的 `withStudentFeedback`。学生选择自己的已发布作业后，页面显示该作业最近 20 份已有正式反馈的作答。作业权限由现有 Canonical 读取函数按当前个人会话与名册核对，教师保存的草稿要在正式发布后才出现。切回时先关闭 Provider 选项，再移除只读函数。原作答、评阅和发布记录保留。

### Lesson 09 错因与错题复习

在隔离 Canonical 使用带错因字段的 Academy 候选和学生反馈投影，启用 `withStudentFeedback` 与 `withMistakeReview`。教师可为错误或需订正的作答填写学生可见的错因。保存仍为评阅草稿，学生只在正式发布后看到该字段。家序继续使用已发布反馈摘要。

学生从自己的复习列表打开原题版本，沿用既有答题和提交路径。列表最多显示 20 条。已提交的新答案仍待教师确认，教师正式发布正确结果后，该题才离开复习列表。对较早作答补发评语时，列表仍以最新已正式评阅的作答为准。

候选回切时关闭 `withMistakeReview`。需要移除学生反馈读取函数时，也关闭 `withStudentFeedback`，再执行其候选回滚脚本。正式评阅和错因存于现有不可变评阅记录，读取回滚保留这些记录。覆盖已有隔离安装的增量前移仍须在其保全副本上验证。

### Lesson 09 受控录音与图片提交

在隔离 Canonical 安装 `askwise-attempt-media.sql`，并为现有 Academy Provider 绑定私有 `mediaStore`（`put`、`get`、`discard`）。录音须由学生主动开启麦克风、停止录制并确认提交。支持不超过 60 秒的单声道 PCM WAV 和不超过 8 MiB 的 PNG/JPEG。现有作答记录保存媒体类型、大小和校验值，原始文件保存在私有存储。只有当前获授权的学生或教师可取回文件。家长仍通过授权摘要读取正式反馈。

隔离验证可使用私有目录适配器。真实环境由 Jimson 接入获准的对象存储，并验证文件加密、保存期限、备份恢复和撤权。回退时先取消 Provider 绑定，再移除候选函数。包含媒体引用和对应私有文件的备份应一并保全。

### 家序课程、出勤和阶段进度

在隔离 Canonical 安装 `askwise-guardian-operations.sql`，再为现有 Family Learning Provider 启用 `withGuardianOperations`。家序沿用 `GET /api/family-learning`。服务端按当前监护关系、学习授权和在班关系读取课程，家长无需提供学生或课程 ID。

课程记录显示入班后的最近 20 节课及最新有效的出勤更正。作业统计按分派计算，已反馈作业同时计入已提交和已分派。公开反馈采用最新正式发布的评阅，课后卡和阶段报告沿用 Canonical 的发布权限。课表只返回起止时间、课程状态、出勤状态和获准发布的课后摘要。

回退时先取消 Provider 选项，再移除候选读取函数。权限、排课、出勤、评阅和发布记录仍由现有 Canonical 表保管。

### 教学记录与阶段报告的写入

在隔离 Canonical 安装 `learning-report-workspace.sql`，再启用 Academy Provider 的 `withLearningReports`。授权教师从教师工作区选课程及学生，保存课后卡或阶段报告草稿，再提交审核。课后卡可选本班已完成且在学生入班之后的课次。阶段报告按课程和阶段名称保存。

审核人须同时持有当前 `ACADEMY_ADMIN` 或 `ACADEMY_FOUNDER` 权限，以及针对该学生且授予该审核人的有效学习授权。审核人从同一工作区发布或撤回。每次写入沿用现有 Canonical 状态迁移。家序通过既有发布读取路径显示审核后的内容。回切时关闭 Provider 选项并执行候选回滚脚本，保留教学记录及发布证据。

## 备份、保全与降级

验收使用两份不同阶段的副本。带新增记录的候选数据库先停止写入并生成冷备，恢复到独立位置校验作答、提示、建议和发布记录。随后用试点前的副本演练应用回退，再恢复带记录的候选副本并核对记录仍然存在。正式迁移账本在两种副本中均保持原指纹。

隔离演练将冷备打包为 `tar.gz` 并解包到新的数据目录，使用同一 PostgreSQL 大版本启动。恢复前后比较作业分派、原始作答、提示、建议、正式评语和发布记录的内容 SHA-256，并确认 Canonical 临时会话上下文为空。该物理归档供同版本恢复，跨大版本迁移仍需独立演练。归档由隔离脚本生成，保存在工作树忽略目录。

教学冷备将 Canonical 数据目录、脱敏教师教案、私有媒体和清单打包到同一归档。演练结束教学请求并停止隔离集群后采集。清单记录 PostgreSQL 大版本、正式迁移账本和教学记录指纹，以及教案、录音和图片的 SHA-256。复验从新目录启动数据库并重接归档中的私有 Provider。授课授权有效的教师可读取教案和媒体，学生可读取、重放本人提交，家长可读取已发布反馈。恢复后继续拒绝已撤销授课关系、退班学生与已撤销监护授权的请求。缺失或字节损坏的媒体返回不可用。归档和教案保留在本机受限区域。

需要在受控环境回滚时，先停止试点写入和入课凭据发放，再保全包含全部新增记录的一致副本。旧版本从批准的前置副本恢复，试点页面保持关闭。候选副本按现有数据访问规则保管。恢复试点前，先在隔离环境演练可审计的增量迁移；不得把恢复的旧副本与带新增记录的候选副本混写。此验收仅适用于隔离冷恢复，正式环境的前移脚本、保留期限、RPO/RTO 和停写窗口仍待批准。

作答恢复版本的前端、API 和未编号 SQL 候选需按同一版本验收。回退时保持作业写入关闭，保留回退前已接受的作答。从候选副本前移时，按现有作业、题库版本、作答和发布主键逐项核对；目标环境确认一致后再恢复写入。

### PR #132 已有候选的隔离升级

从 `build-pr132-upgrade.mjs` 生成未编号 SQL。它针对 PR #132 原始候选树 `0d5c47f840bac2dee0f242754434a61a26a59537`，只在 `phoenix_canonical_dev` 且显式设置 `phoenix.academic_pr132_upgrade_candidate` 为 `isolated` 的副本中执行。执行前核对账本、旧函数体指纹、所有者与表的行级安全。增量在单个事务中应用；遇到依赖冲突时整个事务回滚。旧评分记录的新增字段保留为空，原作答、版本和发布记录保留原值。

`verify-pr132-upgrade.mjs` 在 PostgreSQL 16.16 和 17.12 从精确源树安装旧候选，用已有合成作答和已发布评价完成前移及恢复演练。第 2 版发布后，第 1 版作答拒绝 11 分并接收 8/10 分。学生和监护人只能读取获准的发布结果，私有评分标准由授权教师读取。两次演练都验证了依赖冲突触发完整回滚、重复升级被拒绝、前移前已有记录与正式账本指纹一致，以及同大版本冷备恢复保留升级后接受的写入。

数据库负责人在受控环境演练前须取得独立的停写窗口和受控备份。切回时恢复升级前的同大版本冷备，将已接受的新增写入保全在升级后归档，分开维护两份副本。受控环境前移仍待验收。

## 旧 PR

保留现有 [退役建议](PR_CLOSURE_RECOMMENDATIONS.md)。#89、#91 和 #93 仅在 #125 的单一替代实现完成全部相应门禁后提交 Founder 决定。#106、#111、#120、#122 仍需组合功能与权限证明。本轮可执行关闭清单为空。
