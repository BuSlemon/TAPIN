# TAPIN 全系统规范化重建｜阶段 0 审计报告

- 审计日期：2026-11-21
- 审计方式：只读。逐文件阅读实际代码，引用项目内最近一次真实运行记录；未改动任何业务代码、数据与依赖。
- 依据：《TAPIN_全系统规范化重建计划书 V1.0》第二十一节；`AGENTS.md` §17。
- 配套：`CURRENT_FEATURE_INVENTORY.md`、`CURRENT_ARCHITECTURE.md`、`TECH_DEBT_REGISTER.md`、`REUSE_OR_REBUILD.md`、`BASELINE_TEST_RESULTS.md`。

## 1. 审计范围

| 对象 | 方式 |
|---|---|
| 入口与加载链 | `index.html`（20 screen / 43 业务 + 9 引擎脚本）、`sw.js` 全文 |
| 核心链路 | `js/app.js`、`js/store.js`（方法清单）、`js/srs.js`、`js/grade.js`、`js/questions.js`、`js/notify.js`、`js/audio.js` |
| 辞书引擎 | `engine/dict-*.js` 9 文件（前序任务已逐文件审计，见 `docs/dictionary-engine/PHASE0_AUDIT.md`） |
| Android | `build.gradle.kts`、`AndroidManifest.xml`、`Grade.kt`、`Srs.kt`、`SeedWords.kt`、目录结构 |
| 文档 | `FEATURE_REGISTRY`（63 项）、`requirements-current.md`、`tapin-architecture-audit.md`、`CHANGELOG.md`、验收文档 |
| 产物 | `FULL_SOURCE.js`、`SOURCE_MANIFEST.txt`（2026-11-20 生成的只读审查包） |

## 2. 总体结论

1. Web 主线是**功能真实可用**的零构建 PWA：学习、复习、计划、统计、通知、考试、知识库、辞书八条链路均有真实实现与真实数据，未发现"仅 UI 演示"的假功能。
2. 业务规则层（评分 / SRS / 题型 / 结算）已单源化且独立于页面；`grade.js` 是评级唯一来源。
3. 最大结构性差距：表现层无组件体系（模板字符串拼接）、数据层无事务与迁移链、AI 能力无 Provider 层、账号 / 云同步缺失。
4. Android 工程是有价值的平台骨架，但现状为"规则同源、词库未迁移、从未构建交付"的平行原型。
5. 未发现必须整体推倒重写的框架性缺陷；改造应按"保留资产 + 分层重构 + 少量新建"推进。

## 3. 功能归类统计

逐项见 `CURRENT_FEATURE_INVENTORY.md`。

| 类别 | 定义 | 数量 | 代表 |
|---|---|---|---|
| A 已验证 | 有自动化测试 / 探针 / 部署证据 | 24 | F-103 辞书检索、F-201~F-210 学习引擎、F-706 通知转化、F-906 导入回滚 |
| B 已实现未充分验证 | 代码完整，缺独立回归 | 25 | F-101/102/104/105、F-501~F-503、F-601~F-604、F-901~F-905 |
| C 部分实现 | 主流程可用但有缺口 | 4 | F-108、F-305、F-405、F-505 |
| D 仅 UI / 演示 | 未发现明确项 | 0 | —（所有交互均落到真实数据） |
| E 未实现 | 计划书要求但无代码 | 6+ | 账号体系、跨设备同步、在线 AI Provider、AI 结构化校验层 |
| F 有缺陷 | 已知缺陷未修 | 1 | 英语词形 Top-1 94.0%（已记录，未调阈值） |
| G 废弃 / 重复 / 产物 | 待归档或待决策 | 4 类 | `FULL_SOURCE.js`、`SOURCE_MANIFEST.txt`、`.screenshots/`、`tools/**/.cache` |

## 4. 影响后续阶段的关键发现

1. **加载顺序即依赖图**：58 个 IIFE 的依赖由 `index.html` 脚本顺序决定（data → util/ui/audio → srs/questions/grade/store → engine 9 件 → recommend/kb/fx/geo/motion/notify → screens → app.js）。任何目录重排前必须先建立加载清单校验，否则重排即白屏。
2. **通知是真实系统通知**：`notify.js` 走 `registration.showNotification`（SW 通道）+ `new Notification` 降级 + 应用内浮卡三级；`sw.js` 处理 `notificationclick/notificationclose` 并 `postMessage` 回页面。F-802/805/806/807 与代码一致；后台分钟级定时受平台限制已如实降级，无伪装。
3. **双端规则同源既是资产也是风险**：`Grade.kt` 与 `grade.js` 阈值逐项一致（SSS+ 101 ~ D 0、HINT_FACTOR 0.6、EXTRA 资格一致）；`Srs.kt` 与 `srs.js` 的 mastery≥80、通知证据 0.25 权重一致。但仅靠注释约定人工同步，无契约测试。
4. **网络面极小**：全站仅 2 处 `fetch`（`kb-core.js:394` 调 `ai.endpoint`，默认关闭；`kb-tasks.js:208` 素材采集带 AbortController）。无密钥泄露面，但在线 AI 能力实质未建。
5. **文档滞后于实现**：F-108（导入已含快照回滚）、F-405（暂停/恢复已上线）、F-906（备份/恢复已探针验证）的注册表状态落后；阶段 1 需先修文档基线。
6. **仓库卫生**：根目录存在 14MB `FULL_SOURCE.js`、`SOURCE_MANIFEST.txt`、约 40 张 `.screenshots`、`tools/import/.cache` 与 `tools/jlpt/.cache`。不影响运行，但污染审计与部署源打包。

## 5. 待验证清单

1. Android 工程能否在本机 `gradlew assembleDebug` 成功（无构建记录）。
2. 移动端真机的索引内存峰值与首屏耗时（桌面 Node 装载约 2.2s；P95 4.62ms 仅检索口径）。
3. `kb-tasks` 采集目标 API 的可用性与授权记录。
4. `FEATURE_REGISTRY` 63 项的人工逐项走查（本轮按代码与既有测试记录归类）。
