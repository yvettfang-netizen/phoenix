# 凤启家序功能保留矩阵

审查对象最初为 #122 `ec3eb247f4d864e947ff5f215ef6371f9d0f109b`，相对 #106、#111、#120；2026-12-01 对 PR #125 的 `6f651737f0c612b2b5118d5bcb2643714aefeb29` 发现 V3 壳和身份页面依赖有回退。修复候选恢复了对应 UI/路由/依赖和 P1 安全浏览器断言。最终功能 HEAD `64790927138946787cea28db39a6152f7f6f979f` 的全部 GitHub 检查通过，包括 V3 双语七入口、移动端五快捷入口、Family Service P1 双版本浏览器和教学 PG16/17。此证据仅覆盖隔离合成环境；真实 Core/Provider 接线仍未验收。逐文件 Git blob 对照见 [FAMILY_OS_TREE_COMPARISON.json](FAMILY_OS_TREE_COMPARISON.json)。

| 功能 | 来源 | 状态 | 证据和待验收 |
| --- | --- | --- | --- |
| Trusted Session、fail-closed 及部署接线检查 | #106 | PRESERVED | `lib/family-runtime-readiness.ts`、`tests/family-runtime-readiness.test.mjs` 字节一致。真实 IdP 仍须环境授权。 |
| 登录、跨家庭、到期、撤权及 BFF 浏览器回归 | #106 | CI_PASS / PROVIDER_BLOCKED | 恢复 #122 的 V3 七入口、Client A/B/C 通知与 Assistant 隔离、项目授权撤销后重读、Session 撤销后清空旧任务/Assistant 内容断言；保留现有服务工作台测试。PR #125 功能 HEAD 的 PG16/17 浏览器 CI 通过；真实 Core Provider 尚未接通验收。 |
| 我的学习、启明堂课程、ASKWISE 练习页签 | #111 | MODIFIED | 学习投影与路由保持原实现，页签按 Founder 命名统一为启明堂和 Phoenix Academy。Provider 接线默认关闭。 |
| Student self / Guardian scope、已发布课程和练习摘要 | #111 | PRESERVED | `family-p1-session.ts` 与 `family-learning-p1.test.mjs` 字节一致。服务端按会话查授权，浏览器不能给自己指定可见学生。 |
| Family OS 壳、工作台待办和幂等行为 | #111 | CI_PASS / REAL_RUNTIME_BLOCKED | main 的家序入口保留，恢复 #111 三个工作台页面及组件的原有 P1 消费端操作，通过原待办类型、当前分配及幂等用例。V3 入口及服务区隔离在合成运行时回归通过；正式 Core/Provider 入口仍待验。 |
| 学习接口关闭时的降级 | #111 | PRESERVED | 原组件与路由保留不可用、重读、未登录及拒绝状态。必须验证关闭接口时没有降级返回合成个人数据。 |
| Identity Journey V2、提醒与版本化时间线 | #120 | CI_PASS / PROVIDER_BLOCKED | 恢复 #122 页面壳及身份模块、合同和服务依赖文件；身份/路由合成测试纳入 PR #125 功能 HEAD 检查并通过。公开路由、真实提醒 Worker 调度及 Provider 环境仍须验收。 |
| 监护授权、撤权与 Identity 审计 | #120 | BLOCKED | 已将时间线和委托的处理函数保留在隔离候选，并加入合成授权复验。#120 的整套 PostgreSQL/Worker 候选及 #122 的 V3 browser selector 仍须在组合环境验证。#115 现场回执仅对当时的固定部署有效。 |
| 真实教学写入与家长长期学习摘要 | #111/#122 | BLOCKED | 现有 Family Learning 只读投影；底层学习 Provider、真实学习场景与同库契约待绑定。 |
| 顾问审计 ID 与到期错误码 | #123/#124 | PRESERVED | 5/5 和 8/8 变更路径的候选 Git blob 分别一致。两条独立 PR 的发布边界仍保留。 |

Git 已确认 #106 和 #111 是 #122 的祖先。#120 head 非祖先，逐文件比较未发现缺失路径。`PRESERVED` 只表示对应源码保留；退役前仍需 #122 组合测试、当前未过期的合成授权和可复核的真实 BFF 接线。

## PR #125 最终回归修复（2026-12-01）

- 锁定修复起点 `6f651737f0c612b2b5118d5bcb2643714aefeb29`；新增内容尚未通过同一精确 HEAD 的 GitHub CI 前，不将状态记为 PASS。
- 已从 #122 恢复 `family-center-v2` 的 V3 壳、路由、Identity Journey 子组件/依赖，以及 `database/canonical/verification/p1/browser.mjs` 七入口及隔离断言。
- 保留 #125 的 Academy/ASKWISE 测试，并加强为两个分别已授权学生之间的作业读取/提交隔离；冷恢复计数纳入独立重试 attempt。
- Family OS 仍为合成浏览器与隔离 Canonical 数据证据；真实 Core/Provider 登录绑定和当前运行时入口尚未证明，因此整体发布状态继续 BLOCKED。
- 新版 V3 UI 的安全测试新增 Identity 页面六个子视图按钮检查；Canonical 0037 浏览器回归验证中英文桌面七入口及移动五快捷入口。中文移动端助理定位支持本地化标签；Client C 的授权项目加入独立待办节点，使助手正向读取与跨家庭拒绝均可观察。功能 HEAD `64790927138946787cea28db39a6152f7f6f979f` 的全列 CI 已全部成功。

PG16/17 P1 浏览器截图：[PG16 工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484942053/artifacts/15408629115) · [PG17 工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484942053/artifacts/15410470474)。V3 Canonical 家庭视觉/安全回归：[PG16 工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484941933/artifacts/15409916951) · [PG17 工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484941933/artifacts/15410125992)。教学截图：[PG16/PG17 工作流工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484941590/artifacts/15410300310)。

Linux 工作流和现场合成证据分别记录在 [PR_EVIDENCE.json](PR_EVIDENCE.json) 与 #115。完整运行时回归仍是合并门禁。#122 包含 #74 祖先，统一候选按照对照后的直接依赖移植。
