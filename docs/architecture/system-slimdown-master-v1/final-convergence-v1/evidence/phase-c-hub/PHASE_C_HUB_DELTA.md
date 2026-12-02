> 历史分阶段证据：本文件保留其各自注明的SHA/观察时间。后续保存、关闭及Hosted终态以本目录FINAL_CONVERGENCE_REGISTER、terminal-candidate-checks和专项终态附录为准，不迁移旧绿灯。

# Phase C — Student Hub 最新候选实证增量

核查日期：2026-12-03（北京时间）。本报告补充 `phase-bc/STUDENT_APPLICATION_CAPABILITY_MATRIX.md` 的旧 `7b309f4` 快照，不能用旧矩阵否认本次已发生的并行实现。

## 0. 最终冻结快照：ab5ab8f9

在 53aef 验证后，既有 #122 又收到并行提交 **`ab5ab8f94bebb3960ff050f2159cc02f763e9e37`**（Record source-bound Student Hub field confirmations），tree **`430c882cc4bfd554d05665fdab89cdd4ac174d71`**。本次已审其 11 文件的实质增量，并在新精确 head 重新 typecheck、build、运行 **PG16 与 PG17 全部 HTTP / restore harness，均 exit 0**。两版分别输出七组 PASS。日志为 `typecheck-ab5ab8f9.log`、`build-ab5ab8f9.log`、`pg16-ab5ab8f9.log`、`pg17-ab5ab8f9.log`；完整 blob、摘要、范围在 **`validation-manifest-ab5ab8f9.json`**。工作树干净，仍无本轮源码改写。

新增验收通过的是材料当前版本下 `/field-review` 的 GET / POST：解密原件生成 evidence index / 页或段落来源；显式 USE_EVIDENCE、KEEP_CURRENT、NEEDS_HUMAN_REVIEW；现有档案或同材料竞争值冲突需明确 acknowledge；私自传入 value 拒绝 422；旧 profile / review 请求拒绝 409；旧版本和已撤回材料拒绝；Core 姓名不随资料确认修改；图像扫描件生成 MANUAL_REVIEW_REQUESTED、保持档案；review 为 append-only，并绑定文档版本、输入/结果档案 revision；加密备份恢复后确认记录和拒绝状态一并保留。

因此，下面 53aef 来源快照中的“字段确认尚未完成”已被 **ab5 的 Family 字段确认适配**推进。Family 确认仍不等于顾问审核、官方核验或 PRODUCT_ACCEPTED；正式 profile review 仍为 UNVERIFIED。**顾问审核、跨组织/项目 snapshot、Family/微信客户端接线、状态产品流程、原 PDF/XLSX 导出、正式 runtime 与发布仍未完成。**

ab5 与已保存 #132 `12ea3b8df11023f4550f12c4bcfe1bfd3e16726c` 的 merge-tree exit 0，组合 tree **`9825169f96e98fdb504130a4056e1839cd012062`**；仅为 Git 组合证据，未运行该组合的全系统业务测试。正式 0001–0037 与 main 差异仍为 0。

原 4 项单元测试没有在 ab5 再跑；测试文件与其 parser/checklist 源码 blob 全部与实跑过的 53aef 相同，有 manifest 对照。新增字段确认实际经过两个 PG major 的 HTTP 和恢复测试，未将旧单元 PASS 标签冒作新全套测试。

ab5 的 Actions fresh 查询检索到 5 条全在 queued / pending，仍未看到新 Student Application Hub workflow 的该 SHA 运行，见 `remote-ab5ab8f9.json`：Family Student `46951004305`、Canonical0037 `46951004252`、Canonical0035 `46951004466`、Family P1 `46951004581`、Website `46951004726`。本轮证据冻结于 ab5；后续 head 变化须单独评估，不能将本次 PASS 自动赋予更晚提交。

## 1. 已实跑来源快照 A：53aefbd2

既有 Draft [#122](https://github.com/yvettfang-netizen/phoenix/pull/122) 已由另一执行链推进到 **`53aefbd2b92ec719560026b787d66e5d077a1a87`**，tree **`5eec8f6c7c11cdd24374077493c6e7e5bcdc626e`**，base 仍为 `main@51eccfdf5d19c2d75204b97f280c3a50f921726e`。PR 未合并、Draft。新代码真实完成了此前缺少的 Family 学生档案版本化 HTTP，以及原始材料加密持久化、当前版本下载、替换、撤回和隔离恢复适配。优先复用该进展，未创建平行实现。

本次在独立工作树 `/workspace/scratch/e0eb0a633109/work/student-hub` 对该精确 head 重新构建并实际运行 Node 24.22.3 / PostgreSQL 16.16 与 17.12。所有下列范围通过。无源码修改、无新增本地实现 commit、无远端写入、无正式数据库安装、无真实学生资料。冻结教学树未修改。

## 2. 实际执行与证据

| 验证 | 实际结果 | 日志 |
| --- | --- | --- |
| Education server `npm run typecheck` | exit 0 | `typecheck-53aefbd2.log` |
| Education server `npm run build` | exit 0 | `build-53aefbd2.log` |
| `npm test -- --test=student-application-hub.test.js` | 4 / 4 PASS | `unit-53aefbd2.log` |
| `profile-http.mjs 16 <native-bin>` | exit 0，六组真实 HTTP / PostgreSQL / 恢复断言 PASS | `pg16-53aefbd2.log` |
| `profile-http.mjs 17 <native-bin>` | exit 0，同一组跨版本断言 PASS | `pg17-53aefbd2.log` |
| 正式 0001–0037 与当前 main 的文件差异 | 0；测试仅在随机名 disposable 数据库安装两份新 forward candidate | `validation-manifest.json` |
| 最新 #122 与已保存 #132 的 Git 组合 | merge-tree exit 0；树 `d15ddfe397f3364126852ae1942ca8a88bad0d63` | `validation-manifest.json` |

PG16/17 各自实际验证：TLS CA 与 hostname 绑定、错误 hostname 拒绝、明文连接拒绝；独立 migrator / app / binder，运行角色无法直接读私有表或签发 ticket；两个学生可由同一合资格监护人管理、跨家庭及无授权学生拒绝；同时创建同一档案只能产生一个成功版本，另一请求 409；追加版本不可原地修改；成年核实后监护人失权，本人另行同意后沿同一 Canonical student 继续版本链；撤回同意与会话丢失后拒绝。

材料验证实际经过 loopback multipart 传入大于 512 KiB 的 DOCX，解析段落来源和 NEEDS_CONFIRMATION 保留，digest/原始字节一致；同一幂等键同内容重试不增版本，内容冲突 409；替换增加不可变版本，旧版本下载拒绝，旧 revision 写入拒绝；撤回后的下载拒绝；DOCUMENT_READ 撤回仍允许本人执行撤回操作；跨学生/跨家庭访问拒绝；原件及解析元数据实际以 AES-256-GCM 密文入库；错钥读取 503；备份篡改解密失败；新数据库重建 schema 后恢复档案、原件与授权状态，字节和摘要一致，被撤回及失权数据继续拒绝；恢复不带入活跃会话或待兑换 tickets。

PG 二进制采用既有验证过的固定 npm 包与 SHA-512（与新 workflow 一致）：16.16.0-beta.19、17.12.0-beta.19。日志摘要与源文件 blob 在 `validation-manifest.json`。

## 3. 精确能力承接更新

| 要保留的能力 | #122@53aef 实际状态 | 尚未完成 |
| --- | --- | --- |
| 简历优先 / 引导填写 | 现有 Canonical student 的 RESUME_FIRST / GUIDED 档案草稿与 immutable revision；education/scores/languages/experiences/certificates/essays；明确 SELF_REPORTED / UNVERIFIED | Family OS 与原生微信产品 UI、字段确认、人审 |
| 原始材料上传 | 10 MiB bounded multipart；PDF/DOCX/JPG/PNG；同一原件验证后 hash/解析；附加 EDUCATION DOCUMENT_READ 授权 | 真实 Core 会话和正式 runtime 的配置接驳；实际设备验收 |
| 材料解析 | PDF 页、DOCX 段落证据；图片人工复核；持久化 parser status 与 evidence | 解析建议的逐字段确认、人工审核状态变更，不得自动覆盖官方教育记录 |
| 版本与原件 | 复用 docs.documents/document_versions；追加版本、当前版本下载、幂等、撤回、密文原件事务一致性 | 项目快照、历史版本产品呈现/授权规则；现有 endpoint **只释放当前版本** |
| 备份恢复 | 本地 PG16/17 实跑 Hub 范围加密逻辑备份到干净测试 DB，恢复后重验授权 | 目标主机全库灾备、密钥保管、轮换、到期清除、真实存储容量与运营流程 |
| 顾问跟进 | 保留统一 Service Project / Workbench；本增量只允许 CUSTOMER + FAMILY，不新增旧 staff-code 登录 | Hub 的 organization/project/subject/Consent/版本 grant 联合检查与跨组织拒绝回归 |
| 申请状态 | 既有 education.applications 与 application_status_events 仍为状态权威 | Hub/项目/申请的正式对应和产品路由；不能把材料 parser status 当申请状态 |
| PDF / XLSX | #9 / #27 旧 renderer、测试及来源仍保留；本增量未谎称承接 | 经批准的 report id/version、profileVersion、内容/人工审核、项目 grant / snapshot 后才能接原 renderer |

新增提交为 `57149395c420186d64ac013ebddefdba5f5ba5aa`（profile）与 `53aefbd2b92ec719560026b787d66e5d077a1a87`（materials）。相对 7b309，共 13 文件、1286 additions / 5 deletions。本次核查确认其为新来源实现，**不是**历史待救援 `1494235f539ffe75bad301b5e00d181691b616b1`。

## 4. 仍缺少的具体契约与运行边界

1. **运行注入尚未完成。** `server/src/http/app.ts` 支持显式注入 `studentHubProfile` / `studentHubMaterials`。检索 `src/index.ts` / 配置与全 `src` 后，真实运行入口尚未创建这些依赖；目前实际运行来自隔离 harness 的 compose。缺的是获授权环境的 live Core resolver、分离 app/binder 凭据、服务端密钥 keyring/activeKeyId、retentionDays 与审查过的候选安装顺序。不能将合成 token Map 当真实 Core 登录。
2. **教育资料的 Service Project 授权绑定尚未完成。** 正式 `0034_m4_service_project_governance.sql` 的 `service.project_subject_authorizations` 本身只允许 `data_scope='HEALTH'` 和 `PATIENT_SELF/LEGAL_GUARDIAN`。现有 Education 通过 project subject、Consent、case assignment 等检查，不能直接冒用健康授权表来共享申请资料，也不能仅凭 ADVISOR 名称放开 Hub。需要明确既有 Education application / Service Project / organization / subject / document version 的组合 contract 与撤权语义。
3. **现有 manifest 不能冒作通用项目快照。** `docs.submission_manifests.target_kind` 仅允许 EDUCATION_APPLICATION / IDENTITY_CASE。新 Hub 未增加项目快照和已确认材料版本 pinning；应沿 Education application 的现有权威接入，不能把 Identity Case 或另一学生表当捷径。
4. **原报告渲染器有业务前置条件。** #9 `server/src/masters/exports.ts` 的 `ExportReport` 必须有 `id`、`version`、`profileVersion`、`content` 与可选 `assistance`。PDF 元数据写入版本和内容 digest，XLSX 包含获确认候选 JSON。新 Hub 只有 self-reported 档案和 NEEDS_CONFIRMATION / MANUAL_REVIEW / FAILED 的材料，不存在获确认的申请报告来源、人工批准状态、项目快照与导出授权 endpoint。不能把未核实 profile 填进 approved report 来宣称原导出已承接。PDF 还需要获授权中文字体路径；本次不新建报告权威或假数据。
5. **正式存储及数据保留未获发布验收。** 新 relation 是 Canonical 内的加密原件 forward candidate，仅在 disposable DB 验证。生产密钥保管、备份密钥分离、存储规模、清除/保留及 legal-hold 协调尚无目标环境证据。正式安装和真实材料处理仍需按统一发布门禁批准。

## 5. Hosted 与五级验收

本次查询 exact head 的 GitHub Actions API：仅检索到 `46949436637`（Canonical 0035，queued）和 `46949436502`（P0 learning catalog，pending）；未检索到新 Student Application Hub PG16/17 workflow 对该 SHA 的 run。见 `remote-53aefbd2.json`。这是该查询时刻的快照，后续由统一门禁刷新，不能沿用旧 SHA 的绿灯。

| 阶段 | 本增量状态 |
| --- | --- |
| CODE_MERGED | **NO**：代码已存在 Draft #122，未合 main |
| TECHNICAL_PASS | **有范围的本地 PASS**：精确 53aef 的 typecheck/build、4 unit、PG16/17 原件与恢复实测；Hosted 新 workflow 和全系统组合运行仍待证据 |
| PRODUCT_ACCEPTED | **NO**：尚无获授权真实人员、Family/微信/顾问业务验收 |
| RELEASE_READY | **NO**：运行配置、项目绑定、报告及正式 DB/存储门禁未清 |
| PRODUCTION_VERIFIED | **NO**：无生产操作或实证 |

与 #132 `12ea3b8df11023f4550f12c4bcfe1bfd3e16726c` 只有无冲突 Git 合并证明；不将 merge-tree 输出冒充合并后完整业务测试。冻结教学修复的单独验证仍以 `phase-bc` 既有完整 SHA 和日志为准。

## 6. 下一步与历史来源保全

继续既有 #122，刷新 Hosted 与运行入口接驳；复用 ab5 已实跑的 Family 字段确认，将教育资料 snapshot / grant contract 明确后，沿既有 Service Project 适配顾问人工审核、申请状态和原 PDF/XLSX。Jimson 负责获授权环境与真实 Core/密钥/存储运行前提；实际学生、顾问和监护人验收须由具名人员完成。本轮未对任何个人发送消息，统一 Notion 和门禁由 root 汇总。

旧 #9 的上传/解析已有明确承接，但报告及其他独有业务能力仍未整体迁移，因此不能按已全部吸收关闭。#27 的微信和客户端资产仍是后续来源；#25/#26 是否可由 #27 接替应使用独立血缘与能力证据，不由本报告替代。原候选 1494235f 仅在已查范围未找回，Jimson V7 工作区救援继续；不可用新 primitives 或新 profile/material 增量冒充该原 SHA。
