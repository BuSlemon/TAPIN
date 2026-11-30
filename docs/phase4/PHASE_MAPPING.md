# TAPIN 阶段映射报告（4.0）

> 性质：阶段 4 追加规范 §2.2 要求的只读核对产物。
> 日期：2026-11-21
> 范围：原项目计划、当前执行阶段、真实代码状态、后续任务继承。
> 约束：本轮不修改任何代码；本文件不替代原计划，只登记对应关系与冲突。

## 1. 审计方法与限制

| 项 | 内容 |
|---|---|
| 审计方式 | 只读检查文档与代码；未运行旧应用、未运行 osu! 客户端、未修改 `app/` |
| 已核对文档 | [AGENTS.md](file:///F:/Documents/Trae-CN/temp_20261119_02/AGENTS.md)、[AUDIT_REPORT.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/AUDIT_REPORT.md)、[CURRENT_ARCHITECTURE.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/CURRENT_ARCHITECTURE.md)、[CURRENT_FEATURE_INVENTORY.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/CURRENT_FEATURE_INVENTORY.md)、[REUSE_OR_REBUILD.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/REUSE_OR_REBUILD.md)、[FEATURE_REGISTRY.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/product/FEATURE_REGISTRY.md)、[IMPLEMENTATION_PLAN.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/development/IMPLEMENTATION_PLAN.md)、[CHANGELOG.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/development/CHANGELOG.md)、[ADR-0001](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/decisions/ADR-0001-stack-route-b-local-first.md)、[ADR-0002](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/decisions/ADR-0002-dexie-single-local-source.md)、[ADR-0003](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/decisions/ADR-0003-domain-layer-single-source.md) |
| 已核对代码 | `app/src/app/App.tsx` 路由；`app/src/domain/**` 五个域模块与 7 个测试文件；`app/contracts/domain-contract.v1.json`；旧应用 `js/screens-*.js` 清单 |
| 未找到 | 仓库内没有独立的“原总计划/任务书”原文文件。本报告中的“原总计划 Phase 0–6”依据追加规范 §2.2 的引述记录，标记为待核对（E），不作为已证实事实。 |
| 重要限制 | 旧应用功能状态沿用阶段 0 审计（A/B/C/D/E 分级），本轮未重新逐屏运行验证；新应用仅 4 条路由，不能据此推断旧功能已迁移。 |

## 2. 三套编号体系并存

必须区分以下三套编号，禁止混用：

| 体系 | 编号内容 | 来源 | 状态 |
|---|---|---|---|
| 原总计划 | Phase 0 项目审计 / Phase 1 架构冻结 / Phase 2 核心引擎 / Phase 3 核心功能 / Phase 4 通知栏系统 / Phase 5 视觉交互系统 / Phase 6 测试与发布 | 追加规范 §2.2 引述 | 原文待核对（E） |
| 新工程路线 | 阶段 1 工程骨架 / 阶段 2 数据层 / 阶段 3 领域层 / 阶段 4 表现层 / 阶段 5 平台层 / 阶段 6 AI 层 / 阶段 7 账号与同步 | [REUSE_OR_REBUILD.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/REUSE_OR_REBUILD.md) §4 | 已确认 |
| 产品文档批次 | 第 1–12 阶段（审计…代码重构、逐页验收） | [IMPLEMENTATION_PLAN.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/development/IMPLEMENTATION_PLAN.md) | 第 10 已确认，第 11/12 进行中（针对旧应用） |

### 2.1 阶段对应表

| 原总计划 | 新工程路线 | 当前实际 | 完成度判定 | 证据 |
|---|---|---|---|---|
| Phase 0 项目审计 | 阶段 1 前置 | 阶段 0 审计已完成 | 完成 | `docs/phase0/*`、`docs/tapin-final-acceptance.md` |
| Phase 1 架构冻结 | 阶段 1 工程骨架 | 路线乙冻结；ADR-0001/0002 生效 | 基本完成，但后端/同步仍为本地实现 | `app/` 可构建；ADR-0001/0002 |
| Phase 2 核心引擎 | 阶段 3 领域层 | 评分/SRS/题型/计划/结算已单源化 | 领域层完成；`recommend` 六维模型已迁（U-04），EXTRA 选词已迁（U-12） | `app/src/domain/**`；ADR-0003 §3 |
| Phase 3 核心功能 | 阶段 4 表现层（迁移） | 旧应用 19 个 screen 可运行；新应用已落 21 条真实路由 | 逐页迁移已完成（U-01，2026-11-22），旧栈保留为行为基线 | `js/screens-*.js`；`app/src/app/App.tsx` |
| Phase 4 通知栏系统 | 阶段 5 平台层 | 旧应用通知链已实现；React 平台适配器与原 O4 能力已迁移 | 新栈已完成前台调度、系统通知投递、快捷作答与统计；页面关闭后的分钟级定时为浏览器限制（E） | `js/notify.js`、`sw.js`；F-801~F-807 |
| Phase 5 视觉交互系统 | 阶段 4 表现层 + 阶段 5 平台层 | 设计 Token、动效运行时与音效平台均已在新栈落地 | **已完成（2026-11-22）**：U-06 音效/动效平台适配器收口；音效全站接线、动效 Token 与平台降级均已验证 | `app/src/styles/**`、`app/src/presentation/motion/**`、`app/src/infrastructure/local/audio.ts`；兼容性报告 §6.5 / §6.6 |
| Phase 6 测试与发布 | 阶段 4 验收 + 阶段 6/7 | 新应用全站 E2E 8/8、Vitest 48 文件 / 302 用例；发布、CI 与后端未建 | 进行中（测试门禁已完成，发布未开始） | `app/e2e/*.spec.ts`；兼容性报告 §6.10 |

### 2.2 追加 4.1 的归属

| 本文件 | 归属 | 不替代 |
|---|---|---|
| 4.0 阶段映射 | 新工程阶段 4 的前置审计 | 原总计划任何 Phase |
| 4.1 osu!/词汇产品研究 | 新工程阶段 4 的研究子阶段 | 原 Phase 4 通知栏、原 Phase 5 视觉交互 |
| 4.2 设计方案 | 新工程阶段 4 的设计子阶段 | 原 Phase 5 的平台音效/动效适配 |
| 4.3 表现层架构 | 新工程阶段 4 的实现 | 原 Phase 3 核心功能验收 |
| 4.4 逐页迁移 | 原 Phase 3 功能在新栈的落地 | 通知平台、AI Provider、账号同步 |
| 4.5 全站验收 | 阶段 4 出口门禁 | 原 Phase 6 完整发布验收 |

## 3. 冲突报告（必须先裁决，不得静默合并）

### C-01 编号冲突：原 Phase 4 = 通知栏，当前阶段 4 = 表现层

- 事实：两套编号都使用“阶段 4”，但内容不同。
- 风险：用页面迁移冒充通知栏系统完成，或反之。
- 处理建议：文档中一律加前缀——
  - `O4`：原总计划 Phase 4（通知栏系统）。
  - `C4`：当前新工程阶段 4（表现层）。
- 约束：`C4` 完成不得把 `O4` 标记完成；`O4` 的 React 迁移与平台适配在 `C5` 继续。

### C-02 原 Phase 5 与当前 C4 重叠

- 事实：当前 C4 包含设计系统、组件、布局、动效；原 Phase 5 也包含视觉交互系统。
- 处理建议：C4 只建立**表现层基础设施与页面迁移**；音效平台、动效平台适配、系统级视觉设置仍归 `O5/C5`。
- 约束：C4 的动效研究不得替换旧 `js/motion.js` 的行为基线，迁移需逐页对照。

### C-03 “核心功能已完成”与“仅 4 条路由”冲突

- 事实：旧应用 19 个 screen 有实现；新 React 应用只有 `/overview`、`/review`、`/dictionary`、`/status`。
- 判定：原 Phase 3 核心功能在旧栈为“已实现”，在新栈为“未迁移”。
- 约束：C4.4 必须以旧应用行为为对照基线，逐页迁移；未迁移页面不得在验收中计为完成。

### C-04 ADR-0003 遗留的领域迁移任务

- 事实：ADR-0003 明确 `grade.pickExtraWord` 随 EXTRA STAGE 页面在阶段 4 迁移；`recommend.js` 六维模型在阶段 4 接入 `domain/schedule`。
- 风险：C4 只做 UI 会把这两项漏掉。
- 处理建议：在 4.2 方案中单列“4.4b 领域补充迁移”，先补契约向量再迁移；未获批准前不改规则。
- 证据：[ADR-0003](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/decisions/ADR-0003-domain-layer-single-source.md) §3。

## 4. 当前真实状态（只读核对）

### 4.1 旧应用（行为基线）

- 页面：home、study、review、dict、stats、profile、ai、exam、kb、kbquiz、plan、settings、result、extra、notification，加词条详情，共 19 个 screen 级视图。
- 功能状态：F-201~F-210、F-301~F-304、F-701~F-706、F-801~F-806 等为 A/B 级；F-108、F-305、F-405、F-505、F-907 为部分实现；F-605、F-807 为缺口/平台限制。
- 证据：[CURRENT_FEATURE_INVENTORY.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/CURRENT_FEATURE_INVENTORY.md)、[CURRENT_ARCHITECTURE.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase0/CURRENT_ARCHITECTURE.md)。
- 结论：旧应用是 C4 迁移的**唯一行为对照基线**，不得先删后迁。

### 4.2 新应用（迁移目标）

- 4.0 审计时路由：`/overview`、`/review`、`/dictionary`、`/status` 四条；当前（2026-11-22）为 21 条真实路由 + `/`、`/overview`、未知路径重定向 `/home`：`/home`、`/study`、`/review`、`/dictionary`、`/dictionary/:dictId`、`/word/:wordId`、`/hidden`、`/custom`、`/status`、`/result/:id`、`/extra/:id`、`/ai`、`/notifications`、`/stats`、`/plan`、`/profile`、`/settings`、`/exam`、`/kb`、`/kb/quiz`、`/kb/syn-quiz`、`/kb/:itemId`。
- 结论：4.0 时仅最小闭环骨架；逐页迁移已按批次完成，全站 E2E 8/8 通过（兼容性报告 §6.10）。
- 证据：[App.tsx](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/app/App.tsx#L137-L162)。

### 4.3 已冻结成果（C4 不得破坏）

| 冻结项 | 位置 | 验证 |
|---|---|---|
| 评分 / SRS / 题型 / 计划 / 结算 | `app/src/domain/{scoring,srs,questions,schedule,settle}/index.ts` | Vitest 对应 7 个测试文件 |
| 域契约 v1 | [domain-contract.v1.json](file:///F:/Documents/Trae-CN/temp_20261119_02/app/contracts/domain-contract.v1.json) | `contracts.test.ts` |
| 复习进度策略 | `app/src/domain/review/progress-policy.ts` | `progress-policy.test.ts` |
| 决策记录 | ADR-0003 | 文档 |
| 测试基线 | 10 文件 67/67 PASS（阶段 3 记录） | [CHANGELOG.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/development/CHANGELOG.md#L12) |

C4 禁止：在页面重写评分/SRS/题型/结算；绕过域层；恢复 `WF.Grade/SRS/Questions` 运行时依赖；改契约向量而不升版本。

## 5. 已完成 / 未完成台账

### 5.1 已完成（可继承）

| 编号 | 事项 | 证据 | 等级 |
|---|---|---|---|
| D-01 | 阶段 0 审计与功能清单 | `docs/phase0/*` | A |
| D-02 | 路线乙技术栈与本地优先 | ADR-0001/0002 | A |
| D-03 | 领域层单源化 + 契约 v1 | `app/src/domain/**`、`app/contracts/domain-contract.v1.json` | A |
| D-04 | 复习页在新栈的端到端闭环 | `ReviewPage.tsx` + `review.ts` | A |
| D-05 | 旧应用 19 个页面可运行 | `js/screens-*.js` | B |
| D-06 | 设计/页面/产品文档基线 | `docs/design-system/*`、`docs/pages/*`、`docs/product/*` | A（文档存在），实现状态另判 |

### 5.2 未完成 / 必须继承

| 编号 | 事项 | 归属阶段 | 现状 |
|---|---|---|---|
| U-01 | 15 个旧页面迁移到 React 表现层 | C4.4 | **已完成（2026-11-21~22）**：旧页面对应的 React 路由均已落地（见 §4.2），全站 E2E 8/8 通过（兼容性报告 §6.10） |
| U-02 | 统一设计 Token / 组件 / 布局 / 动效系统在新栈落地 | C4.3 | **已完成（2026-11-22）**：Token、组件、布局、动效运行时与音效平台均已落地（`app/src/styles/**`、`app/src/presentation/motion/**`），证据见兼容性报告 §6.5 / §6.6 |
| U-03 | EXTRA 选词 `pickExtraWord` 迁入域层 | C4.4b（ADR-0003） | **已完成（2026-11-21）**：契约向量 + `domain/scoring` 迁入 + `/extra/:id` 页面，见兼容性报告 §6.1 U-12 |
| U-04 | `recommend.js` 六维模型迁入 `domain/schedule` | C4.4b（ADR-0003） | **已完成（2026-11-22）**：六维上下文、`splitFor`、`forecast`、15 类提案与主题移入 `domain/schedule/recommend.ts`；契约追加 `schedule.recommend` 向量（版本仍 v1）；计划页接入「今日推荐」，采用建议数量只填草稿不自动保存。证据见兼容性报告 §6.13 |
| U-05 | 通知栏平台适配器（系统通知/后台任务/降级） | O4 / C5 | **已完成（2026-11-21）**：域层调度、通知服务、运行时浮卡、通知中心/抽屉、SW 点击回传与站内降级；后台定时受浏览器限制并如实展示。证据见兼容性报告 §6.4 |
| U-06 | 音效/动效平台适配器 | O5 / C5 | **已完成（2026-11-22）**：动效平台由 `presentation/motion` 运行时与 CSS Token 承载；音效平台新增 `AudioService`（8 种语义音效、开关/音量/分组/触感/节流/首次交互解锁/不支持静默降级），页面与服务接线完成。证据见兼容性报告 §6.5 |
| U-07 | AI Provider 抽象与结构化校验 | 阶段 6 | **已完成（2026-11-22）**：契约/领域校验/同源代理 Provider/本地编排/设置与状态展示；未配置时如实降级，不伪造解析结果。证据见兼容性报告 §6.7 |
| U-08 | 账号与跨设备同步 | 阶段 7 | **已完成（2026-11-22）**：昵称统一到 `settings.profile.name` 单一来源；本地档案/身份标识真实可用；登录显式返回 `LOCAL_ONLY`；同步状态如实报告未配置；跨设备迁移沿用整包导出/恢复并标注范围。无后端，不伪造登录或同步成功。证据见兼容性报告 §6.9 |
| U-09 | 知识库出题（`js/kb-*`）迁移 | 阶段 6 | **已完成（2026-11-22）**：Dexie v2 拆分、11 题型确定性出题、KB 本地服务与四个真实页面。证据见兼容性报告 §6.8 |
| U-10 | Android 契约测试（TD-08） | 长期 | **已完成（2026-11-22）**：`Srs.kt` 按 `domain-contract.v1.json` 对齐（掌握度 85 / +18+10+4−8 / 阶梯与答错减档 / 连击加成 / 通知栏不改掌握度），新增 `Settle.kt` 与 `DomainContractTest.kt`（12 用例，直接读取契约 JSON）；本机用 Kotlin 2.0.20 编译器 + JUnit 真实运行 `OK (12 tests)`。证据见兼容性报告 §6.12 |
| U-11 | 全站 E2E / 性能 / 回归门禁 | C4.5 + 阶段 6 | **已完成（2026-11-22）**：Playwright + 本机 Edge（`channel: msedge`），生产构建 + `vite preview`，390×844 视口；真实 E2E 覆盖学习→结算、复习会话恢复、词书→词条、知识库空状态与近义出题、设置昵称持久化、通知作答统计、JLPT 专项、性能基线；全量 Vitest 47 文件 / 287 用例与 `npx tsc --noEmit` 均通过。证据见兼容性报告 §6.10 |
| U-12 | JLPT 专项页（P-17 / B5） | C4.4 | **已完成（2026-11-22）**：`/exam` 接入真实页面，概览/词频/语法/来源来自 `data/jlpt-exam.js` 派生语料与 `Store.examWords()`，专项练习使用真实词条即时生成四选一，只读不写学习统计；移除 `PendingPage`。证据见兼容性报告 §6.11 |

## 6. C4 执行边界与门禁

| 子阶段 | 允许做 | 禁止做 | 出口门禁 |
|---|---|---|---|
| 4.0 | 只读审计、阶段映射 | 改代码、删任务 | 本文件 |
| 4.1 | 资料/客户端/源码/产品研究 | 以研究代替实现、伪造客户端实测 | 研究报告 + 证据分级 |
| 4.2 | 设计方案、页面清单、兼容性报告 | 直接开始改代码 | 等待负责人审核 |
| 4.3 | Token/组件/布局/动效基础设施 | 改冻结域契约 | 类型检查、构建、组件测试 |
| 4.4 | 逐页迁移、4.4b 领域补充 | 删旧功能、改评分/SRS 规则 | 逐页行为对照 + 回归 |
| 4.5 | 视觉/交互/业务/性能/回归验收 | 以“能显示/能点击”代替验收 | 验收报告 + 未完成任务清单 |

## 7. 风险登记

| 风险 | 影响 | 缓解 |
|---|---|---|
| 编号混用（O4/C4） | 通知栏任务被误判完成 | 全文加前缀；台账分列 |
| 只迁移首页/展示页 | 原 Phase 3 功能缺页 | 以 19 页清单逐项销账 |
| 视觉重建覆盖业务行为 | 评分/SRS/词库被改 | 冻结清单 + 契约测试 + 逐页对照 |
| 旧研究过期 | 源码路径/类名失真 | 以 [OSU_SOURCE_CODE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_SOURCE_CODE_MAP.md) 的 2026-11-21 抓取为准 |
| 研究范围膨胀 | 4.1 拖住 4.2 | 研究只回答“机制是否可移植”，产品功能以既有 F 编号为界 |

## 8. 4.0 结论

1. 当前“阶段 4”是新工程**表现层阶段**，不是原总计划的“通知栏阶段”；两者必须分账。
2. 旧应用 19 页是功能基线，新应用 4 路由只是骨架，阶段 3 并未完成“核心功能迁移”。
3. 阶段 3 的领域层与契约 v1 冻结有效，C4 不得重写规则；ADR-0003 的 `pickExtraWord` 与 `recommend` 必须在 C4 单列处理，不能漏。
4. 通知栏、音效/动效平台、AI、账号同步仍按原计划/新工程阶段 5–7 继续，不因 C4 完成而消失。
