# Founder 合并与发布门禁

DRAFT / RELEASE HOLD

[教学试点 Gate A–E](TEACHING_LOOP_GATE_REPORT.md) 记录了后续教学增量、各项负责人和剩余合并条件。真实身份 Provider、Family OS 全量运行时、获授权会话的 ASKWISE UAT 与共享环境回滚保全仍待验收。

合并审查以 Draft 的精确 Head 为准。功能候选 `64790927138946787cea28db39a6152f7f6f979f` 的全部 GitHub 检查已通过：包括 Family Service P1 PG16/17 浏览器、Family OS V3 七入口/五个手机快捷入口回归、教学 PG16/17、网站、Education、Health 与其他相关检查。P1 测试夹具为 Client C 自己的授权项目增加了独立待办节点；助手正向内容可核验，同时保留跨家庭数据拒绝。完整检查结果见 [PR #125 checks](https://github.com/yvettfang-netizen/phoenix/pull/125/checks)，P1 截图与审计工件见 [PG16/17 P1](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484942053) 及 [V3 Canonical 审计](https://github.com/yvettfang-netizen/phoenix/actions/runs/46484941933)。所有这些均为隔离合成环境，不能替代真实 Core/Provider 验收。

合并前仍需收齐下列证据。

- 真实 Core/Provider 登录和会话签发、已授权生产等价环境的 Family OS 全链路、Identity 提醒调度与真实投递验收；合成 PG16/17 CI 证据已通过但不能代替该项。
- Family OS V3 的部署级权限等价验证，以及 Identity Journey 的提醒、时间线和委托授权对照。
- 独立教学作业与 ASKWISE 的受控接线，以及使用 Canonical 会话的全链路证据。
- 含新增记录的回滚与保全方案、评估读写授权和排课的后续操作。

Founder 根据固定 Head、CI 和替代清单分别决定合并与退役。共享数据库迁移、真实学生及生产环境仍需单独批准。现有分支和旧 PR 保留用于复核和恢复。

## 2026-12-02 下游 #122 核对

精确 Head `6e0860e66a422eb831765bbe9ce28022c4749d9a` 的同一候选包含 V3 七入口、五个移动快捷入口及六个身份子页。隔离 PG16/17 浏览器均执行跨家庭隔离和撤权清屏。Family Learning 合成浏览器也已通过。当前 14 个工作流未包含完整教学试点 PG16/17。待共享 Worker 与家序学习路由变更能触发教学试点工作流后，在待审候选上取得新的完整教学回执。发布门禁仍为 HOLD。[V3 审计](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924579/job/143220623037) · [P1 PG16/17](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924376)
