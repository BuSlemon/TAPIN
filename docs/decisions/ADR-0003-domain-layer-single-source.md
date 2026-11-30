# ADR-0003｜领域层单源化与旧规则冻结对照

- 状态：已接受（阶段 3 实施）
- 路径变更：2026-11-22 阶段 2 起，`domain` 层迁移至 `packages/core/src`，冻结契约迁移至 `packages/core/contracts`；本 ADR 决策内容不变
- 决策人：项目负责人（路线乙 + 现阶段仅本地服务）
- 相关：`AGENTS.md` §05/§15、`docs/phase0/REUSE_OR_REBUILD.md` §4、`docs/phase0/TECH_DEBT_REGISTER.md` TD-06/TD-08/TD-10/TD-17、`docs/decisions/ADR-0002-dexie-single-local-source.md`

## 背景

阶段 2 的新应用仍通过 `infrastructure/legacy` 在运行时调用旧 `window.WF`：

- 评级与提示系数：`js/grade.js`
- 记忆调度：`js/srs.js`
- 题型生成与判定：`js/questions.js`
- 掌握度：阶段 2 已提取为 `packages/core/src/review/progress-policy.ts`

这带来三个问题：新领域规则没有单元测试护栏（TD-06）、调度权重在 `srs.js` 与 `recommend.js` 两处维护（TD-10）、Android 的评级 / SRS 规则与 Web 各写一套且已经漂移（TD-08）。同时旧应用必须保持可运行、零改动，作为行为对照基线。

## 决策

### 1. 新 TS 领域层是唯一权威实现

`packages/core/src` 成为新应用的规则来源，`infrastructure` 与 `presentation` 只能调用领域层，不得自行计算：

| 模块 | 职责 | 旧实现来源 |
|---|---|---|
| `domain/scoring` | 13 档评级、提示系数、加权正确率、EXTRA 资格 | `js/grade.js` |
| `domain/srs` | 调度阶梯、到期判断、复习权重 | `js/srs.js` |
| `domain/questions` | 10 题型注册表、组卷、答案判定、文本归一 | `js/questions.js` |
| `domain/schedule` | 复习排序、通知候选排序（统一调度口径） | `js/srs.js` + `js/recommend.js:notifCandidates` |
| `domain/settle` | 会话汇总、完成度 / Full Combo、结算加成、EXTRA 最终分 | `js/store.js` 结算段 |
| `domain/review` | 单题掌握度 / 状态迁移（阶段 2 已建立） | `js/store.js:recordAnswer` |

旧应用（根目录静态 PWA）保持零改动；旧 JS 冻结为行为基线，不再接受功能修改。

### 2. 迁移方式：原样迁移 + 冻结契约向量

- 规则常量与算法逐行迁移，不“顺手优化”阈值、取整顺序或副作用。
- 迁移前从旧实现推导出**冻结契约向量**，存放于 `packages/core/contracts/domain-contract.v1.json`；
  测试断言新实现输出与向量完全一致。向量一旦发布只增不改，破坏性变更必须升 `v2` 并记录迁移说明。
- 阶段 2 的 `progress-policy.ts` 纳入同一契约体系，不再允许出现第二份掌握度实现。
- 旧 `js/*` 不再被新应用运行时调用；`infrastructure/legacy` 只保留词库、词条与静态数据访问。

### 3. 不迁入领域层的部分（明确留在旧应用，直到对应阶段）

- `grade.pickExtraWord`（依赖 `Store` / `Questions` / `LEVEL_ORDER` 的组合逻辑）随 EXTRA STAGE 页面在阶段 4 迁移；其“资格判定”已在 `domain/scoring`。
- `recommend.js` 的六维模型、15 类提案、学习量预测属于推荐 / 计划编排，阶段 4 接入 `domain/schedule` 后迁移。
- 知识库出题（`js/kb-*`）阶段 6 随 AI Provider 迁移。

### 4. Android 契约（TD-08）

- `packages/core/contracts/domain-contract.v1.json` 同时是 Android 的规则契约：评级阈值、SRS 阶梯、结算公式、掌握度增量。
- Android 恢复开发时，必须新增读取该 JSON 的单元测试（或由构建脚本生成 Kotlin 常量），不得继续靠注释人工同步。
- **现状记录（2026-11-22 更新，U-10）**：Android 已按本契约对齐。`Grade.kt` 13 档阈值与 Web 一致；`Srs.kt` 掌握度上限改为 85、增量改为 +18/+10/+4/−8/0、连击阈值 2、间隔阶梯与答错减档/连击加成与 `srs.schedule` 一致；通知栏作答不再影响正式掌握度；新增 `Settle.kt` 对齐结算加成与 EXTRA 最终分。`apps/android/app/src/test/.../DomainContractTest.kt` 直接读取 `packages/core/contracts/domain-contract.v1.json`，12 用例已真实编译运行通过。剩余不在契约 v1 冻结范围内的差异（leech、逐题经验、EXTRA 单词掌握度、`pickExtraWord`）继续挂账，见 `docs/phase4/PHASE4_COMPATIBILITY_REPORT.md` §6.12。

## 备选方案与取舍

| 方案 | 结论 | 原因 |
|---|---|---|
| 继续运行时调用 `WF.Grade/SRS/Questions` | 未采用 | 无法单测、无法与 Android 对齐、旧实现退役即失效 |
| 在 TS 中重新设计“更好”的评分 / SRS | 拒绝 | 违反 AGENTS §05.3 已确认评分体系与阶段 3“原样迁入”要求 |
| 用脚本从旧 JS 自动生成 TS | 未采用 | 旧文件为 IIFE + 全局依赖，生成代码可读性差；手工迁移 + 冻结向量更可控 |
| 直接把 Android 改为读取 JSON | 暂不采用 | Android 默认冻结；需项目负责人确认后再投入 |

## 影响

- 新增 `packages/core/src/{scoring,srs,questions,schedule,settle}` 与对应 Vitest。
- `infrastructure/local/review.ts` 不再调用 `WF.Grade` / `WF.SRS` / `WF.Questions`，只经领域层；词条数据仍来自旧 `Store`。
- `LegacyWF` 中 `Grade` / `SRS` 仅作为运行时存在性检查保留，直至阶段 4 页面迁移完成、旧运行时退役。
- 评分 / SRS / 结算行为变化必须同时更新契约向量与 CHANGELOG；不得只改实现。
