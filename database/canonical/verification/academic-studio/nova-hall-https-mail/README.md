# 启明堂受控 HTTPS 与 SMTP 发信

## 本次可验收的功能

- Core 和 V5 分别通过 HTTPS 接入，OIDC 使用精确登记的回调和 S256 PKCE。两端校验证书与主机名，V5 继续在服务端做角色绑定和实时会话校验。
- Core 将邀请或重置令牌与待投递邮件原子提交。待发内容加密保存，发送器按批准名单投递，通过认证 SMTP 提交，要求证书验证和 TLS。临时邮件故障可重试。超时、撤销或已替换的链接不会被重新提交。SMTP 接受邮件与记录送达之间存在重试窗口，重复邮件使用同一 Message-ID 和一次性链接。
- 验收使用独立 SMTP 服务接收三封激活邮件和一封重置邮件。三角色登录各自的工作区，在同一个合成课次中验证排课、模拟入课、出勤、提交、教师发布反馈和家长查看。密码重置后，V5 拒绝旧会话。
- 启明堂 UAT 可在固定登录页开启「注册账号」。验证邮件的链接使用一次后失效，有效期为 30 分钟。待验证账号可重发，旧链接随重发失效。已激活账号继续使用原邮箱和密码。

此目录包含源码、锁文件、复跑入口和私有 Core 配置示例。验证连接本机邮件接收端和新建的 PostgreSQL 16 库。账号、TLS 证书及数据库是隔离验收数据。

## 本机复跑

在此目录运行。Core、SMTP 和 V5 测试需要 Node.js 24 和 OpenSSL。完整教学联验还需要为本工作树安装 Education Compass 服务端的依赖、现有教学 UI 验收制品、可运行的 PG16 二进制和 Playwright Chromium。使用 `ACADEMY_PLAYWRIGHT_MODULE` 指定 Playwright 模块目录，可用 `NOVA_HTTPS_BROWSER` 指定 Chromium 可执行文件。

```powershell
npm --prefix mail ci --ignore-scripts
node --test core/https-core.test.mjs mail/outbox.test.mjs v5/browser-routes.test.mjs v5/transport-https.test.mjs verify/private-config.test.mjs
node verify/start.mjs <PilotAssets> <PostgresBin> <OpenSslExe> <EvidenceDir>
```

将占位符替换为实际路径，含空格的路径加引号。`PilotAssets` 含 `workspace.html` 和 `preview.js`。`OpenSslExe` 传 OpenSSL 的完整路径。单测可用 `NOVA_V5_OPENSSL` 指定备用安装。回归只连接本机 SMTP 接收端，临时证书和 PG 数据在结束后清理。需要从私有入口继续核验端点时，设置 `NOVA_HTTPS_HOLD_VERIFIED_FIXTURE=1` 可在验证完成后保持回环服务，给启动进程发送 SIGTERM 即停止服务和清理。

## 私有环境接入

1. Core 管理员选择批准的私有 Core 和 V5 域名，登记准确的 V5 `/__pilot/oidc/callback`，准备 Core HTTPS 证书链、P-256 签名密钥、独立客户端密钥和发信队列加密密钥。密钥文件通过现有密钥管理服务注入。`outboxKeyFile` 保存 32 字节随机密钥的 base64url 文本，重启延用同一值。账号库与待发队列采用持久 SQLite，目前按单台专用 Core 服务部署。
2. 邮件管理员配置获准发件地址、SMTP 提交地址和凭据的受控引用。使用 `tls` 或 `starttls`，按服务商配置端口。团队应核验发信域认证和交付策略。名单文件保存已批准的 `[{"email":"teacher@campus.example","sub":"teacher-stage"}]` 形式的数据；在 Core 和 Canonical 分别登记教师任教、学生报名和监护权限。正式运行状态和证据只保存脱敏编号。
3. 按 `private-core.example.json` 填好部署配置。服务账户独占秘密文件和状态目录。以下命令检查配置、启动 HTTPS 与邮件队列，并为已有名单中的稳定主体入队。`invite` 的返回表示队列已写入，实际验收以收件箱为准。

   ```sh
   npm --prefix mail ci --omit=dev --ignore-scripts
   node serve-private-core.mjs check /etc/phoenix-core/pilot.json
   node serve-private-core.mjs serve /etc/phoenix-core/pilot.json
   node serve-private-core.mjs invite /etc/phoenix-core/pilot.json teacher-stage
   ```

4. 受控 V5 沿用现有认证与教学授权契约。本包的完整教学联验装配当前只绑定回环地址。登记正式私有域名并部署工作台前，须让现有 V5 服务按已审核的私有入口组合 OIDC 与 Canonical 教学权限。多实例部署还需共享 V5 会话状态。目标环境校验 HTTPS 证书、Core discovery、回调、真实 SMTP 发信和收信，以及重置后旧会话失效，再安排获准人员验收。现有配置和回滚点在目标联验时登记。

SMTP 配置字段可参阅 [Nodemailer SMTP 官方文档](https://nodemailer.com/smtp)。

## 启明堂 UAT 自助注册

- 只在启明堂 UAT 的同源 Core 部署设置 `registrationEnabled: true`、`trustLoopbackClientAddress: true` 和 `publicDeployment.allowSameOrigin: true`。可信入口仅向 Core 转发注册路由的 GET 和 POST，并用该入口看到的客户端地址覆盖 `X-Phoenix-Client-IP`。V5 配置 `allowPendingAccess: true`。
- 邮箱验证后可登录基础账号。账号没有教学授权时，V5 显示待开通页。管理员以 Core 验证后的稳定 `sub` 和已核对的 Canonical 主体开通角色，调用 Canonical 的 `auth.register_novahall_actor`。教师需要有效任教安排，学生需要有效报名和班级，家长需要已核验的监护关系及授权。V5 每次解析角色时重新核对有效范围。
- 暂停新注册时关闭 `registrationEnabled`，并从入口移除注册路由。保留该版 Core、SQLite 和待开通页，以供已激活账号继续登录。

## iPad 学生候选验收

使用同一提交的嵌入式工作台制品和已核定的 100 题题库。先以 `buildTeachingWorkspaceAssets({embeddedPilot:true})` 构建 `workspace.html`、`preview.js`、`preview.css`、`logo.png` 和 `pcm-recorder.js`，再按本机复跑命令设置 `NOVA_IPAD_BANK` 为该题库 JSON 的绝对路径，并设置 `NOVA_IPAD_REVISION` 为源码完整 SHA。Playwright 需要 Chromium 和 WebKit。验收启动一次性 Core、V5 HTTPS、Canonical PostgreSQL 和本机邮件捕获端，在证据目录记录源码、制品摘要、四种视口及截图。

需要由监护人收信时，在管理员批准的 Core 名册为学生保留唯一 `sub`，以 `email` 填写分配给学生的邮箱格式登录名，以 `deliveryEmail` 指定经核验的监护人邮箱。学生和家长分别设置密码，沿用原 Core 登录。后台确认报名、班级和监护授权后才能开通真实学生。

## 启明堂统一登录 V1.1

V5 的 `/__pilot/zh/login` 和 `/__pilot/en/login` 继续启动原 Core OIDC 授权请求，保留已登记的回调、`state`、`nonce`、S256 PKCE 和绑定 Cookie。设置 V5 的 `forwardLoginLocale: true` 只会附带界面语言。Core 配置的 `novaHallLoginLogoFile` 启用品牌登录并核验获批的 Phoenix Nova 横版标识；另可选设 `novaHallAoyuArtFile` 接入同源、摘要核验的官方鳌鱼图像。Core 网关将对应资产路由转发到同一 Core。候选未切换现有公网或 UAT 网关。

学生、家长和老师标签只决定显示哪个字段。为获准学生在私有 Core 名册设置 `student: true` 和经核验的 `deliveryEmail`。Core 在原身份库里按 UTC 年份事务分配 `NHYY-NNNNN`（例如 `NH26-00001`），账号主体、密码与既有编号跨重启保留。旧格式 `studentId` 可保留在历史名册中供登录兼容，新邀请及重设使用服务端分配的编号。管理员可通过 `node serve-private-core.mjs student-id CONFIG SUBJECT` 查看已分配编号，无需重新邀请。编号与旧邮箱登录名共用账号限流。V5 仍按 Canonical 权限决定工作台及监护范围。家长只在已启用自助注册的环境看到注册入口。

问思洲官方插图留存源为四境 V2.1 `public/images/four-realms-v21/askwise-world.webp`，预期 SHA-256 `86c06e599fe33d934ad777fee92f52f9b92a5d3723661fb71a33f995ba5ae9ad`。启明堂与 ASKWISE 学生界面默认保留鳌鱼占位；受控预览配置同一官方 WebP 后，四境入口、Core 登录和学生首页复用该经摘要核验的源，既有成长设定不变。

受控视觉复核可通过 Core 配置中的 `novaHallAoyuArtFile` 或隔离验收变量 `NOVA_HALL_AOYU_ART_FILE` 指向同一官方 WebP。Core 和隔离工作台构建分别核对以上 SHA-256；未配置时继续显示原占位。该图像不随源码提交，工作台仅在验证过的私有发布制品中包含它。

微信服务号菜单未来可使用现有 HTTPS 登录入口。小程序环境及 AppID、开放平台绑定获批后，家长在现有 Core 会话中确认绑定，微信 OpenID 或 UnionID 通过已核准的外部身份映射落到 Core 主体。学习记录继续使用同一 Canonical 学生主键与授权范围，Web、iPad 和小程序复用保存与恢复契约。当前登录不展示微信登录动作。

设置 `NOVA_LOGIN_V11=1` 并沿用 iPad 验收配置，可在同一隔离 Core、Canonical 和本机 SMTP 上补验三端登录、Student ID、失效会话、角色权限、错误反馈和 iPad 截图。实体 iPad Safari 的输入法、键盘遮挡和旋转需要单独验收。

## iPad 学生练习数据与恢复

- CAT4 的 SQLite 仅用于获准的隔离验收和合成学生。草稿保存事务覆盖答案、当前题、修订号和保存时间。练习始终引用抽题时的不可变题库版本，提交后按同一版本判分，重复提交相同答案返回对应结果。历史和四领域汇总始终按班级与学生范围读取。
- 在线备份使用 Node.js `node:sqlite` 的 `backup(source, destination)` 从活动库写入私有快照，包含已提交到 WAL 的数据。恢复时先打开单独的快照，检查旧版本成绩和未完成练习的答案、当前题、修订号，再暂停隔离服务切换快照。定向复跑可执行 `node --test v5/cat4/practice.test.mjs`。
- 正式接入应通过评审批准的 Canonical 学习练习接口持久化。用 Core 验证的身份解析 Canonical `person_id`，服务端复核有效报名和班级，并沿用同样的题库版本、草稿修订、提交幂等及撤权语义。切换前在隔离环境验证导入对账、恢复和权限范围。
- 每组 8 题的原始正确数和四领域正确率用于学生练习回顾。现有评估候选的 CAT4 量表为 SAS、九分制和百分等级，这些练习数据无对应常模和换算依据。正式持久化采用练习记录契约，并通过独立评审发布。
