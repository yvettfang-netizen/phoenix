# REMAINING_BLOCKERS

更新：2026-12-03（Asia/Shanghai）。仅列有实际依据的未完成事项；“未验证”不等同失败或不存在。技术结论限定在精确来源和实际执行范围，不代替产品签收或发布授权。

## 固定证据与当前范围

- 初始 47 条来源中，#25、#26、#92、#106、#111、#114、#130、#134 已执行 close-only；当前开放 **39 条（Phoenix 34 + Phoenix Meta 5）**，8/8 来源分支保留。归档不代表数据库、服务或有效能力已物理退役。
- #131：4ac/main 常规全量最终 **48/48 PASS**；700 的空矩阵 aggregate 失败保留。fbf0/docs-base 经外部修复后最终 **6 PASSED / 42 NOT_APPLICABLE / 0 缺失证据**，Hosted 和本地原合同各 93/93，另有 17/17 本地边界探针。最后固定 Head `85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073` 自身的 run46961571762 现已完成：17 个 fallback workflow 实际调用，最终 **48/48 PASS**，called Website 五项来源被总门禁接受；同 Head 52 checks 为 50 success / 2 skipped。Base 仍为隔离 docs-base、不是 main；不继续追 Head。[docs-only 附录][ci-final]、[85ae 最终附录][ci-fallback]
- #122 固定 `917be2971c3d5252e876fc2ecf02ab3019bd3db1`：Hosted run `46961529704` 成功，PG16 job `143750624115` / PG17 job `143750623392` 各自完成 server build、4/4 unit、11/11 PostgreSQL 断言组。review、独立 approval、revocation、批准版 PDF/XLSX、固定版本原件交付及干净数据库的项目/review 恢复已有实现与限定技术通过证据。root 对同 SHA 的冻结检查另确认 34 checks 全部 success。原 c082 恢复补丁核心已承接，只封存参考，不再要求另行写入。[Hub 最终附录][hub-final]
- #121 `2335a79` 和 #128 `02b92c23` 的精确 Hosted 快照各 26 checks 全部成功；#132 `12ea3b8d` 为 30 checks 全部成功。#128 首次 Catalog 恢复 UI 间歇失败的根因仍未证明，不能因重跑成功删除记录。

## 未完成事项

| ID | 具体缺口 | 已完成的前置工作 | 下一动作与责任人 | 解除证据 |
| --- | --- | --- | --- | --- |
| A-01 | #131 G-03 已知业务运行路径 + 未知路径混合调度，以及 G-06 当前实现的 same-run retry 仍待 | 4ac 常规全量 48/48；fbf0 docs-only 6 PASS / 42 N/A；85ae 的未知路径 FULL_FALLBACK 最终 48/48，17 个 workflow 与 called Website 来源全部通过。85ae 伴随安全文档，没有已知业务运行路径；它不是混合去重或 retry 验收 | CI 操作者/Jimson固定最终实现与 main 合并 Base/Head，审清相关差异；补 known-runtime + unknown 混合路由去重和当前实现 retry。700/946 历史失败、旧 retry 的原 SHA 继续保留 | 实际 Head/Base/merge/run/attempt、适用检查及五 Required 成功、完整调度且不重复消费者、最终 aggregate；不重复要求已通过的 docs-only、未知路径 full fallback 与 called Website 场景 |
| A-02 | 完整管理员门禁配置与实际净构建收益未证 | main 摘要确认五 Required 与 app 15368；底层必要命令/PG 矩阵保留，fbf0 对应五项实际成功 | Jimson只读提供完整保护、有效 rulesets、Actions/Environment/merge queue；Codex完成同输入旧新比较 | 不修改正式规则；记录 runner/billed 用量并计入 producer、路由、压缩、传输和 fallback 成本，不能用减少选择项或理论上界替代净收益 |
| B-01 | 非 loopback 可信教学 Provider 与真实角色未接 | #132 12ea 同树 PG16/17、恢复、浏览器及 Hosted 30 checks 通过 | Jimson/Core提供获准私有入口及 Teacher/Student/Guardian/session/Consent；Sophia执行已指定 60 分钟试点 | 同版本正向、跨家庭、到期/撤权、清屏、会议及发布摘要回执；真实学生资料仅在授权环境使用 |
| B-02 | 完整教师教案与音频附件未完成 | 复用既有两份文字模板、teacher-review 与正式发布能力 | Codex/教学负责人按既有文档和对象权限接入，可与真实环境准备并行 | 完整教案仅教师可读、学生题目与答案隔离、附件授权及恢复证据 |
| C-01 | Student Hub 尚未进入真实入口 composition | 917 的资料、材料、确认、共享、review/approval、导出/交付与 scoped 恢复已通过上述 Hub Hosted 范围 | Jimson提供 live Core resolver、既有 Family/微信入口、真实 staff 组织及 approval assignment 来源、可信 keyring/部署存储；Codex复用现有入口接线 | 同环境来源、会话、实际角色授予/撤销、密钥引用、隔离与失效拒绝；秘密不入仓库 |
| C-02 | 真实家庭、顾问、独立批准人的业务验收与申请流程等价尚未成立 | 917 已实际验证项目 scope、组织隔离、固定版本、draft/独立批准、自批与旧 revision 拒绝、家庭可见性、撤回和批准报告交付；不再列为能力完全缺失 | 业务负责人/具名验收人按既有 Education application 与 Service Project 完成同案申请状态、顾问跟进、批准内容、家庭确认和撤回验收；#9/#27 保留至逐项业务承接成立 | 获准环境真实角色及可追溯签收、明确 report/review/snapshot/version、跨组织拒绝和同案完整流程；不可借用仅 HEALTH 适用的 project_subject_authorizations |
| C-03 | PDF/XLSX 与固定版本原件的目标设备、呈现和原生微信体验未验 | 917 Hosted 已验证 PDF 文本/字节、XLSX ZIP/worksheet 内容与隐私、批准版本及材料原件字节，拒绝旧版/草稿/错范围/撤回 | 产品/业务负责人用同一批准版本完成目标设备 PDF 字体分页、实际表格软件及 Family/微信下载体验验收，可与 C-01 环境准备并行 | 精确内容/版本对应的呈现记录、下载再授权与端侧同案流程；不得把结构测试写成视觉或产品验收 |
| C-04 | 原 1494235f 候选未在已核范围找回 | 两 Git 对象库、已知目录、两个远端及近期相关交付已查；parent 存在，原 commit/tree 未见；917 新能力不能证明原对象已恢复 | Jimson对 V7 原工作区/授权备份只读救援，与现有统一 Hub 验收并行 | 原 commit1494235f、parent6e0860、tree01a2009e 三者核对；原对象 bundle verify 与 digest。未找回不写成“已丢失” |
| C-05 | 异机、密钥与完整业务/访问审计灾备尚未验证 | 917 在隔离 cluster 的干净数据库恢复 29 表，经新 HTTP 实例实际比较固定快照、批准 review、XLSX 内容和原件字节，并继续拒绝错范围、替换旧快照及撤回 | Jimson/运行负责人提供批准灾备目标、独立 keyring 恢复及会话解析供应，按统一恢复门禁验证 | 独立主机/密钥恢复、全量业务与访问审计范围、RPO/RTO、retention/purge 与恢复后权限；当前 scoped logical recovery 不等于生产灾备 |
| E-01 | V5 当前线上 V32 与 main/新官网候选不一致 | 真实源码/部署元数据/逐文件差异已取；#121 233 修复及 Hosted 26 checks 已通过 | Jimson提供批准私有目标，Codex完成有效线上独有能力映射与同版本制品构建 | source→build→artifact→runtime、同案咨询→唯一 CRM、旧路径消费者、回滚证据 |
| E-02 | 收费合同和法律运营细节尚未统一签收 | 保留可追溯四档决定与 main 唯一隐私正文 hash；未改价 | Founder/业务负责人补课时、交付、退出退款、K12 未决字段；运营验证邮箱与隐私请求处理 | 固定内容版本/hash/生效日、实际接收和删除/保留执行证据 |
| F-01 | PEAK/NEXUS 真实 Gateway/Core/Canonical 绑定缺证 | #128 两路由权威冲突已修；41+19 测试、历史 ab5 组合 61 项及当前 02b Hosted 26 checks 通过 | Jimson继续四境 Phase A A–E 只读回填；Codex在最终固定组合验证浏览器与授权 | 同环境 gateway/upstream、身份 issuer/JWKS 引用、角色 mapping、TLS、PG37 账本、撤权、回滚点；不将旧 ab5 组合证据移给 917 |
| F-02 | Meta 修复尚未发布，真实私有治理范围未验 | 原 tree 已复现，修复应用 tree45df 编译/17 测试/audit high/critical 0 通过，证据保存在 #6 | Codex/托管人保留现有项目，先完成同版本私有运行与角色验收 | STAFF/Founder 授予/撤销、CRM/Family 同案投影、Goal 真实回执；HANDOFF_REQUIRED 不能改写成成功 |
| T-02 | #128 首次 Catalog 恢复 UI 间歇失败根因未证 | attempt2 PG16/17 成功，02b 最终 Hosted 26 checks 全成功；首轮失败记录保留 | Codex/CI 负责人比较首轮与重跑的日志、状态时序及环境，按具体原因修复或给出有证据的环境结论；不以反复重跑替代诊断 | 可复核根因、必要的定向回归或环境证据；成功重跑只证明该次运行成功 |
| R-01 | 最终组合、产品签收和具体发布授权未成立 | 代码、技术、产品、发布、生产五层已分开；上述独立技术范围更新后没有自动晋级 | 按 MERGE_SEQUENCE 与统一门禁固定最终版本，由相应负责人签核 | 精确组合 SHA/tree/制品、适用场景通过、真实产品签收、明确发布范围/窗口/监控/回滚及既定审批 |

A-01/A-02、B/C/E/F 真实接线、内容签收和原候选救援可以按依赖并行；最终组合验收须等待选定候选来源冻结，生产发布须等待 R-01。真实运行依赖继续使用 Jimson 现有工作台和统一上线门禁，不要求重复创建任务或重复批准已明确战略。

过期 T-01“新增 Hosted 待收尾”已移除；已通过的 #121/#128/#132 Hosted，以及 917 的批准报告/原件交付/项目恢复，不再列成未实现。源码可读、既有组合冲突和 Meta 原高危依赖问题已处理。所有 PR/代码/对象保全与真实服务物理退役分开；未证明旧 D1/数据库无消费者，不删除数据库、停服务或声称已降低运行成本。

[ci-final]: ../evidence/phase-a/fbf0-review/CI_FBF0_PLACEHOLDER_REVIEW.md
[ci-fallback]: ../evidence/phase-a/CI_85AE_FULL_FALLBACK_APPENDIX.md
[hub-final]: ../evidence/phase-c-hub/STUDENT_HUB_917_ABSORPTION_REVIEW.md
