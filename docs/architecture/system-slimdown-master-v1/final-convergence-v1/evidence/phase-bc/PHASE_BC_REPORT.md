> 历史分阶段证据：本文件保留其各自注明的SHA/观察时间。后续保存、关闭及Hosted终态以本目录FINAL_CONVERGENCE_REGISTER、terminal-candidate-checks和专项终态附录为准，不迁移旧绿灯。

# Phoenix Nova Phase B/C — 证据审阅记录

核查时间：2026-12-03（Asia/Shanghai）。来源仓库：yvettfang-netizen/phoenix。
本文件记录本轮实际读取、源码整合与隔离测试。它不授予 main 合并、生产部署、正式数据库安装或真实学生资料使用权限。

## 1. 冻结远端基线

| 对象 | Base / Head | 远端状态与本轮结论 |
| --- | --- | --- |
| #122 Family OS | main@51eccfdf5d19c2d75204b97f280c3a50f921726e / 7b309f4cf6fafd3d4415b06943360489c6d91f24 | Open / Draft，尚未合 main。查询此 head 的所有事件 Actions runs 返回0。描述里的6e0860/32 jobs是历史版本，不移用于7b309。 |
| #130 教学触发补漏 | codex/family-os-v3-ui，旧base6e0860e66a422eb831765bbe9ce28022c4749d9a / 03c4ec32ce1b9d6e5c719f3e799c7003803247b3 | Open / Draft。不是#122祖先，4个来源文件blob均不等。原始补丁可干净应用到本地Family组合。 |
| #132 作答恢复 | main@51eccfdf / 6e39ef640ce8ef3af60a9a70702f39191da53ff1 | Open / Draft。精确head网站与教学调度证据见下。 |
| #134 60/90分钟及Lesson09 | main@51eccfdf / 449d4cd21d5a5bb54d3e7ef97751b2f61f89f313 | Open / Draft。本轮新增发现，复用其现有实现，未重复建设60分钟排课或新模板系统。 |
| main | 51eccfdf5d19c2d75204b97f280c3a50f921726e | 包含#74与#125。既有Corporate OS CRM仍为唯一CRM。 |

远端原始快照：`initial_remote_snapshot.json`、`latest_remote_snapshot.json`。
源码 ancestry/blob 检查：`ancestry.json`。

## 2. 真实 Hosted 证据

| 版本 | 运行及检查 | 证据边界 |
| --- | --- | --- |
| #132 6e39ef640ce8ef3af60a9a70702f39191da53ff1 | [Website 46933043552](https://github.com/yvettfang-netizen/phoenix/actions/runs/46933043552)，3/3 jobs success | 精确head的workflow_dispatch。 |
| #132同一源码 | [Academy 46934255446](https://github.com/yvettfang-netizen/phoenix/actions/runs/46934255446)，PG16/17两jobs success | 调度入口为268c9b1429ff9735798a017bd608641f6f3553f9；PG17日志核验checkout与TEST_CHECKOUT_SHA均为6e39ef640ce8ef3af60a9a70702f39191da53ff1，不能把入口SHA当作被测源码。 |
| #134 449d4cd21d5a5bb54d3e7ef97751b2f61f89f313 | [Academy 46941471453](https://github.com/yvettfang-netizen/phoenix/actions/runs/46941471453)，PG16/17两jobs success | 日志核验精确checkout、60分钟创建与改期、两份Lesson09发布/提交/教师反馈/监护人读取及冷恢复。 |
| #134浏览器工件 | [artifact 15638217518](https://github.com/yvettfang-netizen/phoenix/actions/runs/46941471453/artifacts/15638217518) | 是合成教学浏览器证据；不是Sophia/试点学生真实试点。 |

日志：`academy132-hosted-pg17.log`、`academy134-hosted-pg17.log`。
#132网站及PG双版本成功不能代表#122/#134组合已在Hosted通过；组合仅以以下本地固定版本证据记录。

## 3. 已完成的工程修复

原#132与#122的merge-tree无冲突，组合tree为625d1d7e26a83985f37802d8fddfb4f5768b17fe。#132与#134存在一个真实内容冲突，位于`components/academy-assignment-workspace.tsx`。证据保存在`merge-tree-122-132.txt`及`merge-tree-132-134.txt`。

本轮在独立仓库实施并固化：

1. 保留#132最新作答引用、刷新后恢复、幂等与并发重试；同时保留#134的多行课堂/作业题目。题目放在提交表单外，已提交后仍可看见，不重复渲染。
2. 修复自动文本合并没有发现的接口不兼容：两份Lesson09测试提交补上#132要求的`previousAttemptId:null`；截图定位与已保存状态检查跟随新的合法结构。
3. 修复选择Lesson09模板会保留上一题数值/历史rubric的问题。选择模板重置当前创建表单，防止整堂文字练习误用上一题数值答案。浏览器回归先预填旧rubric，再验证两模板清空旧字段且使用TEACHER_ONLY建议。
4. 修复隔离PG测试夹具依赖主机Unix socket目录的问题。所有测试客户端本来使用127.0.0.1，现显式禁用Unix socket；未改变生产连接或正式迁移。
5. 复用#134已有60/90分钟校验：新界面默认60，旧API未传时保持90，改期保留原时长。正式0001–0037迁移没有源码变化。

### 固定本地版本

| 用途 | Commit | Tree |
| --- | --- | --- |
| 首次#132+#134冲突及接口修复 | 7fbff711076142c59105030566e6246d59d9a8e8 | bdbd1cf4d08e683096835e2511c3366c418a1052 |
| 最终教学审阅候选，追加旧rubric清理 | 22540f63297a4f48b39798c7c55fc748178beb9d | 0d5c47f840bac2dee0f242754434a61a26a59537 |
| #122+首次教学组合 | a3b681263f5b74f55062ab9504a148ea8551c1d7 | 1ac59dead8bae7c1ce2f8b1c8fc466cf6d3795dc |
| #122+最终教学组合 | eff82a557ae762fca9711b0f4a736110072bef5d | 4549fb0c2bc8890ce9b5dd53319f7e8184db4fc1 |

教学审阅候选继承#132及#134两个完整来源head。Family组合继承冻结#122。分支仅用于本地审查及验证，没有新产品或平行管理后台。`academy132-134-convergence.patch`是相对远端#132的精确补丁。此次子任务没有推送远端或合并PR；若后续根任务发布候选，须补记新的远端SHA、门禁及结果。

## 4. 实际本地验证

测试在新建owned目录、随机端口和合成身份运行；未连接用户现有数据库、生产或真实学生数据。PG16.16/17.12的npm归档SHA512与现有Hosted workflow锁定值一致。

| 被测版本 | 检查 | 实际结果 |
| --- | --- | --- |
| #122 7b309f4 | 新学生材料primitives | 4/4 PASS。真实loopback multipart >512KiB、PDF文字来源、DOCX/JPG/PNG、危险文件拒绝、学校状态清单和冲突保留。 |
| 教学组合7fbff711 | PG16 HTTP及归档恢复 | PASS，含60分钟、并发重试、两模板、发布/撤权和恢复。 |
| 教学组合7fbff711 | PG17浏览器及归档恢复 | PASS，教师→学生→教师→监护人、移动/桌面、已提交刷新恢复与模板可读。 |
| 教学组合7fbff711 | PG17排课；PG16作答授权 | PASS，原90分钟路径保留，60分钟改期保留时长；直接读写拒绝和ALLOW/DENY审计。 |
| 教学组合7fbff711 | 网站typecheck / lint / Family与Identity选定测试 | PASS / 0 errors, 2既有warnings / 37/37 PASS。 |
| Family组合a3b68126 | PG16 HTTP与归档；PG17浏览器与归档 | 两版PASS。 |
| Family组合a3b68126 | Family/Identity/Service选定测试 | 45/45 PASS。 |
| 最终教学22540f63 | PG16 HTTP/归档、PG17浏览器/归档、模板旧rubric清理、typecheck/lint及44项Family/Identity/Service | 全部PASS；lint为0 errors、2既有warnings，测试44/44。 |
| 最终Family组合eff82a55 | 精确tree最终结果 | PG16 HTTP/归档恢复、PG17浏览器/归档恢复、typecheck全部PASS；日志和SHA256见`validation-manifest.json`。 |

浏览器环境：Playwright1.62.1；默认浏览器CDN返回403且主机chromium包装器缺少执行文件，采用隔离安装的@sparticuz/chromium152.0.0。未更改项目依赖或降低断言。该本地浏览器版本与Hosted不同，Hosted最终组合仍需重新验证。失败环境日志保留在`combined132-134-pg17-http.log`及测试运行记录；最终成功记录不覆盖这些风险说明。

## 5. #130承接结论与CI缺口

#130不是#122祖先，不能关闭为“已被#122吸收”。独立核查#131@0ea1a80f004fc85c5f4db885f6d202674fb150b8的Academy workflow，已包含#130新增的`lib/family-learning.ts`与`worker/index.ts`触发项。可登记为**功能已被其他候选#131吸收，尚未入main**。#130三份历史门禁文档仍须保留来源与审阅结论。

另发现#131外层paths尚未覆盖实际本地化Academy页面、教学组件和Lesson09模板文件。已通知CI治理代理纳入G-03修复。仅内部Router判断AFFECTED不能替代外层workflow实际被触发。

## 6. 学生申请能力必须继续承接

#122@3ea9e4d5新增材料传输/解析/清单primitives，位于`server/src/student-application-hub`。这些能力已实际运行测试，但当前没有Family OS产品上传路由、Canonical持久化/快照/下载授权、顾问跟进、申请状态或版本绑定PDF/XLSX出口。

旧#9等来源仍有引导填写、私有文件、版本操作、工作台、申请状态和导出源码，不能因parser已有就判定全部吸收。八个关键旧文件在#122不存在，source blob清单见`student-capability-source-blobs.json`。源码路径缺失本身不是功能缺失的充分条件；同时核查新实现的调用范围及#122自身ACCEPTANCE明确标注integration pending，结论为承接未完成。完整承接矩阵见`STUDENT_APPLICATION_CAPABILITY_MATRIX.md`。

不恢复旧独立Masters CRM、旧登录或旧schema。继续以既有Core学生身份、Canonical documents/document_versions和Service Project进行适配；保留旧PR直到功能、权限、运行和导出证据逐项对应。

## 7. 状态与外部阻塞

| 验收层 | 当前结论 |
| --- | --- |
| CODE_MERGED | #125/#74已在main；#122/#130/#132/#134及本轮候选增量均未合main。 |
| TECHNICAL_PASS | 已核验的限定源码/场景PASS见上；新组合Hosted、完整学生申请资料服务仍未通过。不得写全系统TECHNICAL_PASS。 |
| PRODUCT_ACCEPTED | 未取得Sophia对真实试点学生60分钟闭环的验收。 |
| RELEASE_READY | NO / HOLD。没有本轮生产、正式迁移、rulesets或发布批准。 |
| PRODUCTION_VERIFIED | 未执行；不得标通过。 |

需由Jimson接手并同步统一发布门禁：

- 具名师生/监护人Core身份、STAFF角色、家属关系、Consent和撤权路径；仅在获准环境使用真实资料。
- 固定源码→构建→部署制品绑定，以及允许非loopback私有入口的正式适配决定。现有`createAcademyPilotProvider`明确限制loopback，不能直接作为生产Provider。
- 腾讯会议真实地址及师生可达、60分钟真实课堂与出勤；合成测试从未进入外部会议。
- 完整教师教案的授权读取与音频附件服务。当前文字题目与teacher review notes不等同完整教案/音频产品能力。
- Sophia实际教学验收、监护人只读已发布反馈、当前版本的备份/恢复/回退回执。
- 学生申请材料的存储授权、版本快照、顾问跟进/申请状态/导出与跨学生/跨组织拒绝验证。

## 8. 推荐依赖顺序

先完成#131调度与required checks等效验证；审查已修复的#132承接#134组合并取得其精确SHA的Hosted证据；再把该教学增量与#122成套验证。#130触发功能由#131承接，但历史文档归档要有可追溯来源。上述动作均先形成审阅证据，main合并需Founder单独批准。

Jimson的真实运行前置到位后，按`COCO_60_MINUTE_RUNBOOK.md`由Sophia执行真实验收。真实门禁尚未到位时，继续#122学生申请适配，不建设独立Masters CRM。
