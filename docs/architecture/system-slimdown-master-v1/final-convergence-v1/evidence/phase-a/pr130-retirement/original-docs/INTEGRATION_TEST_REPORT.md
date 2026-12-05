# 启明堂与 ASKWISE 整合验证

| 验证场景 | 当前结果 | 范围 |
| --- | --- | --- |
| PR 元数据与精确版本 | PASS | 45 条 PR，1,365 条变更路径，923 条对应 Head 的 check run。旧 PR 的 CI 与组合候选 CI 分开。 |
| Canonical 正式迁移与 A/B0/C0 同库 | PASS，PG16.16 和 PG17.12 各 20 项 | 逐文件账本、候选安装及重复安装拒绝、强制 RLS、无应用直读直写、Core context ticket 保留，含冷恢复检查。 |
| 家序学习投影和工作台权限 | PASS，15 项 | 移植 #122 只读投影及 #106 运行接线检查。原测试重现缺失待办写入约束，经移植服务端任务类型、授权和幂等检查后通过。包括工作台既有安全测试。 |
| A/B0/C0 同会话角色交互与 PG16/17 | PASS，合成 | `package-a-authorization.mjs` 验证真实独立 LOGIN、池复用、学生本人、任课老师、跨家庭拒绝、监护成员自然到期、Card/Stage Report、监护资格与 Consent 单独撤权、Academy Admin 即时撤权及空原因拒绝。 |
| 排课与六类评估 | PASS，PG16.16 和 PG17.12 | 复跑原 B0/C0 行为测试。B0 覆盖教室与学生冲突、取消释放、混合课和确认。C0 覆盖六种独立量表、错误量表拒绝和不可变历史。 |
| 网站 TypeScript / lint / build | PASS，本地 | Vinext 构建成功。Lint 无错误，既有警告留在日志。非 Worker 测试 128 通过、4 跳过。Windows Miniflare Worker 栈溢出，8 个 Worker 测试文件的运行时结果等待 Linux。 |
| 家序浏览器与档案隔离 | PASS，5 项合成组件场景 | Chrome 通过同源 HTTP 调用实际负责投影的处理函数。覆盖监护人与学生、跨家庭、匿名、服务故障重试和撤权后的清屏。全量 Family OS 运行时、真实会话接线及 #120 组合浏览器仍待证据。 |
| Identity Journey 原测试 | PASS，25 + 4 项 | 使用 #120 原规则测试，保留 #122 缺失的 ASMTP 断言，另跑独立合成咨询测试。时间线和委托补充测试保持在 Web 套件。 |
| ASKWISE 既有测试 | PASS，126 项 | 7 个测试文件覆盖学习规则、Compass mock adapter、学习进度与鳌鱼组件。新的跨产品写入、教师确认和授权发布仍在接口设计阶段。 |
| 组合备份、恢复与回滚 | PASS，合成冷恢复 | 安装后冷恢复保留候选函数与评估记录，新连接没有旧会话授权。安装前独立副本保留正式账本和既有记录，确认候选对象不存在且可重新安装。含新增正式数据的回滚策略保持待批。 |

代码核验起点为 `d95c9b49428c15501d7860a19bf3a4f05a5c1e4a`。本地证据保存在隔离工作树的 `out/academy-consolidation/`，包括两版本授权、排课、评估、恢复、网站及 ASKWISE 输出。Draft 的最终 SHA 以 GitHub Head 和 CI 回执为准。PR #122 及独立教学分支的证据分别保留。

首次 Draft Head `e928fcb6e92d030f90009646d3f2f795a2ac3510` 的网站检查定位到 Education 与 Identity 的页脚合同仍禁止「启明堂」。因此更新断言，明确要求官方名称和教育公开入口，继续拒绝旧名称及内部入口。Linux CI 复跑记录在同一 Draft。代码按模块移植，过程中未出现 Git 未合并文件。

## 2026-12-01 精确 Head 复核

- 修复基线 `64a1dba3de04f6d5f5f2988c748731a90f8f5fe8` 包含 129 条变更路径。与当时 GitHub `main` `6bfbf273659c66c67bbea4c7c817b88a696e7a39` 的共同祖先为 `1fe08a212f633c2419fced0861d2d5c4bf26e1fd`。主干新增四个文档归档提交。正式迁移目录与 Education Compass 在该 Head 和主干之间逐文件一致。
- 该 Head 的教学 PG16 和 PG17 均通过，包含受控排课、学生分派和独立作答、ASKWISE 建议、教师发布和授权家长摘要。核验范围为合成数据与隔离运行时。见 [教学工作流](https://github.com/yvettfang-netizen/phoenix/actions/runs/46482241388)。
- Family Service P1 两版本浏览器在中文移动端读取到正确的无待办状态。原测试需要有据可查的下一步，却只准备了有权限的项目。浏览器夹具加入一条待处理里程碑，由现有 PostgreSQL 投影返回，要求助理同时显示项目与里程碑名称。保留其他客户数据拒绝断言，并在空项目上明确核对空状态。见 [原 P1 失败日志及工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46482240913)。
- Canonical 0037 两版本到达家序视觉回归后，旧导航选择器匹配到零个节点。已按 V3 路径核对双语七入口和五个移动快捷入口，保留各宽度、家庭和主体选择、偏好重置、报告对话框及已登录无演示资料检查。更新后的视觉用例已通过本机 Chrome 合成组件验证。见 [原 0037 失败日志及工件](https://github.com/yvettfang-netizen/phoenix/actions/runs/46482241082)。

修复后的 CI 只以 [Draft #125 当前检查](https://github.com/yvettfang-netizen/phoenix/pull/125/checks) 显示的精确 Head 为准。历史 32 项成功仅适用于收敛基线 `4bdf471956af43696fd9ef53e3c08c9dcacfed0d`。

## 2026-12-02 同一候选的浏览器复核

- #122 精确 Head `6e0860e66a422eb831765bbe9ce28022c4749d9a` 的审阅 Worker 在中文和英文各四档视口走通七个入口，并记录 20 张截图。Canonical 0037 浏览器逐项核对七个桌面入口、五个移动快捷入口、A–F 场景及家人与主体切换。 [审阅 Worker 截图](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924376/artifacts/15572040056) · [Canonical 0037 浏览器](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924579/job/143220623037)
- 同一 Head 的 P1 PG16/17 均核对跨家庭读取拒绝、会话过期后清空助理投影，以及撤权后清空旧项目进度。Family Learning 浏览器同时通过已发布摘要、家长与学生权限、无关账号拒绝、故障重试和撤权清理。 [PG16 原始工作流](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924376/job/143220622292) · [PG17 原始工作流](https://github.com/yvettfang-netizen/phoenix/actions/runs/46810924376/job/143220621858)
- 此 Head 的检查未运行完整教学试点。共享 Worker 或家序学习处理器变更需要触发既有 Academy 工作流，复验排课、分派、作业、发布和冷恢复。待后续待审 Head 的新工作流结果。

**DRAFT / RELEASE HOLD**
