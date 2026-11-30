# 阶段 3 方案：三端数据层统一（Web + Android + 共享契约）

- 状态：待批准
- 依据：《TAPIN 跨平台重建总任务书 V2.1》阶段 3；`PHASE1_ARCHITECTURE_PLAN.md` §6 / §8 / §10
- 口径：双端（Web + Android），iOS 按既定决策暂缓；「三端」= Web、Android、共享契约。
- 原则：只做数据层；不改 UI、不改评分 / SRS / 题型 / 结算规则；不做后端同步实现（阶段 6）；不迁移全量词库（阶段 7）。

---

## 1. 现状审计（2026-11-22 实测）

### Web（Dexie `tapin.db` v2）

- 表：`progress`（PK `wordId`，索引 lang/state/dueAt/`[lang+state]`/`[lang+dueAt]`）、`sessions`、`settlements`、`events`、`customWords`、`kbWords`、`state`、`meta`，以及 v2 新增的 5 张 KB 表。
- `events` 已有 `id / sessionId / wordId / lang / at / source`，由 `review.ts`、`notification.ts`、`ai-training.ts` 直接 `put`，**无 type / schemaVersion / userId / deviceId / idempotencyKey**，非严格追加；无 Outbox、无同步游标、无 deviceId。
- 设置存 `state` 表单键 `settings`；legacy 迁移幂等、备份/恢复已具备（`db/migration.ts`）。
- KB 五表不参与备份导出。

### Android（Room v1）

- 表：`words`、`progress`、`plans`、`settlements`、`daily_stats`；无 indices、无 migration、`exportSchema=false`、无事务。
- 会话与逐题结果**仅存内存**（`WordFlowViewModel`），逐题答案只聚合写 `progress + daily_stats`；无 `events`、无 Outbox、无 deviceId、无同步游标。
- 设置存 SharedPreferences `wordflow.prefs`（`paused_day / interval_min / start_hour / end_hour / active_lang`）。
- 词库仅 `SeedWords` 8 条示例词；通知作答已与正式掌握度隔离（`Srs.applyNotif`）。
- `DomainContractTest` 12 用例直接读取 `packages/core/contracts/domain-contract.v1.json`。

### 对照 §8 统一实体

| 实体 | Web | Android |
|---|---|---|
| Progress / Settlement / Plan | 有（含扩展字段） | 有（字段较少） |
| Session | 有（持久化） | **缺失（内存）** |
| AnswerEvent 信封 | 部分（字段不统一，可覆盖） | **缺失** |
| SyncOutbox / SyncCursor | **缺失** | **缺失** |
| NotificationTask / Reply | 状态内（无独立表） | **缺失** |
| Settings 表 | `state.settings`（非表） | SharedPreferences |
| WordEntry 完整结构 | 构建期 `data/*` | 扁平 `words`（阶段 7 全量词库） |

---

## 2. 目标与验收

1. 新建共享契约包 `packages/contracts`，发布 `data-contract.v1.json`（实体、关键字段、索引、事件信封与类型），`domain-contract.v1.json` 内容不变迁入同一包，避免两处契约。
2. Web Dexie 升级 v3：事件补齐统一信封并按幂等键追加；新增 `sync_outbox`、`sync_cursor`；持久化 deviceId。v2→v3 只增表/索引，不改旧数据。
3. Android Room 升级 v2：新增 `sessions`、`events`、`sync_outbox`、`sync_cursor`；开启 schema 导出与真实迁移；答题 / 通知 / 结算写入事件与 Outbox。1→2 迁移保留全部旧数据。
4. 两端各有契约测试与迁移测试；既有门禁不回退。

验收标准（对应计划 §10）：

- 两端契约测试通过，表名 / 关键字段 / 索引与 `data-contract.v1.json` 一致；
- Web 升级测试：v2 数据升级到 v3 后进度 / 会话 / 结算 / 事件 / 自定义词全部保留；
- Android 迁移测试：v1 数据迁移到 v2 后 5 张旧表数据完整，新表可写；
- 断网 / 重启 / 升级不丢数据（本地事件与进度可完整读取）；
- Web typecheck 0 错误；Vitest 既有 308 用例全绿；build 成功；E2E 17/17；Android `testDebugUnitTest` 全绿（含原 12 例）。

---

## 3. 契约设计

### 3.1 包结构

```
packages/contracts/
├─ package.json              # @tapin/contracts，exports 两个 JSON 子路径
├─ domain-contract.v1.json   # 从 packages/core/contracts 迁入，内容零改动
├─ data-contract.v1.json     # 新增
└─ README.md                 # 契约版本规则：只增不改，破坏性变更升 v2
```

- `@tapin/core` 与 `@tapin/web` 以 workspace 依赖读取契约；Android 测试按仓库路径读取同一 JSON。
- `packages/contracts` 不包含运行时代码，避免引入第四套实现。

### 3.2 `data-contract.v1.json` 内容

- `version / frozenAt / policy`：追加写、幂等键唯一、时间统一 ISO-8601 UTC。
- `eventEnvelope`：`id / type / schemaVersion / userId / deviceId / sessionId / occurredAt / idempotencyKey / source / payload`，并声明既有扩展字段（`wordId / lang / at / questionId / answer / correct / correctAnswer / typeLabel`）。
- `eventTypes`（v1 仅登记实际写入的类型）：
  - `ANSWER_SUBMITTED`（正式学习 / 复习）
  - `EXTRA_ANSWER_SUBMITTED`（EXTRA 追加题）
  - `NOTIFICATION_ANSWERED`（通知栏答题）
  - `AI_TRAINING_ANSWERED`（AI 训练答题）
- `entities`：`progress`、`sessions`、`settlements`、`events`、`sync_outbox`、`sync_cursor` 的表名、主键、必需字段、索引与两端映射。
- **命名决策**：v1 事件时间字段沿用既有 `at`，同时在信封中声明 `occurredAt` 为同一值的规范名（写入时二者同值），避免为改字段名触碰全部统计读取路径；该兼容说明写入 README，破坏性统一留到 v2。
- `sessions` v1 最小字段：`id / lang / kind / startedAt / finishedAt? / status / questionCount`；不做续答 UI。
- `sync_outbox`：PK `eventId`，字段 `idempotencyKey / type / createdAt / sentAt? / attempts / lastError?`；后端未接入前只入队不发送。
- 暂不纳入：`userId` 参与主键、WordEntry 规范化、NotificationTask/Reply、Settings 独立表、KB 同步（留到阶段 4/6/7，README 记录）。

---

## 4. Web 实施（Dexie v3）

1. `db/schema.ts`：`DB_SCHEMA_VERSION` 2 → 3；新增 `sync_outbox`、`sync_cursor` 表定义；`events` 增加 `type`、`idempotencyKey`（唯一）、`deviceId` 索引。
2. `db/database.ts`：新增 `version(3).stores({...})`，旧表配置原样保留；不重写历史行。
3. 新增 `infrastructure/local/db/events.ts`：`appendEvent(input)` 单事务完成
   - 规范化信封（`schemaVersion=1`、`userId='local-user'`、`deviceId` 懒创建并写 `meta`、`occurredAt=at`）；
   - 按 `idempotencyKey` 查重，重复直接返回已存在事件（不重复入队）；
   - `events.add` + `sync_outbox.add`。
4. 接入 4 个写入点：`review.ts`（正式 / EXTRA）、`notification.ts`、`ai-training.ts`；统计读取仍用 `at / source`，不改查询。
5. 测试：v2→v3 升级保留数据；信封字段与 Outbox 同事务；重复幂等键不重复写入；既有统计断言不变。
6. 明确不新增 `SESSION_STARTED / SESSION_SETTLED` 事件，避免污染现有以 events 为口径的统计；阶段 6 同步前再评估。

---

## 5. Android 实施（Room v2）

1. `WordFlowDatabase` version 2，`exportSchema=true` + `schemas/` 提交；`addMigrations(MIGRATION_1_2)`，禁止 destructive fallback。
2. 新 Entity / DAO：
   - `sessions`：学习会话（开始时插入，结算时更新 finishedAt/status）；
   - `events`：统一信封 + 扩展字段；
   - `sync_outbox`、`sync_cursor`；
   - 全部走 `@Transaction` 与 `@Upsert`/`@Insert`。
3. `WordRepository`：
   - `startSession` 落 `sessions`；
   - `answer` / `answerNotif` 在写 progress + daily_stats 的同一事务内追加事件与 Outbox（幂等键 `sessionId:questionId:attempt`）；
   - `settle` 更新会话状态；事件类型按正式 / EXTRA / 通知 / AI 分别登记；
   - deviceId 首次生成后存 SharedPreferences，事件内固定 `local-user`。
4. 迁移 1→2 仅 `CREATE TABLE / CREATE INDEX`，不改旧表结构。
5. 测试：
   - 新增 `DataContractTest`：读取 `data-contract.v1.json`，断言 Room 表名 / 必需列 / 索引覆盖与事件类型枚举；
   - 新增 `MigrationTest`（Robolectric + `room-testing`）：构造 v1 数据 → 迁移 v2 → 旧数据完整、新表可写；
   - 保留 `DomainContractTest` 12 例并更新契约路径。
6. 若 Gradle 无法下载 Robolectric / room-testing，将如实报告阻塞，不以静态检查冒充迁移验证。

---

## 6. 明确不做（防止范围膨胀）

- 不改任何页面 UI、导航、动画与文案；不做会话断点续答界面。
- 不改评分、SRS、题型、结算、通知策略与掌握度规则。
- 不实现同步发送、账号、后端（阶段 6）；Outbox 只落本地。
- 不迁移全量离线词库（阶段 7），Android 仍是 8 条种子词。
- 不新增 NotificationTask / NotificationReply 表（阶段 4 与通知壳一起做）。
- 不迁移设置到独立表（Web 保持 `state.settings`，Android 保持 SharedPreferences），契约中登记为已知差异。
- iOS 不建空壳。

---

## 7. 影响范围与风险

| 项 | 影响 | 缓解 |
|---|---|---|
| Web DB 版本 3 | 旧代码无法直接打开新库 | 发布前备份导出；代码回滚需恢复备份，文档注明 |
| 事件写入 4 处 | 写失败会影响答题主流程 | `appendEvent` 与业务写入分离；事件失败记录告警但不阻断答题，测试覆盖 |
| 唯一幂等索引 | 历史事件无 `idempotencyKey` | IndexedDB 唯一索引忽略无键记录，迁移测试覆盖 |
| Android 迁移 | 升级失败可能损坏数据 | 仅新增表；Robolectric 迁移测试；APK 升级前建议导出（现阶段无 UI 导出，文档注明） |
| Outbox 增长 | 后端未接入时只增不减 | 单条事件为小 JSON；阶段 6 接入后按发送成功清理，README 记录容量上限待定 |
| 契约迁移 | core / Android 测试路径变化 | 同步改路径并跑双端契约测试 |

---

## 8. 实施顺序（每步跑门禁）

1. 建 `packages/contracts`，迁入 domain 契约，新增 data 契约与 README；core / Android 测试改路径。
2. Web Dexie v3 + `appendEvent` + 4 个写入点 + 升级/幂等测试。
3. Android Room v2 + 迁移 + 会话/事件/Outbox 写入 + 契约/迁移测试。
4. 回归：typecheck、Vitest、build、E2E、Android 单测与 APK；更新 CHANGELOG、ADR（如需）、README 与阶段 3 报告；提交 Git。

---

## 9. 交付物

- `packages/contracts`（两个契约 JSON + README）
- Web Dexie v3 与事件层实现 + 测试
- Android Room v2、迁移、事件写入 + 契约/迁移测试
- `docs/cross-platform/PHASE3_DATA_LAYER_REPORT.md`（实施后填写实测证据）
- CHANGELOG / README / 技术债务登记同步更新
