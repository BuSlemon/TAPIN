# 系统总览

> 全部为【技术事实】，核实时间 2026-11-23，来源为源码与命令输出。

## 1. 仓库形态

- npm workspaces 单仓：`workspaces: ["apps/*", "packages/*"]`（根 `package.json`）。
- 实际工作包：`apps/web`、`packages/core`、`packages/contracts`；`apps/android` 为 Capacitor 原生工程，不参与 npm workspace 脚本。
- 无后端服务（无 `server/`、无数据库服务）；数据全部本地存储。

## 2. 技术栈（源码核实）

| 层 | 实际实现 | 证据 |
|---|---|---|
| Web 框架 | React 18.3.1 + TypeScript 5.5 + Vite 5 | `apps/web/package.json` |
| 路由 | react-router-dom 6，`HashRouter` | `apps/web/src/app/App.tsx` |
| 本地数据库 | Dexie 4（IndexedDB） | `apps/web/package.json`、`src/infrastructure/local/db/` |
| 原生壳 | Capacitor 8 + Kotlin | `apps/android/app/build.gradle.kts` |
| 原生数据库 | Room（`wordflow.db`） | `apps/android/.../data/WordFlowDatabase.kt` |
| 领域引擎 | 纯 TS `@tapin/core`（无 UI、无存储） | `packages/core/src/` |
| 跨端契约 | JSON 冻结包 `@tapin/contracts` v1 | `packages/contracts/*.json` |
| 样式 | 原生 CSS + CSS 变量 Token（非 CSS Modules） | `css/tapin-tokens.css`、`src/presentation/styles/ds.css` |
| 测试 | Vitest + Testing Library（Web/Core）、Playwright（E2E）、JUnit（Android） | 各 package 脚本 |

**明确未使用**：Zustand、TanStack Query、Framer Motion、NestJS、Prisma、PostgreSQL、Redis。AGENTS.md §01.2 属推荐栈，不得据此擅自引入。

## 3. Web 分层

```
apps/web/src/
├── app/           App.tsx（路由表）、ServicesProvider（服务装配与启动错误页）
├── application/   contracts（应用层接口）
├── presentation/  pages / components / motion / navigation / styles / hooks
└── infrastructure/
    ├── ai/        单 Provider（openai-compatible）
    ├── legacy/    bridge.ts：按序注入旧运行时脚本
    ├── local/     Dexie 数据库、复习、通知、统计等本地实现
    ├── native/    Capacitor 桥（备份导出等）
    ├── online/    在线词典/教材请求
    └── speech/    TTS 兼容层与原生语音桥
```

## 4. 冻结旧运行时

- 根目录 `data/`、`js/`、`engine/`、`css/` 为旧版运行时，是行为基线，**不得直接改动**。
- `npm run sync:legacy`（`apps/web/scripts/sync-legacy.mjs`）复制到 Web 静态资源；`npm run android:sync` 再经 `cap sync android` 进入 `apps/android/app/src/main/assets/public`（生成物，禁止手改）。
- 旧运行时依赖脚本插入顺序（58 个 IIFE），由 `infrastructure/legacy/bridge.ts` 以 `async=false` 批量注入保证顺序。

## 5. 构建与验证命令

| 目的 | 命令 | 位置 |
|---|---|---|
| 全仓类型检查 | `npm run typecheck` | 根 |
| 全仓单测 | `npm run test` | 根 |
| Core 单测 | `npm run test -w @tapin/core` | 根 |
| Web 单测 | `npx vitest run` | `apps/web` |
| Web 构建 | `npm run build` | 根或 `apps/web` |
| E2E | `npm run e2e` | 根或 `apps/web` |
| Android 同步 | `npm run android:sync` | 根 |
| Android 构建/单测 | `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug` | `apps/android` |

Android 环境：JDK 21，SDK `C:\Android\Sdk`；`local.properties` 已在 `.gitignore`。

## 6. 当前版本

- Android：`versionCode 5` / `versionName 0.5.0`，`minSdk 26` / `targetSdk 34` / `compileSdk 36`。
- 交付物：`dist/TAPIN-0.5.0-debug.apk`；Web 已部署 `https://37l8ddn2eniwfal2xqs.traesite.cn`。
- 发布策略：仅参赛，不上架、不商业化（ADR-0004）。
