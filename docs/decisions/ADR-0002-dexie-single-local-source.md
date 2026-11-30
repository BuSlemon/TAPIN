# ADR-0002｜Dexie(IndexedDB) 作为唯一可信本地数据源

- 状态：已接受（阶段 2 实施）
- 决策人：项目负责人（路线乙 + 现阶段仅本地服务）
- 相关：`AGENTS.md` §04/§05/§10、`docs/phase0/TECH_DEBT_REGISTER.md` TD-01/TD-02、`docs/decisions/ADR-0001-stack-route-b-local-first.md`

## 背景

阶段 1 的存储适配器直接包装旧 `WF.Store`：全部数据序列化进单个 localStorage 键 `wordflow.db.v1`，写入带 120ms 防抖，缺少事务、索引与容量保障。词库本身是构建期静态资源（47,415 条），而学习进度、会话、事件会随使用持续增长，单键存储已触及 TD-01/TD-02 的风险边界。

用户已明确：现阶段只做本地服务，但功能接口必须真实完成，AI / 账号 / 同步不得伪装远端成功。

## 决策

1. **新应用的唯一可信本地数据源是 Dexie 数据库 `tapin.db`。**
   - 页面与 `application` 层只通过 `StorageService` / `ReviewService` 契约访问数据。
   - 迁移完成后，新应用不再读写 `wordflow.db.v1`；旧键只作为回滚快照保留。

2. **静态词库不入库。**
   - 词条仍由 `sync-legacy` 复制到构建产物，启动时由 `WF.Dict` 建立内存索引。
   - IndexedDB 只保存用户产生的可变数据，避免 47k 词条重复占用配额。

3. **Schema v1 表划分（按写入频率与查询方式，而非按旧对象结构）。**

   | 表 | 主键 | 索引 | 内容 |
   |---|---|---|---|
   | `progress` | `wordId` | `lang`, `state`, `dueAt`, `[lang+state]`, `[lang+dueAt]` | 单词学习进度 |
   | `sessions` | `id` | `lang`, `kind`, `finishedAt`, `[lang+finishedAt]` | 学习/复习会话（含题目与作答） |
   | `settlements` | `id` | `sessionId`, `lang`, `createdAt` | 结算结果（幂等） |
   | `events` | `id` | `sessionId`, `wordId`, `lang`, `at`, `source` | 不可变答题事件流水 |
   | `customWords` | `id` | `lang` | 用户自定义词 |
   | `kbWords` | `id` | `lang` | 知识库新增词条 |
   | `state` | `key` | — | 低频复合状态（settings / plans / queues / exp / streak / kb / achievements 等） |
   | `meta` | `key` | — | 迁移记录、备份记录等系统元信息 |

   `state` 保留 JSON 值是为了不改写已确认的旧业务结构；只有需要按字段查询的数据才拆表。任何新功能不得再把高频数据塞进 `state`。

4. **一次性幂等迁移 `wordflow.db.v1`。**
   - 迁移读取原始字符串，校验 JSON 与 `schemaVersion`，计算内容校验和。
   - 在单个 Dexie 事务内清空并写入各表；任一步失败整体回滚，旧数据不受影响。
   - `meta.legacyMigration` 记录来源键、字节数、校验和、时间、计数与结果。
   - 相同校验和重复调用返回 `already-migrated`；来源在校验和后发生变化时**不自动覆盖**，返回 `source-changed`，必须显式 `force`。
   - 旧 localStorage 键不删除，作为回滚手段；卸载 IndexedDB 即可回到旧应用。
   - 无旧数据时写入由旧运行时 `Store.db()` 提供的默认结构，不伪造进度。

5. **备份 / 恢复是独立能力。**
   - 备份导出 Dexie 全量数据（带 `backend: "dexie"` 信封）。
   - 恢复在完整校验通过后才开启事务，写入前不清空现有数据；兼容旧版 `Store.exportData()` 信封（`app + schemaVersion + db`）。

6. **规则唯一来源保持不变。**
   - 评级与提示系数仍由 `js/grade.js` 唯一提供；调度阶梯仍由 `js/srs.js` 唯一提供，新代码只调用，不复制。
   - 旧 `Store.recordAnswer` 中的掌握度增量是页面级实现，阶段 2 将其提取为 `domain/review/progress-policy.ts`，并以固定用例覆盖；旧实现冻结为行为对照，后续旧应用退役时删除。此项登记为 TD-03。

7. **最小答题闭环真实落库。**
   - 复习 / 新词会话、作答、进度、经验、结算全部写入 Dexie，不调用旧 `Store` 的写方法。
   - 题型生成复用 `WF.Questions`（真实词条，不造题）；听力题在音频通道未接入新页面前不参与组卷。

## 备选方案与取舍

| 方案 | 结论 | 原因 |
|---|---|---|
| 继续使用 localStorage 单键 | 未采用 | 容量、事务、索引均不满足长期使用；TD-01/TD-02 未消除 |
| 把 47k 词条也写入 IndexedDB | 未采用 | 启动与配额成本高；静态词库不需要用户级持久化 |
| 直接使用 SQLite/WASM | 未采用 | 现阶段仅本地单用户，引入 WASM 依赖与迁移成本不划算 |
| 让新旧应用同时写同一数据源 | 拒绝 | 会产生双写分叉；迁移后新应用独占写入 |

## 影响

- 新增 `dexie` 运行依赖与 `fake-indexeddb` 测试依赖。
- `StorageService` 增加 `database / migrateLegacy / backup / restore`；旧 `exportData/reset` 保留但改为 Dexie 实现。
- 总览与服务页展示真实数据库状态、迁移结果与计数。
- 迁移失败、来源变化、恢复失败均有明确错误码，不静默吞错。
- 回滚路径：删除 `tapin.db`（或恢复备份），旧 `wordflow.db.v1` 始终保留。
