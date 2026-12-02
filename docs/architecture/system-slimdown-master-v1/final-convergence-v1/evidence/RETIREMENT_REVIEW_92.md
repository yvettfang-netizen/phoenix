# #92 退役审查：能力已进入 main
核验：2026-12-03（Asia/Shanghai）。

来源 PR #92，HEAD `56a8ca761e0ab09270f5acaf0942ad3688d4f310`。
承接为已合并 #125，merge `6cc96bcbee365baa8ac1e1950349338003cb8b86`；当前 main `51eccfdf5d19c2d75204b97f280c3a50f921726e`。

## 源码和语义

8 个来源变更路径在 main 全部存在；5 个原 blob 相同，3 个演进，没有缺失。
所有 8 个目标路径在 #125 被测源码 `043bfbf88b31a04079ccf23f778c732beeee085e` 与当前 main 逐字相同。

- 唯一 SQL 差异是两处 NULL-safe 撤权原因校验，改为 `BETWEEN ... IS NOT TRUE`，拒绝 NULL 和空原因，未减少既有权限。
- workflow 增加精确 PR HEAD checkout。
- 授权测试保留所有业务断言并扩展：原 Admin 撤权后 create_course 拒绝改为保持同一个 backend 的 `REVOKED_ADMIN_GRANT_DENIED_SAME_BACKEND_NEXT_REQUEST`；另加真实到期、撤权原因、独立Guardian Authority/Consent、Student停用、请求作用域清理。旧断言被加强而非删除。
- safe-context-pool、smoke、三份历史审查文档与原来源相同。正式 0001–0037 未因本次审查改变；候选 SQL 仍未正式安装。

## 原始运行证据

[Hosted Package A run 46497992810](https://github.com/yvettfang-netizen/phoenix/actions/runs/46497992810)：
PG16 job 142127966910、PG17 job 142127966385 均 success。
日志明确 checkout `043bfbf...`，两版均实际执行 formal ledger=37、分离LOGIN、提权拒绝、Founder/Admin授予与撤回、同backend撤权、自然到期、跨家庭、恢复与清理。
本轮 fresh 读取并保存了日志证据摘录；没有把历史整套 CI 计为当前 main 的新 CI。
详见 `pr92-target-hosted-evidence.json`、`pr92-semantic-diff.patch` 和全量 Git 路径矩阵。

## 处置

建议将 #92 作为已被 main/#125 吸收的历史候选 close-only。
来源分支和完整 SHA 保留；原始测试、回滚和权限记录保留。
真实Core身份、实际课堂、许可、当前私有备份恢复、产品签收与发布批准仍在现有 Nova Hall 门禁
（既有受限门禁，私有引用不公开）
及 Phoenix Nova 统一上线门禁中保持 HOLD，Owner分别为Jimson、Sophia、Founder和Codex。
关闭不代表正式SQL安装、生产发布或真实学生验收；不执行分支删除。
