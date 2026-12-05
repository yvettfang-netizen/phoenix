# #128 独立两路由修复验收

## 结论

修复可以独立应用到原 #128，无须携带 #122 的 135 个差异路径。原 #128 的 `db/customer-auth.ts`、`lib/customer-auth.ts`、self residence 和 member residence 两个 handler 已与 main `51eccfdf5d19c2d75204b97f280c3a50f921726e` 完全相同。所需 Canonical 接入依赖已经在 main。

| 项目 | 精确值 |
|---|---|
| 原 #128 head / 唯一父提交 | `dd422386980ec6b21b62f4b13e66daef43cc7346` |
| 修复 commit | `244c2bcca5dada532b5284434aeb5769bc4b501f` |
| 修复 tree | `bf902a615cccc490c1a83f9196d040680aa44c89` |
| 工作树 | `/workspace/scratch/e0eb0a633109/work/website-four-realms-standalone` |
| 源码变化 | 仅两个 residence wrapper，+7/-17；与 #122 对应 wrapper 字节相同 |
| 补丁 | `128-122-route-authority-resolution.patch` |

## 实际验证

- TypeScript PASS，16.83 秒。
- 实际 V5 build PASS，27.91 秒。
- 原有四境、身份、客户认证和编译 SSR 回归 **41/41 PASS、0 skip**。
- 真实编译 V5 Worker 的两条 HTTP route，额外 **19/19 PASS、0 skip**。
- `git diff --check` PASS，提交后工作树干净。

19 项 HTTP 测试运行在 Miniflare/workerd 上，通过 [Cloudflare 官方 withEnv 测试注入](https://developers.cloudflare.com/workers/runtime-apis/bindings/#overriding-env-values) 提供纯合成的服务端 Canonical verifier 与独立 residence grant；加载完整实际编译应用，经过实际 app router、两条 route wrapper、既有 customerAuthConfig 及既有 handlers。没有复制实现代替应用，没有更改生产授权参数。测试 harness 保存在证据目录，不进入候选源树。

两条 route 分别验证：默认无开关/提供者为 typed 404；缺 Canonical authority 为 503；未登录为 401；独立授权可读为 200；独立 grant 拒绝为 403；读过程中撤销 grant 为 403；读过程中撤销 session 为 401；跨源及伪造 family header 为 403。拒绝响应不释放 records，均 private/no-store；成功读进行两次 session 验证并保留 attempt/prepared 审计。19th 验证 self residence 的 POST 写权限不会由 read grant 自动启用，仍为 403，write provider 调用数为 0。

## 与最新 #122 的自动组合

对修复 commit `244c2bcc...` 与 #122 `ab5ab8f94bebb3960ff050f2159cc02f763e9e37` 运行 `git merge-tree --write-tree`：**exit 0，无冲突**，得到 `c926199fd61e90504f020434c0e8bb7bc98d4f3e`。这与前一步已 build/TypeScript/61 测试通过的本地组合树完全一致，见 `FOUR_REALMS_FAMILY_COMBINATION.md`。

因此 root 可仅将这两个 wrapper 保存回现 #128，再验新的 Hosted CI。这样既消除与 #122 的两条冲突，也保持 #128 改动范围。当前证据未包含新 remote head Hosted 或真实身份环境；四境浏览器组合验证未跑，仍如实保留。

CODE_MERGED = NO；TECHNICAL_PASS = 上述本地范围；PRODUCT_ACCEPTED = NOT_VERIFIED；RELEASE_READY = HOLD；PRODUCTION_VERIFIED = NOT_RUN。没有远端写入、PR 合并、Sites 发布或正式数据库变更。

机器回执 `128-standalone-validation.json`；全部日志 `128-standalone-{typecheck,build,tests}.log` 和 `128-standalone-route-authority.log`；可复现测试 `128-standalone-route-authority.test.mjs`。
