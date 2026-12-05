# Historical candidate retirement review — #106 and #111

核查日期：2026-12-03（Asia/Shanghai）。建议仅供根任务执行历史PR处置；本子任务未关闭PR。

## 结论

两者均具备**作为被#122候选吸收的历史PR退役**的证据基础，条件是关闭说明明确唯一承接候选#122及固定SHA，并把未完成的真实运行门禁迁入既有统一门禁。它们不应被标记为已合main或PRODUCT_ACCEPTED。保留来源分支、提交和历史证据。

建议：#106、#111均可以提出关闭审阅，不再作为独立合并候选。#122仍为Open/Draft；本建议不授予main合并、生产部署或正式数据库修改权限。

## 1. Git与版本证据

| 来源 | 固定来源HEAD | 当前承接 | 逐路径结果 |
| --- | --- | --- | --- |
| #106 | 2a869990dad0053c730bb99ac8558c17f5d2bc05 | #122@7b309f4cf6fafd3d4415b06943360489c6d91f24 | 祖先成立；4路径全保留；2同blob、2演进、0缺失 |
| #111 | 8f1364a4121b074ebf1af5659f50ed9c81a2d187 | 同上 | 祖先成立；19路径全保留；7同blob、12演进、0缺失 |

进一步逐项比较：这23条来源路径在历史已Hosted的#122@6e0860e66a422eb831765bbe9ce28022c4749d9a、当前#122@7b309f4及本轮实际测试的组合eff82a557ae762fca9711b0f4a736110072bef5d三个树中**全部字节一致**。这只证明相关源码没有漂移，不把旧head的整套CI结果迁移成新head完整CI成功。

原始清单及blob：`retirement-106-111-source-paths.json`。

## 2. #106独有能力逐条核查

| 原有能力 | 当前#122实际承接 | 本轮证据 |
| --- | --- | --- |
| 非secret私有绑定preflight | `lib/family-runtime-readiness.ts`原blob 0f7d305b1567787f30d36093f4440552a3a973a4完全相同 | 4项负测本轮PASS；production、公开或credentialed BFF、缺verifySession/recordAccess/resolve、origin不匹配均拒绝 |
| 跨家庭通知/助理隔离 | `database/canonical/verification/p1/browser.mjs`中的A/B/C三组检查保留 | 已下载历史Hosted PG17日志，核实B无法读A、C通知/助理限定授权项目；原15个检查名14保留，另1个C检查被扩展而非删除 |
| 撤权清屏 | 同一browser脚本保留project revoke后更新通知/助理、删除session后Recheck清空卡片/指引 | 历史Hosted日志逐条PASS；与当前#122源码同blob |
| 真实运行边界 | `REAL_ACTIVATION_GATE.md`保留HOLD，新增v2摘要成套发布边界 | 明确private staging适配、真实session、配置绑定、真实build/runtime证据待补；没有以preflight配置完整冒充上线 |

原C检查“client C localized service updates stay scoped”在演进后保留原通知跨家庭拒绝，并新增assistant根据C授权项目生成指引及不得出现B项目的断言，替换名称为“client C localized notifications and assistant stay scoped”。导航调整为V3七入口及移动导航，没有删除上述权限检查。

## 3. #111独有能力逐条核查

| 原有能力 | 当前承接证据 | 本轮实际核查 |
| --- | --- | --- |
| 学习入口、Nova Hall与ASKWISE切换 | FamilyCenterV2的learning面板仍挂载FamilyLearningP1；中英文命名和ASKWISE页签保留 | Family Learning真实浏览器6检查PASS，包括中英文、手机学生self-only、监护人已发布摘要及页签 |
| 已授权学生列表；学生本人投影 | `lib/family-learning.ts`及测试保留self-only和direct subject override拒绝 | 本轮单元/API 10/10中对应断言PASS |
| 只发布教案/安排及教师正式反馈摘要 | projection allow-list保留published检查，raw answer与内部suggestion排除 | 本轮浏览器及教学PG17两种实测PASS；完整教师教案服务仍是独立未实现门禁 |
| 本人TASK_STATUS | `lib/service-workbench-bff.ts`仍要求FAMILY_P1、trustedToken、TASK_STATUS、CLIENT_ACTION、有限状态、合法revision和32hex幂等键；先取当前EDUCATION ACTIVE项目并限定viewerPrincipalId分派任务 | 本轮`customer task writes recheck assignment and reuse the request idempotency key` PASS；跨任务、取消分派及关闭项目拒绝 |
| 单键重放、重新登录及审计 | `p1/acceptance.mjs`保留两个FAMILY principals各自任务，单键single-row审计，重登后读完成状态、错误家庭/过期membership/guardian revoke拒绝 | 下载并核实历史PG17 job真实PASS；源码与当前#122一致。本轮教学PG16/17恢复不冒充这个Service Workbench专用PG流程 |
| 会话/授权变化后清屏 | FamilyLearningP1和API保持失败清除投影、重试重新读取，授权撤销不沿用旧内容 | 本轮Family Learning浏览器6检查PASS；单元/API拒绝过期session、撤权provider与unavailable |

## 4. 实际证据索引及限制

- 本轮选定Family/Identity/Service测试：45/45 PASS（`combined122-132-134-family-identity.log`）。这些来源文件与当前#122一致。
- 本轮#106/#111焦点单元/API：10/10 PASS（`retirement-106-111-focused.log`）。
- 本轮Family Learning浏览器：6个检查PASS；`family-learning-browser.log`及`family-learning-browser/`截图/JSON。
- 历史#122精确6e0860 Hosted PG17：[run 46810924376 / job 143220621858](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924376/job/143220621858)。日志实证已保存`family122-historical-hosted-pg17.log`。含真实隔离PG、两principals各自任务、跨家庭拒绝、撤权与会话清屏、Family Learning浏览器。
- 本轮最终Family教学组合eff82a55：PG16 HTTP/归档恢复、PG17浏览器/归档恢复和typecheck PASS；仅代表明确教学范围。
- 当前环境没有Docker可执行文件，因此本轮未重复执行依赖Docker的完整P1 Service Workbench PG/browser脚本；不虚构新head的完整P1 Hosted结果。历史Hosted同源码+当前源码审核+相关本轮回归构成退役证据，不构成新版本发布验收。

## 5. 关闭说明及门禁转移条件

关闭说明应使用“absorbed into Draft #122@7b309f4cf6fafd3d4415b06943360489c6d91f24; not merged to main; live runtime gates remain HOLD”，附本审查、原head和测试路径。

转入#122以及现有统一教学/上线Notion的唯一未决事项：

1. Jimson提供获准私有环境、当前构建/运行绑定、可信Core会话源和subject-scoped mapping；纯函数形状preflight不作验收。
2. 两个真实家庭、学生本人/监护人、任课教师的scope和session/Consent/关系到期/撤销实测，数据必须获准。
3. 学习摘要、ASKWISE提交/反馈、Service Project本人任务的同案实际运行与恢复回执；学生频道和EDUCATION Consent不能从历史FAMILY principal测试推断已通过。
4. 当前版本私有恢复/回退及Founder发布批准。

保留所有原提交、分支、原工作流链接和真实阻塞；关闭两个历史PR只是消除重复候选，不减少上述门禁。
