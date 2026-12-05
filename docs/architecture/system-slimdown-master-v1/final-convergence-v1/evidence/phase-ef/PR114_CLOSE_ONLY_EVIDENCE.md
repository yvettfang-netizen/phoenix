# Phoenix #114 · Close-only absorption evidence

核查：2026-12-03（Asia/Shanghai）。结论：**具备 close-only 历史收敛条件；吸收目标为既有 #121，不是宣告 #114 合入 main。** 不删除历史分支，不触发部署，不转移或放宽法律、价格、身份与发布门禁。

## 固定对象与远端独立复核

- 原候选 [#114](https://github.com/yvettfang-netizen/phoenix/pull/114)：head `43ecf9d873727e8a6e2bc898647cc2c25621141b`，复核时 open、Draft、未合并。
- 主干已合并基础：`51eccfdf5d19c2d75204b97f280c3a50f921726e`（含 #74 CRM 与 #125 教学）。
- 吸收目标 [#121](https://github.com/yvettfang-netizen/phoenix/pull/121)：远端新提交 **`6ea9d225fcff946b15fd7bb45f6f222688b23d1f`**。
- 已独立 GET Git commit API，远端 tree **`909e56c357e6424a3096b1783a916cbd580e6959`** 与本地审阅/验证树一致。双亲分别为旧 #121 `4d9e0787b242cb3ef2a08c23008e849681c6348d` 与 current main `51eccfdf...`，保留旧 #121 历史和 current-main 基线。
- 本地完整提交 `6905bd242ab5c2147241bbe703723d1f5994250e`；其中功能提交 `4aa4161678465606f76b735c73845481b92d08de` 与 `8dad1581e2bd750ac47c8a00ed690ade09f092ea`，最后只增加历史审阅档案。
- 独立远端回执：`remote-121-absorption-receipt.json`。执行关闭前若 #114 head 或 #121 tree 再变化，应重新核对承接关系。

## #114 的 22 个路径逐项承接

以下路径除首项外均相对 `website/phoenix-nova-website-v5/`。`source-absorption.json` 保存原始三方 blob；本表记录语义而不是以文件名相同代替能力核查。

| 原路径 | 当前承接及判断 |
|---|---|
| `.github/workflows/family-service-p1.yml`（仓库根） | 保留 current main 无条件执行 Family Learning UI/projection 的矩阵检查；不恢复 #114 的 PG17/hashFiles 限制条件。没有减少 current-main 必需测试。 |
| `app/[locale]/[page]/page.tsx` | 已恢复 Contact 专用中英 title/description，保留 current-main 其余路由。 |
| `app/[locale]/consultation/page.tsx` | 由 main 动态 WebsiteConsultationPage 承接；未配置时仍展示准备页并 fail-closed。保留 #74 的受控 receiver 接收能力，而不是回退纯静态页。 |
| `app/[locale]/privacy/page.tsx` | 由 main 动态唯一正文批准校验承接；locale 拒绝、noindex、正文 hash、生效日期门禁均保留。 |
| `app/[locale]/terms/page.tsx` | 与原 #114 完全相同 blob。 |
| `components/about-trust.tsx` | 已恢复原 ContactSections 与 About→Contact 分工；四地联络、深圳地址、统一邮箱和服务链接全部保留；此文件与原候选一致。 |
| `components/consultation-preparation.tsx` | 保留中英准备说明、邮箱、隐私/Terms 链接及不自动提交的边界；main 增加明确不可用状态。 |
| `components/public-legal-layout.tsx` | 保留双语目录、语言切换、两类法律页及 noindex；main 加 content hash/publication-state/effectiveDate，替代静态未批准状态。 |
| `components/public-legal.module.css` | 与原 #114 完全相同 blob。 |
| `components/public-privacy-page.tsx` | 正文被规范拆入 `lib/website-privacy-content.mjs`，组件复用该唯一源。原/新 zh+en 对象完全相同，各 13 节。 |
| `components/public-terms-page.tsx` | 与原 #114 完全相同 blob，各 14 节。 |
| `components/site-chrome-v3.module.css` | 原法律链接可聚焦、触点高度、换行及窄屏布局已补回。 |
| `components/site-ecosystem-content.tsx` | 完整/compact footer 使用同一个 PublicLegalLinks；保留 mainOrigin、受控咨询链接；新增 Contact 入口，不再复制第二法律链接实现。 |
| `components/v5-site.tsx` | Contact PageId/labels/metadata/component/路由全保留；classic footer 复用相同法律组件，保留跨站 origin。 |
| `docs/JIMSON_LAUNCH_HANDOFF.md` | 与原 #114 完全相同 blob，保留历史交接。 |
| `docs/WEBSITE_PRIVACY_TERMS_FOUNDER_REVIEW_20261129.md` | 全部历史审阅内容已加入目标候选；顶部注明原 head、历史状态与当前权威正文位置，不冒充新增批准。 |
| `lib/locale-navigation.ts` | Contact route 已加入；保留 main 更完整的文档语言判断，并覆盖 `/contact`、`/terms`。不回退到旧仅 Health/Insights 的实现。 |
| `lib/site-directory.ts` | Contact 目录入口已保留；main 受控咨询入口也保留。 |
| `tests/health-family-browser.mjs` | 保留 main 更严格的零请求/零浏览器存储检查。原 #114 的合法导航预取豁免没有作为必要业务能力复制；当前法律链接显式 `prefetch=false`。真实浏览器回归继续属于统一候选门禁。 |
| `tests/locale-navigation.test.mjs` | 保留 current-main 完整路由测试，加入 Contact/Terms 文档语言覆盖。 |
| `tests/public-launch-pages.test.mjs` | 读取 main 的唯一正文源；旧依赖组件字符串布局的断言由正文全量 hash 与实际渲染测试覆盖，不再要求已经移除的重复实现形状。 |
| `tests/rendered-html.test.mjs` | main 的 draft/hash/noindex/intake fail-closed 回归全保留；原 About/Contact 中英行为断言已永久加入；原完整法律 SSR 断言另行逐字重跑也通过。 |

隐私正文等同性：SHA-256 **`9b764455a997eb37933ae187e702ad17f16d4e6006348986e3d631c003aa70cd`**。机器结果 `114-privacy-semantic-absorption.json` 明确 `same_bilingual_body: true`。

## 验证与不冒充的阶段

- 目标功能树 `35669e140b7f389f505d92d37977670698b0c96a`：锁定安装、TypeScript、完整 build 均 PASS；已有 24 项行为测试 **24/24 PASS，0 skip**。
- 原 #114 的 `renders complete bilingual legal pages and accessible footer links` 测试体逐字保留、对当前构建真实执行，**1/1 PASS**。覆盖中英 Privacy/Terms、noindex、语言切换、两个法律链接、邮箱、TOC、单 h1、主页 footer、保留期/退款文案和非法 locale 404。见 `pr114-original-legal-acceptance.mjs/.log`。
- 完整最终树仅多了历史审阅 Markdown，功能未变；远端 #121 新树与最终本地树完全相同。
- current-main CRM receiver、Canonical 文件、唯一隐私正文/批准逻辑与目标候选之间 **无 diff**。
- 新远端 #121 的 Hosted CI 由 root 统一跟进；本证据不把旧 head 的 26 checks 转记给新 head。
- close-only 仅移除已被远端既有候选吸收的重复开放 PR。**CODE_MERGED 不变；PRODUCT_ACCEPTED、RELEASE_READY、PRODUCTION_VERIFIED 均不能因关闭而变为 PASS。**

## 转入统一上线门禁的未完成项

未完成的真实法律/邮箱/保留删除/备份执行、生效日期及正文 hash 批准、服务范围与退款合同、真实 CRM 接收/员工处理、Core/Canonical 身份与运行验证，继续挂在 #121 与 Phoenix Nova 统一上线验收门禁。#114 关闭不豁免这些要求。

建议关闭说明应明确：**“已被 #121 @ 6ea9d225 的 tree 909e56c 完整承接，作为历史候选 close-only；未合并、未发布；真实运行与法律批准继续在统一上线门禁跟踪。”** 原分支与提交保持可追溯。
