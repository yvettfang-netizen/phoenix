# Founder 合并与发布门禁

DRAFT / RELEASE HOLD

[教学试点 Gate A–E](TEACHING_LOOP_GATE_REPORT.md) 记录了后续教学增量、各项负责人和剩余合并条件。真实身份 Provider、Family OS 全量运行时、获授权会话的 ASKWISE UAT 与共享环境回滚保全仍待验收。

合并审查以 Draft 的精确 Head 为准。修复起点为 `6f651737f0c612b2b5118d5bcb2643714aefeb29`。已核对远端 `37e5fb3fc4a425a4b9d23aaf816316cac381acb2` 的教学扩展：PG16/PG17 教学试点为 SUCCESS。后续候选网站回归、教学 PG16/17 通过；Family Service P1 下一轮已通过中英文按钮定位，但 Client C 的已授权项目没有待办/里程碑，测试要求正向内容与实际空摘要不符。现已在隔离浏览器夹具中添加一个仅属于 Client C 授权项目的待办节点；新最终 HEAD 全量 CI 与工件仍待验证。合成环境证据仍不能替代真实 Core/Provider 验收。

合并前仍需收齐下列证据。

- PR 更新后的精确最终 Head 的 GitHub 全量 CI、Family OS V3 七入口/六子视图/通知/Assistant/撤权浏览器回归及教学 PG16/17 工件。
- Family OS V3 的部署级权限等价验证，以及 Identity Journey 的提醒、时间线和委托授权对照。
- 独立教学作业与 ASKWISE 的受控接线，以及使用 Canonical 会话的全链路证据。
- 含新增记录的回滚与保全方案、评估读写授权和排课的后续操作。

Founder 根据固定 Head、CI 和替代清单分别决定合并与退役。共享数据库迁移、真实学生及生产环境仍需单独批准。现有分支和旧 PR 保留用于复核和恢复。
