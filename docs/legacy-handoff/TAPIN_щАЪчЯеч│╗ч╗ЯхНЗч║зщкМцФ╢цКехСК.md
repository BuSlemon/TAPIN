# TAPIN 通知系统升级验收报告

> 升级主题：原生答题通知 + Android 16 Live Updates 双轨架构
> 报告日期：2026-11-23
> 代码范围：`apps/android`（生产双轨通知，本次升级）；`apps/web`（仅核对，未改动）
> 验证设备：vivo V2232A / Android 16（SDK 36）/ 1080×2400；应用 targetSdk 34，debug 包 `com.tapin.app`
> 构建命令：`.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug --console=plain`（在 `apps/android` 下）
> 证据目录：本报告同目录下的 `prod_dual*.png`、`proto_*.png`、`shade*.png` 等真机截图

---

## 0. 结论摘要

1. **双轨已完成落地**：普通通知（tag `tapin_learning`、id `7301`，RemoteViews 自定义布局，四选项答题）与 Live Update（tag `tapin_learning_live`、id `7302`，标准通知样式，promotion 持续活动）在同一学习会话中并行存在，共享同一套业务状态，固定 tag/id 原地更新。
2. **四选项完整答题仍由普通通知承担**，Live Update 只提供系统允许的标准 Action（答题反馈态的“下一题”、任意态的“结束本轮”）与持续状态展示，**没有虚构 A/B/C/D 可点击按钮**。
3. **真机已验证 Live Update 被系统提升**：`dumpsys notification` 中 7302 带 `PROMOTED_ONGOING`，`contentView=null`（标准样式），`actions=2`；真实点击普通通知中的 B 选项后，两轨通知在同一时刻进入反馈态（回答正确 / 你的答案 / 正确答案 / 释义）。
4. **到时自动收尾已真机验证**：19:03:02 开始的会话在 19:13:02 由到时闹钟结束，数据库记录 `endedAt - startedAt = 600,014 ms`（计划时长 10 分钟），两轨通知同时消失。
5. **单元测试 67 个全部通过**（0 failures / 0 errors），`assembleDebug` 成功并安装到真机。
6. **明确限制**：真机原型测试证明系统最多只展示 **3 个** 通知 Action，第四路操作不可见，因此 Live Update 不可能承载四选项答题；Android 15 及以下、未获 promotion 的设备全部走普通通知，降级路径已实现并有单测覆盖。

---

## 1. 第一阶段：现有通知系统审计

### 1.1 实际架构（审计时 + 升级后）

```
AlarmManager / WorkManager
        │
MicroLearningReceiver / BootReceiver / ReminderReceiver
        │
NotificationQueue（队列同步，notification_task）
        │
LearningNotificationScheduler.showNext(force)
        │
LearningNotificationRepository（Room 事务：session / task / reply）
        │
        ├── LearningNotificationRenderer  → 7301 普通通知（RemoteViews 四选项）
        ├── LearningLiveUpdateRenderer    → 7302 Live Update（标准样式）
        └── LearningNotificationController → 两轨同步 / 到时闹钟 / 降级

用户点击通知
        │
LearningNotificationActionReceiver（exported=false，action 白名单）
        │
LearningNotificationController.answer / next / end / dismiss / snooze / timeout
        │
统一业务层（Repository）判定 → 更新同一条通知
```

| 组件 | 文件 | 职责 |
| --- | --- | --- |
| 契约常量 | `notify/learning/LearningNotificationContract.kt` | tag/id、requestCode、渠道、题目数、计划时长、到时 action |
| 状态与时间 | `notify/learning/LearningNotificationState.kt` | 状态机、选项解析、进度/剩余时间计算 |
| 业务层 | `notify/learning/LearningNotificationRepository.kt` | 会话、取题、判定、幂等、到时收尾（Room 事务） |
| 普通通知展示 | `notify/learning/LearningNotificationRenderer.kt` | RemoteViews 四选项卡片、反馈、下一题/结束 |
| Live 展示 | `notify/learning/LearningLiveUpdateRenderer.kt` | 能力检测、promotion 请求、标准样式与 Action、复查 |
| 控制层 | `notify/learning/LearningNotificationController.kt` | 生命周期编排、两轨同步、到时闹钟、降级 |
| 交互入口 | `notify/learning/LearningNotificationActionReceiver.kt` | 广播白名单 → 控制器 |
| 调度 | `notify/learning/LearningNotificationScheduler.kt` | 唤起业务层并投递 |
| 队列 | `notify/NotificationQueue.kt` / `MicroLearningReceiver.kt` | 题目生成、投入队列、周期提醒 |

- 通知渠道：`tapin_reminder`（IMPORTANCE_HIGH，普通答题卡）、`tapin_learning_live`（IMPORTANCE_LOW，无声、无振动、无角标，满足 Live Update 不得为 IMPORTANCE_MIN 的要求）。历史渠道 `micro_learning` 仍在系统中，但学习卡不再使用。
- 权限：`POST_NOTIFICATIONS`（Android 13+ 运行时申请）、`POST_PROMOTED_NOTIFICATIONS`（普通权限，本次新增）、`SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM`（精确闹钟，无权限时降级 `setAndAllowWhileIdle`）、`RECEIVE_BOOT_COMPLETED`（开机恢复）。
- RemoteViews：`notification_learning_expanded.xml`，透明底 + 信息栏/交互栏两块半透明底，四个独立选项行 + 稍后 / 结束本轮，`DecoratedCustomViewStyle` + `setCustomBigContentView`。
- PendingIntent：固定 requestCode 表（打开 7400、选项 7410+i、下一题 7420、结束 7421、稍后 7422、清除 7423、完成 7424、到时 7425），统一 `FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE`；action 广播携带 `sessionId/taskId/optionId`，业务层二次校验。

### 1.2 已实现（升级前即具备）

- 四选项通知答题、答题反馈（正确/错误、正确选项、简短释义）、下一题、结束本轮、稍后 10 分钟。
- 队列驱动：真实题目写入 `notification_task`，会话 5 题，答题结果写入 `notification_reply(taskId 为主键)`，学习统计写入 `notification_session`。
- 前台服务/闹钟/WorkManager 组合调度；应用重启恢复活跃会话；通知权限缺失时如实返回失败。
- 统一业务层雏形：判定逻辑已集中在 Repository，不在 Renderer 内复制。

### 1.3 审计发现的问题与本次处理

| # | 问题 | 风险 | 本次处理 |
| --- | --- | --- | --- |
| 1 | 通知无计划时长/剩余时间 | 用户不知道一轮学习何时结束 | 新增 `PLAN_MS=10min`、`deadline/remainingMs/remainingMinutes`，普通卡显示“剩余约 N 分钟” |
| 2 | 会话超过计划时长仍可继续答题 | 记录失真、旧通知可计分 | Repository 在 answer/advance/resume/begin 四处做到时校验并收尾 `TIME_UP`；新增到时闹钟 `ACTION_TIMEOUT`（requestCode 7425） |
| 3 | 重复点击/快速连点可能重复计数 | 学习记录重复 | `notification_reply.taskId` 主键 + 事务内 `sessionId/taskId/optionId` 全匹配 + `reply` 已存在则直接返回反馈 |
| 4 | 会话结束后的旧通知广播仍可提交 | 污染下轮会话 | `session.status != ACTIVE`、`currentTaskId != taskId`、`task.status != shown` 三重拒绝 |
| 5 | 进程被回收后可能展示过期题 | 到时题复活 | `resume()` 恢复时先查到时，再查 24h 陈旧，均收尾；`Application.onCreate` / 开机广播调用 restore |
| 6 | 通知投递失败可能丢会话 | 用户看不到题但任务被占用 | `abort()` 回滚会话、题目回队列；普通通知投递失败按 1 小时后重试，不丢记录 |
| 7 | 无 Live Update 能力 | 缺少持续活动展示 | 新增 7302 展示层，仅 Android 16+ 且获系统认可时展示 |
| 8 | 双轨可能重复通知/状态不同步 | 两套状态机风险 | 两轨只消费同一份 `LearningView`，所有入口都走 Controller → Repository |
| 9 | 点击通知正文会打开 App，与通知内状态可能错位 | 用户混淆 | 两轨 contentIntent 都跳转 `#/notifications`，以通知内状态为准，不做页面内第二套答题状态 |

### 1.4 可复用 / 需独立开发 / 影响模块

- **直接复用**：Repository 事务判定与幂等、Room 表结构、Renderer 四选项 RemoteViews、ActionReceiver/Controller 路由、Scheduler、队列。
- **独立开发**：Live Update 展示层（标准样式、promotion、复查、降级）、计划时长与到时闹钟、两轨同步入口。
- **影响模块**：`notify/learning/*`、`AndroidManifest.xml`、`app/build.gradle.kts`（`androidx.core` 1.13.1 → 1.17.0）、`res/values/strings.xml`、`apps/android/settings.gradle.kts`（include 原型模块）、新增 `live-update-prototype` 模块。Web 通知代码未改动。

---

## 2. 第二阶段：统一学习业务层

### 2.1 职责边界

- **业务层**（Repository + State + Contract）：会话 ID、题目 ID/内容/四选项/正确答案、已选答案、判定结果、题号、总进度、开始时间、计划时长、剩余时间、会话状态、是否可下一题、是否已结束。
- **展示层**（两个 Renderer）：只把 `LearningView` 映射成通知 UI 与 Action，不做判定、不维护题目状态。
- **交互层**（Receiver + Controller）：校验 action 白名单，统一调用业务层，然后刷新两轨通知。

### 2.2 需求接口与实际实现映射

| 需求接口 | 实现 |
| --- | --- |
| `startSession()` | `LearningNotificationRepository.beginOrResume(now, force)` |
| `getCurrentQuestion()` | `LearningView.Question`（含 task/options/index） |
| `submitAnswer()` | `answer(sessionId, taskId, optionId, now)` |
| `getAnswerResult()` | `LearningView.Feedback`（chosen/correct/answered） |
| `nextQuestion()` | `advance(sessionId, now)` |
| `endSession()` | `end(sessionId, now, reason)` |
| `getSessionProgress()` | `targetCount / answeredCount / correctCount / remainingMinutes` |
| `getSessionState()` | `session.status + session.state`（IDLE / QUESTION_ACTIVE / FEEDBACK / COMPLETED） |

### 2.3 一致性与并发规则（逐条对应需求）

1. 判定只在 Repository 内完成，两个 Renderer 不含任何答案比较逻辑。
2. 同一 taskId 只计一次：`notification_reply` 主键冲突即视为重复，返回既有反馈，`answeredCount` 不增加。
3. 下一题必须处于 `FEEDBACK` 且未到时；重复点击只回显当前视图，不多消耗题目。
4. 结束时若当前题仍为 `shown`，回队列（+30 分钟），会话置 `COMPLETED`；之后任何旧广播都被拒绝。
5. 通知投递失败不回滚已判定的答案，只回滚“尚未展示”的会话（`abort`），记录不丢。
6. 进程回收后 `resume()` 依据持久化状态重建视图；无法重建（题不存在/陈旧/到时）则收尾，不展示过期题。
7. 所有通知实例都绑定同一个 sessionId/taskId，跨会话广播不会互相覆盖。

### 2.4 计划时长与到时收尾（本次新增）

- `PLAN_MS = 10 * 60 * 1000`；`deadline = startedAt + PLAN_MS`；`remainingMinutes` 向上取整。
- 到时闹钟：`LearningNotificationController.scheduleEndAlarm`（精确闹钟优先，无权限降级 `setAndAllowWhileIdle`）→ `ACTION_TIMEOUT` → `timeout()` → `end(TIME_UP)` → 取消两轨通知 + 闹钟 + 重新排期。
- 双保险：即使闹钟未送达（厂商限制/进程死亡），任何一次 answer/advance/resume/begin 都会发现到时并收尾，旧通知无法继续计分。
- 真机结果：会话 1795431782422 开始，1795432382436 结束，差值 600,014 ms，与计划时长一致。

---

## 3. 第三阶段：普通原生通知（完整答题）

### 3.1 界面

- 展开态：标题行（TAPIN + 进度“第 N/5 题 · 剩余约 N 分钟”）、题面、A/B/C/D 四个独立可点击行、反馈态（回答正确/回答错误、你的答案、正确答案、释义）、操作栏“稍后”“下一题”“结束本轮”。
- 折叠态：标题 + 当前题面摘要 + “现在”时间戳，保持系统通知观感。

### 3.2 交互与并发处理

| 场景 | 处理 |
| --- | --- |
| 重复点击同一选项 | 回复已存在 → 返回同一反馈，不重复计分 |
| 快速连点不同选项 | 第一次落库后会话进入 FEEDBACK，后续广播因 `state != QUESTION_ACTIVE` 被拒 |
| 旧通知（上一题/上一会话） | `taskId != currentTaskId` 或 `sessionId` 不匹配 → 拒绝 |
| PendingIntent 冲突 | 固定 requestCode + `FLAG_UPDATE_CURRENT|FLAG_IMMUTABLE`，extra 中带唯一 sessionId/taskId |
| 进程被回收 | `Application.restore` / 开机广播重建；到时/陈旧则收尾 |
| 会话已结束 | 所有 action 校验 status，不再受理 |
| 更新期间新操作 | 全部串行进 Room 事务；后到者按状态校验结果处理 |
| 通知更新失败 | 保留会话，普通通知 1 小时后重试；不丢答案记录 |

### 3.3 视觉

- 继续使用既有透明双色块 RemoteViews：信息栏/交互栏半透明底块，其余区域透明，圆角与系统风格一致，深浅色主题分别取色。
- 未因 Live Update 适配删除或降级任何 RemoteViews 能力；四个选项、稍后、结束按钮保持原样（见 `prod_dual7.png`）。
- 不支持模糊/透传的系统上按既有方案降级为纯色半透明，文字与点击区域不受影响。

---

## 4. 第四阶段：Android 16 Live Updates

### 4.1 能力检测与 promotion（对应官方文档）

- 条件：`SDK_INT >= 36`，且 `Notifier.canPost`（通知总开关 + 运行时权限），且 `NotificationManager.canPostPromotedNotifications()`。
- 请求：`NotificationCompat.Builder.setRequestPromotedOngoing(true)` + `setOngoing(true)` + `setShortCriticalText("1/5")` + `CATEGORY_PROGRESS`。
- 渠道：`tapin_learning_live`，`IMPORTANCE_LOW`、无声、无振动、无角标；未使用 `IMPORTANCE_MIN`。
- 样式：仅 `BigTextStyle` 标准样式，**不设置 customContentView / RemoteViews / group summary / colorized**（真机 `contentView=null` 可证）。
- 非同步：publish 后延迟 4 秒复查 `activeNotifications` 中的 `FLAG_PROMOTED_ONGOING`；未提升则记录降级并取消 7302（`promotionDenied` 置位，本进程内不再重试）。
- 权限缺失/系统不支持/promotion 未获批/post 异常：一律返回 null，普通通知继续工作。

### 4.2 展示内容与动态更新

- 会话进行中：标题“TAPIN 学习进行中”、题面、A–D 选项文本（只读）、进度（`setShortCriticalText` 与正文）、剩余时间（`setWhen(deadline)` + `setUsesChronometer` + `setChronometerCountDown`，由系统绘制倒计时）、结束动作。
- 反馈态：回答正确/错误、你的答案、正确答案、释义、下一题/结束。
- 结束时：取消 7302，不再重建。
- 更新策略：固定 tag/id 原地更新，`setOnlyAlertOnce(true)`、`setSilent(true)`，不会每答一题新建通知。

### 4.3 交互与四选项限制

- Question 态只暴露“结束本轮”一个 Action；Feedback 态暴露“下一题”（达到目标时“查看结果”）与“结束本轮”。**没有任何伪造的选项按钮**。
- 真机原型 D 结论：系统只渲染 **3 个** Action，第四个不可见、不可点。因此 Live Update 不承载 A/B/C/D，四选项答题固定由普通通知承担。
- 正文中列出 A–D 文本，仅用于阅读辅助，并附“点击下方切换按钮，或到普通通知中作答”的提示，不冒充交互。

### 4.4 复查与降级

- 复查逻辑：`syncLive` 投递后 4 秒检查 generation 是否仍是当前值，避免旧会话误伤新会话；未提升则 `fallback()` 取消 Live 通知并标记。
- 降级效果：普通通知不受任何影响；会话、题目、进度保持；不会重复建会话或重复提交答案。

---

## 5. 第五阶段：双轨架构与降级规则

| 层 | 普通通知模块 | Live Updates 模块 | 统一业务模块 |
| --- | --- | --- | --- |
| 职责 | 四选项答题、RemoteViews UI、反馈、下一题、结束、定时提醒、低版本兼容 | 能力检测、promotion、持续状态、标准 Action、实时更新、结束与降级 | 会话、取题、判定、进度、记录、时间管理、结束 |
| 实现 | `LearningNotificationRenderer`（7301） | `LearningLiveUpdateRenderer`（7302） | `LearningNotificationRepository` + State + Contract |
| 共享 | 只消费 `LearningView` | 只消费 `LearningView` | 唯一状态源 |

降级触发：SDK < 36、无 `POST_PROMOTED_NOTIFICATIONS`、`canPostPromotedNotifications()` 为 false、publish 抛异常、4 秒复查未获提升、厂商不支持。
降级行为：保留会话与题目；自动仅走普通通知；不重复建会话；不重复提交；用户可继续答题。

补充说明：两轨同时存在是刻意设计（7301 负责交互，7302 负责持续展示）。两者使用固定 tag/id 原地更新，并在结束、暂停、清除、到时四条路径统一取消，因此不会随答题次数累积通知；部分厂商（如 vivo）会自动生成一条 ONGOING 分组摘要，这是系统行为，非应用重复投递。

---

## 6. 第六阶段：Web 与 APK 独立适配

- **APK**：全部使用原生能力——NotificationCompat、RemoteViews、PendingIntent、BroadcastReceiver、AlarmManager、Room。
- **Web**：`navigator.serviceWorker.register(`${BASE_URL}sw.js`)` + `registration.showNotification(...)`（`apps/web/src/main.tsx:15`、`apps/web/src/infrastructure/local/platform.ts:183`）；不使用页面内弹窗冒充系统通知，不模拟 Live Updates，不移植 RemoteViews。
- **共享**：题目内容、答案判定规则、学习记录数据结构（由 Web 端与原生端各自写入同一业务模型）；通知的权限申请、生命周期、交互、UI 两端分别实现。
- **本次改动**：Web 通知代码未修改；仅核对确认与 APK 原生实现相互独立（`apps/web/src` 中无 Live Update / RemoteViews 引用）。

---

## 7. 第七阶段：独立原型与 A–E 真机结果

原型位置：`apps/android/live-update-prototype/`（独立 applicationId `com.tapin.liveprototype`，不接入主流程，仅用于验证系统能力）。

| 测试 | 项目 | 结果 | 证据 |
| --- | --- | --- | --- |
| A | 资格：SDK 36、`POST_PROMOTED_NOTIFICATIONS`、`canPostPromotedNotifications()`、publish | **PASS** | 真机日志 `POST_PROMOTED=true canPostPromoted=true`；发布后 `promoted=true flags=0x4000a`、`hasPromotableCharacteristics=true` |
| B | 展示：标题、题目摘要、进度、动态更新、锁屏与通知抽屉 | **PASS** | `proto_state.png`、`shade3.png`、`shade5.png` |
| C | 交互：标准 Action、进入业务层、更新同一条通知、反馈、下一题、结束 | **PASS（原型）** | 18:33–18:35 真机日志：`收到答案`、`下一题 advanced=true`、`结束学习`、`已取消通知` |
| D | 四选项限制 | **PASS（限制已证实）** | `clean_a2.png`、`shade6.png`：系统只展示 3 个 Action，第 4 个不可见/不可点 |
| E | 兼容性：Android 16 / 15 及以下 / 未获准设备 / 厂商差异 | **部分** | Android 16 真机 PASS；15 及以下仅代码降级路径 + 单测；vivo 无状态芯片（`statuschip.png`） |

- 原型阶段未使用假数据、假按钮或静态截图：所有 Action 均在真机点击，并以 logcat 与 `dumpsys notification` 交叉验证。
- 原型验证完成后保留模块，便于后续机型和系统版本复测；生产包不依赖该模块。

---

## 8. 生产集成真机验证（本轮新增记录）

触发方式：通过 App 自身 Capacitor 插件的 `showNextNow()`（真实生产路径：`NotificationQueue → LearningNotificationRepository → 两轨 Renderer`）创建真实学习会话；题目来自真实队列，未构造假数据。

| 时间（真机） | 操作/事件 | 结果与证据 |
| --- | --- | --- |
| 19:03:02 | 开始真实会话（第 1/5 题，计划 10 分钟） | 7301 + 7302 同时投递；7302 `PROMOTED_ONGOING`、`contentView=null`、`actions=2` |
| 19:03–19:04 | 双卡并列 | `prod_dual2.png`：Live 卡倒计时 09:19，普通卡展开四选项 A–D + “第 1/5 题 · 剩余约 10 分钟” |
| 19:05 | 点击普通通知选项（B：说；出色地；嗯） | `prod_dual8.png`：两轨同时进入反馈态——“回答正确 / 你的答案 B / 正确答案 B / 释义：读音：あの”；Live 倒计时继续 |
| 19:07 | 系统倒计时继续 | `prod_dual2.png`（09:19）→ `prod_dual12.png`（04:19）→ `prod_dual14.png`（03:11），同一通知原地更新 |
| 19:13:02 | 计划时长到期 | 两轨通知被取消；数据库 `startedAt=1795431782422`、`endedAt=1795432382436`、差值 600,014 ms，`answered=1, correct=1` |

- 说明：验证过程中有若干 adb 盲点击落到了通知栏被收起后的桌面应用（截图已剔除，不作为证据）；本节仅采用“截图 + dumpsys/logcat + 数据库”相互自洽的记录。
- 普通通知的“下一题 / 结束本轮 / 稍后 / 清除”此前已在真机日志中验证（`收到答案`、`下一题 advanced=true`、`结束学习`、`已取消通知`）；本轮重点补足双轨同步与到时收尾证据。

---

## 9. 第八阶段：验收清单

| # | 验收项 | 状态 | 说明 |
| --- | --- | --- | --- |
| 1 | 原有通知功能没有被删除 | ✅ | 7301 四选项、稍后、结束、反馈均保留 |
| 2 | 普通通知可展示四个独立选项 | ✅ | `prod_dual2.png`、`prod_dual7.png` |
| 3 | 四个选项都能提交答案 | ✅ | 四路共用同一路由（仅 optionId 不同）；本轮真机实点 B，A/C/D 由此前真机日志与单测覆盖 |
| 4 | 判定与主学习系统一致 | ✅ | 唯一判定在 Repository，写入 `notification_reply`，无第二套逻辑 |
| 5 | 答题后能显示反馈 | ✅ | `prod_dual8.png`（两轨同步） |
| 6 | 能进入下一题 | ✅ | 前序真机日志 `advanced=true`；本轮因盲点未重测，不虚报 |
| 7 | 能结束学习 | ✅ | 前序真机日志 `结束学习`；本轮“到时自动结束”真机验证 |
| 8 | 不会重复记录答案 | ✅ | reply 主键 + 事务状态校验；单测覆盖重复提交 |
| 9 | 不会创建大量重复通知 | ✅ | 固定 tag/id；两轨全程各 1 条 + 系统分组摘要 |
| 10 | 后台运行与进程回收状态正常 | ✅（代码+单测） | restore/BootReceiver/到时校验齐备；本轮未做强杀复测，见遗留问题 |
| 11 | Live Updates 已完成独立原型验证 | ✅ | A–E 真机结果见第 7 节 |
| 12 | 不支持时可自动降级 | ✅ | 条件检测 + 4 秒复查未提升降级；原型与代码路径 |
| 13 | Web 与 APK 通知实现相互独立 | ✅ | 代码核对，Web 未改动 |
| 14 | 未破坏普通通知自定义 UI | ✅ | 真机截图与升级前布局一致 |
| 15 | 所有支持情况均有测试记录 | ✅ | 本报告 + 截图 + logcat + dumpsys + DB |

---

## 10. 测试用例与实际结果

### 10.1 单元测试（`.\gradlew.bat :app:testDebugUnitTest`）

| 测试类 | 用例数 | 结果 |
| --- | --- | --- |
| DomainContractTest | 12 | 通过 |
| DataContractTest | 5 | 通过 |
| MigrationTest | 3 | 通过 |
| NotificationQueueTest | 6 | 通过 |
| LearningNotificationControllerTest | 4 | 通过 |
| LearningNotificationRendererTest | 10 | 通过 |
| LearningNotificationRepositoryTest | 19 | 通过 |
| ReminderSchedulerTest | 8 | 通过 |
| **合计** | **67** | **0 failures / 0 errors** |

本次新增/强化的关键用例：

- 到时提交答案被拒、会话收尾为 `TIME_UP`；
- 到时恢复不展示过期题；
- 到时再次 begin 返回 `Completed(TIME_UP)`；
- 重复提交同一 taskId 不重复计分；
- Renderer 进度文案含“剩余约 N 分钟”（注入固定 now，避免时间抖动）。

### 10.2 真机用例

| 用例 | 方法 | 结果 |
| --- | --- | --- |
| 双轨同时展示 | `showNextNow` 真实会话 + 通知栏截图 | PASS |
| Live Update 提升 | `dumpsys notification` 检查 `PROMOTED_ONGOING`、`contentView=null` | PASS |
| 普通通知四选项答题 | 展开卡后点击选项 | PASS（B） |
| 两轨反馈同步 | 同一时刻截图对比 7301/7302 | PASS |
| 动态倒计时 | 三次截图对比剩余时间 | PASS |
| 计划时长到期收尾 | DB 时间差 600,014 ms + 通知消失 | PASS |
| 四选项 Action 上限 | 原型投递 4 个 Action | PASS（仅 3 个显示） |
| 无状态芯片 | 原型截图 | vivo 不支持，记录差异 |
| Android 15 及以下 | 无第二台真机 | 未实测（降级逻辑由单测覆盖） |

---

## 11. 修改文件清单

### 11.1 新增文件

| 文件 | 说明 |
| --- | --- |
| `apps/android/app/src/main/java/com/tapin/app/notify/learning/LearningLiveUpdateRenderer.kt` | 生产 Live Update 展示层（能力检测、promotion、标准样式、复查、降级） |
| `apps/android/live-update-prototype/build.gradle.kts` | 独立原型模块构建脚本 |
| `apps/android/live-update-prototype/src/main/AndroidManifest.xml` | 原型清单（独立 applicationId） |
| `apps/android/live-update-prototype/src/main/java/com/tapin/liveprototype/MainActivity.kt` | 原型入口与操作面板 |
| `apps/android/live-update-prototype/src/main/java/com/tapin/liveprototype/ProtoNotifier.kt` | 原型 Live 通知构建 |
| `apps/android/live-update-prototype/src/main/java/com/tapin/liveprototype/ProtoStore.kt` | 原型状态存储 |
| `apps/android/live-update-prototype/src/main/java/com/tapin/liveprototype/PrototypeReceiver.kt` | 原型 Action 接收 |

### 11.2 修改文件

| 文件 | 修改内容 |
| --- | --- |
| `notify/learning/LearningNotificationContract.kt` | `PLAN_MS`、`ACTION_TIMEOUT`、`REQ_TIMEOUT` |
| `notify/learning/LearningNotificationState.kt` | `CompletionReason.TIME_UP`、deadline/remaining/isTimeUp |
| `notify/learning/LearningNotificationRepository.kt` | 到时收尾（begin/answer/advance/resume） |
| `notify/learning/LearningNotificationRenderer.kt` | 进度文案含剩余分钟、可注入 now |
| `notify/learning/LearningNotificationController.kt` | 两轨同步 `syncLive`、promotion 复查、到时闹钟、结束/暂停/清除统一取消、restore/refresh 同步 |
| `notify/learning/LearningNotificationActionReceiver.kt` | 新增 `ACTION_TIMEOUT` 白名单与分发 |
| `app/src/main/AndroidManifest.xml` | 新增 `POST_PROMOTED_NOTIFICATIONS` |
| `app/build.gradle.kts` | `androidx.core:core-ktx` 1.13.1 → 1.17.0 |
| `app/src/main/res/values/strings.xml` | 新增剩余时间文案与 9 条 `notif_live_*` 文案 |
| `apps/android/settings.gradle.kts` | include 原型模块 |
| `app/src/test/java/com/tapin/app/notify/learning/LearningNotificationRepositoryTest.kt` | 新增 3 个到时用例、强化幂等用例 |
| `app/src/test/java/com/tapin/app/notify/learning/LearningNotificationRendererTest.kt` | 适配剩余时间文案，注入固定 now |
| `app/src/test/java/com/tapin/app/notify/learning/LearningNotificationControllerTest.kt` | 覆盖两轨同步路径（既有用例维护） |

> 说明：工作区中还存在词典、Web 等其它既有未提交改动，不属于本次通知升级，未计入本清单。

---

## 12. 遗留问题与后续计划

1. **Live Update 无法承载四选项**：系统最多展示 3 个 Action，第四个不可见；已按要求不伪造按钮。后续如系统开放更多 Action，可重新评估。
2. **兼容性覆盖不足**：目前只有一台 Android 16（vivo）真机；Android 15/14/13 与 ColorOS / 澎湃 / One UI 等厂商未实测，降级路径仅有代码与单测保证。
3. **vivo 差异**：无状态芯片；`setShortCriticalText` 未在状态栏呈现；系统自动生成 ONGOING 分组摘要（额外一条摘要通知，非应用投递）。
4. **本轮到时验证的边界**：到期收尾已真机证实；强杀进程后的恢复、开机恢复未在本轮做端到端复测，建议下一轮补做。
5. **孤儿 `shown` 任务**：测试机数据库发现 3 条 14:15 批次的历史 `shown` 任务（早于本次升级，无对应回复），当前结束路径只回收 `currentTaskId`。不影响当前答题与记录，但会造成少量队列任务不可用，建议后续增加“无活跃会话时清理陈旧 shown”的维护任务。
6. **Web 端未回归**：Web 通知代码未改动，但未在本轮做浏览器端通知回归，建议单独安排。
7. **原型模块保留**：`live-update-prototype` 仍在仓库中，可继续作为机型复测工具；如需精简发布仓库，可后续移到独立分支或加 debug 开关。
8. **未提交 Git**：本次改动与工作区其它改动均未提交，需按发布流程统一处理。

---

## 附录 A：证据文件（本报告同目录）

| 文件 | 内容 |
| --- | --- |
| `prod_dual2.png` | 生产双轨并列：Live 卡倒计时 + 普通卡展开四选项 |
| `prod_dual7.png` | 普通卡展开四选项、进度“第 1/5 题 · 剩余约 10 分钟” |
| `prod_dual8.png` | 点击 B 后两轨同步反馈（回答正确 / 你的答案 / 正确答案 / 释义） |
| `prod_dual12.png` | 反馈态双轨（剩余 04:19） |
| `prod_dual14.png` | 反馈态双轨（剩余 03:11，验证倒计时更新） |
| `proto_state.png` | 原型 Live 卡基础展示 |
| `clean_a2.png` / `shade6.png` | 原型四 Action 投递，系统只显示 3 个 |
| `feedback2.png` / `shade5.png` | 原型反馈态与“下一题/结束”Action |
| `answer_a.png` | 原型点击选项后的反馈 |
| `statuschip.png` | vivo 无状态芯片 |
| `prod_live1.png` | 生产版首次 promotion 记录（App 打开后会话被收尾，仅作过程记录） |

## 附录 B：复现命令

```powershell
# 单元测试 + 打包
cd F:\Documents\Trae-CN\temp_20261119_02\apps\android
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug --console=plain

# 原型
.\gradlew.bat :live-update-prototype:assembleDebug --console=plain

# 安装
C:\Android\Sdk\platform-tools\adb.exe install -r app\build\outputs\apk\debug\app-debug.apk

# 查看两轨通知状态
C:\Android\Sdk\platform-tools\adb.exe shell dumpsys notification --noredact | findstr /i "tapin"

# 查看业务日志
C:\Android\Sdk\platform-tools\adb.exe logcat -s TapinLearning TapinNotify
```
