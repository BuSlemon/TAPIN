# 阶段 4 实施计划：Android Capacitor 8 壳 + 原生通知队列

## 一、背景与目标

用户反馈「APK 安装后可以正常进入答题，但是没有其他功能」。根因是当前 APK 仍是 Compose 原型（仅答题/结算/EXTRA），功能面远小于 Web 全功能应用。

按阶段 1 已批准路线（TS 核心 + 契约向量 + Capacitor 壳 + 原生通知）与阶段 3 已完成的数据层，本阶段目标：

1. **APK 启动即进入 WebView，复用 apps/web 全部页面与业务功能**，作为唯一主界面；Compose 答题界面不再挂载（代码暂留，后续阶段清理）。
2. **原生系统通知**：Web 预生成通知任务队列 → 原生按计划弹出四选项通知 → 作答写入原生回复表 → Web 恢复时幂等合并进 Dexie 统计与事件。
3. 不改评分 / SRS / 题型 / 结算规则；不实现账号与后端同步（阶段 6）；不迁移全量词库（阶段 7）；iOS 暂缓。

用户已确认：Capacitor 8.6.2（最新）、WebView 唯一入口、本轮完成通知队列与回传。

## 二、验收标准

### 自动化门禁（必须全绿）

| 项目 | 命令 | 标准 |
|---|---|---|
| Web 类型 | `npm run typecheck` | 0 错误 |
| Web + Core 单测 | `npm test` | 既有 314 例不回退，新增合并/无原生分支用例通过 |
| Web 构建 | `npm run build` | 成功 |
| Web E2E | `npm run e2e` | 17/17 |
| Android 单测 | `.\gradlew.bat :app:testDebugUnitTest` | 既有 20 例 + 新增队列/迁移/契约用例全绿 |
| Android APK | `.\gradlew.bat :app:assembleDebug` | 成功，产物可安装 |

### 真机验收（无法自动化，由用户按清单确认）

1. 安装后启动进入 Web 首页，底部五个 Tab、词书、统计、我的、设置、AI 页面均可进入。
2. 完成一次 10 题学习并结算，返回首页数据正确；杀进程重开数据保留。
3. 通知栏出现四选项微学习通知；点选项后通知显示判定结果。
4. 稍后提醒（10 分钟）与暂停今日生效。
5. 重启手机后通知恢复调度。
6. 打开 App 后，通知答题计入「统计 → 通知」与通知历史，且同一题重复打开不重复计数。

## 三、技术方案

### A. 工具链升级（Capacitor 8 硬性要求）

- 安装 SDK：`platforms;android-36`、`build-tools;36.0.0`（当前仅 34）。
- `AGP 8.5.2 → 8.13.0`；`Gradle 8.10.2 → 8.13`；`compileSdk 34 → 36`；`minSdk 26` 不变；**`targetSdk 保持 34`**（规避 Android 15 强制 edge-to-edge 的视觉回归，发布阶段再升）。
- Java 运行环境已是 21；模块 `sourceCompatibility/jvmTarget` 保持 17，仅在出现具体报错时才做最小升级（Kotlin/KSP/Room），不盲目全升。
- 任何一步 SDK 下载或许可失败：如实停工报告，不降 compileSdk、不改回旧版 Capacitor。

### B. Capacitor 接线（手工接入既有 apps/android，禁止 `cap add android`）

| 文件 | 改动 |
|---|---|
| `apps/web/package.json` | 依赖 `@capacitor/core@8.6.2`、`@capacitor/android@8.6.2`、`@capacitor/app@^8.0.0`；devDeps `@capacitor/cli@8.6.2`；脚本 `native:sync = npm run build && cap sync android` |
| `apps/web/capacitor.config.ts`（新建） | `appId: com.tapin.app`、`appName: TAPIN`、`webDir: dist`、`android.path: '../android'`、`server.androidScheme: 'https'` |
| `apps/android/settings.gradle.kts` | 硬编码 `include(":capacitor-android")` 与 `project(...).projectDir = file("../../node_modules/@capacitor/android/capacitor")` |
| `apps/android/app/build.gradle.kts` | `implementation(project(":capacitor-android"))`、显式 appcompat 1.7.x、`apply(from = "capacitor.build.gradle")`（存在才应用）；versionCode/Name 升 2 / 0.2.0 |
| `MainActivity.kt` | 改为 `BridgeActivity` 子类；`registerPlugin(TapinNotificationsPlugin)`；保留 POST_NOTIFICATIONS 请求；删除 Compose `setContent` |
| `res/values/themes.xml` | parent 改 `Theme.AppCompat.DayNight.NoActionBar`，保留深色状态栏/导航栏与 `windowBackground` |
| `AndroidManifest.xml` | 增加 `INTERNET` 权限与 `android:configChanges`（避免重建丢 WebView 状态） |
| `.gitignore` | 忽略 `apps/android/app/src/main/assets/public/`、`capacitor.config.json`、`capacitor.plugins.json`、`app/capacitor.build.gradle`、`capacitor.settings.gradle` |

`cap sync` 只复制产物与生成配置；KTS 脚本不被自动改写，全部手工接线，漏接会显式报错。

### C. Room v3：通知任务与回复

- `notification_task`：`id` 主键、wordId、lang、type、typeLabel、prompt、promptSub、question、optionsJson、answerId、answerText、hint、spelling、kana、romaji、definition、createdAt、scheduledAt、status（queued/shown/answered/expired）、answeredAt、answerOptionId、correct；索引 `status`、`scheduledAt`、`wordId`。
- `notification_reply`：`taskId` 主键（天然一题一回复）、wordId、lang、questionType、optionId、correctAnswerId、correct、shownAt、answeredAt、consumedAt；索引 `consumedAt`、`answeredAt`。
- `WordFlowDatabase` 升 v3，新增 `MIGRATION_2_3`（只建表与索引），`addMigrations(MIGRATION_1_2, MIGRATION_2_3)`，导出 `schemas/.../3.json`。
- **数据归属**：原生只写任务与回复，**不写 events / outbox / progress**；进度、统计、EXP、事件全部由 Web 合并时写入，确保唯一可信来源。

### D. 原生通知调度（复用既有 notify 子系统）

- `NotificationQueue`（新建）：入队（按 taskId 幂等覆盖）、取下一条到期任务、标记 shown/answered、读取未消费回复、确认消费、统计剩余。
- `NotificationScheduler`：保留 AlarmManager 精确闹钟 + WorkManager 兜底；改为按「下一条 queued 任务的 scheduledAt」单点调度，通知/作答后链路式安排下一条；重启由 BootReceiver 恢复。
- `Notifier`：入参从 `PracticeQuestion` 改为任务模型，选项来自 `optionsJson`；PendingIntent 携带 taskId 与 optionId；保留稍后/暂停与打开 App。
- `MicroLearningReceiver`：展示下一条任务 → 作答写 `notification_reply` + 提示结果 → 调度下一条；不再调用 `WordRepository.answerNotif`。
- `MicroLearningWorker`：兜底执行同一「取下一条到期任务并展示」逻辑。
- `WordFlowApplication`：只做通知渠道与队列恢复，去掉种子写入与按种子出题。

### E. Capacitor 插件 `TapinNotifications`

`apps/android/.../notify/TapinNotificationsPlugin.kt`（`@CapacitorPlugin`）：

| 方法 | 用途 |
|---|---|
| `syncQueue({ tasks, settings })` | 写入/更新任务队列与时段、间隔、开关；按最早任务重排闹钟 |
| `status()` | 权限、精确闹钟可用性、queued 数、下一条时间 |
| `getReplies()` | 返回未消费回复（含 taskId、wordId、题型、选项、正误、时间） |
| `ackReplies({ taskIds })` | 标记已消费 |
| `showNextNow()` | 手动测试推送一条 |
| `pauseToday()` / `resumeToday()` | 暂停/恢复今日 |
| `requestPermission()` | Android 13+ 申请 POST_NOTIFICATIONS |

### F. Web 桥接（原生判断隔离，Web 行为不变）

| 文件 | 改动 |
|---|---|
| `apps/web/src/infrastructure/native/*.ts`（新建） | `isNative()`（读 `window.Capacitor`，jsdom 下恒 false）、插件代理、`buildQueueTasks` 调用、回复合并与确认 |
| `apps/web/src/infrastructure/local/notification.ts` | 导出可复用的任务构建与 `applyNotificationResult(record, optionId, correct, answeredAt)`；站内 `answer()` 与原生合并共用同一实现；导出候选与出题函数 |
| `apps/web/src/infrastructure/local/index.ts` + `platform.ts` | 原生时返回原生 PlatformService：`background: true`、权限走插件、`notify()` → `showNextNow()` |
| `apps/web/src/main.tsx` | 原生壳内不注册 Service Worker（避免资源版本滞留） |
| `apps/web/src/presentation/components/notifications/NotificationRuntime.tsx` | 原生时停用 15s 自动 tick 与站内系统投递；前台恢复时先合并回复再补队列；设置变更后重算队列 |
| `apps/web/src/app/bootstrap.ts` | 原生时监听 `appStateChange` 与 `backButton`：返回键先走路由返回，首页则退到后台 |
| 样式 | 新增原生专用 `html.cap-native` 安全区内边距，不影响 Web 视觉 |

**队列规则**：默认生成 20 条任务，按 core `effectiveIntervalMinutes` 与 `nextWindowAt` 在允许时段内排期；剩余少于 4 条时前台补足；同一队列内去重 wordId。原生任务耗尽后不伪造推送，等下次打开 App 补充（如实登记）。

**幂等**：合并回复时先以 `notification:${taskId}` 写事件，事件已存在则跳过统计/进度/EXP；随后 `ackReplies`。

### G. 契约与测试

- `packages/contracts/data-contract.v1.json`（只增）：新增 `notification_task`、`notification_reply` 两端映射（Web 标注「保存在 state，不建表」），已知差异补 1 条。
- Android `DataContractTest`：读取 `3.json`，断言新表/列/索引；`MigrationTest`：v1 → v3 链式迁移保留数据；新增 `NotificationQueueTest`（Robolectric）：入队幂等、取下一条跳过过期、作答写回复且不写事件/进度、ack 后不再返回。
- Web 新增用例：同一回复合并两次只产生 1 条事件与 1 次统计；无 Capacitor 环境下桥接函数为安全 no-op；既有 314 例原样通过。

## 四、实施顺序（每步跑门禁）

1. 安装 SDK 36 与 build-tools；升级 AGP/Gradle/compileSdk；先验证现有 20 个单测与 APK 仍可构建。
2. 安装 Capacitor 依赖，写 `capacitor.config.ts`，完成 Gradle/主题/MainActivity/Manifest 接线；`npm run build` + `npx cap sync android` + `assembleDebug`。
3. Web 侧原生判断、SW 禁用、安全区与返回键；构建后装入壳，确认全功能页面可用（真机或截图）。
4. Room v3 实体/DAO/迁移 + 契约与迁移测试。
5. 原生队列、调度改造、Notifier/Receiver/Worker/Application。
6. Capacitor 通知插件 + Web 队列同步/回复合并 + 单测。
7. 全量门禁 + APK + 阶段 4 报告（复制本计划到 `docs/cross-platform/PHASE4_ANDROID_SHELL_PLAN.md`，新增 `PHASE4_ANDROID_SHELL_REPORT.md`）+ CHANGELOG/README/技术债务 + Git 提交（不 push）。

## 五、明确不做（本阶段）

- 不删除 Compose `ui/` 代码（登记技术债务，后续清理）；不迁移原生历史进度到 Dexie。
- 不做后端同步与账号；不迁移全量词库；不建 iOS 工程。
- 不提升 targetSdk 到 35/36；不做正式签名与商店发布。
- 不拆分 19.9MB legacy 数据脚本；不改旧运行时 `js/`、`data/`。
- 不实现 WebView 内的文件下载/导入导出桥接（Android WebView 不支持 Blob 下载，登记缺口）。
- 不实现听力题原生 TTS（Android WebView 无 speechSynthesis，听力题将按既有能力检测自动降级；登记缺口，另立小阶段）。

## 六、主要风险

| 风险 | 等级 | 应对 |
|---|---|---|
| SDK 36 / AGP 8.13 下载或许可失败 | 中 | 如实报告阻塞；不降级硬编 |
| AGP 8.13 与 Kotlin 2.0.20/KSP/Room 2.6.1 组合告警 | 中 | 先跑；仅在具体报错时最小升级（Kotlin 2.1.20 + KSP 2.1.20 + Room 2.7.2） |
| 首次接线失败（主题、插件注册、资产路径） | 高 | 每步单独构建；先跑空壳再叠通知；报错即定位，不一次性堆改动 |
| 20MB 资源首启白屏 | 中 | 记录真实首启耗时；后续阶段做脚本分片；不估算、不伪造数据 |
| 真机行为无法自动化 | 高 | Robolectric 覆盖数据与接收器逻辑；其余按第二节清单由用户确认 |
| 通知重复计数 | 中 | 原生不写统计；Web 以 `notification:${taskId}` 幂等，先判事件是否插入成功再计数 |
