# 启明堂 Canonical 能力整合矩阵

| 顺序 | 权威文件 | 对象及接口 | 权限与验证 |
| --- | --- | --- | --- |
| 正式基线 | `database/canonical/migrations/0001–0037` | Person、Principal、Session Context、Consent、Learning、RLS、审计 | 本轮对目录原字节和账本校验。 |
| A，#92 `56a8ca761e0ab09270f5acaf0942ad3688d4f310` | `001_identity_context.sql`、`runtime/safe-context-pool.mjs` | Student self、STAFF、父母查看门槛、teacher assignment、Academy grants、one-use context tickets | 核对同一 Principal 对应不同权限范围；授权包只装一次。 |
| B0，#94 `4495aaeff6770f9698c8e7ae7cfd28ee5231dffc` | `scheduling-b0.sql` | `set_slot_delivery`、`assign_slot_participant`、`finalize_slot_delivery`；room、participant、event | LEAD / 当前范围；时间冲突、容量和最终确认独立于收费。B0 复用 A 更新后的 teacher 与 Consent 判断。 |
| C0，#95 `4648eeb05ca146619dfaa38385ac622a3c9f6dd9` | `assessments-c0.sql` | `education.assessment_attempt`、`assessment_result`、`assessment_attempt_event` | 归 Student，保留 CAT4、DSE、A-Level、IELTS、JLPT、Cantonese 原量表。记录只追加。未来受控写入 API 待验证。 |

三包保持各自事务、安装保护和候选状态。候选 SQL 固定 LF，正式 `0001–0037` 的源码和账本无差异。PG16.16 与 PG17.12 已合成验证三包同库、重复安装拒绝、强制 RLS、授权角色交互以及独立的原排课与量表用例。组合测试使用同一 Core 教师会话执行 B0 排课、确认和 C0 直接访问拒绝。

独立快照演练已验证候选安装后的恢复、安装前回退和重新安装。既有数据在回退副本重现。上线前仍需为含新增记录的环境验证保全后续记录的回滚方案，并批准独立的部署和迁移。B0 的 finalized 改期和完成凭证、C0 的授权写入及发布 API 保持待验收。
