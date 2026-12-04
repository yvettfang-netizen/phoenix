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
```

验收时记录 `release.json` 中的完整 Git SHA、源码归档 SHA-256 和工作台摘要。装配模块 `connectNovaHall()` 由目标环境的应用负责人提供，路径和 SHA-256 填入 `v5.example.json` 对应配置。该模块提供 `resolveActor`、分开的 `appPool` 与 `binderPool`、私有 `mediaStore`、`resolveLesson09TeacherGuide` 以及可选的 `close()`。身份解析须接已获准的 Core 与 Canonical 角色，不在启动时创建角色或名册。V5 当前按单实例运行；重启会清除该进程的 V5 会话，用户随后重新登录。

## 目标环境预检

- Core 与 V5 使用不同的受信 HTTPS 域名。Core 的 OIDC 回调登记为 V5 的 `/__pilot/oidc/callback`。Core 仅绑定配置的回环端口。V5 回环 TLS 同时校验反向代理的客户端证书。两个代理配置均校验私有上游的 CA 和主机名，并清除客户端伪造的身份头。
- Core 公网入口只路由 `authorize`、`activate` 和明确启用的 `forgot`、`reset`。发现、JWKS、令牌、会话和撤销由 V5 通过固定回环 HTTPS 回程访问。V5 入口只转发启明堂工作台、已登记的回调、教学 API 及对应静态资源。关闭记录账号激活和 OIDC 回调查询参数的访问日志。
- 以服务账号读取权限受限的 Core/V5 配置。两者使用同一 OIDC 客户端密钥。Core SQLite、签名密钥、加密待发邮件的密钥、Canonical 数据和私有媒体均存放在版本目录之外，升级和版本回退使用同一受控状态位置。

```bash
node "source/$COMPONENT/serve-private-core.mjs" check /etc/novahall/core.json
node "source/$COMPONENT/serve-private-core.mjs" smtp-preflight /etc/novahall/core.json
node "source/$COMPONENT/serve-private-core.mjs" serve /etc/novahall/core.json
node "source/$COMPONENT/release/run-v5.mjs" /etc/novahall/v5.json
```

Core、V5 的 `serve` 由各自常驻服务管理。预检只连接并认证 Gmail。目标环境验证 Core 与 V5 的证书、精确回调、匿名和跨角色拒绝、邮件登录与旧会话撤销。再用获准角色验收真实邮件到达及三端工作台，执行备份恢复和回退演练。

## Gmail 发信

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
