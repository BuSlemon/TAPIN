# TAPIN 跨平台重建 · 阶段 2 Monorepo 迁移与核心抽取报告

- 文档编号：XP-PHASE2-001
- 版本：V1.0
- 日期：2026-11-22
- 状态：已完成（行为不变的纯结构迁移）
- 依据：`AGENTS.md`、《TAPIN 跨平台重建总任务书 V2.1》、`docs/cross-platform/PHASE1_ARCHITECTURE_PLAN.md` §7/§10
- 约束：不改变任何业务规则、页面、数据结构与交互；每步迁移后跑门禁；不创建后端与 iOS 空壳

---

## 1. 迁移结果

### 1.1 目录结构（迁移后）

```text
tapin/
├─ package.json                    # npm workspaces（apps/*, packages/*）+ 聚合脚本
├─ tsconfig.base.json              # Web / Core 共享严格编译配置
├─ package-lock.json               # 单一根锁文件
├─ apps/
│  ├─ web/                         # 原 app/：React + Vite + Dexie 应用
│  │  ├─ src/                      # app / application / infrastructure / presentation / shared
│  │  ├─ contracts/                # 组件、设计系统、动效、页面布局契约（Web 专属）
│  │  ├─ e2e/                      # Playwright
│  │  └─ scripts/sync-legacy.mjs   # 仓库根 data/js/engine/css → public/legacy
│  └─ android/                     # 原 android/：Kotlin + Compose 原生工程（Gradle 独立）
├─ packages/
│  └─ core/                        # 原 app/src/domain：唯一权威学习核心
│     ├─ src/{scoring,srs,questions,settle,review,schedule,notification,profile,kb,ai,account}
│     ├─ src/exam.ts
│     ├─ src/contracts.test.ts     # 12 项冻结契约校验
│     └─ contracts/domain-contract.v1.json
├─ data/  js/  css/  engine/       # 旧运行时与权威数据（冻结，不改）
├─ docs/  tools/                   # 文档与导入工具
└─ dist/                           # 发布产物（APK 等）
```

### 1.2 包定义

| 包 | 名称 | 职责 | 依赖 |
|---|---|---|---|
| `apps/web` | `@tapin/web` | 页面、组件、基础设施适配、Dexie、E2E | `@tapin/core`（workspace） |
| `packages/core` | `@tapin/core` | 评分、SRS、题型、结算、复习、通知策略、计划推荐、知识库出题、AI 结构化校验、账号与考试规则 | 无运行时依赖 |
| `apps/android` | — | 原生通知/调度/契约单测 | 读取 `packages/core/contracts` |

`@tapin/core` 采用显式子路径导出（`@tapin/core/scoring`、`@tapin/core/srs`…），Web 侧 32 处导入由相对路径改为包名，禁止跨包相对路径。

### 1.3 关键改动

1. **根 workspaces**：新增根 `package.json`、`tsconfig.base.json`；锁文件上移为单一 `package-lock.json`；`node_modules` 统一提升至根。
2. **核心抽取**：`domain` 原样迁入 `packages/core/src`，内部相对导入不变；`packages/core` 自有 `tsconfig.json` 与 `vitest.config.ts`，测试使用 node 环境。
3. **契约边界**：
   - AI 解析数据类型（`AiTaskKind`/`AiExplainRequest`/`AiExplainSegment`/`AiExplainResult`）下沉至 `packages/core/src/ai/types.ts`，`apps/web/src/application/contracts/ai.ts` 仅再导出服务接口所需类型；
   - `exam` 判分改为结构化参数 `{ answerId: string }`，消除领域层对应用契约的反向依赖；
   - 冻结契约 `domain-contract.v1.json` 迁入 `packages/core/contracts/`，内容零改动，契约版本仍为 v1。
4. **构建路径**：`sync-legacy.mjs` 的仓库根定位改为 `appRoot/../..`；生成目录仍为 `apps/web/public/legacy`，不入库。
5. **Android**：Gradle 工程整体迁入 `apps/android`；`DomainContractTest.kt` 改为向上查找 `packages/core/contracts/domain-contract.v1.json`（保留本地 `contracts/` 回退）；`Srs.kt`/`Settle.kt` 注释路径同步。
6. **文档与注释**：README、ADR-0003、Web 源码注释与设计系统契约中的路径全部更新为迁移后位置。

### 1.4 明确不做

- 未创建 `services/api`、`packages/contracts|data|ui|platform` 空包（留待后续阶段按需拆分）。
- 未修改 `data/`、`js/`、`engine/`、旧 `index.html`；旧运行时仍为冻结基线。
- 未重新部署线上站点（结构迁移不影响构建产物行为；部署在后续验收节点执行）。

---

## 2. 门禁结果（迁移后实跑）

| 门禁 | 命令 | 结果 | 状态 |
|---|---|---|---|
| Web + Core 类型检查 | `npm run typecheck --workspaces` | 0 错误 | 已验证 |
| Core 单测 | `npm test -w @tapin/core` | 14 文件 / 117 用例通过 | 已验证 |
| Web 单测 | `npm test -w @tapin/web` | 34 文件 / 191 用例通过 | 已验证 |
| 合计单元测试 | `npm test --workspaces` | **48 文件 / 308 用例全绿**（与阶段 0/1 基线一致） | 已验证 |
| Web 构建 | `npm run build` | 成功，128 模块，产物在 `apps/web/dist` | 已验证 |
| E2E 回归 | `npm run e2e` | 17/17 通过（390×844，msedge） | 已验证 |
| Android 契约测试 | `apps/android/gradlew.bat testDebugUnitTest` | DomainContractTest 12/12 通过 | 已验证 |
| 契约一致性 | 两侧读取同一 JSON | Web 12 项 + Android 12 项 | 已验证 |

验证状态口径：

- **已验证**：本轮真实命令结果；
- **已修改但尚未验证**：无；
- **未修复 / 未迁移**：见 §1.4。

---

## 3. 风险与后续

| 项 | 说明 | 处理 |
|---|---|---|
| Android 工程位置 | 已迁入 `apps/android`，Gradle Wrapper 与构建缓存路径随目录变化 | 已重跑单测；真机验证仍挂账 |
| 契约最终归属 | 当前由 `packages/core/contracts` 持有；阶段 1 目标结构为 `packages/contracts` | 待平台端口/JSON Schema 一并拆分时迁移，内容仍只增不改 |
| 部署路径 | Web 产物目录由 `app/dist` 变为 `apps/web/dist` | 下次部署前确认平台配置的产出目录 |
| 旧运行时同步 | `sync:legacy` 仍为构建前置步骤，未纳入 workspace 包 | 阶段 4 旧运行时退役时一并移除 |
| 开发服务器 | 根 `npm run dev` 依赖 workspace 根定位 `data/` | 已通过 E2E 构建链路验证；开发服务器如遇 `fs.allow` 需将仓库根加入白名单（Vite 默认识别 workspaces） |
