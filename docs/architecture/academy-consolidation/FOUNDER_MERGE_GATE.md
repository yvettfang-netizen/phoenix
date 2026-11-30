# Founder 合并与发布门禁

DRAFT / RELEASE HOLD

[教学试点 Gate A–E](TEACHING_LOOP_GATE_REPORT.md) 记录了后续教学增量、各项负责人和剩余合并条件。真实身份 Provider、Family OS 全量运行时、获授权会话的 ASKWISE UAT 与共享环境回滚保全仍待验收。

合并审查以 Draft 的精确 Head 为准。PG16.16 和 PG17.12 合成验证已覆盖 A/B0/C0 同库、真实数据库角色、RLS、正式账本及合成冷恢复。凤启家序学习组件的授权、跨家庭隔离、故障恢复与撤权已通过浏览器合成检查。

合并前仍需收齐下列证据。

- 精确 Head 的 GitHub CI、运行时家序回归及失败项复验。
- Family OS V3 的部署级权限等价验证，以及 Identity Journey 的提醒、时间线和委托授权对照。
- 独立教学作业与 ASKWISE 的受控接线，以及使用 Canonical 会话的全链路证据。
- 含新增记录的回滚与保全方案、评估读写授权和排课的后续操作。

Founder 根据固定 Head、CI 和替代清单分别决定合并与退役。共享数据库迁移、真实学生及生产环境仍需单独批准。现有分支和旧 PR 保留用于复核和恢复。
