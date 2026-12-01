# @tapin/contracts

TAPIN 跨端冻结契约包。只包含 JSON，不含运行时代码，避免出现第四套业务实现。

## 文件

| 文件 | 用途 | 主要读取方 |
|---|---|---|
| `domain-contract.v1.json` | 评分、SRS、掌握度、结算、题型等冻结规则向量 | `packages/core` 契约测试、Android `DomainContractTest` |
| `data-contract.v1.json` | 本地数据实体、事件信封、事件类型、索引约束 | Web `events` 层测试、Android `DataContractTest` / `MigrationTest` |

## 版本规则

- 只增不改：新增可选字段 / 新事件类型 / 新实体属于兼容变更。
- 破坏性变更（改字段含义、改主键、删字段、改事件语义）必须升 `v2`，并同步更新两端契约测试。
- 契约字段名一旦冻结，不允许在 v1 内重命名。

## v1 关键决策

1. **事件时间**：规范名为 `occurredAt`，本地存储同时写 `at`（同值），兼容既有统计读取路径。破坏性统一留到 v2。
2. **事件类型**：使用 `eventType`（`ANSWER_SUBMITTED` 等）。历史 `type` 字段已表示题型（meaning / reverse 等），v1 禁止复用。
3. **幂等**：`events.idempotencyKey` 唯一；重复写入返回已存在事件，不重复写 Outbox。
4. **Outbox**：`sync_outbox` 只入队，不发送。发送、重试与游标推进属于阶段 6。
5. **非会话事件**：通知与 AI 训练的 `sessionId` 允许为空字符串。

## 迁移路径

- Web：Dexie `tapin.db` v2 → v3 只新增表与索引，不改旧数据。
- Android：Room `wordflow.db` v1 → v2 只 `CREATE TABLE / CREATE INDEX`，旧表数据完整保留。
