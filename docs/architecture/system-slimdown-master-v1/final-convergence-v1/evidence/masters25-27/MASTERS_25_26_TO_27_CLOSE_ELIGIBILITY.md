# PR #25 / #26 → #27｜只读承接核验与关闭资格

## 结论

**#25 与 #26 的有效代码能力已经由 #27 完整保留，可列入“已被其他候选吸收／具备 close-only 归档条件”。** 本轮没有执行关闭。这个结论要求保留 #27 及其精确 Head 作为唯一旧硕士能力来源；它不表示 Family OS #122 已完成承接，也不表示旧 Masters 服务可重新部署或作为独立 CRM 继续建设。

唯一被旧路径统计为“缺失”的文件是 `Phoenix Compass/education compass/services/masters.js`，已移动至 `Phoenix Compass/education compass/masters/services/masters.js`。#26→#27 的 Git 判定为 **R099**；实际差异仅两条 `require` 路径从旧目录改指主包的 `services/api` 与 `config/runtime`，其余功能代码保留。不存在这项能力被删除的证据。

## 精确来源与 Git ancestry

| PR | Head | 与 #27 的关系 |
|---|---|---|
| [#25](https://github.com/yvettfang-netizen/phoenix/pull/25) | `e2c78186ccef2c441459eabc89276daadd771cd6` | `merge-base(25,27) = Head25`，完整祖先 |
| [#26](https://github.com/yvettfang-netizen/phoenix/pull/26) | `fee6c9eb47f3f6b63b331069247e3cb8d5eb88f6` | `merge-base(26,27) = Head26`，完整祖先 |
| [#27](https://github.com/yvettfang-netizen/phoenix/pull/27) | `89089831155df0b89d0835451dba5354cc628f78` | 比 #26 仅多1个分包提交；来源 fork 为 `Jimson614/phoenix` |

当前 PR Base 为 `ebeaa1538eaf8c1476b1c63b6d7e77f6b42c4c44`。本附件的逐路径清单以该 Base 至各 Head 的实际 Git diff 为范围：#25为38路径（23相同、14修改、1旧路径缺失），#26为53路径（41相同、11修改、1旧路径缺失）。父总矩阵的更广来源集62/77路径口径应保留；两种范围的“改动／唯一旧路径缺失”结论一致，不应混用相同文件计数。

## #27 的改动是否丢失业务能力

#26→#27只涉及17个路径：5个模块迁移、7个页面、3个测试文件、1个发布包验证器及1份文件清单文档。

| 变化 | 实证 |
|---|---|
| `config/masters.js`、3个 `models/masters-*.js` | 迁入 `masters/` 后 **R100，字节相同** |
| `services/masters.js` | R099；只改2条主包依赖路径；去除 require 路径差异后逐字相同 |
| 7个页面与3个测试文件 | 去除 require 路径差异后逐字相同；测试断言没有删除 |
| 发布包验证 | 新增“主包不可引用分包／分包不可互引”“主包不得遗留 masters 模块”断言；原大小、文件、文案检查保留 |
| `MASTERS_INTAKE_P0.md` | 更新实际模块路径与分包边界说明；没有删去上传、隐私、身份与服务端重新加载要求 |

对18个关键文件另做了内容哈希比较。#25的 PostgreSQL 查询队列实现、对应 domain 测试、退出登录清除草稿逻辑、材料/冲突界面模板与 #27 字节相同。#26的工作台一次性码、HTTP入口、Founder授予/暂停、审计、首Founder脚本、相关服务端测试及浏览器测试脚本与 #27 字节相同；server package/lock 和运行配置也相同。

## 保留下来的能力与经验

#25的“新咨询不得恢复已提交草稿”、入学年份选择顺序、提交错误定位、拒绝文件点名、原图选择、提取冲突按材料决策、唯一列表 key、退出清草稿及 PostgreSQL 排队，都留在 #27 中。对应客户端脚本本轮重新执行成功；查询队列及 domain 测试的内容哈希相同。

#26增加的工作人员申请码／一次性登录码、Founder授予与暂停、禁止自授、过期/已用/暂停拒绝、登出会话作废及 STAFF_GRANTED / STAFF_SUSPENDED / STAFF_FOUNDER_BOOTSTRAPPED 审计，在 #27 中保留为历史能力和鉴权经验。其服务端实现及测试字节未变。本轮未把旧身份体系接入生产，也未把它认定为统一 Core Session / Canonical 的权威实现。

## 真实测试与边界

### 本轮本地执行

在独立检出 `/workspace/scratch/e0eb0a633109/work/masters27`、精确 Head 8908983、Node 24.22.3 下，下列4条原脚本均退出0：

- `node tests/masters-client.test.js`：字段、同意分离、上传、持久化/错误状态、状态切换、工作人员入口等。
- `node tests/masters-report-client.test.js`：学生报告标签、来源及服务端分类。
- `node tests/validate-release-build.js`：主包 **1,619,119 / 1,835,008 bytes**；masters分包 **220,475 / 1,835,008 bytes**，模块解析与跨分包边界通过。
- `node tests/validate-project.js`：**23个 Page 模块加载**、结构与原有边界通过。

### 本轮重新读取的既有 Hosted 证据

[Run 38198639377](https://github.com/yvettfang-netizen/phoenix/actions/runs/38198639377) 的 `head_sha` 精确为8908983，事件 pull_request、attempt 1、来源 fork Jimson614/phoenix，创建于2026-10-12。当前API仍返回 **success**。[Job 114646853330](https://github.com/yvettfang-netizen/phoenix/actions/runs/38198639377/job/114646853330) 的所有步骤均成功，包括“Run real tests with disposable TLS PostgreSQL and isolated restore targets”。这是一份已存在、现重新核验的 Hosted 证据，不是本轮新触发的运行。

本轮没有重做手机真机、真人顾问、Sophia教学验收、生产接驳或生产发布。来源 PR 对真机和业务验收的历史缺口继续成立；关闭已吸收的父PR不会消除这些缺口。

## close-only 条件与统一系统承接

可以单独归档 #25、#26 的前提是：总矩阵明确把它们指向 #27@8908983；#27继续保留；不删除来源分支；关闭理由写明能力已被后继候选承接，并保留本报告和原Hosted链接。**这不是合并 main 的审批，也不是产品或生产验收。**

#27仍是待承接的唯一旧能力来源。简历、引导填写、材料上传/解析、版本、顾问跟进、申请状态和报告导出须进入 Family OS 的统一学生申请资料与服务交付能力。#122尚未完成的承接要继续列入阻塞；不能因父PR归档而标成完成，不能关闭 #27，也不能重建平行 Masters CRM。

## 文件

- `retention-proof.json`：ancestry、逐路径manifest、5个rename、10个仅require改动、18个关键哈希及判断。
- `26-to-27.diff`：原始Git差异。
- `38198639377-run.json`、`38198639377-jobs.json`：重新读取的Hosted元数据。
- 4份本轮本地脚本日志。
