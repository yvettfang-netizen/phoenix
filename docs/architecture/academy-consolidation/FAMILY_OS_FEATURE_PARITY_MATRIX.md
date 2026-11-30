# 凤启家序功能保留矩阵

审查对象为 #122 `ec3eb247f4d864e947ff5f215ef6371f9d0f109b`，相对 #106、#111、#120。状态描述当前代码与复验的范围。逐文件 Git blob 对照见 [FAMILY_OS_TREE_COMPARISON.json](FAMILY_OS_TREE_COMPARISON.json)。

| 功能 | 来源 | 状态 | 证据和待验收 |
| --- | --- | --- | --- |
| Trusted Session、fail-closed 及部署接线检查 | #106 | PRESERVED | `lib/family-runtime-readiness.ts`、`tests/family-runtime-readiness.test.mjs` 字节一致。真实 IdP 仍须环境授权。 |
| 登录、跨家庭、到期、撤权及 BFF 浏览器回归 | #106 | MODIFIED | 统一候选保留 main 的 Family Service P1 BFF 与浏览器回归，并加入家序学习测试。合成验证与正式 Provider 绑定分别验收。 |
| 我的学习、启明堂课程、ASKWISE 练习页签 | #111 | MODIFIED | 学习投影与路由保持原实现，页签按 Founder 命名统一为启明堂和 Phoenix Academy。Provider 接线默认关闭。 |
| Student self / Guardian scope、已发布课程和练习摘要 | #111 | PRESERVED | `family-p1-session.ts` 与 `family-learning-p1.test.mjs` 字节一致。服务端按会话查授权，浏览器不能给自己指定可见学生。 |
| Family OS 壳、工作台待办和幂等行为 | #111 | MODIFIED | main 的家序入口保留，恢复 #111 三个工作台页面及组件的原有 P1 消费端操作，通过原待办类型、当前分配及幂等用例。完整家序 V3 队列的运行时合成回归继续待验。 |
| 学习接口关闭时的降级 | #111 | PRESERVED | 原组件与路由保留不可用、重读、未登录及拒绝状态。必须验证关闭接口时没有降级返回合成个人数据。 |
| Identity Journey V2、提醒与版本化时间线 | #120 | MODIFIED | #122 对比 114 条变更路径，103 条 Git blob 一致，11 条改变。统一候选保留规则、提醒批处理、版本化时间线和部分授权处理函数，未绑定公开路由和 Worker 调度。恢复 #120 的 ASMTP 雇佣变更证据、政策源与原测试，避免 #122 的 registry 回退。 |
| 监护授权、撤权与 Identity 审计 | #120 | BLOCKED | 已将时间线和委托的处理函数保留在隔离候选，并加入合成授权复验。#120 的整套 PostgreSQL/Worker 候选及 #122 的 V3 browser selector 仍须在组合环境验证。#115 现场回执仅对当时的固定部署有效。 |
| 真实教学写入与家长长期学习摘要 | #111/#122 | BLOCKED | 现有 Family Learning 只读投影；底层学习 Provider、真实学习场景与同库契约待绑定。 |
| 顾问审计 ID 与到期错误码 | #123/#124 | PRESERVED | 5/5 和 8/8 变更路径的候选 Git blob 分别一致。两条独立 PR 的发布边界仍保留。 |

Git 已确认 #106 和 #111 是 #122 的祖先。#120 head 非祖先，逐文件比较未发现缺失路径。`PRESERVED` 只表示对应源码保留；退役前仍需 #122 组合测试、当前未过期的合成授权和可复核的真实 BFF 接线。

Linux 工作流和现场合成证据分别记录在 [PR_EVIDENCE.json](PR_EVIDENCE.json) 与 #115。当前统一候选已完成学习组件合成浏览器检查，完整运行时回归仍是合并门禁。#122 包含 #74 祖先，统一候选按照对照后的直接依赖移植。
