# Student Hub：e48 精确 Hosted 验收附录

日期：2026-12-03（北京时间）。本附录只读核实 GitHub 原始 job 日志与对应源码，没有重跑本地测试或修改远端。

**结论：`e48b1eceb93b23fc3317ca188279929021d697f2` 已实际通过 Student Application Hub 的 PG16 / PG17 Hosted 验证，包括新增项目共享和版本快照断言。** 先前“f03 项目功能尚未执行”的描述，应在下列覆盖范围内更新为已通过技术验证。

| 验收对象 | 实证 |
| --- | --- |
| 精确 head / tree | `e48b1eceb93b23fc3317ca188279929021d697f2` / `b9a916055f57b71c0cd7de99832caaa4bc442ea7` |
| Workflow | [Student Application Hub run 46956362635](https://github.com/yvettfang-netizen/phoenix/actions/runs/46956362635)，success |
| PostgreSQL 16.16 | [job 143731700752](https://github.com/yvettfang-netizen/phoenix/actions/runs/46956362635/job/143731700752)，success，4/4 单测及 8 组 PG PASS |
| PostgreSQL 17.12 | [job 143731700362](https://github.com/yvettfang-netizen/phoenix/actions/runs/46956362635/job/143731700362)，success，4/4 单测及 8 组 PG PASS |

两份原始日志均显示 checkout ref、`git log -1` 输出、运行前 EXPECTED_SHA 为同一个完整 e48；两份真实 PG / HTTP 步骤均成功。source diff 验证 f03→e48 只有 workflow 两行。日志和源码 blob 对照在 `HOSTED_E48_ACCEPTANCE_APPENDIX.json`，原始日志为 `hosted-success-143731700752.log` / `hosted-success-143731700362.log`。

## 1. libicu 问题已经真实修复

两版均执行固定 archive 的 SHA-512 校验及新增 `node package/scripts/hydrate-symlinks.js`。之后均进入真实 PostgreSQL startup、TLS hostname 错误拒绝和明文连接拒绝，再完成全部业务断言。此前 tar-only 导致 `initdb --version` 缺 `libicuuc.so.60` 的阻塞已解除；不是仅重新跑单元测试或跳过数据库步骤。

## 2. 此次新增的项目业务技术证据

对照 `project-http-cases.mjs` 的实际断言和两版完整成功日志，现已证明：

- Family 经现有 HTTP 创建项目 share，固定 profile revision、材料 version ID / SHA-256；同一幂等键重试返回同一个 snapshot。
- 同组织、具有 ADVISOR / project / case / Consent 范围的合成员工可读取；即使有 project assignment，错误 organization 仍返回 403。
- 非 Education 项目、错误学生与项目组合不能建立快照。
- 材料替换后，绑定旧材料版本的快照立即拒绝读取。
- 档案从 revision 1 更新为 2 后，原快照仍返回已固定的 revision 1 和旧 school 值，不自动共享新档案。
- 撤回绑定的 Family DOCUMENT_READ Consent 后，Family 与 staff 均不能读取对应快照。
- HTTP DELETE 可以显式撤回 share，随后读取拒绝。

此前 Family 档案并发版本、跨家庭拒绝、成年授权交接、源字段确认/冲突拒绝、扫描件人工请求、密文原件、multipart、幂等、替换、撤回、错钥拒绝及会话丢失同样在这两个 exact-head Hosted job 重新通过。

## 3. 恢复覆盖必须准确区分

**加密备份和干净数据库恢复确实执行并通过。** 恢复范围为 Family/学生/Consent 依赖、profile revisions、documents/versions、密文原件、field review；验证恢复后的原始字节/摘要、review 保留以及跨家庭、撤回、旧版本拒绝，且不带入会话/ticket。

**项目快照自身的灾备恢复尚未验证。** 备份表清单不含新项目 snapshot / organization binding / project grant；`profile-http.mjs` 完成材料恢复后调用 `startHttp()` 切回原隔离源库，再执行项目测试。不得将同一 job 内两个各自通过的阶段写成“项目快照已完成备份恢复”。目标主机全库恢复同样不在此次范围。

## 4. 仍需承接的运行与产品门禁

- **正式 runtime composition**：生产入口未注入 Hub profile/material/project handlers。Harness 使用合成 token maps；真实 Core 员工 organization mapping 与 assignment organization provisioning 仍需获授权部署，不能把 fixture seed 当真实接驳。
- **顾问正式审核及报告**：Family 字段确认仍不等于顾问批准；approved report id/version、profileVersion、审核内容与流程尚未接通。
- **PDF/XLSX 与项目原件下载**：当前项目 snapshot 提供固定档案及材料元数据；approved-version PDF/XLSX 导出和按项目范围读取原件仍待实现与验收。旧 #9/#27 独有来源须继续保全。
- Family / 原生微信 UI、具名真实人员验收、正式候选数据库批准、密钥托管/轮换、到期清除/保留、目标主机恢复和发布批准仍待完成。

**验收标记：本模块 exact-head Hosted synthetic TECHNICAL_PASS 可标通过；CODE_MERGED、PRODUCT_ACCEPTED、RELEASE_READY、PRODUCTION_VERIFIED 不因本次绿灯而通过。** 与其他候选组合后的全系统验收也不可从本 run 推断。
