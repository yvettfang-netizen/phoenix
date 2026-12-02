# Public audit summary — frozen source evidence

这些摘要仅压缩已保存的历史证据，不刷新远端状态、不更改原始证据，也不改写最终矩阵。

## 覆盖范围

- Git：Phoenix 42 条来源 PR、1,764 组候选/主干对比；保留全部 ancestry、目标 SHA、路径计数与 all_paths_match。
- 路径：保留 2,174 个独有路径、2,540 个逐来源路径出现、17,552 条逐目标路径状态。仅以字典及对齐的状态字符编码去掉重复；原 before/source/target 的 mode/type/blob 对象未重复附入。
- 基线：42 条 Phoenix + 5 条 Phoenix Meta，保留完整 PR 元数据，不含 PR 正文。初始状态不代表后来关闭、更新或合并结果。
- Checks：保留全部 47 条 PR/SHA 记录和 647 条检查记录，包括名字、状态、结论、ID、URL、开始/完成时间及各行观察时间；失败、取消、pending、空结果及错误/truncated 字段均不隐藏。原始文件内存在的 check 字段全部保留。

**检查时间范围与结果限制：** 原文件的观察范围为 2026-12-02T18:50:20.992Z 至 2026-12-02T18:50:39.030Z。该初始快照的 647 条记录均为 success；这不代表后续新 Head 的失败消失。后续失败、重跑和未终态结果必须继续保留在各阶段最终证据及总门禁中，不能被本摘要覆盖。

## 读取 Git 编码

`target_candidates` 的数组索引对应固定目标 SHA。`tree_comparison_columns` 解释每个比较数组；原先未出现的状态计数显式为零。`changed_path_ids` 指向全局 `path_dictionary`。每个 `path_status_by_target` 字符与该来源的路径数组一一对应：E=exact、D=different、A=absent、X=source_deleted_target_present。只保留原审计实际提供的逐路径目标；其余目标只有原有统计，未补造逐路径结果。

## 证据边界与可复核性

源码相同、Git ancestry、缩减输出或通过的检查，都不自动证明业务能力、运行依赖、产品验收或发布准备通过。零检查记录也不表示 TECHNICAL_PASS。源码差异仍需对应矩阵中的业务与运行审查。

原始完整审计保留在本地 `evidence/`，未被修改。每个摘要都记录原文件字节数与 SHA256；精确源/目标 SHA 允许在有相应 Git 对象的环境重做 merge-base/ancestry 与树/路径比较。逐路径原对象摘要使用 UTF-8 JSON、sort_keys=true、ensure_ascii=false、separators=(comma,colon)。这里只交付公开安全的技术摘要，不附私人资料、内部工作台内容或价格正文。

## 固定来源

- `git-absorption-audit.json`：7,509,160 bytes；SHA256 `d156a1220881e0f635c0afc51b2b269140ac03eb50a5c2e20812057ae7cc5f85`。
- `baseline-inventory.json`：235,312 bytes；SHA256 `ea8a359588022604a75965b56ab0fc171e37cd00ac121f8b94b4a7a5127f4cc4`。
- `check-runs-snapshot.json`：301,858 bytes；SHA256 `1483eed337738d1c8f765b30fd9e133acd42ab07b9e111babf23905783a88029`。

## 生成与验证

逐行验证 42 来源及 1,764 组统计；逐字符反解并核对全部 17,552 条路径状态；47 条 PR 元数据去正文；647 条 check 对象与源逐条相等。检查了隐私/凭据模式；原始文件字节未改变。未进行网络请求，未触发 CI。

| 文件 | Bytes | SHA256 |
|---|---:|---|
| git-absorption-audit-summary.json | 259025 | `2f45f61987f6b5556d77e8566f02e545dc3c091ee8d06f30cb01e7b46ec706de` |
| baseline-summary.json | 20866 | `9a85bb04b78fa9512729b4e0dd1231a1010bc99a01868a78c8d07e96596e3a95` |
| check-runs-summary.json | 235553 | `a3faef4d0592ebef1025cafe51f587ff25f53d0b1909a4f2fbf926b45bdb8b5c` |
