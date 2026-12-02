# 启明堂 PR 审计清单

快照时间（UTC） `2026-11-30T14:58:59.204Z`。保护分支 `main` 固定在 `1fe08a212f633c2419fced0861d2d5c4bf26e1fd`。按请求编号、直接依赖与相邻历史选取 45 条 PR。

每条 PR 的完整路径、改名路径、CI 结束时间、评审状态、讨论、完整 Base 和 Head、merge base 与 ahead/behind 均见 [PR_EVIDENCE.json](PR_EVIDENCE.json)。CI 取相应 Head 的 check runs；PR 开放和本地验证状态不能用于推断上线。

| PR | GitHub 状态 | 功能 / Canonical 关联 | 重叠 | 文件 | CI 成功 / 总数 | Review decision / 未解决讨论 | 发布与建议 |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| [#22 Aoyu Companion Gate 1: seven-state contract on real ASKWISE events](https://github.com/yvettfang-netizen/phoenix/pull/22) | MERGED | ASKWISE → 鳌鱼真实事件合同 | 见源码矩阵与证据 | 34 | 无记录 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#32 feat(education): 双语全球教育规划 V3 与受控 Compass 核心入口](https://github.com/yvettfang-netizen/phoenix/pull/32) | MERGED | 教育 V3 入口 | 见源码矩阵与证据 | 32 | 6 / 6 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#38 Education GEO｜学校资料与共享运行时安全整改候选（索引关闭）](https://github.com/yvettfang-netizen/phoenix/pull/38) | MERGED | Education GEO 审计 | 见源码矩阵与证据 | 63 | 14 / 14 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#45 Default-off Canonical learning catalog with synthetic browser and restore acceptance](https://github.com/yvettfang-netizen/phoenix/pull/45) | OPEN / DRAFT | 课程目录只读核验 | 见源码矩阵与证据 | 16 | 16 / 16 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#54 Canonical Family/Identity: projections, READ audit, broker bridge and revocation](https://github.com/yvettfang-netizen/phoenix/pull/54) | OPEN / DRAFT | Family 投影、审计、Broker | 见源码矩阵与证据 | 60 | 14 / 14 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#55 Canonical 0036/0037 isolated compatibility and default-off opaque-session BFF](https://github.com/yvettfang-netizen/phoenix/pull/55) | MERGED | 0036/0037 兼容 | 见源码矩阵与证据 | 99 | 20 / 20 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#61 P1 Family Center: controlled Customer Session bridge and authorized service summaries](https://github.com/yvettfang-netizen/phoenix/pull/61) | MERGED | Customer Session 与服务摘要 | 见源码矩阵与证据 | 61 | 29 / 29 | 无决议 / 0 | 仓库基线 · ALREADY MERGED |
| [#63 Connect the Phoenix Nova website to the bilingual Family Center](https://github.com/yvettfang-netizen/phoenix/pull/63) | OPEN / DRAFT | Family Center 入口 | 见源码矩阵与证据 | 9 | 29 / 29 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#65 Integrate PR #61 Service Project workbench into main](https://github.com/yvettfang-netizen/phoenix/pull/65) | MERGED | 服务工作台基线 | 见源码矩阵与证据 | 12 | 48 / 48 | APPROVED / 0 | 仓库基线 · ALREADY MERGED |
| [#66 Integrate bilingual Family Center navigation and preview fixes](https://github.com/yvettfang-netizen/phoenix/pull/66) | OPEN / DRAFT | 家庭双语导航和私有身份验收 | 见源码矩阵与证据 | 43 | 48 / 48 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#68 refactor: retire Education PG, Family SQLite and V5 D1 parallel data stores](https://github.com/yvettfang-netizen/phoenix/pull/68) | MERGED | 退役并行数据源 | 见源码矩阵与证据 | 118 | 27 / 27 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#74 Phoenix Education & CRM Unified Platform](https://github.com/yvettfang-netizen/phoenix/pull/74) | OPEN / DRAFT | Education 与 CRM 统一候选 | #117/#116/#122 | 161 | 30 / 30 | APPROVED / 0 | RELEASE HOLD · 独立发布门禁 |
| [#76 Enterprise V3: 双 OS 架构审查、Corporate OS 骨架与学生长期跟进规划候选](https://github.com/yvettfang-netizen/phoenix/pull/76) | OPEN / DRAFT | 双 OS 计划和预览 | 见源码矩阵与证据 | 18 | 24 / 24 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#77 Enterprise V3 P1: organization workspace authorization](https://github.com/yvettfang-netizen/phoenix/pull/77) | OPEN / DRAFT | 组织 workspace 授权 | 见源码矩阵与证据 | 25 | 21 / 21 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#80 DB-04 design gate: authorized cross-project documents and AI review](https://github.com/yvettfang-netizen/phoenix/pull/80) | OPEN / DRAFT | 跨项目文档与 AI 审阅设计 | 见源码矩阵与证据 | 1 | 8 / 8 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#81 DB-05 design gate: Academy and ASKWISE Canonical evidence mapping](https://github.com/yvettfang-netizen/phoenix/pull/81) | OPEN / DRAFT | Academy/ASKWISE Canonical 证据映射 | 见源码矩阵与证据 | 1 | 8 / 8 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#82 DB-03: 0044 review-only source dedupe without DB-02 dependency](https://github.com/yvettfang-netizen/phoenix/pull/82) | OPEN / DRAFT | DB-03 研究审阅 | 见源码矩阵与证据 | 13 | 24 / 24 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#83 Academic Studio V2.1 P0 architecture reset and six page previews](https://github.com/yvettfang-netizen/phoenix/pull/83) | OPEN / DRAFT | Academic Studio 设计与预览 | 见源码矩阵与证据 | 46 | 24 / 24 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#84 Design Preview: Phoenix Academic Studio V2.1 — six core pages](https://github.com/yvettfang-netizen/phoenix/pull/84) | OPEN / DRAFT | 六页设计预览 | 见源码矩阵与证据 | 1 | 24 / 24 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#85 Academic Studio V2.1 P0.1 technical and security evidence review](https://github.com/yvettfang-netizen/phoenix/pull/85) | OPEN / DRAFT | 权限技术审计 | 见源码矩阵与证据 | 19 | 无记录 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#86 EDC V2 — scoped request-only API PG16/17 PASS; release HOLD](https://github.com/yvettfang-netizen/phoenix/pull/86) | OPEN / DRAFT | EDC V2 受限请求合同 | 见源码矩阵与证据 | 12 | 19 / 19 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#87 P0.1-S1 minimal family membership revocation forward design](https://github.com/yvettfang-netizen/phoenix/pull/87) | OPEN / DRAFT | S1 设计 | 见源码矩阵与证据 | 1 | 8 / 8 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#88 chore(retirement): remove remaining Education legacy runtime operations](https://github.com/yvettfang-netizen/phoenix/pull/88) | MERGED | 清理遗留运行操作 | 见源码矩阵与证据 | 19 | 20 / 20 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#89 P0.1-S1: 0045 live family membership revocation candidate](https://github.com/yvettfang-netizen/phoenix/pull/89) | OPEN / DRAFT | 编号 0045 的 live membership 候选 | #91/#92 | 11 | 19 / 19 | REVIEW_REQUIRED / 0 | RELEASE HOLD · 比较候选；保留测试 |
| [#90 Design: Phoenix Academic Studio V2.1 P0.1 minimal Canonical extension](https://github.com/yvettfang-netizen/phoenix/pull/90) | MERGED | Academic Studio 最小设计基线 | 见源码矩阵与证据 | 7 | 8 / 8 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#91 Academic Studio A0: live guardian membership read security (unnumbered SQL candidate)](https://github.com/yvettfang-netizen/phoenix/pull/91) | OPEN / DRAFT | A0 Guardian 撤权候选 | #89/#92 | 7 | 19 / 19 | REVIEW_REQUIRED / 0 | RELEASE HOLD · 比较候选；保留测试 |
| [#92 P0.1 Package A — Academic Studio identity/context isolated SQL candidate](https://github.com/yvettfang-netizen/phoenix/pull/92) | OPEN / DRAFT | Package A 身份、上下文、撤权和 grants | #89/#91/#93/#105 | 8 | 18 / 18 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#93 P0.1 A1 Draft: minimal Academy Founder/Admin capability grants](https://github.com/yvettfang-netizen/phoenix/pull/93) | OPEN / DRAFT | A1 Founder/Admin grants | #92 | 6 | 19 / 19 | REVIEW_REQUIRED / 0 | RELEASE HOLD · 与 #92 对照后决定 |
| [#94 Academic Studio B0: teacher-controlled shared room and student slot scheduling candidate](https://github.com/yvettfang-netizen/phoenix/pull/94) | OPEN / DRAFT | B0 老师排课 | #92 与授权合同 | 4 | 18 / 18 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#95 Academic Studio C0: student-owned six-instrument assessment scale candidate](https://github.com/yvettfang-netizen/phoenix/pull/95) | OPEN / DRAFT | C0 六类独立评估 | #92 的 Student context | 4 | 18 / 18 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#102 Phoenix Nova 官网首发候选：咨询接收与员工跟进](https://github.com/yvettfang-netizen/phoenix/pull/102) | OPEN / DRAFT | 咨询 intake 与跟进 | 见源码矩阵与证据 | 49 | 27 / 27 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#103 Learning: correlate card read audit request IDs (#97)](https://github.com/yvettfang-netizen/phoenix/pull/103) | CLOSED / DRAFT | 课程卡审计请求 ID | 见源码矩阵与证据 | 1 | 18 / 18 | 无决议 / 0 | RELEASE HOLD · ARCHIVE EVIDENCE · 现有状态 |
| [#104 feat(family-os): unify Service Center V2 inside existing Family Center](https://github.com/yvettfang-netizen/phoenix/pull/104) | MERGED | Family Service Center 基线 | 见源码矩阵与证据 | 7 | 26 / 26 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#105 A2 Learning BFF: audit request correlation and interrupted lease cleanup](https://github.com/yvettfang-netizen/phoenix/pull/105) | OPEN / DRAFT | A2 审计关联与中断后清理 | 见源码矩阵与证据 | 3 | 22 / 22 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#106 Family OS V2 P0: private login/authorization activation gate and cross-family browser regression](https://github.com/yvettfang-netizen/phoenix/pull/106) | OPEN / DRAFT | Trusted Session / 跨家庭 / 撤权 | #122 | 4 | 26 / 26 | REVIEW_REQUIRED / 0 | RELEASE HOLD · 以 #122 做逐项复验 |
| [#109 brand: unify 凤启家序 / Family OS across Phoenix Nova website](https://github.com/yvettfang-netizen/phoenix/pull/109) | MERGED | 家序品牌 | 见源码矩阵与证据 | 28 | 26 / 26 | REVIEW_REQUIRED / 0 | 仓库基线 · ALREADY MERGED |
| [#111 凤启家序 P1：我的学习、启明堂与 ASKWISE 联调候选](https://github.com/yvettfang-netizen/phoenix/pull/111) | OPEN / DRAFT | 我的学习、课程与 ASKWISE | #122/#105 | 19 | 26 / 26 | REVIEW_REQUIRED / 0 | RELEASE HOLD · 以 #122 做逐项复验 |
| [#116 CRM P0: scoped Corporate OS role views and consultation intake](https://github.com/yvettfang-netizen/phoenix/pull/116) | OPEN / DRAFT | Corporate OS 咨询及角色视图 | 见源码矩阵与证据 | 40 | 28 / 28 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#117 Freeze Education Compass Free Assessment V1.0](https://github.com/yvettfang-netizen/phoenix/pull/117) | OPEN / DRAFT | Education Compass 免费评估定义 | 见源码矩阵与证据 | 1 | 8 / 8 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#119 CRM synthetic evidence: one education intake through verified client and deal](https://github.com/yvettfang-netizen/phoenix/pull/119) | OPEN / DRAFT | CRM 合成案例证据 | 见源码矩阵与证据 | 7 | 20 / 20 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#120 Family OS: Identity Journey V2.0 isolated candidate](https://github.com/yvettfang-netizen/phoenix/pull/120) | OPEN / DRAFT | Identity Journey V2 | #122 | 114 | 28 / 28 | REVIEW_REQUIRED / 0 | RELEASE HOLD · 以 #122 做逐项复验 |
| [#121 feat(education): 教育信息中心与四大专业服务三级页](https://github.com/yvettfang-netizen/phoenix/pull/121) | OPEN / DRAFT | 教育入口与服务三级页 | 见源码矩阵与证据 | 11 | 26 / 26 | 无决议 / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#122 Family OS V3.0 — unified integration candidate](https://github.com/yvettfang-netizen/phoenix/pull/122) | OPEN / DRAFT | Family OS V3 统一候选 | #74/#106/#111/#119/#120/#123/#124 | 157 | 32 / 32 | 无决议 / 0 | RELEASE HOLD · Family OS 审查起点 |
| [#123 Canonical audit request IDs for adviser Workbench reads](https://github.com/yvettfang-netizen/phoenix/pull/123) | OPEN / DRAFT | 顾问 Read 请求 ID | #122 | 5 | 20 / 20 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |
| [#124 Return 403 for expired Education adviser assignments in private Staging](https://github.com/yvettfang-netizen/phoenix/pull/124) | OPEN / DRAFT | 顾问指派到期 403 | #122 | 8 | 10 / 10 | REVIEW_REQUIRED / 0 | RELEASE HOLD · KEEP / 审查依赖 |

## 关键分支祖先关系

- 本地 Git 验证 #122 包含 #74 固定 head `aabf55a200c53d36b4928eef3f933c0f2273849d`。当前 main 是 #122 的祖先。因此不能把 #122 直接当作只包含 Family OS 的合并来源。
- #74 相对当前 main 的正式 Canonical migration 目录 diff 为空。单独审查 #74 的产品代码、服务接线与发布权限。
- 此表记录远端源和明示待复核项；替代或关闭决策须以组合回归及功能矩阵为准。
