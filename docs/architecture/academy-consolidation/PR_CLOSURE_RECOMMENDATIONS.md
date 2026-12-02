# PR 退役建议

| 旧 PR | 当前建议 | 替代代码、证据与风险 |
| --- | --- | --- |
| #68 / #88 / #90 | ALREADY MERGED | Canonical 单一权威、旧运行操作退役和既有设计已进入常规主干。 |
| #89 / #91 | SUPERSEDED / CLOSE CANDIDATE | 来源 #92 `56a8ca761e0ab09270f5acaf0942ad3688d4f310`。替代代码 `d95c9b49428c15501d7860a19bf3a4f05a5c1e4a`。PG16/17 合成验证保留 Card、Stage Report、撤权及自然到期。原 SQL、恢复原函数的 rollback 和精确历史测试保留。待替代 Draft 的精确 CI 与 Founder 审批。 |
| #93 | SUPERSEDED / CLOSE CANDIDATE | #92 已包含同名 Founder/Admin grants，保留专用 bootstrap、分配与撤权、并发、审计和 ACL，另补有效期。替代代码同上。旧候选先装的冲突检查仍在 Package A 原测试。待精确 CI 与 Founder 审批。 |
| #106 / #111 / #120 | KEEP / BLOCKED | #122 `ec3eb247f4d864e947ff5f215ef6371f9d0f109b` 是审查起点。必须按实际功能对照重新跑浏览器及撤权测试。 |
| #123 / #124 | KEEP / BLOCKED | #122 具相关提交，独立候选的职责和原始证据保留。 |
| #74 / #86 / #92 / #94 / #95 / #122 | KEEP / BLOCKED | 包含独立交付能力。依赖整合或上线授权尚未齐备。 |
| #80 / #81 / #83 / #85 | ARCHIVE EVIDENCE | 保留设计和审计；证据位置索引在 PR 清单。 |

拟关闭候选证据见 [去重记录](PR_DEDUPLICATION_MATRIX.md) 及 [组合验证](INTEGRATION_TEST_REPORT.md)。隔离恢复演练从安装前快照恢复旧函数并可重装，含新增记录的环境需要单独的恢复方案。关闭决定需等待 Founder 审批，原分支、历史 SQL 和回滚资料保留。
