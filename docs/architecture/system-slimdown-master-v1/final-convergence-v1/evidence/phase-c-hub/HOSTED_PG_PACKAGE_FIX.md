# Student Hub Hosted PG16 初始化失败：已定位并验证最小修复

失败来源：[run 46954697339 / job 143725552248](https://github.com/yvettfang-netizen/phoenix/actions/runs/46954697339/job/143725552248)，checkout 精确为 `f03ffb5a69b853de052629cd8804cfd86c808185`。Ubuntu 26.04.1；Node 24.19.0。

原始日志 `hosted-pg16-143725552248.log` 显示 server build 和四项材料单元测试均通过。失败发生在 `profile-http.mjs` 调用 `initdb --version`，报 `libicuuc.so.60: cannot open shared object file`。尚未启动 PostgreSQL、安装候选或执行项目快照断言，因此不能将此失败认定为业务回归，也不能据此宣称新业务通过。

## 根因

固定 npm 包 `@embedded-postgres/linux-x64` 把 native library symlink 映射存为 `native/pg-symlinks.json`，其 package.json 的 postinstall 是 `node scripts/hydrate-symlinks.js`。当前 workflow 在验证 SHA-512 后仅 `tar -xzf`，没有恢复这些链接。包内存在 `libicuuc.so.60.2`，但 loader 所需 `libicuuc.so.60` 尚未生成。该 package hook 只按自身 manifest 创建相对 symlink，不进行网络下载。

## 最小差异

文件 `.github/workflows/student-application-hub.yml`，基于 f03 的 blob `6d24458a7955dcdcfcbc7ba6fe0f47944b3f9ca3`，仅在已核验 archive 的解包之后添加：

```yaml
          # npm omits symlinks; restore them from the integrity-checked package.
          node package/scripts/hydrate-symlinks.js
```

拟 blob `a7b4abc22bba067cfded96fa1f28c7e889a1f15a`。精确补丁 `student-hub-pg-symlinks-f03ffb5a.patch`；完整拟文件 `student-application-hub-symlink-fixed.yml`；元信息 `student-hub-pg-symlinks-f03ffb5a.json`。本子任务没有修改候选工作树或远端。由 root 写入时须再次核验最新 head / workflow blob，不覆盖并行变化。

## 实际重现与验证

从本轮完整性核验过的两个原始 npm archive，分别解到全新独立临时目录，去掉外部 LD_LIBRARY_PATH 后运行。**PG16.16 和 PG17.12 均在 tar-only 状态复现相同缺 ICU 错误、exit 127；显式执行包内 hook 后，initdb / pg_ctl / postgres 的 `--version` 全部 exit 0；manifest 的 14 / 14 symlink 均指向预期包内文件。** 两个 hook 内容 SHA-256 同为 `4fed0729a72fbf6308118f3246eb3934089196e776a81e2d67ebb1526b5b693f`。

实际日志：`pg-package-hydration-reproduction.log`。未启动数据库、未重跑其他业务测试；临时目录已清理。修复不改固定版本、完整性校验、两版矩阵、任何业务断言或正式数据层。

该变更验证了 package-loader 缺陷的修复。f03 的新项目 sharing / snapshot 功能仍需在修复后的精确 Hosted head 运行既有完整断言；ab5 保持本轮完整本地运行证据冻结点。
