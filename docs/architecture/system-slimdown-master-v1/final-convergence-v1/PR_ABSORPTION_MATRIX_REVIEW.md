# PR_ABSORPTION_MATRIX_REVIEW

核验日期：2026-12-03（Asia/Shanghai）。本文件说明47行承接矩阵如何使用，以及初始来源、后续候选和实际处置之间的边界。

## 1. 覆盖范围与实际数量

初始清单为Phoenix42条、Phoenix Meta5条，共47条开放PR。初始源码与checks快照保留原始时间；新增证据记录在独立字段及附录中，不将后续Head覆盖成初始被审查版本。`remote_state_at_snapshot`保留原来的open，实际处置看`execution_disposition`、`pr_merge_state`和关闭回执。

本轮8条已实际close-only：#25/#26/#92/#106/#111/#114/#130/#134；均CLOSED / NOT MERGED，来源分支8/8复读保留。最后开放数量为Phoenix34+Meta5=39，距离25条以内仍差14条。矩阵继续保留全部47条来源，便于追溯，不能把47行误读成当前仍47开放。

| 分类 | 条数 | 处理含义 |
| --- | --- | --- |
| 唯一主候选 | 8 | 保留既有候选，按其具体运行依赖推进 |
| 已被主干吸收 | 2 | 源码事实成立，仍以该行剩余责任和关闭条件判定 |
| 已被其他候选吸收 | 0 | 本轮符合完整退役条件者归入具备关闭条件 |
| 仍有独立业务价值 | 13 | 保留源码与能力，未自动关闭 |
| 安全或技术阻塞 | 12 | 具体缺口和依赖见行内，不用数量目标消除 |
| 仅需历史归档 | 4 | 需完成历史保全与责任转移；尚未自动关闭 |
| 具备关闭条件 | 8 | 本轮已按精确证据close-only，未合并或删除分支 |

## 2. 八条关闭证据

| 来源 | 承接和证据 | 边界 |
| --- | --- | --- |
| #25/#26 | #27@8908983；祖先、R099/R100路径迁移、18关键文件与4原测试 | #27和#9继续保留，不代表全部旧申请能力已进入Family |
| #92 | main/#125保留8路径、精确被测文件与原PG16/17 Hosted | 本轮关闭不改写#92为merged |
| #106/#111 | #122保留23来源路径，焦点/浏览器及固定组合证据 | 真实身份、任务、撤回与产品责任继续交接 |
| #114 | #121基于main承接Contact、locale/SEO、法律导航和历史审阅 | 原唯一隐私正文和已合CRM保留；121本轮未合main |
| #130 | #131两触发项、6原命令、PG矩阵保留；#126先归档三原文与Gate A–E映射 | 不是Git祖先承接，不能声称由122吸收；剩余CI/runtime职责继续 |
| #134 | #13212ea的9变更路径/2239全树无丢失，源断言与模板保留，目标13runs/30checks成功 | 语义与同tree承接；远端12ea不含449为祖先，不冒称merge |

第一批证据先保存cdda3f4，第二批先保存1c6062d，再执行各次关闭。精确时间、SHA、目标及URL见`evidence/closure-receipts.json`，来源保全见`evidence/retained-source-refs.json`。

## 3. 当前候选与被测对象

| 候选 | 当前固定来源 / 实际技术结果 | 不能扩大成的结论 |
| --- | --- | --- |
| #131 | 85ae/docs-base@c632；Canonical46961571762未知路径+安全文档驱动17fallback，48/48，called Website5项通过；52可见checks50成功2跳过。另4ac/main正常48/48、fbf0/docs6PASS42合法N/A、93合同及17本地边界已证 | 当前Base不是main；known业务+unknown混合去重、当前来源retry及净成本未证。946/700失败完整保留 |
| #132 | 12ea/tree0d5，匹配本地22540整树；PG/浏览器/恢复和44项回归；精确Head13工作流/30checks成功 | 非loopback Provider、真实60分钟试点及具名签收未验 |
| #121 | 233/treee386；前序6ea承接114且保留main；当前仅两Contact链接修复，原Health两模式26项及精确Hosted26checks成功 | 旧线上V32不等于当前源码；咨询→CRM运行和合同/法律运营签收仍需实证 |
| #122 | 917/tree43bc；精确34checks全部成功，Hub PG16/17各11组、build与4unit；批准版PDF/XLSX/原件交付/29表项目恢复实际通过 | 不代表真实角色/端侧/文件视觉、异机密钥全审计灾备或旧来源完整等价。c082补丁未写远端，核心被917承接，仅作参考 |
| #128 | 02b/treebf90；仅两wrapper，41原+19Worker授权；精确26checks成功，Catalog attempt2双PG成功 | 第一次恢复UI间歇失败根因未证；新组合浏览器和真实Core/Gateway绑定未验 |
| Meta #6 | GitHub证据c329/tree4e9c；实际应用tree45df清洁安装/build/typecheck/17原测试、audit0critical0high4moderate | 证据仓库tree不是应用tree；0 Hosted，不等于上线或真实绑定 |
| #126 | 原输入cf57；先后cdda与1c606持久化归档，最终包沿用本PR | 文档提交及归档检查不是产品或生产通过 |

当前来源元数据和可见checks见`evidence/final-frozen-candidate-evidence.json`，其中131的运行中历史快照由`evidence/phase-a/ci85-hosted-final-receipt.json`同SHA最终结果补充。PR API给128的base ref是main，但cached base SHA仍6cc96；独立main为51eccfdf，两值保留。旧121缓存差异已随最终复读消除，不继续作为当前事实。

## 4. 证据与五层状态

源码同blob、Git ancestry、相同tree、本地测试、Hosted检查、真实业务验收分别记录。路径比例或无冲突merge-tree不足以证明完整业务等价；未证的行保留UNPROVEN/PARTIAL及具体条件。

所有47行的PRODUCT_ACCEPTED=NOT_VERIFIED、RELEASE_READY=HOLD、PRODUCTION_VERIFIED=NOT_VERIFIED。TECHNICAL_PASS只覆盖指定来源和适用检查，CODE_MERGED区分原提交祖先、部分实现或替代实现进入main。关闭历史PR不改写为合并。

完整初始Git审计的公开紧凑副本保留42个Phoenix来源、1764个来源/候选比较与逐路径状态；Meta5条另表。47条647个原始check快照和后续最终checks分别存放。已做无损解码核对；公开导出删去无关私人联系信息，不引入真实学生资料或私有工作台全文。

## 5. 文件验证

CSV为UTF-8、RFC4180，47个唯一repository/PR键、52列。最终使用CSV解析器重新读取，核对七种合法分类、八条实际关闭、保留#9/#27、五层状态和所有evidence_refs。先前Artifact Tool导入是早期版本检查；此次最终文件校验以本节摘要为准，不冒称重新运行Artifact Tool。

- 行数：47，不含表头。
- 列数：52。
- SHA-256：c5056263436dc1909fa5fe5a4908db7b8e642f4a1a8d40391d9604dfaf18947a。
- 证据引用：逐行evidence_refs及public_source_urls。
- 所有候选和关闭回执按实际SHA保留；不删原失败来制造全绿。
