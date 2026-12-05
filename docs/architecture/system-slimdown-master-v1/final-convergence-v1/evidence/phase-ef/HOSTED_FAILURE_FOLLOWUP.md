> 最新终态补记：#121233的26checks全部成功；#12802b的26checks也全部成功，Catalog attempt2双PG结果见[catalog-recovery/attempt2-success.json](catalog-recovery/attempt2-success.json)。下文PENDING与失败描述为当时快照，首次失败仍保留。

> 历史分阶段证据：本文件保留其各自注明的SHA/观察时间。后续保存、关闭及Hosted终态以本目录FINAL_CONVERGENCE_REGISTER、terminal-candidate-checks和专项终态附录为准，不迁移旧绿灯。

# 新 Hosted 失败跟进：#121 Contact 与 #128 Catalog

核验日期：2026-12-03（Asia/Shanghai）。本子代理没有触发 Hosted 重跑、写远端分支或部署；root 统一处理远端。

## #121 Health：已完成最小本地修复

精确 head `6ea9d225fcff946b15fd7bb45f6f222688b23d1f` 的两次 Health Compass job：

- [run 46949903418 / job 143707920867](https://github.com/yvettfang-netizen/phoenix/actions/runs/46949903418/job/143707920867)
- [run 46949494141 / job 143706531699](https://github.com/yvettfang-netizen/phoenix/actions/runs/46949494141/job/143706531699)

原日志独立读取并保存为 `hosted-job-<id>.log`。两次都在 `tests/health-family-browser.mjs:118` 同一零请求断言失败，唯一新增请求为 `http://127.0.0.1:4388/zh/contact?_rsc=...`。Health landing 前面的 44 项已通过；family 的中文三个响应尺寸也通过，随后滚动、选择及点击本地咨询演示过程中，新增 Contact Next Link 自动预取与该零请求窗口发生竞态。原日志中的请求并非正式咨询提交接口；没有据此宣称生产泄露或真实资料流转。

代码中普通页脚目录及紧凑页脚的新增 Contact 链接未设置 prefetch=false。已只改两行，对 Contact 禁止自动预取；用户点击导航仍保留。现有咨询、法律链接的 no-prefetch 约束不变。

| 项目 | 结果 |
|---|---|
| 本地父提交 | `6905bd242ab5c2147241bbe703723d1f5994250e` |
| 父 tree = 远端 #121 head tree | `909e56c357e6424a3096b1783a916cbd580e6959` |
| 修复 commit | `416ec436011c34d4ab429cdc09c0e818c76b3b3d` |
| 修复 tree | `e386baeac6461630dd6027229a9aaf521969f63e` |
| 改动 | `components/site-directory.tsx`、`components/site-ecosystem-content.tsx`，+2/-2 |
| TypeScript / 实际 build | PASS / PASS |
| 原 health-family-browser，preview off | 13/13 PASS |
| 原 health-family-browser，preview on | 13/13 PASS |
| 测试变更 | 无；零网络、零 local/session storage 和零 cookie 断言保留 |

本地浏览器为已有隔离 Playwright 1.62.1 + Chromium 152。旧树 preview-off 在本地也通过，说明未在当前本地执行中稳定复现时序；确定的失败证据来自上述两次 Hosted。没有将一次本地旧树 PASS 当作 Hosted 无问题。

精确补丁和回执：`health-prefetch/contact-no-prefetch.patch`、`health-prefetch/manifest.json`；原执行日志和 off/on 的 26 项结果在该目录。待 root 写回 #121 新 head 并核实际 Hosted。#114 的内容承接资格不受该自动预取修复影响，#121 发布仍 HOLD。

## #128 Catalog PG17：已定位失败阶段，未证实根因

精确 #128 head `02b92c23a6aeb424a66e0ef01ea47ac3c0e702fa` 的 tree `bf902a615cccc490c1a83f9196d040680aa44c89`，与此前独立实测两 wrapper 修复树一致。

[Catalog run 46953649979](https://github.com/yvettfang-netizen/phoenix/actions/runs/46953649979)：PG16 job `143721708884` 全程成功；PG17 job `143721709795` 失败。两份原始 job log 均保存。

PG17 已通过 fresh ledger35、最小 LOGIN 权限拒绝、Canonical DTO、真实 BFF、真实浏览器读取与DB标题更新、备份校验、空目录、断库503与无假数据。失败发生于**新建恢复集群**后的最后 browser replay：ledger35/tables92/policies83 断言以及重建 Node 服务的 HTTP200 断言已执行通过，然后 `catalog-e2e.mjs:216 -> pageTitle():89` 等待恢复标题超时。

记录到最后一次 `/zh/education` 为200，而其后 server tail 中没有新的 `/api/learning/catalog` 请求。早期日志中有 React hook/服务端渲染报错，但其后页面、BFF和多个真实浏览器断言曾成功；不能直接把早期错误认作最后超时的根因。客户端 hydration/mount 是待验证假设，不能按此猜改业务代码或PG恢复逻辑。

root 已报告仅重跑失败 job，不重跑已成功PG16。本次没有改 Catalog 业务、测试超时、断言或重试次数。若相同 SHA 的 attempt2 通过，应记录间歇性失败及根因未证，不扩大修复。

已准备可选 `catalog-recovery/catalog-failure-diagnostics-only.patch`：仅在原浏览器断言已经失败后，记录 pageerror/console/requestfailed、当前 catalog 文本和BFF响应，再抛出原错误。成功路径断言与等待时间不变。补丁未应用任何工作树，只有 Node 语法校验 PASS；当前环境无 Docker，因此未声称完成原 Docker Catalog 全链本地复跑。完整调查状态在 `catalog-recovery/investigation.json`。

## 最新交接状态

root 已将 Contact 两行修复保存到既有 #121：远端 `2335a79aff12b4bb55fe7fd312872c2d318fdec5`，tree `e386baeac6461630dd6027229a9aaf521969f63e`，与本地已实测树一致。root 已按承接证据 close-only #114；本轮没有把该关闭标记成代码合并。#121 新 head Hosted 状态由 root 继续核验。

Catalog attempt2 最新独立读取：run `46953649979` / job `143732461208` 为 **IN_PROGRESS / PENDING**，后端安装检查已成功，官网依赖安装中；尚无最终结论。`attempt2-final-observation.json` 保留原回执。根因仍未证实，未应用诊断草案或改动任何 Catalog 源码。

两个本地 health preview 服务均已由 runner 在 finally 中关闭并等待退出；最后 `/proc` 检查显示本工作树 health preview/test/workerd 后台残留为0。
