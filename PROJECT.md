# TAPIN 项目宪法（PROJECT CONSTITUTION）

版本：V1.0（2026-11-23 · 基于当前源码审计建立）
定位：项目级执行宪法，供 Agent 快速对齐产品定位、架构事实、已确认决策与开发边界。

## 规范层级（冲突时严格按此顺序）

1. [AGENTS.md](AGENTS.md) —— 最高总纲（即 `00_PROJECT_MASTER.md` 载体），任何冲突以其为准。
2. 本文件 `PROJECT.md` —— 宪法摘要与执行边界，不得与 AGENTS.md 冲突；冲突时本文件必须被修订。
3. `docs/decisions/ADR-*.md` —— 已确认架构决策（ADR-0004 为范围与优先级的上位约束）。
4. `docs/` 下产品、设计、开发文档。
5. `.trae/skills/` —— 专业执行方法（只讲怎么做，不定义产品规则）。
6. `.trae/hooks.json` 与 `project-knowledge/` —— 自动化检查与长期事实记录。

本文件不是第二套总纲：不重复 AGENTS.md 的条款，只固化当前项目的**已验证事实**与**边界**。

---

## 1. 项目定位

- 产品：TAPIN，综合语言学习软件（日语 JLPT + 英语），以「通知栏快速学习」为核心特色、音游化反馈为体验差异点。
- 用户：备考 JLPT / 需要碎片化记忆与复习的学习者。
- 核心能力：单词与词库、每日计划、SRS 复习、AI 情景训练、语法/KB、整句朗读、JLPT 与英语体系、学习统计、Combo/评级、通知栏快学、账号与跨设备同步（同步发送端尚未实现）。
- 当前阶段：比赛参赛作品，暂不上架、不商业化。
- 平台范围：**Web + Android**。iOS 已由 ADR-0004 移出范围，禁止新增 iOS 工作。

## 2. 技术架构（2026-11-23 源码核实）

| 维度 | 事实 |
|---|---|
| 仓库 | npm workspaces 单仓：`apps/web`、`apps/android`、`packages/core`、`packages/contracts` |
| Web | React 18.3 + TypeScript 5.5 + Vite 5 + React Router 6（HashRouter） |
| 本地数据 | Dexie 4 / IndexedDB（`tapin.db`，schema v3） |
| 状态与服务 | React Context `ServicesProvider` + 服务层（`src/application`、`src/infrastructure`）；**未使用** Zustand / TanStack Query |
| 学习引擎 | `packages/core` 纯 TS 领域引擎（评分、SRS、掌握度、结算、题型规则） |
| 冻结契约 | `packages/contracts/domain-contract.v1.json`、`data-contract.v1.json`、`apps/web/contracts/component-contract.v1.json` |
| 设计系统 | `css/tapin-tokens.css`（唯一 Token 源）+ `apps/web/src/presentation/styles/ds.css`（组件样式） |
| 历史资产 | 根目录 `data/`、`js/`、`engine/`、`css/` 为冻结旧实现，经 `sync:legacy` 复制到 Web 静态资源；新功能不得回写 |
| Android | Capacitor 8 + Kotlin 原生通知/闹钟/语音插件；Room（`wordflow.db`）与 Web Dexie 双端数据 |
| 后端 | 当前**不存在** server/ 服务端；仅本地 Outbox 入队，发送与重试属于后续阶段 |
| 测试 | Vitest：Web 45 个测试文件、core 14 个；Playwright e2e；Android JVM 单测 5 个 |
| 部署 | Web 静态构建（`apps/web/dist`）+ Android Debug APK（`dist/`）；无生产后端依赖 |

数据流：页面 → application 服务 → infrastructure 仓储（Dexie / Capacitor Bridge）→ `@tapin/core` 规则；事件经 DataContract 校验后写事件表与 Outbox。Android 侧通过 Capacitor 插件与原生通知层通信。

## 3. 不可随意改变的设计决策

以下为用户已确认或已由 ADR/契约冻结，Agent 不得擅自更改：

1. 平台范围仅 Web + Android（ADR-0004）；不新增 iOS。
2. 评分与 SRS 规则以 `packages/contracts` 与 `packages/core` 为唯一可信实现；97/98/99/100/101% 对应 S / S+ / SS / SSS / SSS+ 的评级体系不得改动。
3. 契约 v1「只增不改」：破坏性变更必须升 v2 并同步两端测试（见 `packages/contracts/README.md`）。
4. 设计系统只允许引用 `tapin-tokens.css` 的语义 Token；不得新增第二套颜色/时长/字体来源。
5. 通知栏快速学习是核心入口，不得降级为普通页面附属功能；Android 使用原生通知与精确闹钟，不使用 Web 模拟通知栏。
6. 本地优先：学习过程不依赖网络；同步不得阻塞答题。
7. 旧实现（根目录 `data/`、`js/`、`engine/`、`css/`）视为冻结资产，改动前必须评估升级迁移，不允许直接改写。
8. 不引入 AGENTS.md 推荐但项目未采用的依赖（Zustand、TanStack Query、NestJS 等）来「对齐规范」；技术栈迁移需用户确认。

## 4. 开发约束

**可自主完成**
- 新增/修改 `apps/web/src` 内的页面、组件、服务，遵守分层与设计系统。
- 新增测试、修复缺陷、性能优化、重构公共实现（不改变外部行为与数据）。
- 更新 `project-knowledge/`、`.trae/skills/` 中已被验证的事实与经验。

**必须先做影响分析（00.3 全局一致性审查）**
- 修改公共组件、路由、`ds.css`、`ServicesProvider`、仓储 schema、`packages/core` 规则。
- 修改 Android 原生通知/闹钟/插件相关代码。
- 任何跨模块或跨端行为变化。分析结果先写入任务说明，再实施。

**必须经用户确认**
- 修改契约 JSON、`tapin-tokens.css` 的既有语义、评分/SRS 规则、数据迁移。
- 改动 AGENTS.md、ADR、PROJECT.md 的既有决策。
- 删除或替换已有功能、引入新依赖、更换技术栈、新增平台。
- 任何 Git 提交、推送、覆盖历史记录。

## 5. 功能保护原则

- 不得以修复局部 Bug 为由删除、简化或隐藏其他功能。
- 不得用假数据、模拟成功、关闭错误提示掩盖问题。
- 不得只修用户指出的位置；必须按 00.3 递归排查同类页面/组件/交互并回归。
- 不得改变已确认的页面结构、路由语义与交互逻辑；确需变更时先出方案。
- 历史学习数据不得因词库或规则调整被覆盖；迁移必须保留旧数据。

## 6. 开发质量标准

- 修改前：读 AGENTS.md → 本文件 → 相关 ADR/Skill → 目标代码与调用方。
- 修改后：至少运行与改动相关的静态检查与测试；跨模块改动必须全站回归。
- Web 基线命令：`npm run typecheck`、`npx vitest run`、`npm run build`（在 `apps/web`）。
- Core 基线：`npm run test -w @tapin/core`。
- Android 基线：根目录 `npm run android:sync`，再 `apps/android` 下 `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug`。
- 测试失败不得宣称完成；无法验证的项目必须显式标注「未验证」及原因。
- 最终汇报逐项标注：已修复并验证 / 已改未验证 / 未修复 / 不适用。

## 7. 规范优先级与冲突处理

1. 用户最新明确指令 > 历史决策 > Agent 建议。
2. 用户已确认的长期决策 > Agent 自行提出的优化建议。
3. 冲突时：AGENTS.md > PROJECT.md > ADR > docs > Skill > Hook 提示。
4. 发现两套互相矛盾的规则，必须在当次任务内统一修正引用并报告，不得选择性忽略。
5. Hook 的阻断仅代表自动检查意见；最终判断以本宪法与用户指令为准。

---

## 附录 A：Agent 启动阅读顺序（精简）

1. `AGENTS.md`（必读，尤其 00.3）。
2. 本文件。
3. 任务相关 ADR：`docs/decisions/`。
4. `project-knowledge/architecture/system-overview.md` 与 `decisions/confirmed-decisions.md`。
5. 按任务类型加载 `.trae/skills/` 对应技能（见附录 B）。
6. 目标模块源码与调用方；禁止未读先改。

## 附录 B：Skill 与 Hook 使用说明

| 任务类型 | 首选 Skill |
|---|---|
| 接手项目 / 不熟悉结构 | `project-understanding` |
| 任何跨文件、公共组件、契约、Android 改动 | `change-impact-analysis` |
| 页面、组件、样式、动效 | `frontend-design-system` |
| React 页面/状态/服务/数据流 | `react-feature-development` |
| Capacitor、通知、闹钟、Room、插件 | `android-platform` |
| 完成前验证 / 回归 / 构建 | `quality-verification` |
| Bug 定位与同类问题递归修复 | `debugging-regression` |
| 沉淀决策、缺陷、经验 | `knowledge-maintenance` |

Hook 行为（详见 `.trae/hooks/README.md`）：SessionStart 注入宪法与知识索引；UserPromptSubmit 按关键词提示 Skill；PreToolUse 保护高风险文件与危险命令；PostToolUse 记录变更并识别验证命令；Stop 在「有代码改动但未验证」时阻断一次；Notification 仅记录。日志在 `.trae/hooks/logs/`。

**维护方式**：Skill 只写执行方法，事实放 `project-knowledge/`；每次确认的新决策先更新 ADR，再同步本文件与知识库，避免重复定义。
