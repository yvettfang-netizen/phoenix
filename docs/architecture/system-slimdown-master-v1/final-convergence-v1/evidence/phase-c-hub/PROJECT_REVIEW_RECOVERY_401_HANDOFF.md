> 历史冻结参考：本补丁未写入远端。后继917已承接核心恢复，处置为REFERENCE_ONLY / core recovery SUPERSEDED_BY_917。原401测试不转记给917，当前结论见[917承接复核](STUDENT_HUB_917_ABSORPTION_REVIEW.md)。以下保留原交接内容。

# Student Hub 恢复补齐：401 受控集成交接

日期：2026-12-03（北京时间）。本交付取代“可直接应用 15582 到 e48”的写入建议；原版本和证据仍保留。只对明确的外部新增 head 401 做一次集成，没有继续追更晚 head。

## 最终冻结结果

| 项目 | 精确值 |
| --- | --- |
| 唯一 base / parent | `401990297d3b3527e736a4327898f014903ba8ba` |
| 本地 commit | **`c0826a61972595a1b075bea64ab3e7e5e65753f8`** |
| tree | **`78da2df77cf5c9a6bf953b05e5c5a64468ea794f`** |
| 工作树 | `/workspace/scratch/e0eb0a633109/work/student-hub-recovery-401`，clean |
| branch | `convergence/student-hub-recovery-401` |
| 精确补丁 | `project-review-recovery-401.patch` |
| 逐文件 blob / 日志摘要 | `PROJECT_REVIEW_RECOVERY_401_MANIFEST.json` |

只修改 4 个 `database/canonical/verification/student-hub/` 验证文件，**156 additions / 15 deletions**。没有修改正式或候选 SQL、生产 API、workflow、报告导出、客户端。没有远端写入。

## 如何保留并行的新能力

原恢复补丁与 401 只有一处冲突：401 新增 manager 的授权，因此结束阶段撤回的 grant 从 5 项变成 7 项。本集成完整保留 401 的 7 项撤回及所有 review fixture、role、独立审批能力和断言；新正向恢复使用另一组 fresh grant IDs，不复活旧授权。

原 401 的 **141 条 assert 源码行全部保留（按重复次数核对）**，最终为 161 条；原 HTTP 状态断言与各阶段也完整运行。原 OBSERVER/SPECIALIST、跨组织、Family 草稿不可见、无审批能力 manager、独立审批、自批拒绝、旧 revision/错误 review ID、审批重放、四版历史和 share 撤回断言全部通过。

## 恢复补齐范围

保持原档案/材料/field review 的加密备份与恢复流程，将项目准备移至同一备份之前。恢复后不再切回源库，全部复核通过动态 `uri()` 指向新 HTTP composition / restored database。

相对 401 原恢复清单，追加 **15 张**现有表：前版 12 张项目、组织、assignment、case、snapshot 及撤回依赖，另加 `service.student_hub_project_approval_assignments`、`service.student_hub_project_reviews`、`service.student_hub_project_review_approvals`。独立只读审查确认 FK 顺序；保持原触发器，空库仅 INSERT 恢复。

新增正向与拒绝回放证明：

- Family 和同组织 staff 恢复后读取同一个 snapshot，profile 仍固定 revision 2；当前档案已到 revision 3，不能隐式改写已分享内容。
- snapshot 的材料 version ID / SHA-256 与 Family 授权下载原始 bytes 均一致；幂等键恢复后仍返回同一 snapshot ID。
- 错组织的员工拥有有效新 Consent 和 project/case assignments 仍拒绝；错家庭、项目和学生均拒绝。
- 显式已撤回 share、绑定旧 WITHDRAWN Consent 的 share、旧材料版本保持拒绝，即使另有新授权。
- 同一有效 snapshot 经原 review HTTP 生成两版 review，并由另一个具备独立审批 capability 的 manager 批准。恢复后 Family、作者和 manager 获取完全相同的 APPROVED review ID、revision 2、内容、时间及固定 profile revision。
- 恢复后普通 staff / 无审批 capability / 错组织仍不能批准；旧 review revision 1 审批当前 revision 2 返回 409；有独立 capability 的 manager 重放批准返回同一结果。
- 原 401 已撤回 review share 仍为拒绝，不通过复活旧 share 来完成正向测试。

## 实际验证

| 验证 | 结果 | 日志 |
| --- | --- | --- |
| 401 业务 server build | exit 0 | `recovery-401-build.log` |
| 验证脚本语法 / diff | PASS | Node `--check` / `git diff --check` |
| 最终 PG16.16 | exit 0，**11 组 PASS** | `project-review-recovery-401-final-pg16.log` |
| 最终 PG17.12 | exit 0，**11 组 PASS** | `project-review-recovery-401-final-pg17.log` |

保留首次预跑失败日志：新增 stale probe 最初提交 revision 0，被现有输入合同正确先返回 422。修正为真实两版 review 的合法旧 revision 1，并保留必须返回 409 的断言；没有放宽断言或修改业务 API。上述最终两个 PG 结果覆盖修正后的冻结树。

## 保存与门禁

root 可核验最新 head 仍为 401 后，以该精确 parent/tree 保存既有 #122。若 CAS 发现再次外部前进，应保留此候选及补丁，等待唯一 writer 窗口；本子任务不继续无限追新 head。

本项为**本地合成 scoped recovery TECHNICAL_PASS**，保存后须取得对应远端 head 的 Hosted 结果。原 e48 Hosted 仅是基线证据，不自动继承为本提交 CI 成功。

恢复仍在同一隔离 cluster 内的新数据库进行；Core staff token mappings 与加密密钥继续来自可信测试进程，不是备份内容。未声称完成目标主机全量灾备、全量审计恢复或密钥托管演练。真实生产 composition、正式安装/配置、具名业务验收、PDF/XLSX 等门禁保持独立。
