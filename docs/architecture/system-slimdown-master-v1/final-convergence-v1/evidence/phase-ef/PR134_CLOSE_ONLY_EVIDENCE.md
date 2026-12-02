# Phoenix #134：已被 #132 承接的关闭审查

审查结论：**具备 close-only 条件**。本审查未执行关闭、合并、部署或新增测试。关闭时保留来源分支及提交，真实教学与发布门禁继续由 #132 承接。

## 精确来源与目标

| 对象 | Commit | Tree |
|---|---|---|
| 来源 [#134](https://github.com/yvettfang-netizen/phoenix/pull/134) | `449d4cd21d5a5bb54d3e7ef97751b2f61f89f313` | `b8bf0623950f3305a683f6df8bb414532487d5f1` |
| 承接候选 [#132](https://github.com/yvettfang-netizen/phoenix/pull/132) | `12ea3b8df11023f4550f12c4bcfe1bfd3e16726c` | `0d5c47f840bac2dee0f242754434a61a26a59537` |
| 已验证的本地组合 | `22540f63297a4f48b39798c7c55fc748178beb9d` | `0d5c47f840bac2dee0f242754434a61a26a59537` |

来源提交不是远端 #132 的 Git 祖先；它是本地组合的祖先，本地组合与远端 #132 的完整 tree 相同。本结论依据逐路径源码与完整 tree 核验，不能描述为 #134 已合并。

完整来源树共 2,239 个路径，目标一一保留：2,231 个 blob 相同、8 个路径演进，无来源路径丢失。352 个 `docs/` 路径中只有 `TEACHING_LOOP_GATE_REPORT.md` 演进，差异全部为新增说明，原验收门禁保留。

## 来源的全部 9 个改动路径

下表使用仓库相对路径；精确 blob、完整树比较及检查快照见同目录 `pr134-absorption-proof.json`。

| 路径 | 承接结论 |
|---|---|
| `database/canonical/forward-candidates/academic-studio/runtime/academy-scheduling.mjs` | blob 完全相同；保留 60/90 分钟参数校验及省略参数时 90 分钟兼容行为。 |
| `database/canonical/forward-candidates/academic-studio/scheduling-online-pilot.sql` | blob 完全相同；创建与改期保留课程时长，授权签名完整。 |
| `database/canonical/verification/academic-studio-online/acceptance.mjs` | blob 完全相同；原 90 分钟用例与新增 60 分钟创建、改期、取消断言完整。 |
| `website/phoenix-nova-website-v5/components/academy-online-workspace.tsx` | blob 完全相同；界面默认 60 分钟并允许选择 90 分钟。 |
| `website/phoenix-nova-website-v5/lib/academy-lesson-templates.ts` | blob 完全相同；`year8-entry-09-class-v1` 的 60 分钟课堂模板及 `year8-entry-09-homework-v1` 的 30 分钟作业模板完整。 |
| `database/canonical/verification/academic-studio/online-teaching-flow.mjs` | 原时长、两个模板、审核发布、跨学生拒绝、版本冲突、教师专有评阅、监护人摘要及撤权断言保留；与 #132 恢复引用契约组合，并增强双页面并发与重复请求回放验证。 |
| `database/canonical/verification/academic-studio/teaching-screenshots.mjs` | 两个模板的键、标题和题面、多行显示、移动端无横向溢出、内部评阅不泄露等断言保留；增加切换模板清空旧 rubric 及保存后刷新恢复验证。题面选择器随恢复界面布局调整，未削弱断言。 |
| `database/canonical/verification/academic-studio/verify-online-teaching.mjs` | 原记录数量、临时会话清空、正式迁移账本与前置副本回退校验保留；增加归档及候选副本恢复前后内容哈希一致性校验。 |
| `website/phoenix-nova-website-v5/components/academy-assignment-workspace.tsx` | 原模板入口和多行题面保留，题面移到表单外使保存后仍可见；接入服务端最新作答引用及重试恢复，切换模板清除旧评分字段。 |

## 已有验证与仍待验收

精确目标 `12ea3b8d…` 的 13 个 Hosted 工作流、30 个 check runs 均为 SUCCESS。其中 [Academy online teaching pilot](https://github.com/yvettfang-netizen/phoenix/actions/runs/46948751080) 的 PG16 job `143704045545` 与 PG17 job `143704044878` 均通过。现有本地同 tree 证据还包括 PG16 HTTP/归档、PG17 浏览器/归档、模板旧 rubric 清理、TypeScript、lint 及 44 项 Family/Identity/Service 回归。本次只复核这些已有证据及源码，没有新跑测试。

`TECHNICAL_PASS` 仅覆盖上述候选和合成环境。`CODE_MERGED`、`PRODUCT_ACCEPTED`、`RELEASE_READY`、`PRODUCTION_VERIFIED` 均不能因本次 close-only 审查标记通过。真实 Core/Provider、Coco 完整 60 分钟课堂与 Sophia 教学验收、完整教师专用教案、音频上传能力、实际会议连通，以及受控备份/回退审批继续保留在 #132 和统一上线门禁中。两份已承接的模板不等于上述真实业务验收完成。

执行关闭前应再次确认 #134 与 #132 的 head 未偏离本表；若有新提交，先复核新增差异。关闭依据是完整承接，不能把减少 PR 数量作为替代证据。
