# Phoenix Meta #6 · Reproducible security repair

日期：2026-12-03（Asia/Shanghai）。本修复以现存 Meta V70 应用为基础，延续现有 #6；没有新建后台、没有改业务授权或生产存储，没有推送 Sites 源、发布或数据库变更。

## 固定来源

- 当前 Meta V70 源：`67be784e8a50a57c85f350ef1fca52592fdcab5d`。
- 原 GitHub #6：`21855ce8f19a4e5594c986f4e5d70571ce2fe8ab`，其既有候选 patch 加 Cockpit V9 原图，已在实际 Linux 环境重建 tree `f41ec7850f6e852802fae5a5c9c5d7f89a96de2e`。
- 本地原候选复现提交：`3e9e5a6fc004d5f9b7107d55b6caa3375ef19e06`。
- 安全修复本地提交：**`bed1f1794ea16b79f05442f42c6d67f91f27ab37`**。
- 安全修复最终 tree：**`45df8391ea61fa3052e206c30341df1e771c15ab`**。
- 增量补丁：`meta-v33-security-runtime.patch`，应用于已重建的原候选 `f41ec785...`，先 `git apply --check --unidiff-zero` 再 `git apply --unidiff-zero`；不替换原候选补丁或原 V9 素材。零上下文增量避免携带未修改的成员/测试身份邮箱，已检查无邮箱值。

## 发现与修复

原候选锁文件实际 `npm audit` 得到 **3 critical、17 high、16 moderate、1 low，共 37 项**。critical 涉及 cross-spawn、Next、React Server Components；证据保留于 `meta-dependency-audit.json`，不是仅根据旧报告推定。

复用当前 Phoenix V5 已验证的平台版本：Next 16.4.5、React/React DOM/RSC 19.3.1、Vinext 1.4.3、Vite 8.3.5、Cloudflare Vite plugin 1.67.0、RSC plugin 0.5.38、Wrangler 4.157.0、Zod 4.6.7。沿用 V5 的 ws/satori 处理，并固定已修补 cross-spawn 7.1.0。Meta 的既有 Drizzle 能力保留。

全部锁文件由 npm 生成。先生成匹配直接依赖的锁，再由 `npm audit fix --package-lock-only` 更新允许范围内的旧传递依赖，未使用 `--force`，没有降低审计阈值或删测试。官方 registry 对更高最新版本的两个元数据请求曾 503，完整回执在 `meta-upgrade-registry.json`；改用已有主系统通过验证的版本并以新审计证实修补结果。

构建工具升级后，现有测试首次暴露 Node 不能直导入 `cloudflare:workers`。修复仅将两个测试文件接到与 V5 同类的 **Miniflare Workers 实际编译产物**，由请求上下文提供真实 Workers bindings。需要 DB 的测试使用隔离临时 D1，缺 DB 场景使用独立无绑定实例；没有模拟生产 Core、虚构 Gateway 或删除拒绝/越权/并发审计断言。

## 实际验证

| 检查 | 修复前原候选 | 修复后 |
|---|---|---|
| 真实 npm ci | PASS | PASS；最终锁再次干净安装 |
| Build | PASS | PASS |
| TypeScript `--noEmit --incremental false` | PASS | PASS |
| 既有全套回归 | 17/17 PASS | **17/17 PASS，0 skip** |
| strict audit `--audit-level=high` | FAIL：3 critical / 17 high | **PASS，exit 0：0 critical / 0 high / 4 moderate / 0 low** |
| 全部既有 test 名称/数量 | 4 + 9 + 4 | 完全相同；`meta-test-preservation.json` |
| 业务授权、成员映射、CRM、Goal、数据库迁移 | 既有实现 | 无变化 |

最终文件 SHA-256：

- `package.json`: `3038acadda2f9a3dc856678217b846a049beae7379023cfdf4a66f686375d396`
- `package-lock.json`: `92cc64ac7d0ed381f9e96059851ba74dd1afa42899f264e6e944b907ebd7686c`

最终回执：`meta-final-install.log`、`meta-final-build.log`、`meta-final-typecheck.log`、`meta-final-tests.log`、`meta-final-audit.json`。本次安全增量仅 5 个路径：两个依赖文件、两个现有测试适配和一个 Workers 测试 fixture。

剩余 4 项 moderate 为 Drizzle 开发工具链中的 `esbuild` 与三个依赖项。没有宣称“零漏洞”；npm 提示的强制处理会使 Drizzle Kit 发生不合适的破坏性版本变更，未执行。它们低于当前 high/critical 阈值，作为已知开发链问题留档，不据此跳过完整审计。

## 阶段边界

可标记：**本地可复现、编译、TypeScript、现有应用回归、high/critical 审计技术门禁通过**。

不能标记：GitHub #6 已合并、实际 Sites 已升级、真实 STAFF/Founder/学生身份验收、PEAK/NEXUS Core Session/Gateway/Canonical/Family OS 绑定、原生 Goal Runtime、生产验证。现有应用仍明确无 Founder 数据授权、员工工作台待绑定、Goal HANDOFF_REQUIRED；这些状态本轮没有被改写成成功。

下一步仅将此可复现增量与回执保存进现有 #6，并由 root/Jimson 维护统一门禁；生产发布仍须固定待发布源码/制品和真实环境证据后按用户权限边界审批。
