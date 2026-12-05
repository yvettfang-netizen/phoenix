# CRM Release Gate — Founder Final Acceptance

更新：2026-12-02T12:50:49+08:00（Asia/Shanghai）。**整体 RELEASE_READY = NO / HOLD。** 主候选 #74@`e9bd41afc4e3720639a94245ea50c90abc8f5e3c`；下游 #122@`6e0860e66a422eb831765bbe9ce28022c4749d9a`。主干仍为 `6cc96bcbee365baa8ac1e1950349338003cb8b86`。本文件不申请在缺少证据时放行。

## 验收矩阵

| ID | 门槛 | 状态 / 证据范围 | 责任岗位 / 下一具体证据 |
| --- | --- | --- | --- |
| CRM-G01 | 唯一工程及源码吸收 | SOURCE 审核完成；所有已审历史路径有解释，遗留产品缺口逐项保留 | Codex / CRM维护人；任何后续变更重新固定 SHA 和 blob |
| CRM-G02 | 正式迁移 0001–0037 | PASS，37/37 与当前 main 同 blob；未改写正式迁移、未向正式环境安装 | 数据库权威持有人；未编号 CRM SQL 和0038/0039仍独立安装门禁 |
| CRM-G03 | PG16 / PG17关键业务回归 | 最终精确 SHA 状态 `EXACT_HEAD_SYNTHETIC_CI_PASS`，以 JSON final CI 为准 | Codex；receiver、role isolation、contact audit、撤权、independent duplicate review、client/Deal、dump/restore必须实际执行 |
| CRM-G04 | #113及#119回归保持 | 最终 PG16/PG17 的实际 SQL/handler/browser 合成回归均 PASS；真实员工验收见 G06 | Codex；不能以字符串检查或旧 SHA绿灯代替当前行为证据 |
| CRM-G05 | 当前版本→部署制品→运行配置 | BLOCKED，旧 private receipt 不能绑定本轮候选 | Jimson / 当前部署托管人；提供既有私有环境准确源SHA、artifact digest、配置版本、37账本指纹和已验证回滚引用 |
| CRM-G06 | Core STAFF登录及真实角色 | BLOCKED；合成签名/会话拒绝测试不等于本人身份验收 | Core身份/组织授权托管人；真实issuer/subject绑定、分开的Dispatcher/Adviser范围/有效期/撤权引用；本人登录、退出、重登、跨角色拒绝 |
| CRM-G07 | Meta→唯一CRM入口 | 当前结果版本 NOT VERIFIED；历史aabf私有同源入口已有PASS；可读#6补丁未包含接线，完整V70源获取受限 | Meta维护人+Core/Gateway托管人；已有源与本轮私有入口绑定、同源/Host/TLS、直接访问拒绝、授予/撤权审计；不新建替代Runtime/登录 |
| CRM-G08 | 唯一隐私政策正式启用 | 源码统一；发布批准和真实执行配置 HOLD | Founder / 实际配置责任方；审批当前双语摘要，真实生效日期、处理地点及180天/24月/30天/15工作日执行回执；旧env正文必须移除 |
| CRM-G09 | 重复客户及恢复 | 合成SQL双角色去重/幂等/删除重放/恢复见PG精确日志；私有最终版恢复回执 HOLD | Codex+数据库托管人；独立审核、同scope两对象、不可恢复已删联系/已撤权访问，实际备份/恢复SHA和审计对照 |
| CRM-G10 | #122接口成套绑定 | v2合同、manifest、producer/consumer及混配拒绝测试明确；独立商业阶段 | Family/Service维护人；#74 v1与#122 v2不得交叉组合，当前私有下游整包另验 |
| CRM-G11 | 对当前main组合候选验证 | 当前main五个新增提交已同步进候选，组合树验收见最终CI；main ref未变 | CRM维护人；最终获准合入main前再固定主干SHA，保留#125/归档内容并检查新增漂移 |
| CRM-G12 | 独立验收及Founder最终批准 | HOLD / 未取得 | 现有独立安全/产品验收人及Founder；明确接受的SHA、#74 CRM首发范围、#122 Family/Service独立阶段、发布窗口/回滚 |
| CRM-G13 | 历史关闭及物理退役 | 本轮0关闭/0停服/0删库/0删历史ref | Founder；按每PR清单批准关闭，按具体服务消费者/数据/备份证据另批物理退役 |

## 已执行自动化及其限度

| 候选 | 被验收源SHA | 成功工作流 / 总数 | 成功job / 总数 | 状态 |
| --- | --- | ---: | ---: | --- |
| #74 | `e9bd41afc4e3720639a94245ea50c90abc8f5e3c` | 13/13 | 30/30 | EXACT_HEAD_SYNTHETIC_CI_PASS |
| #122 | `6e0860e66a422eb831765bbe9ce28022c4749d9a` | 14/14 | 32/32 | EXACT_HEAD_SYNTHETIC_CI_PASS |

每个工作流、job链接、实际检出/组合版本、PG16/PG17日志摘要和未执行项均保存在JSON `ci.final`。PR工作流事件的merge SHA与显式检出的候选head分开记录，不能混为同一值。

最终 #74 的 CRM 两个 PG job 各 41 个 PASS 检查点，Service 各 71 个，Family P1 各 56 个；最终 #122 的 CRM 各 46 个、Service 各 72 个、Family P1 各 58 个。它们是各自日志中的业务检查点，不是去重后的全系统用例总数。最终关键 PG 日志没有 `NOT RUN`；公共 Worker 表单、备份恢复、恢复后撤权重放和真实浏览器角色拒绝都有实际执行记录。Website 最终 #74 为 225 项 / 221 通过 / 0 失败 / 4 既有条件跳过；#122 为 235 项 / 231 通过 / 0 失败 / 4 既有条件跳过。跳过项没有被计入通过。

初始快照：#74 `db779da…` 的13个工作流/CRM PG16、PG17成功；#122 `20caaaf…` 的14个工作流/CRM PG16、PG17成功；#114 `43ecf9d…` 11个工作流成功。已读取四个CRM job完整日志并保存摘要和digest，确认恢复检查实际运行，没有把combined-status空数组当成PASS。

本地分阶段修复验证：隐私/receiver/session、法律SSR、下游协议混配负例、typecheck/build及manifest均有记录；依赖修复阶段 #74 全套188项中184通过、4项原有可选检查跳过，高危/严重漏洞清零（8项moderate仍在登记）。0038后来增加授权修复，因此此前“0038未变化”只适用其原始检查时点，不代表最终候选；最终候选以更新manifest与当前PG证据为准。完整命令、结果及新的组合树测试以JSON为准；不同集合可能重叠，不相加制造总用例数。代码审阅是agent审阅，不冒充人类独立安全签字或法律批准。

本轮首个代码提交曾触发 npm audit 高危/严重阻塞。依赖修复采用最小同major更新及必要的精确ws override，不降级Cloudflare/React/Next，不移除审计门禁。必须记录修复后的审计及最终SHA全套CI，不将有失败的中间提交标作绿色。

## 私有验收所需的最小现有输入

沿用 [Issue #115](https://github.com/yvettfang-netizen/phoenix/issues/115) 和其受限交接，工程与环境职责已经在那里明确：Jimson及相应权限持有人提供入口/配置/授权引用，Codex完成代码、协议、负例和证据核验。无需再新建工单、数据库或身份体系，也不要求重复无变化的旧合成流程。

1. 当前 #74 精确源→构建→运行制品绑定及当前私有工作台入口；旧 aabf 构建摘要只算历史证据。
2. 可访问、各自限组织/业务域/有效期的 Dispatcher 与 Adviser 身份引用以及撤权方法。OPS本人登录通过只证明OPS权限，不会解锁CRM业务角色；已结束的合成会话不可复用。
3. 与候选同版本的安全回滚/恢复点和只读审计核对引用；以合成数据核验新的改动，保留原现场回执。

这些输入必须走现有受限渠道；本公开仓库只保存脱敏编号、摘要和结论，不记录token、cookie、私有网络凭据或真实客户资料。

## 通过条件与回退

仅当 CRM-G03 至 G12 的适用首发门槛有当前版本证据并获得Founder最终批准，才可讨论 #74→main 与相应发布。#122的合同/Family/Service能力维持独立阶段；SOURCE_ABSORBED或SAFE_TO_CLOSE都不等于RELEASE_READY。

源恢复：每PR原repo/ref/SHA见退休登记；本轮修复是可单独回退的候选提交。若回退隐私接驳，不得顺带恢复旧环境正文为第二正式政策来源或误开启接收。若回退v2，下游SQL与consumer必须回到同一获验版本；不得把v1/v2混配，不能对运行数据库自行执行回滚SQL。任何物理退役需另外验证数据保留、消费者归零、备份可恢复及Founder批准。
