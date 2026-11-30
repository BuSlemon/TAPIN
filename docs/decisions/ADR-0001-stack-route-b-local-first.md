# ADR-0001｜前端采用路线乙（React + TS + Vite），服务层先本地实现

- 状态：已接受（用户 2026-11-21 决策）
- 决策人：项目负责人
- 相关：`docs/phase0/REUSE_OR_REBUILD.md`、`AGENTS.md` §01/§02、计划书阶段 1

## 背景

阶段 0 审计确认：现有 Web 为功能真实可用的零构建静态 PWA（47,415 词条、真实学习链路、362 项引擎测试），但表现层无组件体系、数据层无事务、AI 无 Provider、账号与同步缺失。审计给出两条路线，用户选择路线乙，并附加约束：

> "现阶段做成完成功能接口但是暂时还是只进行本地服务。"

## 决策

1. **技术栈**：React 18 + TypeScript + Vite + React Router；后续按需引入 Zustand（UI/业务态）、TanStack Query（远端态）、Dexie（IndexedDB）、Framer Motion（动效）。
2. **本地优先的分层**：
   - `application/contracts` 定义全部功能接口（辞书、存储、评分、SRS、题型、通知、AI、账号、同步、日志）。
   - `infrastructure/local` 提供本地适配器：辞书复用 `WF.Dict` 引擎；存储阶段 1 复用 `WF.Store`，阶段 2 迁 IndexedDB；AI / 账号 / 同步先落地为**显式本地实现**，不得伪装远端成功。
   - 未来接入后端时，只新增 `infrastructure/remote` 适配器并切换注入，不改 `application` 与 `presentation`。
3. **并行迁移，不破坏存量**：新工程位于 `app/`，旧静态 PWA 保持可运行、可部署，作为行为对照基线，直到对应页面迁移验收通过。
4. **接口即契约**：所有服务方法返回统一结构 `ApiResponse<T> = { success, data, error, meta:{requestId, at, source} }`，与 `WF.Dict` 现有响应对齐，便于未来直接映射 REST `/api/v1`。

## 备选方案与取舍

| 方案 | 结论 | 原因 |
|---|---|---|
| 路线甲：零构建渐进强化 | 未采用 | 长期可维护性弱于乙；用户明确选择乙 |
| 引入后端（NestJS + PostgreSQL） | 暂缓 | 现阶段仅本地服务；避免在需求未定时锁死部署形态 |
| 直接原地重写旧应用 | 拒绝 | 违反 AGENTS §00.1（不得破坏既有功能），且失去行为对照 |

## 影响

- 新增 `app/` 工程与独立 `node_modules`，不影响旧依赖。
- 旧 `index.html`、`js/`、`engine/` 保持不动；新工程通过 `sync-legacy` 复制所需词库与引擎文件到 `public/legacy`（生成物）。
- 阶段 1 完成后需产出：可构建的新工程、服务契约清单、本地适配器、加载清单校验、类型检查通过记录。

## 待确认事项（不阻塞阶段 1）

1. `android/` 定位：继续投入 / 冻结（当前默认冻结保留）。
2. 仓库卫生：`FULL_SOURCE.js`、`.screenshots/`、`tools/**/.cache` 是否归档。
3. 评级 13 档是否为最终版（当前沿用现实现，未改动）。
4. 在线 AI 与账号同步的最终部署形态（阶段 7 前决策）。
