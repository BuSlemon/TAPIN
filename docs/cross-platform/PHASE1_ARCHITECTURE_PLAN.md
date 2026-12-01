# TAPIN 跨平台重建 · 阶段 1 技术验证与架构方案

- 文档编号：XP-PHASE1-001
- 版本：V1.0
- 日期：2026-11-22
- 状态：**已批准**（2026-11-22 用户确认 7 项决策，见 §12；阶段 1 门禁通过，可进入阶段 2）
- 关联：`PHASE0_AUDIT.md`、`docs/decisions/ADR-0001~0003`、`app/contracts/domain-contract.v1.json`
- 范围说明：本文件成文于 V2.0 三端时期；《总任务书 V2.1》将正式范围收敛为 **Web + Android**；2026-11-23 项目负责人最终决策（`docs/decisions/ADR-0004-final-scope-and-priorities.md`）将 **iOS 完全移出项目范围**，作品仅参赛、暂不上架。文中 iOS 与商店发布内容仅作历史记录，不构成任务。

---

## 0. 结论摘要

1. **推荐路线：TypeScript 统一学习核心 + 契约向量 + Capacitor 应用外壳 + 各端原生通知模块。**
   - 复用现有 `domain` 全部规则与 React/设计系统，避免大规模重写；
   - 用已冻结的 `domain-contract.v1.json` 约束 Web / Android / iOS 三端计算一致性；
   - 通知的“展示 + 作答 + 调度”必须原生实现，WebView 只承担页面与设置。
2. **Capacitor 可行，但不是完整答案**：它解决应用外壳与页面复用，不解决 RemoteViews / Notification Content Extension；必须编写原生插件与扩展。
3. **Android 通知原型达到“代码级可验证”**；当前环境无法编译、安装、真机验证（无 SDK/Gradle/adb）。
4. **iOS 通知能力完全未实现**；需要 macOS + Xcode + 真机/模拟器，本轮无法执行。
5. **共享核心机制已存在且可用**：TS 侧 12 个契约测试随 308 用例通过；Kotlin 侧 12 个同名契约测试已写好但未执行。
6. **本轮不建议替换为 Rust 或 KMP**：收益不足以抵消全量重写成本；若后续实测 WebView/TS 性能不达标，再以 `packages/core` 边界平滑替换。

---

## 1. 验证边界与环境限制

| 项 | 结果 |
|---|---|
| 操作系统 | Windows（无 macOS） |
| Node / npm | v26.13.0 / 11.20.0 |
| JDK | OpenJDK 21 可用 |
| Android SDK / Gradle / adb | **均不可用** |
| Xcode / iOS 模拟器 | **不可用** |
| 本轮允许动作 | 只读审计、静态检查、已有测试复跑、文档产出 |
| 本轮禁止动作 | 大规模重写、删除既有功能、修改评分规则、部署无关变更 |

验证状态定义：

- **已验证**：有真实命令或运行结果；
- **代码级**：有实现与静态证据，但未编译/运行；
- **未实现**：无代码；
- **受阻**：依赖缺失环境或真机。

---

## 2. Capacitor 迁移可行性评估

### 2.1 适配度

| 维度 | 评估 | 说明 |
|---|---|---|
| UI 复用 | 高 | React + Vite + HashRouter，天然适配 WebView |
| 业务复用 | 高 | 纯 TS `domain` 可原样打包进 App |
| 数据层 | 中 | Dexie 基于 IndexedDB，移动端可靠性/容量不如 SQLite；需替换为原生 SQLite |
| 大词库 | 低–中 | 约 19.6 MB 语料 + 旧运行时；WebView 冷启动、内存与解析耗时需专项优化 |
| 系统通知 | 低 | Capacitor Local Notifications 不支持自定义 RemoteViews / 通知内容扩展；必须自写原生模块 |
| 后台执行 | 低 | WebView JS 在后台会被暂停；分钟级调度必须交给原生 Alarm/WorkManager/UNUserNotificationCenter |
| 音频/TTS | 中 | Web Audio / SpeechSynthesis 在 WebView 行为不一致，需原生 TTS 适配 |
| 发布链路 | 中 | Android Studio / Xcode 仍是必需；Capacitor 只减少页面层工作量 |

### 2.2 结论

- **采用 Capacitor 作为 Android/iOS 的页面容器**，复用现有 React 页面与组件；
- **不把通知、调度、数据库、TTS 交给 WebView**：通过 `PlatformPort` 注入原生实现；
- 先做 1 个垂直切片验证：首页 + 背词页 + 通知答题 + 本地 SQLite + 冷启动 2 秒内；
- 若切片不达标，再评估 KMP/Rust 原生 UI 路线。

### 2.3 需要新增的原生能力

| 能力 | Android | iOS |
|---|---|---|
| 通知展示 | `NotificationCompat` + `RemoteViews` | `UNNotificationContent` + Content Extension |
| 通知作答 | `BroadcastReceiver` + Room 事务 | `UNNotificationAction` + App Group 事件队列 |
| 调度 | `AlarmManager`（非精确优先）/ `WorkManager` | `UNTimeIntervalNotificationTrigger` + 补排 |
| 权限 | `POST_NOTIFICATIONS`（13+） | `requestAuthorization` |
| 数据 | Room/SQLite | SQLite/GRDB + App Group 容器 |
| 深链 | `PendingIntent` → MainActivity | `UNNotificationDefaultActionIdentifier` → App |

---

## 3. Rust / TypeScript / Kotlin Multiplatform 三方案对比

评分 1–5，5 为最优。

| 维度（权重） | A. TypeScript 核心 + 原生壳 | B. Rust 核心 + 原生/多端 UI | C. Kotlin Multiplatform |
|---|---|---|---|
| 现有资产复用（25%） | **5**（domain/UI/测试几乎全复用） | 1（全部重写） | 2（逻辑重写，Web 需 Kotlin/JS） |
| 三端一致性（20%） | 4（契约向量约束） | **5**（单一二进制核心） | 4（Kotlin 单一逻辑） |
| 通知原生能力（15%） | **5**（原生模块直接实现） | 4（需 JNI/Swift 绑定） | **5**（Kotlin/Swift 原生） |
| 性能与包体（15%） | 3（WebView + JS） | **5** | 4 |
| 开发与维护成本（15%） | **5** | 2 | 3 |
| 生态与招人（10%） | **5** | 3 | 3 |
| **加权总分** | **4.65** | **3.15** | **3.55** |

### 结论

- **选择 A**：以 TS 为唯一规则来源，契约向量保证跨端一致；
- Rust 仅在以下触发条件启用：词库检索/评分实测在移动端超过预算 2 倍，或需要离线 NLP；
- KMP 仅在“放弃 Web 端复用、全面原生 UI”时启用；
- 三方案都保留 `packages/core` 边界，未来可替换而不影响 UI 与数据层。

---

## 4. 三端学习核心共享方式验证

### 4.1 已验证事实

| 证据 | 状态 |
|---|---|
| `app/contracts/domain-contract.v1.json` 已冻结（v1，2026-11-21，只增不改） | 已验证 |
| `app/src/domain/contracts.test.ts` 12 个契约测试随 308 用例通过 | 已验证 |
| `android/.../DomainContractTest.kt` 12 个测试读取同一 JSON，覆盖评分/SRS/掌握度/结算/EXTRA | 代码级（未执行） |
| `domain` 层无 `window`/`document`/`indexedDB`/`Dexie` 依赖 | 已验证（静态检索） |
| 契约覆盖：13 档阈值、`gradeFor` 边界、加权正确率、EXTRA 资格、SRS 阶梯、掌握度演进、通知作答不改正式进度、结算加成、EXTRA 上限 | 已验证（TS 侧） |

### 4.2 共享机制设计

```
packages/core (TS) ──生成/校验──> packages/contracts/domain-contract.v1.json
       │                                   │
       ├── apps/web 直接 import            ├── Android JVM 测试读取
       └── apps/* WebView 打包             └── iOS XCTest 读取
```

- **规则唯一来源**：`packages/core`；任何端不得另写一套评分/SRS。
- **契约只增不改**：破坏性变更升 v2，并在 `ADR-0003` 记录迁移。
- **原生通知作答**：不调用完整 JS 核心，只按契约实现“小判定器”（对错 + 掌握度增量 + 事件写入），再由主应用消费事件；契约测试必须覆盖该判定器。
- **一致性门禁**：三端各自运行契约测试；任一失败阻断发布。

### 4.3 未完成验证

- Android 契约测试未编译执行（缺 SDK/Gradle）；
- iOS 契约测试不存在（无工程）；
- 三端同一事件序列的最终状态对比（golden trace）尚未建立。

---

## 5. 通知功能验证报告

### 5.1 能力矩阵

| 能力 | Web（当前） | Android（原型） | iOS |
|---|---|---|---|
| 系统通知 | 否（仅站内 HeadsUp / 通知中心） | 是（NotificationCompat + RemoteViews） | 未实现 |
| 页面关闭后调度 | 否（`background:false`） | 是（Alarm + WorkManager + BootReceiver） | 未实现 |
| 通知内直接答题 | 否 | 是（4 选项 PendingIntent） | 未实现 |
| 作答落库 | 站内事件 | Room 事务 | 未实现 |
| 不影响正式 SRS | 已验证 | 代码级 | 未实现 |
| 通知历史/统计 | 已验证 | 部分（原型） | 未实现 |
| 权限处理 | 浏览器权限探测 | `POST_NOTIFICATIONS` 运行时请求 | 未实现 |

### 5.2 Web 端（已验证）

- 站内 HeadsUp 卡片、通知中心、触达统计、开关、暂停、稍后提醒均可用；
- `PlatformService` 明确返回 `background: false`；
- Service Worker 仅处理通知点击/关闭回传，**不缓存页面、不承担定时调度**；
- 结论：Web 端为**降级形态**，符合“不得伪装后台能力”的约束。

### 5.3 Android 端（代码级）

已有实现：

| 组件 | 文件 | 证据 |
|---|---|---|
| 通知渠道与 RemoteViews | `notify/Notifier.kt`、`res/layout/notif_micro.xml` | 4 选项 + 稍后 + 暂停 |
| 答题接收器 | `notify/MicroLearningReceiver.kt` | 写 Room、更新通知、排下一次 |
| 调度 | `notify/NotificationScheduler.kt` | 精确闹钟 + WorkManager 兜底 |
| 开机恢复 | `notify/BootReceiver.kt` | `RECEIVE_BOOT_COMPLETED` |
| 权限 | `MainActivity.kt` | Android 13+ 请求 `POST_NOTIFICATIONS` |
| 领域一致性 | `DomainContractTest.kt` | 12 个契约测试 |

**未验证/缺口**：

1. 无 Gradle Wrapper、无 Android SDK，**无法编译、安装、真机验证**；
2. 通知 UI 仅原型，未接入正式词库与计划；
3. `USE_EXACT_ALARM` 受 Google Play 政策限制（仅闹钟/日历类可用），语言学习类应改用非精确闹钟 + WorkManager，需在正式实现中修正；
4. 未验证 Doze、厂商省电策略、锁屏、分屏、通知权限拒绝等场景；
5. 未验证通知作答与主应用事件的幂等合并；
6. 包名 `com.wordflow.app` 需确认是否改为 `com.tapin.app`。

### 5.4 iOS 端（未实现，受阻）

- 无 iOS 工程、无 macOS/Xcode，**本轮无法创建或验证**。
- 设计要点（待实现）：
  - `UNNotificationCategory` + 4 个 `UNNotificationAction`；
  - `NotificationContentExtension` 展示单词与 4 选项；
  - App Group（如 `group.com.tapin.app`）共享 SQLite / 事件队列；
  - 主应用启动时消费事件，按幂等键合并；
  - 注意扩展内存上限（约 24 MB）与 64 条待定通知上限，需滚动补排；
  - 不得在扩展中加载完整 WebView/大词库。

### 5.5 通知验证结论

| 端 | 结论 | 可发布 |
|---|---|---|
| Web | 站内降级形态已验证 | 可（不含系统通知承诺） |
| Android | 代码级原型，未编译/真机 | **不可** |
| iOS | 未实现 | **不可** |

**必须补齐的验证清单**：编译安装、权限拒绝、锁屏答题、断网答题、Doze 延迟、重启恢复、通知去重、事件合并、卸载重装、时区/夏令时、电量与流量。

---

## 6. 本地持久化 / 离线 / 状态恢复验证

### 6.1 Web（已验证）

| 项 | 结果 |
|---|---|
| Dexie `tapin.db` Schema V2，13 表 | 已验证 |
| 迁移、计数校验、KB 分片恢复、快照导入/回滚 | 单元测试覆盖 |
| 会话断点恢复、幂等结算 | 单元 + E2E 覆盖 |
| 刷新后数据保留 | IndexedDB 持久化；E2E 真实浏览器验证 |
| 离线打开应用 | **未实现**：Service Worker 不缓存页面，断网刷新不可用 |
| 存储配额/被清理 | 未做 `navigator.storage.persist()` 与配额提示 |

### 6.2 Android / iOS（未验证）

- 目标：统一逻辑 Schema，平台各自实现（Room / GRDB），字段、索引、事件类型一致；
- 事件日志 + Outbox：所有写操作先落本地事件，再异步同步；
- 幂等：`eventId` 唯一 + `idempotencyKey` 唯一索引；
- 恢复：应用被杀、重启、升级、迁移失败均可回滚；
- 冲突：以事件时间 + 设备优先级解决，禁止整库覆盖；
- 加密：账号体系上线后评估 SQLCipher / iOS Data Protection。

### 6.3 结论

- Web 数据层可用，但“离线应用壳”缺失，需要在阶段 3 增加缓存策略（或由 Capacitor 资源内置解决）；
- 三端数据层尚未统一，是正式重建的第一优先基础设施。

---

## 7. 最终工程结构（目标 Monorepo）

```
tapin/
├─ apps/
│  ├─ web/                    # 现 app/ 迁移；React + Vite + Dexie
│  └─ android/                # Capacitor 壳 + 原生通知插件 + Room
├─ packages/
│  ├─ core/                   # 现 domain/：评分、SRS、题型、结算、计划、复习、通知策略
│  ├─ contracts/              # domain-contract.v1.json + 平台端口定义 + JSON Schema
│  ├─ data/                   # 现 data/ + 构建脚本 + legacy bridge（旧运行时冻结）
│  ├─ ui/                     # 现 presentation/components + styles + tokens + motion
│  └─ platform/               # PlatformPort 接口与各端实现（通知/存储/TTS/时钟）
├─ services/
│  └─ api/                    # Cloudflare Workers + D1/R2（阶段 6，待用户提供账号后接入）
├─ tools/                     # 数据构建、契约生成、发布脚本
├─ docs/                      # 现有文档 + cross-platform/
├─ package.json               # npm workspaces
└─ tsconfig.base.json
```

> V2.1 双端口径：不创建 `apps/ios` 或任何 iOS 空壳；后端不自建 NestJS + PostgreSQL，改为 Cloudflare，具体组件在阶段 6 前与用户确认。

迁移原则：

1. 先建立 workspace 与包边界，**代码行为不变**；
2. `apps/web` 保持可构建、可测试、可部署；
3. 每次移动一个包，跑完整门禁后再移动下一个；
4. 不在此轮创建 `services/api` 与任何后端代码。

---

## 8. 统一数据模型

### 8.1 实体

| 实体 | 主键 | 关键字段 | 来源/说明 |
|---|---|---|---|
| `WordEntry` | `id` | lang, spelling, kana, romaji, level, pos, senses[], examples[], relations[], quality, source | `data/*` 构建产物 |
| `UserProfile` | `userId` | nickname, lang, level, createdAt, settings | 本地档案；后续同步 |
| `Progress` | `[userId+wordId]` | mastery, state, correct, wrong, streak, dueAt, updatedAt | 由事件推导/落库 |
| `Session` | `sessionId` | userId, lang, kind, questionIds[], startedAt, finishedAt, status | 学习会话 |
| `AnswerEvent` | `eventId` | sessionId, wordId, questionType, answer, correct, hinted, skipped, elapsedMs, source, at | 事件日志 |
| `Settlement` | `settlementId` | sessionId, baseScore, finalScore, grade, combo, accuracy, extra, createdAt | 结算快照 |
| `ReviewState` | `[userId+wordId]` | intervalDays, dueAt, lastReviewedAt, leech | SRS |
| `Plan` | `[userId+date]` | newTarget, reviewTarget, minutes, windowStart, windowEnd | 每日计划 |
| `NotificationTask` | `taskId` | wordId, scheduledAt, state, attempts, snoozedUntil | 通知调度 |
| `NotificationReply` | `replyId` | taskId, wordId, choice, correct, at, deviceId | 通知作答事件 |
| `KbMaterial/Item/Question/Task` | `id` | 现有 KB 结构 | 知识库 |
| `Settings` | `[userId+key]` | value, updatedAt | 设置 |
| `SyncOutbox` | `eventId` | deviceId, payload, createdAt, sentAt, retries | 待同步事件 |
| `SyncCursor` | `deviceId` | lastPulledAt, lastEventId | 增量同步 |

### 8.2 事件信封（三端一致）

```json
{
  "eventId": "01J...ULID",
  "type": "ANSWER_SUBMITTED",
  "schemaVersion": 1,
  "userId": "local-user",
  "deviceId": "web-...",
  "sessionId": "s-...",
  "occurredAt": "2026-11-22T10:00:00.000Z",
  "idempotencyKey": "sessionId:questionId:attempt",
  "source": "study | review | notification | ai_training",
  "payload": {}
}
```

事件类型：`SESSION_STARTED`、`QUESTION_SHOWN`、`ANSWER_SUBMITTED`、`SESSION_SETTLED`、`EXTRA_STARTED`、`EXTRA_SETTLED`、`REVIEW_SCHEDULED`、`PLAN_UPDATED`、`NOTIFICATION_SCHEDULED`、`NOTIFICATION_ANSWERED`、`SETTINGS_CHANGED`、`DATA_IMPORTED`。

约束：

1. 事件不可变；更正通过追加事件完成；
2. `eventId` 与 `idempotencyKey` 双唯一；
3. 进度与统计可从事件重放重建；
4. 通知作答 `source=notification`，只写通知证据，不改正式掌握度。

---

## 9. 模块接口与通信协议

### 9.1 核心端口（TypeScript）

```ts
export interface LearningCore {
  start(input: StartSessionInput): Promise<SessionView>;
  next(sessionId: string): Promise<QuestionView | null>;
  submit(input: SubmitAnswerInput): Promise<AnswerFeedback>;
  settle(sessionId: string): Promise<SettlementView>;
}

export interface ReviewScheduler {
  schedule(state: ProgressState, now: Date, recentWrong: boolean): SrsDecision;
}

export interface QuestionEngine {
  build(input: BuildQuestionInput): QuestionView;
  evaluate(question: QuestionView, answer: AnswerInput): AnswerResult;
}

export interface PlatformPort {
  readonly kind: 'web' | 'android' | 'ios';
  notification: NotificationPort;
  storage: StoragePort;
  speech: SpeechPort;
  clock: ClockPort;
}
```

### 9.2 平台端口

| 端口 | 方法 | 说明 |
|---|---|---|
| `NotificationPort` | `capability()`、`requestPermission()`、`schedule(task)`、`cancel(id)`、`list()` | Web 返回 `background:false`；原生返回真实能力 |
| `StoragePort` | `get/put/delete/query/transaction` | Dexie / Room / GRDB |
| `SpeechPort` | `speak(text, lang)`、`stop()` | Web Speech / Android TTS / AVSpeechSynthesizer |
| `SyncPort` | `status()`、`push(events)`、`pull(cursor)` | 未配置时明确报错 |
| `ClockPort` | `now()`、`timezone()` | 测试可注入 |

### 9.3 通信协议

- 统一响应：`{ success, data, error, meta: { requestId } }`；
- 错误码稳定可识别：`LOCAL_ONLY`、`SYNC_NOT_CONFIGURED`、`AI_NOT_CONFIGURED`、`AI_PROXY_REQUIRED`、`AI_TIMEOUT`、`STORAGE_QUOTA`、`CONTRACT_VERSION_MISMATCH`；
- 契约版本：`domain-contract.vN.json`；平台端口版本单独标记；
- 幂等：写操作必须携带 `idempotencyKey`；
- 同步：`POST /api/v1/sync/push`（事件批量 + 幂等）、`GET /api/v1/sync/pull?cursor=`；
- 安全：模型密钥仅服务端；客户端不得持有长期密钥。

---

## 10. 实施顺序与阶段验收

> 编号对应任务书阶段 0–8；阶段 5（iOS）已由 ADR-0004 移出范围，阶段 8 的商店发布不适用；其余阶段本地可执行部分已完成至收尾。

| 阶段 | 目标 | 主要产物 | 验收标准 | 验收状态（2026-11-23） |
|---|---|---|---|---|
| 0 审计 | 摸清现状 | 本报告 + 阶段 0 审计 | 11 项产物齐全；基线门禁通过 | 已完成并验证 |
| 1 技术验证 | 定路线、验证可行性 | 三方案对比、Capacitor 评估、通知/Persistence 验证 | 用户确认路线；阻塞项明确 | 已完成（用户确认 Capacitor 路线） |
| 2 Monorepo 与核心抽取 | 无行为变化地建立包边界 | `apps/web` + `packages/*` | Web 功能/测试/部署与现状一致；308 用例全绿 | 已完成并验证 |
| 3 三端数据层 | 统一 Schema、事件日志、离线恢复 | SQLite/Room/GRDB + 迁移 + Outbox | 三端契约测试通过；断网/重启/升级不丢数据 | Android/Web 已完成并验证；GRDB 随 iOS 移出范围，不再实施（ADR-0004） |
| 4 Android 壳与通知 | 真实系统通知、通知内答题 | Capacitor 壳 + 原生插件 + Room | 真机：锁屏答题、重启恢复、Doze 场景通过 | 代码与单测已完成并验证；真机项挂起（TD-11/23/31） |
| 5 iOS 壳与通知 | 真实系统通知、内容扩展 | Xcode 工程 + Extension + App Group | 真机/模拟器：通知展示、作答、合并通过 | **不适用：ADR-0004 将 iOS 移出项目范围，不开发、不验收** |
| 6 账号与同步 | 真实后端、增量同步、冲突处理 | NestJS + PostgreSQL + 同步 API | 双设备冲突可收敛；幂等/重试/离线队列通过 | **延后（云端为补充能力，ADR-0004）**：无后端账号；本地 event + Outbox 已就绪，完整重试/退避/幂等/冲突/容量为必做项（TD-20） |
| 7 全量迁移与性能 | 词库、页面、数据迁移 | 迁移工具 + 性能报告 | 冷启动、内存、检索延迟达标；无功能回退 | 已完成并验证（冷启动 −17%～−21%、E2E 19/19；真机内存计入待确认） |
| 8 发布与灰度 | 商店与 Web 发布 | 签名、隐私政策、灰度方案 | 审核通过；崩溃率/同步失败率达标 | **商店发布不适用（仅参赛，ADR-0004）**；保留本地构建/签名能力与真机验收矩阵，不实施商店素材、上架与灰度 |

**硬性门禁（每阶段）**：

1. `tsc` 0 错误；单元测试全绿；
2. Web E2E 无回归；
3. 三端契约测试一致；
4. 不删除既有功能，不修改既定评分；
5. 文档与实现同步更新。

---

## 11. 技术风险与解决方案

| # | 风险 | 概率 | 影响 | 解决方案 |
|---|---|---|---|---|
| R1 | 无 macOS/Xcode，iOS 无法验证 | 高 | 高 | **不适用（ADR-0004：iOS 移出范围）** |
| R2 | 无 Android SDK/真机 | 高 | 高 | 安装 Android Studio + SDK；准备至少 1 台 API 33+ 真机 |
| R3 | WebView 冷启动/内存（19.6 MB 词库） | 高 | 高 | 词库分片/索引预构建；首屏只加载当前级别；原生 SQLite 检索 |
| R4 | 通知后台调度被系统限制 | 高 | 高 | 非精确闹钟 + WorkManager；避免 `USE_EXACT_ALARM` 政策风险；引导白名单 |
| R5 | iOS 扩展内存 24 MB / 64 条通知上限 | 中 | 高 | **不适用（ADR-0004：iOS 移出范围）** |
| R6 | 三端规则漂移 | 中 | 高 | 契约向量 + CI 三端同跑；核心只读 |
| R7 | 数据迁移丢失/重复 | 中 | 高 | 事件日志 + 迁移脚本 + 回滚 + 计数校验 |
| R8 | 同步冲突 | 中 | 中 | 事件级合并、幂等键、设备优先级、可重放 |
| R9 | IndexedDB 被清理 | 中 | 中 | `persist()`、导出备份、Capacitor 端用 SQLite |
| R10 | 通知权限拒绝/厂商省电 | 高 | 中 | 权限引导、降级站内提醒、可观测统计 |
| R11 | AI 密钥泄露 | 中 | 高 | 仅服务端代理；客户端不存密钥 |
| R12 | 评分/评级被误改 | 低 | 极高 | 契约冻结 + 代码审查 + 回归测试 |
| R13 | Monorepo 迁移破坏线上 | 中 | 高 | 分步迁移、每步全门禁、保留可回滚点 |
| R14 | 商店政策（通知/后台/订阅） | 中 | 中 | 提前审查政策；隐私说明；最小权限 |
| R15 | 版本控制缺失 | 高 | 中 | 迁移前初始化 Git 与基线标签 |

---

## 12. 用户确认事项与决策记录（2026-11-22 已确认）

| # | 事项 | 用户决策 | 执行口径 |
|---|---|---|---|
| 1 | 路线确认 | **批准** | 采用“TS 核心 + 契约向量 + Capacitor 壳 + 原生通知”；Rust/KMP 保留为后续实测不达标时的替换边界，不提前投入 |
| 2 | 环境提供 | **APK 发我安装** | 由我方搭建 Android SDK/Gradle 并产出可安装 APK；用户直接安装验证，不再等待用户提供环境 |
| 3 | 包名/品牌 | **更改** | `com.wordflow.app` → `com.tapin.app`，应用名统一为 TAPIN；已完成代码迁移 |
| 4 | 后端范围 | **接入 Cloudflare，稍后提供** | 阶段 6 改为 Cloudflare（Workers + D1/R2，具体组件待账号与需求确认），不再自建 NestJS + PostgreSQL；接入前同步能力保持 `LOCAL_ONLY`，不伪造成功 |
| 5 | Monorepo 落地 | **是** | 在当前目录初始化 Git，按 §7 建立 workspace；采用分步迁移，每步保持 Web 功能与 308 用例全绿 |
| 6 | 词库策略 | **离线** | Android 全量离线词库（约 19.6 MB 语料随包/首启导入），不做按级别分片下载；需专项验证冷启动、内存与导入耗时 |
| 7 | 通知策略 | **保留完整功能，自行选择** | 保留通知内答题、Combo、计划联动、状态恢复等完整能力；精确闹钟可用时用精确调度，受限时自动降级非精确 + WorkManager，并在打开应用时补排 |

---

## 13. 本轮交付清单对照

| 任务书要求 | 本文件/阶段 0 对应 |
|---|---|
| 当前项目架构报告 | PHASE0 §1 |
| 全站功能地图 | PHASE0 §2 |
| 页面/模块盘点 | PHASE0 §3 |
| 已确定产品规则盘点 | PHASE0 §4 |
| 保留/迁移/重写/废弃对照表 | PHASE0 §5 |
| 模块依赖图 | PHASE0 §6 |
| Capacitor 可行性评估 | 本文 §2 |
| Rust/TS/KMP 对比 | 本文 §3 |
| 三端共享核心验证 | 本文 §4 |
| 通知功能验证报告（Android/iOS） | 本文 §5 |
| 本地持久化/离线/状态恢复验证 | 本文 §6 |
| 最终工程结构 | 本文 §7 |
| 统一数据模型 | 本文 §8 |
| 模块接口与通信协议 | 本文 §9 |
| 完整实施顺序 | 本文 §10 |
| 技术风险与解决方案 | 本文 §11 |
| 阶段验收标准 | 本文 §10 |
