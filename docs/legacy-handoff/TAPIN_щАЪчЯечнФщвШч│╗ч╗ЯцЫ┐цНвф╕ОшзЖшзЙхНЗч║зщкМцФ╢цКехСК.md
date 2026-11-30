# TAPIN 原生通知答题系统替换与视觉规范升级 · 验收报告

- 日期：2026-11-23
- 范围：`apps/android`（Kotlin / Capacitor）、`apps/web`（React + TS + Dexie）
- 真机：vivo V2232A（PD2232），Android 16，1080×2400，density 420（2.625 px/dp）
- 安装包：`F:\Documents\Trae-CN\temp_20261119_02\apps\android\app\build\outputs\apk\debug\app-debug.apk`
- 设备安装时间：2026-11-23 21:19:52（含本轮并发修复）

---

## 一、结论摘要

1. 通知内答题已收敛为**唯一链路**：`AlarmManager / 手动触发 / 开机 / 冷启动 → LearningNotificationScheduler → LearningNotificationController → LearningNotificationRepository（Room 事务）→ LearningNotificationRenderer（RemoteViews）`。
2. 四个选项**不再使用 `Notification.Builder.addAction()`**，改为 RemoteViews 自定义内容区的四个独立单元格，各自绑定独立 `PendingIntent`（独立 requestCode）；展开态完整显示 A/B/C/D，收起态自动降级为单行摘要。
3. 旧版通知答题实现（系统 Action 答题、旧通知构建、旧渠道、旧通知 ID、Web 模拟通知栏与站内作答）已删除或改写，无双轨并存、无静默回退。
4. 真机验证覆盖：展开/收起、四选项独立响应、正误反馈、下一题、跳过、结束本轮、完成关闭、深浅色、进程被 `kill -9` 后点击选项恢复、Live Update 同步/降级。全部用例有截图或数据库记录佐证。
5. 验证中发现并修复一个真实缺陷：进程冷启动的「恢复会话」与「点击作答」并发执行时，恢复协程可能用旧题目覆盖刚写入的反馈态。已用进程级互斥锁串行化，并在真机复测通过。

---

## 二、旧系统清理清单

| 位置 | 清理内容 | 结果 |
| --- | --- | --- |
| `Notifier.kt` | 删除旧 `show / showResult / answerIntent` 等通知构建与 Action 入口 | 仅保留渠道、权限检测、`showReminder`、`cancelLegacyMicro`、`post`、`openAppIntent` |
| `NotificationQueue.kt` | 删除 `answer()` 与旧通知构建 | 仅保留 `sync / scheduleNext / showNext / pendingReplies / ackReplies`，`showNext` 统一委托学习模块 |
| `MicroLearningReceiver.kt` | 旧答题广播与旧通知分支 | 仅保留 `ACTION_SHOW → NotificationQueue.showNext`，类名保留兼容既有闹钟 |
| `NotificationScheduler.kt` | 旧通知取消 | 改为 `Notifier.cancelLegacyMicro` |
| `Notifier` 常量 | 旧渠道 `micro_learning_v2`、旧通知 `tapin_micro / 4001` | 启动时删除旧渠道；每次投递前清理旧通知，不再产生新投递 |
| Web `NotificationCard.tsx` | 模拟手机通知栏、假通知卡、站内四选项 | 文件删除 |
| Web `NotificationCenterPage.tsx` | 站内作答与正误反馈 | 改为只读状态摘要，明确提示“直接点击系统通知作答” |
| Web `ds.css` | `.notif-card* / .notif-grid / .notif-opt* / .notif-feedback*` | 全部删除（含动画与 reduced-motion 残留引用） |
| Web 契约 | `C-53` 改指 `NotificationCapabilityFacts`，删除 `C-54 NotificationOption` | 已同步 |
| 设备 | 验证用原型 APK `com.tapin.liveprototype` | 已卸载 |

---

## 三、新系统架构

### 3.1 唯一触发链路

```
AlarmManager(SHOW_MICRO) ─┐
手动 showNextNow() ───────┼→ NotificationQueue.showNext
Widget/其他旧入口 ────────┘        │
                                  ▼
              LearningNotificationScheduler.fire（暂停/权限/过期清理）
                                  ▼
              LearningNotificationController（进程级 Mutex 串行）
                                  ▼
     LearningNotificationRepository（Room 事务：会话 / 任务 / 回复）
                                  ▼
   LearningNotificationRenderer（RemoteViews 学习卡）
   LearningLiveUpdateRenderer（Android 16 Live Update，可选提升）
```

### 3.2 状态模型（独立、可恢复）

- 会话：`notification_session`（`ACTIVE/COMPLETED`，`QUESTION_ACTIVE / FEEDBACK / COMPLETED`，`answeredCount / correctCount / currentTaskId`）
- 题目：`notification_task`（`queued / shown / answered / finished`，选项 JSON、正确答案、计划时间）
- 回复：`notification_reply`（`optionId / correctAnswerId / correct / shownAt / answeredAt / consumedAt`），作为 Web 同步发件箱
- 通知 ID / tag：
  - 学习卡 `tag=tapin_learning, id=7301`
  - Live Update `tag=tapin_learning_live, id=7302`
  - 普通提醒 `tag=tapin_reminder`（如 990001）
  - 旧答题 `tag=tapin_micro, id=4001`（只清理，不再投递）

### 3.3 通知动作表

| 状态 | 选项区 | 主按钮 | 次按钮 | 第三个 | 其它 |
| --- | --- | --- | --- | --- | --- |
| 题目态 | A/B/C/D 四格，各自 PendingIntent | 稍后（SNOOZE） | 跳过（SKIP） | 结束本轮（END） | 内容区点击进入 App 学习页 |
| 反馈态 | 隐藏，显示“回答正确/错误 + 你的答案 + 正确答案 + 读音” | 下一题 / 查看结果 | 结束本轮 | 隐藏 | 选项不可再点，防重复计分 |
| 完成态 | 隐藏 | 完成（仅关闭通知） | 隐藏 | 隐藏 | 进度行隐藏 |

### 3.4 四选项实现（本轮硬性要求）

- 布局：`notification_learning_expanded.xml`，2×2 网格（`notif_option_pair_0/1`、4 个 cell，weight=1，行高 44dp）。
- 每个 cell：`setOnClickPendingIntent(REQ_OPTION_BASE + index, ...)`；`FLAG_UPDATE_CURRENT or FLAG_IMMUTABLE`；Intent 携带 sessionId / taskId / optionId，由 `LearningNotificationActionReceiver` 白名单校验后处理。
- 不使用 `addAction` 承载选项；Action 按钮仅用于辅助操作。
- 高度预算：题目态 247dp、反馈态 250dp，均 ≤ 系统自定义大内容 252dp 限制；长题目用固定槽位 + `autoSizeTextType`（14–18sp），不会挤掉选项。
- 收起态：`contentText = prompt · question`、`subText = 类型 · 下拉展开，直接作答`；Heads-up 沿用收起态内容。
- 深浅色：`values/` 与 `values-night/` 双套色值，反馈块使用独立 correct/wrong 背景与文字色。

### 3.5 并发修复（本轮新增）

`LearningNotificationController` 新增进程级 `Mutex`，串行化 `showNext / answer / next / skip / end / timeout / dismiss / restore` 及暂停收尾；`refresh` 拆为仅在持锁时调用的 `refreshLocked`，避免互斥锁不可重入导致死锁。

修复场景：进程被系统回收后，用户点击通知选项会同时触发「进程冷启动的 restore」与「作答广播处理」，原实现中 restore 可能在作答提交后仍按旧快照重绘题目态，导致通知停在题目但数据库已是反馈态。

---

## 四、修改文件清单

### Android

| 文件 | 说明 |
| --- | --- |
| `notify/Notifier.kt` | 删除旧通知/动作；保留渠道、权限、普通提醒、旧通知清理 |
| `notify/MicroLearningReceiver.kt` | 仅保留 `ACTION_SHOW` |
| `notify/NotificationQueue.kt` | 删除 `answer`；统一委托学习模块 |
| `notify/NotificationScheduler.kt` | 取消旧通知 |
| `notify/learning/LearningNotificationContract.kt` | 新增 `ACTION_SKIP`、`REQ_SKIP` |
| `notify/learning/LearningNotificationRepository.kt` | 新增 `skip()`：不计分、回队、切下一题、收尾保护 |
| `notify/learning/LearningNotificationController.kt` | 新增 `skip()`；新增 Mutex 串行化（本轮） |
| `notify/learning/LearningNotificationActionReceiver.kt` | 白名单加入 SKIP，参数校验 |
| `notify/learning/LearningNotificationRenderer.kt` | 全面重写三态绑定、2×2 选项、按钮策略、收起态文案 |
| `res/layout/notification_learning_expanded.xml` | 新信息栏 + 2×2 选项 + 反馈区 + 按钮行；高度收敛 |
| `res/drawable/notif_*.xml` | 信息块/操作块/选项 ripple/主次按钮/角标/反馈背景（新增） |
| `res/values/colors.xml`、`values-night/colors.xml` | 通知配色与删除未用旧色 |
| `res/values/strings.xml` | 删除旧通知文案；新增品牌行与“跳过” |
| `data/Daos.kt` | 新增 `nextQueuedExcept(excludeId)` |
| `AndroidManifest.xml` | 学习动作接收器（未导出） |

### Web

| 文件 | 说明 |
| --- | --- |
| `components/notifications/NotificationCapabilityFacts.tsx` | 从旧卡片迁移能力说明 |
| `components/notifications/NotificationCard.tsx` | **删除** |
| `pages/NotificationCenterPage.tsx` | 只读摘要 + 真实推送 + 统计/历史/开关 |
| `styles/ds.css` | 删除模拟通知样式 |
| `pages/NotificationCenterPage.test.tsx` | 改为只读断言（无站内作答） |
| `e2e/notifications.spec.ts` | 改为只读与真实推送断言 |
| `contracts/component-contract.v1.json` | C-53 更新、C-54 删除 |

---

## 五、测试记录

### 5.1 构建与自动化测试

| 项 | 命令 | 结果 |
| --- | --- | --- |
| Android 单测 + 构建 | `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug --console=plain` | BUILD SUCCESSFUL（70 项单测 0 失败） |
| Web 单测 | `npm test -- --reporter=dot` | 45 个文件 / **256 项通过** |
| Web 构建 | `npm run build` | 成功（tsc --noEmit + vite build） |

### 5.2 真机用例

| # | 用例 | 操作 | 结果 | 证据 |
| --- | --- | --- | --- | --- |
| 1 | 展开四选项 | 下拉展开学习卡 | 2×2 显示 A/B/C/D 与「稍后/跳过/结束本轮」 | `evidence/01_展开四选项_浅色.png` |
| 2 | 选项 B 独立响应 | 21:05:34 点击 B | 立即反馈「回答错误 / 你的答案 B·吃，食用 / 正确答案 A·警察 / 读音」 | `evidence/02_点击B后反馈.png`；DB `ntf-mwsvg63x-20, opt-1, correct=0` |
| 3 | 选项 A/C/D | 19:52 点 A；20:44/20:46 点 C、D | 分别记为 opt-0 / opt-2 / opt-3，互不串位 | DB `ntf-…-15 / -17 / -18` |
| 4 | 下一题 | 反馈态点「下一题」 | 切换至 第 2/5 题，编号与题目同步 | UI dump 21:05 |
| 5 | 跳过 | 题目态点「跳过」 | 不计分、题目回队、直接切下一题 | DB `ntf-…-21/22 → queued`，无 reply |
| 6 | 结束本轮 | 点「结束本轮」 | 进入「本轮学习完成 / 答对 0 / 1」 | `evidence/05_结束本轮完成态.png` |
| 7 | 完成关闭 | 点「完成」 | 学习卡与 Live Update 同时移除 | dumpsys 无 7301/7302 记录 |
| 8 | 收起伏态 | 收起通知栏 | 单行「TAPIN · 学习提醒 / 题目 · 选择正确的释义」 | `evidence/03_深色收起态.png` |
| 9 | 深色模式 | `cmd uimode night yes` | 信息块/选项/按钮对比清晰 | `evidence/04_深色展开态.png` |
| 10 | 进程回收后作答 | `kill -9` 后点击选项 D | 进程被广播重新拉起（pid 20178），立即反馈并落库 | `evidence/06_进程回收后反馈态.png`；DB `ntf-…-22, opt-3, correct=0` |
| 11 | 并发修复复测 | 同上（修复后 APK） | dumpsys 已是「回答错误 · お祖母さん」，Live Update 同步 | 21:29 记录 |
| 12 | 结果同步 Web | 前台打开 App | 历史回复被 ack（`consumedAt` 写入） | DB `ntf-…-20/21` 均有 consumedAt |

### 5.3 关键数据（Room）

- 会话 `ls-d57bc664…`：21:05:03–21:06:20，COMPLETED，answered=1 / correct=0（手动结束）
- 会话 `ls-5dc0279a…`：21:07:22–21:25:39，COMPLETED，answered=1 / correct=1
- 会话 `ls-8…`（最新）：21:25:44–21:29:59，COMPLETED，answered=1 / correct=0（进程回收复测）
- 回复示例：`ntf-mwsvg63x-22 / ja-jmdict-1002330 / opt-3 / correctAnswerId=opt-2 / correct=0`

---

## 六、平台限制与兼容性

1. **OEM 后台冻结**：OriginOS 在本轮测试中对学习到时闹钟记录 `Reason=frozen`，导致到时自动收尾被延迟。当前兜底：下一次 App 冷启动 / 通知交互时 `resume()` 会识别过期会话并立即收尾（本轮 21:25 已验证旧会话被正确关闭）。建议后续增加 WorkManager 周期校正。
2. **Heads-up 悬浮**：该机 TAPIN 的通知设置 `isShowHeadsUp=false`（系统/用户关闭了弹出），本轮无法真机验证悬浮样式；收起态与展开态均已验证，Heads-up 复用收起态内容。
3. **Live Update 提升非确定**：Android 16 的 `POST_PROMOTED_NOTIFICATIONS` 提升受系统判定影响；未获提升时 4 秒后自动降级为普通通知（日志已多次记录「Live Update 已提升 / 未获系统提升，降级为普通通知」）。
4. **无障碍树差异**：该 ROM 的 uiautomator 在 RemoteViews 展开后仍返回收起态文本，自动化需以截图坐标为准；不影响真实用户点击。
5. **Live Update 纯文本选项**：Live Update 卡片以文本列出 A–D 并提示「下拉展开学习卡可直接点选 A/B/C/D 完成答题」，不伪造可点击性；若担心误解，建议后续只显示题目 + 提示语。

---

## 七、后续优化建议

1. Live Update 仅展示题目与「下拉学习卡作答」，移除纯文本选项列表，避免被误认为可点。
2. 为「恢复 + 作答并发」补一条集成测试（可用 Robolectric + 协程调度器验证最终只渲染反馈态）。
3. 增加 WorkManager 每 15 分钟校正过期会话，降低 OEM 冻结导致的到时延迟。
4. 对队列中历史 `shown` 任务（`ntf-mwsvg63x-0/1/2` 等）在下一次 `fire` 时由 `expireBefore` 清理，无需手工干预。
5. 若后续需要更强交互，可评估 `Notification.CallStyle` / 自定义 `RemoteViews` 高度与多语言长文本的进一步压缩策略。

---

## 八、验收对照

| 要求 | 状态 |
| --- | --- |
| 旧入口全部迁移、无双轨 | 通过 |
| 普通提醒/日程通知不受影响 | 通过（`showReminder`、`REMINDER_FIRE` 正常；无旧 `tapin_micro` 投递） |
| 四选项独立 PendingIntent | 通过（A/B/C/D 均有真机落库记录） |
| 展开完整显示四选项 | 通过 |
| 收起/Heads-up 合理降级 | 收起通过；Heads-up 受系统设置关闭限制 |
| 点击立即反馈 | 通过 |
| 下一题 / 跳过 / 结束 / 完成 | 通过 |
| 无需打开主界面完成答题 | 通过 |
| 进程回收恢复后可继续作答 | 通过（修复后复测） |
| 防重复计分 | 通过（会话/题目/选项三重校验，过期广播只重建界面） |
| 深浅色、长题目不挤选项 | 通过（高度 247/250dp ≤ 252dp） |
| 到时自动结束 | 代码路径完备；本轮受 OEM 冻结影响未能按秒验证，已由下次会话启动兜底 |
| Web 不再模拟通知栏 | 通过（组件删除、测试/构建通过） |
| 设备兼容性 | Android 16 / vivo 真机通过；其余版本建议补充矩阵回归 |
