# 阶段 3 报告：三端数据层（契约 · Web Dexie v3 · Android Room v2）

日期：2026-11-22  
依据：`docs/cross-platform/PHASE3_DATA_LAYER_PLAN.md`（已批准方案）  
范围：只做数据层；未改 UI / 评分 / SRS / 题型 / 结算 / 通知策略；未实现后端同步（阶段 6）；未迁移全量词库（阶段 7）；iOS 暂缓。

---

## 1. 结论

阶段 3 全部验收项已通过真实运行验证：

| 验收项 | 结果 |
|---|---|
| 两端契约测试与 `data-contract.v1.json` 一致 | 通过（Core 12 例 + Android 12 例 + Android DataContractTest 5 例） |
| Web v2→v3 升级保留数据 | 通过（`upgrade-v3.test.ts`） |
| Android v1→v2 迁移保留数据 | 通过（Robolectric `MigrationTest` 3 例） |
| 断网 / 重启 / 升级不丢数据 | 事件与进度只追加、迁移只加表，均由上述测试覆盖 |
| Web typecheck / Vitest / build / E2E | 0 错误 / 314 用例全绿 / 成功 / 17/17 |
| Android `testDebugUnitTest` | 20/20 全绿（含原 12 例） |
| Debug APK | `assembleDebug` 成功 |

---

## 2. 交付清单

### 2.1 共享契约包

| 文件 | 说明 |
|---|---|
| `packages/contracts/package.json` | `@tapin/contracts`，无运行时代码，仅导出两个 JSON 子路径 |
| `packages/contracts/domain-contract.v1.json` | 从 `packages/core/contracts/` 原样迁入，内容零改动 |
| `packages/contracts/data-contract.v1.json` | 新增数据契约（事件信封 / 事件类型 / 6 类实体两端映射 / 5 条已知差异） |
| `packages/contracts/README.md` | 版本规则：只增不改，破坏性变更升 v2 |
| `packages/core/package.json`、`vitest.config.ts`、`src/contracts.test.ts` | 契约改为 workspace 依赖读取，测试路径更新 |
| `apps/android/.../core/DomainContractTest.kt` | 读取路径改为仓库内 `packages/contracts` |

### 2.2 Web（Dexie v3）

| 文件 | 变更 |
|---|---|
| `apps/web/src/infrastructure/local/db/schema.ts` | `DB_SCHEMA_VERSION = 3`；事件新增 `eventType / schemaVersion / userId / deviceId / sessionId / idempotencyKey / questionId` 等信封字段；新增 `sync_outbox`、`sync_cursor` 类型 |
| `apps/web/src/infrastructure/local/db/database.ts` | `version(3)` 仅新增表与索引；`syncOutbox` / `syncCursor` 用 getter 暴露（Dexie 不会为下划线表名生成驼峰属性） |
| `apps/web/src/infrastructure/local/db/events.ts` | 新增：`ensureDeviceId`（懒创建设备标识并写入 `meta.deviceId`）、`appendEvent` / `appendEventSafe`（同一事务写事件 + Outbox，幂等键重复直接返回已存在事件） |
| `review.ts` / `notification.ts` / `ai-training.ts` | 4 个写入点接入 `appendEventSafe`，业务写入与事件写入分离，事件失败不阻断答题 |
| `db/migration.ts` | 重置数据时同步清理新表 |
| `db/upgrade-v3.test.ts`、`db/events.test.ts` | 新增 6 例：升级保留数据、信封字段、Outbox 同事务、幂等不重复写入 |

幂等键：复习 `review:${session.id}:${index}`、EXTRA `extra:${settlement.id}`、通知 `notification:${current.id}`、AI `ai:${entry.question.id}`。

### 2.3 Android（Room v2）

| 文件 | 变更 |
|---|---|
| `data/Entities.kt` | 新增 `SessionEntity`、`EventEntity`（`idempotencyKey` 唯一索引 + 7 个普通索引）、`SyncOutboxEntity`、`SyncCursorEntity` |
| `data/Daos.kt` | 新增 `SessionDao`、`EventDao`（`INSERT OR IGNORE` 返回行号用于幂等判定）、`SyncOutboxDao`、`SyncCursorDao` |
| `data/WordFlowDatabase.kt` | version 2、`exportSchema = true`、9 实体 + 9 DAO、`MIGRATION_1_2`（只 CREATE TABLE / INDEX）、禁止 destructive fallback |
| `data/DeviceIdentity.kt` | 新增：`wordflow.prefs` 首次生成并复用 deviceId |
| `data/EventTypes.kt` | 4 个事件类型常量，与契约 `eventTypes` 一一对应 |
| `data/WordRepository.kt` | `startSession` 落会话；`answer` / `answerNotif` 在进度 + 日统计同一事务追加事件与 Outbox；`settle` 更新会话终态；`submitExtra` 写 EXTRA 事件 |
| `ui/WordFlowViewModel.kt`、`WordFlowApplication.kt`、`notify/*` | 传入会话 id / deviceId / 题型，通知答题透传题型 |
| `app/build.gradle.kts` | `room.schemaLocation` 导出 schema；测试依赖 `room-testing`、Robolectric、`androidx.test:core` |
| `app/schemas/com.tapin.app.data.WordFlowDatabase/2.json` | Room 导出的 v2 schema，作为契约测试数据源并纳入版本库 |
| `test/.../data/DataContractTest.kt` | 5 例：契约版本、事件类型、信封字段、表名 / 主键 / 必需列 / 索引 / 唯一索引、表集合 |
| `test/.../data/MigrationTest.kt` | 3 例：v1 数据完整迁移、事件与 Outbox 幂等、通知事件允许空会话、EXTRA 只写一次 |

幂等键：正式答题 `"$sessionId:$questionId:$attempt"`（`questionId = "${question.type}-${word.id}"`）、EXTRA `"extra:${settlement.id}"`、通知 `"notification:${word.id}:$now"`。

---

## 3. 实施中发现的问题与修复

| 问题 | 根因 | 修复 |
|---|---|---|
| Dexie 中 `db.sync_outbox` 不存在 | 下划线表名不会自动生成驼峰属性 | 改为 getter `get syncOutbox() { return this.table('sync_outbox') }`，`syncCursor` 同理 |
| Android 编译期 `ksp {}` 报错 | `ksp` 配置误放进 `android {}` 块 | 移至 `android {}` 之外 |
| 3 个迁移测试失败：`IllegalStateException at WorkManagerImpl.java:170` + Robolectric `Illegal connection pointer` | Robolectric 默认加载 `WordFlowApplication`，其 `onCreate` 启动 WorkManager 与后台 `ensureSeeded()` 协程，与测试数据库连接冲突 | `MigrationTest` 使用 `@Config(application = android.app.Application::class)` 隔离应用启动逻辑；迁移测试只验证数据库，不依赖 Application 初始化 |

---

## 4. 门禁实测证据

### 4.1 Web / Core

| 命令 | 结果 |
|---|---|
| `npm run typecheck` | `@tapin/web` 与 `@tapin/core` 均 0 错误 |
| `npm test` | Web 36 文件 / 197 用例 + Core 14 文件 / 117 用例 = **314 全绿**（既有 308 + 新增 6） |
| `npm run build` | 成功，129 模块，`dist/assets/index-*.js` 619.34 kB（gzip 202.81 kB，构建体积告警为既有项） |
| `npm run e2e` | **17/17 通过**（含学习 10 题真实结算、复习恢复、通知生成、动效与转场） |

### 4.2 Android

| 命令 | 结果 |
|---|---|
| `.\gradlew.bat :app:testDebugUnitTest` | **20/20 全绿**：`DomainContractTest` 12、`DataContractTest` 5、`MigrationTest` 3 |
| `.\gradlew.bat :app:assembleDebug` | 成功（Debug APK 产物在 `apps/android/app/build/outputs/apk/debug/`） |

---

## 5. 已知差异与遗留（如实登记）

1. `eventEnvelope` 规范时间字段为 `occurredAt`，两端本地同时写同值 `at` 以兼容既有统计读取路径；字段名统一留到契约 v2。
2. 历史 `type` 字段专用于题型，事件类型统一用 `eventType`，v1 禁止复用。
3. 非会话事件（通知、AI 训练）`sessionId` 允许空字符串；Android 通知事件按此写入。
4. `sync_outbox` / `sync_cursor` 只落本地不入网：发送、重试、清理属于阶段 6（已登记 TD-20）。
5. Web `sessions` 索引比 Android 多 `kind` 与 `[lang+finishedAt]` 复合索引，属已登记差异，不影响读写。
6. Android 仍为 8 条种子词，全量词库迁移属阶段 7。
7. Android 通知幂等键含时间戳，同一题目在不同时间推送视为不同事件（符合“每次作答都是新事件”的语义）。

---

## 6. 回滚说明

- Web 数据库升到 v3 后，旧代码无法直接打开新库；回滚代码需同时恢复升级前导出的备份（设置 → 导出）。
- Android v2 仅新增表与索引，旧 APK 可直接读取 v2 库中的旧表数据；如需回滚到 v1 代码，Room 会因版本较高拒绝打开，需清除应用数据（现有版本无 UI 导出，已登记限制）。
