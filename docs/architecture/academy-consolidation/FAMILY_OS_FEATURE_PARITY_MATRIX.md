# 凤启家序功能保留矩阵

审查对象最初为 #122 `ec3eb247f4d864e947ff5f215ef6371f9d0f109b`，相对 #106、#111、#120；2026-12-01 对 PR #125 的 `6f651737f0c612b2b5118d5bcb2643714aefeb29` 发现 V3 壳和身份页面依赖有回退。修复候选已恢复对应 UI/路由/依赖和 P1 安全浏览器断言。已检查的 PR Head `37e5fb3fc4a425a4b9d23aaf816316cac381acb2` 的全站失败证明若干旧断言仍锁定 V2 内容/类名，现已改为 V3 七入口及实际页面文案；本次回归修复后的最终 Head 尚待 GitHub 完整 CI。逐文件 Git blob 对照见 [FAMILY_OS_TREE_COMPARISON.json](FAMILY_OS_TREE_COMPARISON.json)。

| 功能 | 来源 | 状态 | 证据和待验收 |
| --- | --- | --- | --- |
| Trusted Session、fail-closed 及部署接线检查 | #106 | PRESERVED | `lib/family-runtime-readiness.ts`、`tests/family-runtime-readiness.test.mjs` 字节一致。真实 IdP 仍须环境授权。 |
| 登录、跨家庭、到期、撤权及 BFF 浏览器回归 | #106 | RESTORED_PENDING_CI | 恢复 #122 的 V3 七入口、Client A/B/C 通知与 Assistant 隔离、项目授权撤销后重读、Session 撤销后清空旧任务/Assistant 内容断言；保留现有服务工作台测试。须由新 PR #125 HEAD 浏览器 CI 验证。 |
| 我的学习、启明堂课程、ASKWISE 练习页签 | #111 | MODIFIED | 学习投影与路由保持原实现，页签按 Founder 命名统一为启明堂和 Phoenix Academy。Provider 接线默认关闭。 |
| Student self / Guardian scope、已发布课程和练习摘要 | #111 | PRESERVED | `family-p1-session.ts` 与 `family-learning-p1.test.mjs` 字节一致。服务端按会话查授权，浏览器不能给自己指定可见学生。 |
| Family OS 壳、工作台待办和幂等行为 | #111 | MODIFIED | main 的家序入口保留，恢复 #111 三个工作台页面及组件的原有 P1 消费端操作，通过原待办类型、当前分配及幂等用例。完整家序 V3 队列的运行时合成回归继续待验。 |
| 学习接口关闭时的降级 | #111 | PRESERVED | 原组件与路由保留不可用、重读、未登录及拒绝状态。必须验证关闭接口时没有降级返回合成个人数据。 |
| Identity Journey V2、提醒与版本化时间线 | #120 | RESTORED_PENDING_CI | 恢复 #122 页面壳及其身份页面模块、合同和服务依赖文件；新增未跟踪依赖已纳入当前候选检查。路由和功能测试结果待当前 PR #125 HEAD CI。公开路由与 Worker 调度仍须真实 Provider/环境验收。 |
| 监护授权、撤权与 Identity 审计 | #120 | BLOCKED | 已将时间线和委托的处理函数保留在隔离候选，并加入合成授权复验。#120 的整套 PostgreSQL/Worker 候选及 #122 的 V3 browser selector 仍须在组合环境验证。#115 现场回执仅对当时的固定部署有效。 |
| 真实教学写入与家长长期学习摘要 | #111/#122 | BLOCKED | 现有 Family Learning 只读投影；底层学习 Provider、真实学习场景与同库契约待绑定。 |
| 顾问审计 ID 与到期错误码 | #123/#124 | PRESERVED | 5/5 和 8/8 变更路径的候选 Git blob 分别一致。两条独立 PR 的发布边界仍保留。 |

Git 已确认 #106 和 #111 是 #122 的祖先。#120 head 非祖先，逐文件比较未发现缺失路径。`PRESERVED` 只表示对应源码保留；退役前仍需 #122 组合测试、当前未过期的合成授权和可复核的真实 BFF 接线。

## PR #125 最终回归修复（2026-12-01）

- 锁定修复起点 `6f651737f0c612b2b5118d5bcb2643714aefeb29`；新增内容尚未通过同一精确 HEAD 的 GitHub CI 前，不将状态记为 PASS。
- 已从 #122 恢复 `family-center-v2` 的 V3 壳、路由、Identity Journey 子组件/依赖，以及 `database/canonical/verification/p1/browser.mjs` 七入口及隔离断言。
- 保留 #125 的 Academy/ASKWISE 测试，并加强为两个分别已授权学生之间的作业读取/提交隔离；冷恢复计数纳入独立重试 attempt。
- Family OS 仍为合成浏览器与隔离 Canonical 数据证据；真实 Core/Provider 登录绑定和当前运行时入口尚未证明，因此整体发布状态继续 BLOCKED。
- 新版 V3 UI 的安全测试新增 Identity 页面六个子视图按钮检查；旧源码断言现按真实 V3 容器和入口更新，安全行为断言仍保留。中文移动端助理定位已支持本地化标签；另为 Client C 的已授权项目添加独立待办节点，使助手正向读取与跨家庭隔离均有实际可观察证据。最终 HEAD 完整 CI 尚待结果。

Linux 工作流和现场合成证据分别记录在 [PR_EVIDENCE.json](PR_EVIDENCE.json) 与 #115。当前统一候选已完成学习组件合成浏览器检查，完整运行时回归仍是合并门禁。#122 包含 #74 祖先，统一候选按照对照后的直接依赖移植。
