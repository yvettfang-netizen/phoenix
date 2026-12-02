> 历史分阶段证据：本文件保留其各自注明的SHA/观察时间。后续保存、关闭及Hosted终态以本目录FINAL_CONVERGENCE_REGISTER、terminal-candidate-checks和专项终态附录为准，不迁移旧绿灯。

# Phoenix Nova · Phase E/F evidence report

核查日期：2026-12-03，Asia/Shanghai。执行范围：Phoenix #114 / #121 / #128 与 phoenix-meta #6；远端只读、既有源码复用、隔离本地修复及回归。没有合并 PR、推送 Sites 源、发布、修改生产数据库或正式 Rulesets，没有使用真实学生资料。

## 1. 结论

1. 初始核查确认 #114 的双语隐私正文和 Terms 已被 main 承接，独立 Contact、法律导航及历史审阅档案仍有独有价值。本轮已把独有项完整承接到远端既有 #121，具备 close-only 条件；这不表示 main 已合并或已发布。
2. #121 的 11 文件教育内容增量尚未进入 main。初始 base 是 #74 历史分支；本轮已在保留该历史的前提下同步 current main、三方迁入并解决冲突，远端 base 已调整 main。Nova Hall 命名和现有匿名初评、隐私与 CRM 接收链保留。
3. #128 已继承当前 main，净增 19 文件；当前 head 的 26/26 GitHub checks 成功，包括实际 V5 路由浏览器 smoke 和合成 provider 回归。真实 PEAK/NEXUS Core/gateway 联验仍没有证据。
4. Meta #6 是补丁/证据仓，单凭该仓不能构建完整应用。此次已通过既有 Sites 真源解除这项阻塞：V70 + 原候选补丁 + V9 原图精确重建出已有候选 tree，并真实完成 build、TypeScript、17/17 测试。它仍不能证明真实 Core 会话、员工工作台、Canonical 或 Goal Runtime 已接通。
5. 新发现：Meta 原始 V70 依赖审计有 3 critical、17 high；本轮安全修复已将严格审计降至 0 critical / 0 high，剩 4 项 moderate 开发依赖链。最终新锁干净安装、构建、TypeScript 和全部原有 17 项回归已通过；详见 `META_SECURITY_REPAIR.md` 与 `meta-security-validation.json`。
6. 当前 V5 已部署的 V32 源不是 main。V32 仍声明 D1 `DB` 且保留旧 AuthDatabase 实现；其源码没有当前 main 的网站咨询 API、隐私页面与唯一审批正文。没有读取生产 DB 或运行开关，不能据源码断言旧库仍活跃，也不能认定其已物理退役。

## 2. 固定远端基线

| 候选 | Head SHA | Base / 状态 | 当前 head checks | 本轮判定 |
|---|---|---|---|---|
| [Phoenix #114](https://github.com/yvettfang-netizen/phoenix/pull/114) | `43ecf9d873727e8a6e2bc898647cc2c25621141b` | main；open、Draft、未合并；API mergeable=false | 26 success / 26 | 法律语义部分吸收，Contact 等仍独有 |
| [Phoenix #121](https://github.com/yvettfang-netizen/phoenix/pull/121) | `4d9e0787b242cb3ef2a08c23008e849681c6348d` | `codex/education-canonical-boot-20261118`；open、Draft、未合并；mergeable=false | 26 success / 26 | 11 文件净增尚未吸收 |
| [Phoenix #128](https://github.com/yvettfang-netizen/phoenix/pull/128) | `dd422386980ec6b21b62f4b13e66daef43cc7346` | main；open、Draft、未合并；mergeable=true | 26 success / 26 | 四境主候选，仍需统一 Family 路由及真实绑定 |
| [Meta #6](https://github.com/yvettfang-netizen/phoenix-meta/pull/6) | `21855ce8f19a4e5594c986f4e5d70571ce2fe8ab` | main `7b914ba8decd22d4496529569659e71370431bbc`；open、Draft、未合并 | 0 check runs | 双殿主候选；本地可复现及测试证据新补齐 |

本轮 Phoenix main：`51eccfdf5d19c2d75204b97f280c3a50f921726e`。#114 的真实 merge-base 为 `6cc96bcbee365baa8ac1e1950349338003cb8b86`；#121 为 `aabf55a200c53d36b4928eef3f933c0f2273849d`；#128 为 current main。API base_sha 的旧缓存不替代本地 Git ancestry。

原始证据：`pr-metadata.json`、`source-absorption.json`、`current-head-checks-114-121.json`、`current-head-checks-128-meta6.json`。上述 checks 证明各自旧 head，不证明此次新本地提交已经通过 Hosted CI。

## 3. 官网独有内容承接与实际修复

### 3.1 #114

- 自 merge-base 的 22 个变更路径中，main 有 4 个完全相同的 blob：Terms 路由、Terms 正文、公共法律 CSS、Jimson 历史交接文档。
- 对原 `components/public-privacy-page.tsx` 的静态对象和 main 的 `lib/website-privacy-content.mjs` 做逐对象比较：中英文各 13 节，JSON 完全相同；SHA-256 均为 `9b764455a997eb37933ae187e702ad17f16d4e6006348986e3d631c003aa70cd`。证据：`114-privacy-semantic-absorption.json`。
- main 保留更严格的唯一正文/版本/hash/日期批准校验；旧环境正文不得覆盖 source。该能力不能被 #114 的旧静态路由回退。
- 独有未承接项：ContactSections、独立中英 `/contact` 路由及 SEO、四地联络与邮箱、About → Contact、目录/compact footer Contact 入口、可键盘访问的法律导航与移动端布局，以及 `WEBSITE_PRIVACY_TERMS_FOUNDER_REVIEW_20261129.md` 历史审阅记录。
- 本轮隔离修复只迁入上述网站能力，复用当前 `PublicLegalLinks`，保留 mainOrigin 与 prefetch 设置；将 `/contact`、`/terms` 纳入现有文档语言逻辑。历史审阅文档已通过文档-only 提交 `6905bd242ab5c2147241bbe703723d1f5994250e` 承接，并加历史来源提示，不被当作新批准。
- 本地提交：`4aa4161678465606f76b735c73845481b92d08de`；补丁 `114-contact-current-main.patch`。

### 3.2 #121

11 个增量路径涵盖四项教育服务详情、各阶段套餐、院校资料入口、收费/退款候选说明、版式及既有行为测试；未在 main 找到等同 blob。直接应用旧 patch 在 3 个文件因上下文漂移失败；按共同祖先逐文件三方迁入后，实际冲突仅 `education-landing.tsx` 的资料卡与下一步入口两个段落。已保留 #121 新资料卡/服务入口，并保留 main 的 Nova Hall 命名、匿名初评及咨询隔离。

本地提交：`8dad1581e2bd750ac47c8a00ed690ade09f092ea`，父提交为上述 #114 承接提交；最终 tree `35669e140b7f389f505d92d37977670698b0c96a`。补丁 `121-education-current-main.patch`。没有修改数据库、付款、CRM receiver、客户权威身份或隐私批准内容。

### 3.3 验证

| 项目 | 本轮结果 | 范围 |
|---|---|---|
| 锁定依赖安装 | PASS | 初次人为 90s 窗口不足；使用现有 bounded install helper 重试成功，未改锁文件 |
| TypeScript | PASS | `npm run typecheck` |
| 完整网站构建 | PASS | `npm run build`；保留原工具链 sourcemap warnings |
| 既有行为回归 | **24/24 PASS，0 skip** | locale、公共法律/咨询、唯一正文批准 hash、未配置 intake 503、幂等及 receiver receipt、教育分层收费、About/Contact、中英文 SSR |
| CRM / Canonical / 隐私正文差异 | **空** | 对当前 main 的受保护核心路径 diff 无变化 |
| 新提交 Hosted CI | NOT_RUN | 本地提交尚未推送，不能借旧 head 的 CI 冒充 |
| 真实业务 / 发布 | NOT_RUN | 未启用线上接收或使用真实身份 |

日志：`website-build.log`、`website-typecheck.log`、`website-targeted-tests.log`；机器台账：`website-local-validation.json`。工作树 `/workspace/scratch/e0eb0a633109/work/website`，功能两提交与历史归档文档提交均可单独审阅/承接；完整最终 head `6905bd242ab5c2147241bbe703723d1f5994250e`，tree `909e56c357e6424a3096b1783a916cbd580e6959`，功能树不变。

## 4. 收费与法律批准来源

[#121 的 2026-11-28 评论](https://github.com/yvettfang-netizen/phoenix/pull/121#issuecomment-7236355236) 明确记载 Founder 确认高考四档：RMB 19,800（香港 4 校）、39,800（香港 4 + 综评 2）、49,800（香港 4 + 澳门 4 + 综评 2）、69,800（香港 4 + 澳门 4 + 英美澳任选两国各 4，不含综评）。该已记录决定应保留；没有依据将其替换为旧对话记忆中的 59,800。

#121 当前 source/body 的后续学术衔接候选为 138,000 / 258,000 / 398,000，课时分别 150 / 300 / 500；各项课时分钟数、交付组织、缺课/延期、退出退款和成本仍未形成完整发布批准。本轮不改价，也不把营销候选当正式合同。对已有明确批准记录不重复索要同一批准。K12 未定报价不补造。

[公开摘要] 已审查历史内部材料；内部价格与私有检索明细不公开，不作为本轮对客批价。现行公开来源为#121的11/28批准记载，剩余合同字段仍待确认。

法律正文的既有主体/邮箱与条款内容已经继承，但实际邮箱收件、隐私请求处理、第三方服务/托管与跨境安排、保留与删除/备份处理、生效日期及内容 hash 对应的发布批准仍要真实验证。当前源逻辑继续 `draft/noindex`；未把任何未核实项标成 PRODUCT_ACCEPTED 或 RELEASE_READY。

## 5. #128 四境与 Family / 教学的真实依赖

[#128 Website run 46826299009](https://github.com/yvettfang-netizen/phoenix/actions/runs/46826299009) 在当前 head 完成 typecheck、lint、npm test、实际 V5 浏览器 smoke（合成、无真实角色访问）、授权组件/handler 合成 provider 回归。浏览器证据 artifact `15576838982`，审计 artifact `15577423447`；GitHub test-merge 为 `e3a3b8674e965e3d38ad09cf0b57a199d1be35e9`。仅核实元数据与 job step 成功；本轮未把截图包视作真实用户验收。原始记录：`128-hosted-step-evidence.json`。

`git merge-tree --write-tree` 实际结果：

- #128 与 #132 `6e39ef640ce8ef3af60a9a70702f39191da53ff1` 无重叠文件，exit 0，组合 tree `4407806db6bc3e55fc73ecfd4b406c9f408a0ac6`。
- #128 与 #122 `ad48e3565839a390138101f4bcbc59ce569a42a0`，以及后来 `7b309f4cf6fafd3d4415b06943360489c6d91f24`，都仅在 `identity-residence/route.ts` 和 `identity-member-residence/route.ts` 产生 add/add 冲突。
- 差异涉及权限接入：#128 使用 development + loopback 限定的 familyP1Auth；#122 使用服务器托管的 customerAuthConfig/Canonical provider。底层 handler 仍校验各自开关、provider、same-origin、session、用途授权。应以 #122 作为统一接入候选，重新跑 #128 default-off 与 #122 allowed/denied/revoked 回归，不能只消除文本标记就宣布接线通过。

证据：`128-candidate-overlap.json`、`128-122-updated-merge-tree.json`。具体接口差异已发给 B/C 协作工程代理。

四境当前代码没有重建 PEAK/NEXUS 工作台：只提供固定 `/nova` 与 `/realms/qinglong/corporate-os` 受控导航，默认 off，显式说明导航 flag 不授予权限。现有 Family Center / Nova Hall 工作区被复用；成长记录无权威数据时仍显示 pending，不合成日期/积分/学员结果。真实 Core、跨站会话、Canonical、授权撤回与审计链仍待 Jimson 的已授权环境接驳。

## 6. 已发布源码事实与 Meta 精确复现

| 已有 Site | 既有版本 / source | 本轮读取结果 |
|---|---|---|
| [V5 官网候选](https://phoenix-nova-v5-candidate.yvettfang.chatgpt.site) | V32 `3befb0402c6d3723cf6caec7c1996c9e3878703c` | deployment `appgdep_6b0d49b255088191be94bf053364c9ca` succeeded；2026-11-30；实际源码已读取 |
| [Phoenix Meta](https://phoenixmeta.yvettfang.chatgpt.site) | V70 `67be784e8a50a57c85f350ef1fca52592fdcab5d` | deployment `appgdep_6af729dc10f4819190addb4a4040bed6` succeeded；2026-11-13；实际源码已读取 |
| [既有观澜台](https://phoenix-nova-operations-cockpit.yvettfang.chatgpt.site) | V9 `775acaf8ca20ac665f32d2212e85bf1dcf71f711` | 既有 source 与原图可读；未替换原工作台 |

子代理初次源凭据返回 Work session delivery 403；root 在同一用户授权会话取得正常源读取并复用原项目，`publish_on_push_accepted=false`。此项访问阻塞现已解除，不能在最终台账沿用“Meta 完整源码未知”。相关元数据：`sites-verified-versions.json`。没有推送、保存新 Sites 版本或部署。

V5 V32 与 main 的逐 tracked-file 比较：367 相同、86 不同、33 仅在线源、204 仅 main。与本轮网站本地候选：366 相同、87 不同、33 仅在线源、208 仅候选。线上独有文件含旧 D1 schema、历史页面/素材和发布课程展示，不能直接全树覆盖；应用源映射与有效能力承接要纳入 release gate。证据：`v5-live-source-comparison.json` 和 `live-*.diff`。

Meta 精确复现步骤已真实执行：

1. root 取现有 V70 源，独立工作树 `/workspace/scratch/e0eb0a633109/work/website-meta6` 固定在 `67be784...`。
2. 对 #6 `candidates/meta-v33-sites-v70.patch` 执行 `git apply --check --unidiff-zero` 与 apply，均成功。
3. 从真实 Cockpit V9 复制 `site/hetong-crystal.webp`，原图 SHA-256 `83caba5d5d437a12743ddcb5e94ba92226744fa7611c1c1294784ecded4caa71`，与既有候选记录一致。
4. `git write-tree` = **`f41ec7850f6e852802fae5a5c9c5d7f89a96de2e`**，精确匹配 #6 既有候选，不是重建平行后台。
5. 真实本地 npm install:ci、build、TypeScript 和全套现有 17 tests 全通过。记录 `meta-build.log`、`meta-typecheck.log`、`meta-tests.log`。本地复现提交 `3e9e5a6fc004d5f9b7107d55b6caa3375ef19e06`，仅用于复核，未推源仓。

完整源确认：`.openai/hosting.json` 的 d1/r2 均 null；CorporateSummary 明确私有员工工作台待绑定；FounderOverview 明确没有已授权管理范围；Goal 入口维持 HANDOFF_REQUIRED。17 项测试是编译应用和合成身份/本地持久化行为测试，不是 Core 原生运行或真实 STAFF UAT。

## 7. 尚未清除的实际门禁

| ID | 阻塞 | 最小下一操作 / Owner |
|---|---|---|
| EF-01 | 网站净增已保存至既有 #121，新 head Hosted CI 待跟进 | 远端 `6ea9d225fcff946b15fd7bb45f6f222688b23d1f`，tree与已验证本地完整树一致；保持 Draft，等待新 head CI；工程负责人 |
| EF-02 | V5 已部署源仍旧 D1/无咨询与隐私新链；源与制品差异大 | 对 V32 与目标 head 建立源/制品映射，核实际开关与旧 DB 只读证据、备份和回滚。不得据此执行 DB 修改；Jimson |
| EF-03 | 法律运营及正式发布绑定未验证 | 同一隐私正文 hash、version、生效日期，邮箱回执、保留/删除/备份规则实证；Jimson + Founder / 法律审阅 |
| EF-04 | 套餐范围及合同细节尚未统一 | 保留已有 11/28 已确认四档，补齐课时/交付/退款/K12 未决项及统一版本引用；Founder + 业务负责人 |
| EF-05 | #122 × #128 两路由冲突已在本地组合解决；新组合 Hosted/UI 未验 | 组合 2fde3197 保留 #122 全 135 路径、#128 除两 wrapper 外全 17 路径；build/TS/61 测试 PASS。保存既有候选并重跑实际 head Hosted/Browser，再做真实身份验收；Family OS 与四境工程负责人 |
| EF-06 | Meta 初始候选 3 critical / 17 high；新修复审计已降为 0/0 | 已复用 V5 支持的依赖版本并由 npm 生成锁文件；新锁干净安装/构建/TypeScript/全部原有17测试已PASS，最终结果单列安全修复回执；工程负责人 |
| EF-07 | PEAK/NEXUS/Core/Canonical/Goal 原生绑定未跑 | 提供已有私有环境、运行 SHA、Gateway 路径、可撤销受限身份引用、审计只读路径及已核回滚引用；Jimson |
| EF-08 | 当前视觉/教学/业务候选未获真实产品验收 | 在同一候选完成手机/桌面角色旅程及拒绝场景；Sophia/Founder；不使用未授权真实学生资料 |

## 8. 五层状态

| 能力 | CODE_MERGED | TECHNICAL_PASS | PRODUCT_ACCEPTED | RELEASE_READY | PRODUCTION_VERIFIED |
|---|---|---|---|---|---|
| #114 隐私/Terms 已承接部分 | 部分语义已在 main；PR 本身未合并 | 原 head Hosted PASS；正文相等 PASS | 未核实 | HOLD | 未核实 |
| #114 Contact + #121 本轮网站净增 | 否；已保存到远端 #121 | 相同tree本地 scoped PASS；新 Hosted 由root跟进 | 未核实 | HOLD | NOT_RUN |
| #128 当前四境候选 | 否 | 原 head Hosted 26/26；#122 ab5 组合本地 build/TS/61测试 PASS，新组合浏览器未跑 | 未核实 | HOLD | NOT_RUN |
| Meta #6 原候选 | 否 | 可复现/构建/17测试 PASS；原锁安全审计 FAIL | 未核实 | HOLD | NOT_RUN |
| Meta #6 安全增量 bed1f179 | 否；本地证据待保存现#6 | build/TS/17测试/strict audit均PASS；仅合成应用范围 | 未核实 | HOLD（真实绑定未验） | NOT_RUN |
| 网站与 Meta 真实业务绑定 | 部分基础代码在 main / 旧 Site | 分段证据；整链未验 | 未核实 | HOLD | NOT_RUN |

## 9. 本轮可审阅结果

- `114-contact-current-main.patch`：已经在 main 上验证的 Contact/法律导航承接。
- `121-education-current-main.patch`：已经在 current main 上完成三方冲突解决的 11 文件内容承接。
- `website-local-validation.json`：精确 SHA、tree、24 项测试与核心路径零差异。
- `128-hosted-step-evidence.json` 与合并冲突 JSON：真实 current-head Hosted 与组合依赖。
- `sites-verified-versions.json`、`v5-live-source-comparison.json`：已部署来源/能力差异证据。
- Meta 原候选重建 tree 与 17/17 日志，及原始依赖审计 JSON；安全修复结果将在 `META_SECURITY_REPAIR.md` / `meta-security-validation.json` 中单独固化。

main 合并、Sites 发布、数据库或正式 Rulesets 修改仍按用户本轮边界单独审批。历史 PR 的 close-only 收敛按真实承接条件核对，由 root 统一记录和执行：#114 现已被远端 #121 全部承接，可 close-only，独立证据见 `PR114_CLOSE_ONLY_EVIDENCE.md`。#121、#128、Meta #6仍需保留；都不因数量目标豁免运行或发布门禁。

## 10. 最终状态更新

- root已把完整网站候选保存到既有#121，新远端`6ea9d225fcff946b15fd7bb45f6f222688b23d1f`，tree`909e56c357e6424a3096b1783a916cbd580e6959`；本子代理又通过API独立核验tree/父提交。base已调main，仍Draft、未合并；新Hosted CI由root跟进。
- #114原始完整法律SSR断言已追加独立执行，1/1 PASS；原24项回归与此补充证明共同支持close-only承接核验。
- Meta安全修复最终提交`bed1f1794ea16b79f05442f42c6d67f91f27ab37`，tree`45df8391ea61fa3052e206c30341df1e771c15ab`；strict audit 0 critical/0 high/4 moderate，build/TypeScript/17测试全部PASS。修复补丁采用zero-context并检查没有成员/测试身份邮箱。仅新增可复现候选证据，不改变旧Site生产状态。

## 11. #128 与最新 Family 候选组合补充

详见 `FOUR_REALMS_FAMILY_COMBINATION.md` 与 `128-122-combination-validation.json`。本地组合 `2fde31979992d343621372be674661273743a17b` / tree `c926199fd61e90504f020434c0e8bb7bc98d4f3e` 采用最新 #122 ab5 的两个 residence wrapper，保留 #128 四境界面。TypeScript/build/61 测试全部 PASS。只含两条 wrapper 的补丁已生成供既有 #128 采用；没有推送、PR 合并或部署。本组合浏览器 Chromium 下载因官方 CDN HTTP 403 失败，保持该项未验证，不沿用原 head 的浏览器结果。

## 12. #128 独立修复完成

按照 root 的最小范围复核，另从原 #128 dd422 独立建树，仅应用两个 residence wrapper，未携带 #122 其他改动。本地提交 `244c2bcca5dada532b5284434aeb5769bc4b501f`，tree `bf902a615cccc490c1a83f9196d040680aa44c89`。typecheck/build、41 项既有回归、19 项真实编译 Worker HTTP 授权/拒绝/撤回门禁全部通过。依赖已在 main 的逐 blob 证明，以及与 #122 ab5 无冲突且精确复现已测 c926 组合树的证明，见 `FOUR_REALMS_STANDALONE_REPAIR.md` 和 `128-standalone-validation.json`。root 可将仅两文件保存既有 #128，再跟进新 head Hosted CI；此处没有执行远端写入。

## 13. 新 Hosted 失败与最小补修

详见 `HOSTED_FAILURE_FOLLOWUP.md`。#121 6ea9 的两次Health失败均为新增Contact RSC自动预取触发本地健康演示零请求断言；本地最小修复416ec436/tree e386baea只改两行，typecheck/build及原family Browser off/on共26项PASS，待root保存及新head Hosted。#128 02b92的Catalog同run PG16 PASS、PG17在恢复后browser replay超时；业务根因未证，root仅重跑失败job，本子代理没有猜改业务、放宽断言或增加sleep。

最终 Hosted 交接：root 报告 Contact 两行修复已保存 #121 `2335a79aff12b4bb55fe7fd312872c2d318fdec5`，tree e386baeac6461630dd6027229a9aaf521969f63e，与已验本地一致；#114 已 close-only。Catalog PG17 attempt2 job143732461208 本次最后独立读取仍 IN_PROGRESS，根因未证，无 Catalog 源码改动。所有本地 health preview/test/workerd 残留已检查为0。
