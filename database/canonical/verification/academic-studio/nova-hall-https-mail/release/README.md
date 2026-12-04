# 启明堂邀请制部署候选

本包包含可核对的源码归档、预编译三端工作台、Core 与 V5 启动入口、Gmail 配置示例和版本切换脚本。运行状态、邮件凭据、真实名册和 Canonical 连接配置由目标环境分别提供。

## 构建和校验

在已安装网站锁定依赖的干净仓库检出，用 Node.js 24 从要发布的 Git 提交构建。`COMPONENT` 指 `database/canonical/verification/academic-studio/nova-hall-https-mail`。

```bash
COMPONENT=database/canonical/verification/academic-studio/nova-hall-https-mail
node "$COMPONENT/release/build-release.mjs" "$(git rev-parse HEAD)" /path/to/new-release
cd /path/to/new-release
sha256sum --check --strict SHA256SUMS
mkdir source
tar -xzf runtime-source.tar.gz -C source
npm --prefix "source/$COMPONENT/mail" ci --omit=dev --ignore-scripts
npm --prefix "source/$COMPONENT/release" ci --omit=dev --ignore-scripts
```

只有受控视觉复核获准时，才在上述构建命令前将 `NOVA_HALL_AOYU_ART_FILE` 设为官方 WebP 的本地绝对路径。构建器会核对固定 SHA-256，并把图像放入受控制品而不写入源码归档或公开仓库；未设置时维持原占位。

验收时记录 `release.json` 中的完整 Git SHA、源码归档 SHA-256、教学迁移和工作台摘要。使用随包提供的 `canonical-composition.mjs`，把模块 SHA-256 写入 `v5.json`，再按 `canonical.example.json` 配置本机 PostgreSQL Unix socket。V5 按单实例运行，重启会清除该进程的会话。

## Canonical 教学迁移和账号绑定

正式迁移 0046 在独立目标教学库上应用。先用目标快照演练并验证恢复，再登记目标的数据库名、数据库 OID、集群系统标识符、显式连接地址和迁移用户。已有官方 0001–0037 账本是迁移前提。保存目标为受控 JSON，并通过 PostgreSQL 密钥文件为迁移用户提供凭据。

```bash
CANONICAL_PG_DRIVER_MANIFEST="$PWD/source/$COMPONENT/release/package.json" \
  node source/database/canonical/migration-manifests/apply-0046-nova-hall-teaching.mjs \
  --apply /etc/novahall/canonical-migration-target.json
```

运行期使用两个独立 PostgreSQL 登录，分别仅加入 `phoenix_canonical_app` 与 `phoenix_canonical_context_binder`，并允许通过配置的本机 Unix socket 登录。迁移所有者和运行登录分别管理。Core 邮箱名单与 Canonical 绑定使用同一个区分大小写的 Core subject。具有绑定内部服务上下文的迁移所有者核对既有任教、入班、监护和学习同意后，通过 `auth.register_novahall_actor` 登记启明堂的专属工作台和家长家庭，再将该邮箱加入受限邀请名单。撤销使用 `auth.revoke_novahall_actor`，V5 下一次访问重新核验权限。

媒体与教案各使用 V5 服务账号独占的 `0700` 目录。教案文件以 `<classId>_<courseVersionId>.json` 命名，权限为 `0600`，内容包含 `title`、`lessonMinutes`、`homeworkMinutes` 和 `sections`。应用只向通过班级授权的教师返回教案。

## 目标环境预检

- Core 与 V5 使用不同的受信 HTTPS 域名。Core 的 OIDC 回调登记为 V5 的 `/__pilot/oidc/callback`。Core 仅绑定配置的回环端口。V5 回环 TLS 同时校验反向代理的客户端证书。两个代理配置均校验私有上游的 CA 和主机名，并清除客户端伪造的身份头。
- Core 公网入口只路由 `authorize`、`activate` 和明确启用的 `forgot`、`reset`。发现、JWKS、令牌、会话和撤销由 V5 通过固定回环 HTTPS 回程访问。V5 入口只转发启明堂工作台、已登记的回调、教学 API 及对应静态资源。关闭记录账号激活和 OIDC 回调查询参数的访问日志。
- 以服务账号读取权限受限的 Core/V5 配置。两者使用同一 OIDC 客户端密钥。Core SQLite、签名密钥、加密待发邮件的密钥、Canonical 数据和私有媒体均存放在版本目录之外，升级和版本回退使用同一受控状态位置。

```bash
node "source/$COMPONENT/serve-private-core.mjs" check /etc/novahall/core.json
node "source/$COMPONENT/serve-private-core.mjs" smtp-preflight /etc/novahall/core.json
node "source/$COMPONENT/serve-private-core.mjs" serve /etc/novahall/core.json
node "source/$COMPONENT/release/run-v5.mjs" /etc/novahall/v5.json --check
node "source/$COMPONENT/release/run-v5.mjs" /etc/novahall/v5.json
```

包内的 Core、V5 systemd 服务从 `/opt/novahall/node/bin/node` 使用已核验的 Node.js 24，并通过 `LoadCredential` 提供私钥、数据库凭据和 Gmail 应用密码。反向代理片段按对应的独立 HTTPS 虚拟主机安装，先在隔离监听器运行 `nginx -t`。目标环境验证证书、精确回调、匿名和跨角色拒绝、真实邮件到达、三端工作台与旧会话撤销，再执行备份恢复和回退演练。

## Gmail 发信

邀请和密码重置邮件都列出两个用途独立的入口。一次性链接用于设置或重置密码，固定登录地址由已配置的 V5 回调域名派生，路径为 `/__pilot/zh/login`。账号启用后可从该地址继续使用自己的邮箱和密码。试点重新开放、服务重启或版本切换时，继续使用原 Core SQLite 状态和 Canonical 角色绑定。已有账号沿用原密码，无需重发邀请。

`smtp.provider` 设为 `gmail`，`sender` 填已获准的 Gmail 完整邮箱，应用专用密码通过密钥文件注入。`port: 465` 使用隐式 TLS，`port: 587` 要求 STARTTLS。`smtp-preflight` 返回脱敏认证结果，成功后 Core 仍需通过自己的队列实际投递并确认收件。

直连默认使用 `smtp.gmail.com`。本次腾讯云服务器已通过 `smtp.googlemail.com:465` 完成 SMTP 认证，可在该部署的 Core 配置中使用以下 `smtp` 设置。TLS 仍验证证书上的 `smtp.gmail.com`。

```json
{
  "smtp": {
    "provider": "gmail",
    "host": "smtp.googlemail.com",
    "port": 465,
    "passwordFile": "/etc/novahall/credentials/gmail-app-password"
  }
}
```

目标主机到 Gmail 的直连不稳定时，可把 `loopbackForwardPort` 指向已获准、由服务管理的回环 TCP 转发。转发应仅连接 `smtp.gmail.com` 的配置端口，Core 仍端到端验证 Gmail 证书及 SMTP 登录。转发成为服务依赖后，应先通过重启后的认证和投递验收。`port` 的值仍表示 Gmail 的远端端口，回环监听端口单独填写。

包内提供在常驻出站主机运行的 `novahall-gmail-forward.service` 和 SSH 配置样例。受端 SSH 服务只允许该专用账户做远程端口转发，`PermitListen` 固定为 `127.0.0.1:25465`，设置 `GatewayPorts no`、`MaxSessions 0`、`PermitTTY no`。在出站主机登记经核验的受端主机公钥，通过 `LoadCredential` 注入专用 SSH 私钥，并在 Core Gmail 配置中添加 `"loopbackForwardPort": 25465`。Gmail 应用密码仍由 Core 读取。

## 切换和回退

把已校验的制品分别放到 `RELEASE_ROOT/versions/<完整提交 SHA>/`，保留本轮之前通过验收的版本。V5 中 `sourceCommit` 等固定配置随各自版本准备。切换脚本验证两个版本并原子更新 `current`。可选的环境检查命令接收发布根目录和当前版本 SHA；它负责刷新配置或服务并执行健康检查。候选检查失败时，脚本恢复旧指针并再次尝试旧版检查。

```bash
bash switch-release.sh /srv/novahall/releases "$NEW_SHA" -- /etc/novahall/apply-and-check
bash switch-release.sh /srv/novahall/releases "$PRIOR_SHA" -- /etc/novahall/apply-and-check
```

首次启用时，`apply-and-check` 在候选检查失败后负责停止该环境中新启的服务。现行数据库与新旧版本的兼容性需在隔离环境实测，再安排正式开放。
