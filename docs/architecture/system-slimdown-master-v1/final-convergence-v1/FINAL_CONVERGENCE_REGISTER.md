# FINAL_CONVERGENCE_REGISTER
## Phoenix Nova Final Convergence V1.0
核验日期：2026-12-03（Asia/Shanghai）；候选Head/Base冻结复读至04:30，随后取得固定85ae的Hosted终态；开放数量复读为04:24。状态：ENGINEERING_CONVERGENCE_IN_PROGRESS / RELEASE_HOLD。

## 1. 本轮实际结果

本轮复核了 Phoenix 42 条、Phoenix Meta 5 条，共47条开放PR，并逐条记录Git关系、源码差异、能力、测试和运行依赖。修复沿用既有候选，未新建PR或平行后台。8条历史候选已实际close-only关闭：#25/#26/#92/#106/#111/#114/#130/#134，均CLOSED / NOT MERGED。远端开放数已复读为34+5=39，八条来源分支及SHA复读全部保留。距离25条以内目标仍差14条，不关闭未承接的能力。

| 已执行工程动作 | 精确远端/源码 | 真实证据与限制 |
| --- | --- | --- |
| #131完整调度及制品身份修复 | 本轮写入c5179800ffaa78479ea81bb395d949300b8ed12c；tree06a8b3fbf1e22a57deffaca80944095e36279a9d | 同已测23aa5888源码树；89/89本地合约通过，17个业务fallback、18份workflow和5条Required底层命令保留。随后外部继承至4ac7618259237351d9d9c9c464608e49e1ec5f0d/base main，该正常全量场景最终18工作流成功，Canonical聚合CI_PASS 48/48，五Required通过；实际merge tree来源dfebb580ff33b01aa6563c92c023841f50fbd489。700的总聚合随后真实失败，原因是matrix.site占位任务识别；外部c632已修。固定fbf0/c632的docs-only Hosted最终CI_PASS：6 PASSED、42合法NOT_APPLICABLE、0缺证，原五Required成功，Hosted与本地93/93合同及本地17/17边界探针通过。固定Head85ae1fc3b3f6cc95b1fc94486cd6a53bba3cf073仍以docs-base@c632为Base；随后run46961571762终态成功：未知路径加安全文档驱动17工作流全量fallback，aggregate48/48通过，called Website的Route/三站/wrapper全部通过；当前52checks为50成功、2合法跳过。946和700真实失败均保留；剩业务known+unknown混合去重、当前来源重跑语义、净收益及最终main Base待证。 |
| #132吸收教学模板并修复恢复冲突 | 12ea3b8df11023f4550f12c4bcfe1bfd3e16726c；tree0d5c47f840bac2dee0f242754434a61a26a59537 | 同22540f63：PG16 HTTP/恢复、PG17真实浏览器/恢复、44项Family/Identity/Service通过。保留60/90分钟、两份Lesson09、并发/幂等、教师审核与监护人已发布摘要；修复模板残留rubric。精确远端12ea本轮13个Hosted工作流、30个checks全部成功。 |
| #121统一官网与修复Contact预取 | 2335a79aff12b4bb55fe7fd312872c2d318fdec5；treee386baeac6461630dd6027229a9aaf521969f63e；base main | 前序6ea9d225承接#114、保留main CRM和唯一隐私，build/TS/24项及原法律SSR通过。其新Hosted两次捕获Contact自动预取；当前233仅改两个链接，build/TS、原Health浏览器off/on各13项通过，断言未改。精确233新Head Hosted26checks全部成功。 |
| #128消除两条身份路由冲突 | 02b92c23a6aeb424a66e0ef01ea47ac3c0e702fa；treebf902a615cccc490c1a83f9196d040680aa44c89 | 仅2 wrapper，+7/-17。build/typecheck、41项原测试、19项实际编译Worker HTTP权限测试通过；4个依赖与main逐blob相同，不携带整个#122。精确02b的26checks最终全成功；Catalog第一次恢复UI超时保留，attempt2双PG成功，间歇性根因仍未证。 |
| Meta #6保存可复现安全增量 | GitHub证据commit c3298936018ef4fb40d9cf760d81b1c7a8226a25；证据tree4e9c5e9c7d951eba16c5516fe6b88dc9fe0daa37 | 原应用tree f41ec785真实重建；修复后应用tree45df8391ea61fa3052e206c30341df1e771c15ab，clean install/build/typecheck、17/17原测试通过，audit 0 critical/0 high/4 moderate。GitHub证据tree与应用tree分别记录，未部署。 |
| #122统一Hub继承与精确技术复核 | 917be2971c3d5252e876fc2ecf02ab3019bd3db1；tree43bcf84cd0eec7c463e11b54ddfc83bb14d0391a | 前序ab5材料/字段与e48共享测试保留。当前精确917的34checks全部成功；Hub Hosted PG16/17各server build、4/4 unit与11/11 PG组PASS，覆盖独立批准、版本化review、PDF/XLSX、固定原件字节、29表项目恢复和跨组织/家庭、过期/撤回拒绝。真实composition、真实角色与业务签收、设备/文件视觉、异机和密钥/全审计恢复仍待。 |

#122新增CI修复已保存 **e48b1eceb93b23fc3317ca188279929021d697f2**，tree **b9a916055f57b71c0cd7de99832caaa4bc442ea7**，父f03ffb5a69b853de052629cd8804cfd86c808185。新Hosted原故障是固定PG包未恢复ICU符号链接，在数据库启动前失败；两版包均实际复现，显式恢复14个包内链接后各工具启动通过。仅增加两行，不放开任意npm脚本、不减矩阵或断言。精确e48的Student Hub Hosted run46956362635已PG16/17成功，两版各4单测及8组真实HTTP/PG断言；项目共享/快照技术通过。随后独立补齐401基础的项目/review恢复，形成已测本地c0826a61972595a1b075bea64ab3e7e5e65753f8（tree78da2df77cf5c9a6bf953b05e5c5a64468ea794f），两版各11组通过。写回前两次发现外部Head变化，未覆盖并行工作。外部917已实质承接相同29表集合和核心恢复，并扩展批准版报告/原件交付；本地补丁封存为REFERENCE_ONLY / core recovery SUPERSEDED_BY_917，不建立新候选，额外恢复后重放探针仅作回归参考。[完整917承接核查](evidence/phase-c-hub/STUDENT_HUB_917_ABSORPTION_REVIEW.md)。

所有本轮远端写入均保持原PR Draft，使用expected_sha和非强推。#121以旧head与当前main为父提交同步候选，main自身未改变。没有执行PR合并、生产部署、正式数据库变更、Rulesets修改或分支删除。

## 2. 已合并事实

- Phoenix main：51eccfdf5d19c2d75204b97f280c3a50f921726e。
- [#74](https://github.com/yvettfang-netizen/phoenix/pull/74)已合main，merge为51eccfdf5d19c2d75204b97f280c3a50f921726e。
- [#125](https://github.com/yvettfang-netizen/phoenix/pull/125)已合main，merge为6cc96bcbee365baa8ac1e1950349338003cb8b86。
- [#129](https://github.com/yvettfang-netizen/phoenix/pull/129)已合入#126分支，merge为92023fe48a88813b5cb7e1b86b58186ef8c507c0；这不等于#126已合main。
- 本次治理审阅输入为#126 cf57e24200e79e682bbd16030027fdc0b1584e0e；治理文件自身新提交以GitHub所在commit为准，避免文档自引用SHA被误作最终运行版本。

## 3. 五层验收

| 层级 | 当前事实 |
| --- | --- |
| CODE_MERGED | #74/#125基础在main；本轮候选修复保存到原分支，未合main。关闭历史PR不是合并。 |
| TECHNICAL_PASS | 上表注明的固定源码/树和限定场景有实测通过。#132精确12ea的Hosted全部通过；#121/#128精确Head Hosted也已通过；#122精确917的Hub技术范围也通过；#131剩余特殊场景、跨候选全系统及真实环境仍有缺口，不能标全系统通过。 |
| PRODUCT_ACCEPTED | 未取得本轮具名教师、家庭、顾问、Founder对同一构建的完整验收。 |
| RELEASE_READY | HOLD。缺最终组合、真实运行绑定、完整验收与准确版本的发布决定。 |
| PRODUCTION_VERIFIED | 本轮未执行生产发布或验证。历史已部署V32/V70只证明其原版本。 |

## 4. 最关键的运行发现

实际读取V5线上V32 source3befb0402c6d3723cf6caec7c1996c9e3878703c，与main不同：367文件相同、86不同、33仅线上、204仅main。其源码缺少main的新版privacy页面、website-consultation-intake与/api/website-consultations。#74合并不能证明当前官网已接通CRM。旧D1/AuthDatabase源码存在，但本轮未读取生产库/开关，既不推定它正在使用，也不认定已经退役。

Meta V70 source67be784e8a50a57c85f350ef1fca52592fdcab5d和既有Cockpit V9 source775acaf8ca20ac665f32d2212e85bf1dcf71f711已实际读取，旧“源码不可访问”阻塞解除。Core Session、PEAK/NEXUS Gateway、Canonical/CRM/Family实际授权绑定仍需运行证据。

## 5. 历史来源处置

| 来源 | 唯一承接 | 本轮处置依据 |
| --- | --- | --- |
| #25/#26 | #27@89089831155df0b89d0835451dba5354cc628f78 | 完整祖先；唯一缺失路径实为R099迁移，4个模块R100；18个关键文件相同，4个原客户端/分包脚本通过。#27继续保留。 |
| #92 | main/#125 | 8路径全保留，5同blob、3为加强后的实现；目标8路径与被测#125全部相同；PG16/17原始Hosted与同backend撤权证明已核。 |
| #106/#111 | #122 | 23来源路径在f03、ab5、7b、旧Hosted和原实测组合全同blob，e48仅CI两行变化；语义/测试映射完成；本轮10焦点测试及6浏览器检查通过，真实私有门禁已交接。 |
| #114 | #121@6ea9d225 | 独有Contact、法律导航、locale/SEO及历史审阅均承接；唯一隐私内容与main保持同对象hash；旧弱化CI和重复页面不恢复。 |
| #130 | #131功能 / #126历史证据 | 4路径逐项审查；两触发项、6原命令与PG16/17矩阵完整，三份历史门禁原字节归档、Gate A–E责任映射；已close-only。 |
| #134 | #132@12ea3b8d | 9来源变更路径5同blob、4语义演进；完整2239路径零丢失，原模板/权限/恢复断言及文档保全，当前13runs/30checks通过；已close-only。 |

#9/#27保留完整旧申请能力来源；917的新审核、批准版PDF/XLSX和项目交付已有技术证据，但旧来源的完整业务/UI、申请状态及真实服务能力尚未逐项证明全量等价，不能仅凭新接口通过退役。#130三份历史门禁原文和责任映射已归档#126、两条触发路径及原矩阵/命令由#131承接；#134全部9变更路径/原断言及完整树由#132承接，两者已close-only。其他来源按逐行矩阵处理，不以数量目标覆盖缺口。

## 6. 七件交付及权威入口

1. 本文件：FINAL_CONVERGENCE_REGISTER
2. [PR_ABSORPTION_MATRIX](PR_ABSORPTION_MATRIX.csv)
3. [REMAINING_BLOCKERS](REMAINING_BLOCKERS.md)
4. [MERGE_SEQUENCE](MERGE_SEQUENCE.md)
5. [PRODUCTION_RELEASE_GATE](PRODUCTION_RELEASE_GATE.md)
6. [JIMSON_HANDOFF](JIMSON_HANDOFF.md)
7. [FOUNDER_DECISION_QUEUE](FOUNDER_DECISION_QUEUE.md)

工程证据继续归入[既有#126](https://github.com/yvettfang-netizen/phoenix/pull/126)。实际账户、学生资料及环境私密证据仅在获准工作台登记；公开工程文件使用合成数据和脱敏引用。


## 7. 本轮实际回执

- 八条关闭与目标：[closure-receipts.json](evidence/closure-receipts.json)；[来源分支保全](evidence/retained-source-refs.json)；[实际数量](evidence/postclose-counts.json)。
- 候选保存：[remote-writes.json](evidence/remote-writes.json)。7次代码/证据保存覆盖6个既有PR，其中#121两次；#126文档另计。
- 已同步Jimson现有工作台、教学门禁、Family原对象救援页、四境Phase A及统一上线验收页；没有另建运行后台或平行主候选。

## 8. Hosted终态与未完成边界

- #131正常全量4ac/main：[run46954087759](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954087759)聚合48/48通过；fbf0/docs-base：[run46960740480](https://github.com/yvettfang-netizen/phoenix/actions/runs/46960740480)最终6 PASS、42合法N/A、0缺证。不能将docs probe按main候选合并。[fbf0完整复核](evidence/phase-a/fbf0-review/CI_FBF0_PLACEHOLDER_REVIEW.md)保留700失败与范围边界；[85ae run46961571762](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961571762)未知路径全量fallback与called Website最终48/48通过，详见[固定85ae附录](evidence/phase-a/CI_85AE_FULL_FALLBACK_APPENDIX.md)。
- #13212ea：13工作流/30checks全success。
- #122917：Student Hub [run46961529704](https://github.com/yvettfang-netizen/phoenix/actions/runs/46961529704)双PG各11组/4unit/build成功；项目恢复与批准版PDF/XLSX、原件交付已有实证。早期e48双PG成功保留在历史附录。
- #12802b：新Head26checks全部success；Catalog [run46953649979](https://github.com/yvettfang-netizen/phoenix/actions/runs/46953649979) attempt2双PG成功。首次恢复UI超时原样保留，业务根因未证，不修改超时或断言掩盖。
- #121233：精确新Head26checks全部成功，原Health预取失败已修。Meta#6无Hosted检查，使用明确应用树的本地17项证据，不冒充Hosted。

最终固定Head/Base/tree/checks的独立复读见[final-frozen-candidate-evidence.json](evidence/final-frozen-candidate-evidence.json)。04:30的131运行中快照由[同一85ae最终回执](evidence/phase-a/ci85-hosted-final-receipt.json)补充，不抹去历史状态。每个结论绑定其实际运行SHA；后续外部提交不自动继承。
